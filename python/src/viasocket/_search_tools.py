"""
`agent_tools` in `search` mode: four tools that reach every action of the apps, so the model's context
holds the few actions a task needs and not all of them. The same tools as `src/search-tools.ts` in the
`viasocket-apps` npm package. Search asks viaSocket's catalog which actions fit, and matches by keyword for
what the catalog does not find.

Nothing the model reads carries a script_id or an auth_id: both are credentials.
"""

from __future__ import annotations

import json
import logging
import math
import re
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable, Dict, List, Optional, Union

from ._agent_tools import (
    LOOKUP_PROPERTIES,
    AgentTool,
    Approve,
    JsonSchema,
    _app_actions,
    _event_path,
    _json,
    _lookup_hint,
    _lookup_values,
    _refusal,
    _run_text,
    _Secrets,
    action_input_schema,
)
from ._client import CATALOG_PLUGINS, ViaSocket, ViaSocketError

logger = logging.getLogger("viasocket")

SEARCH = "viasocket_search_actions"
CONNECT = "viasocket_connect_app"
LIST_OPTIONS = "viasocket_list_options"
RUN = "viasocket_run_action"

# The actions of every app matching a query, best first. It cannot be narrowed to some apps, so the most it gives is asked for.
CATALOG_SEARCH = f"{CATALOG_PLUGINS}/actions/search"
CATALOG_LIMIT = 100
# Longer queries are refused.
CATALOG_MAX_QUERY = 200
# Past this, keywords answer.
CATALOG_TIMEOUT = 5.0
MAX_DESCRIPTION = 200
MATCHES = 3
MAX_EXACT = 5
# The best match always has its schema; the others while they fit, left out whole and never cut in the middle.
MAX_SEARCH_RESULT = 8_000
# The ids of the other actions, when only keywords answered and every app may hold the right one.
MAX_OTHERS = 8_000

# What people say -> what actions are called.
SYNONYMS = {
    "dm": "direct message", "ping": "send message", "notify": "send message", "post": "send message", "pr": "pull request",
    "bug": "issue", "ticket": "issue task", "todo": "task", "doc": "document", "make": "create", "new": "create", "open": "create",
    "log": "create", "append": "add", "read": "get list", "fetch": "get", "show": "get list", "remove": "delete",
    "done": "complete update", "finish": "complete update", "mark": "update", "change": "update", "edit": "update",
    "rename": "update", "invite": "add",
}  # fmt: skip
STOP = set("a an the to of in on for and or my me our with from is it this that i as by at into all".split())

Rank = Callable[[str, List[Dict[str, str]]], List[str]]


def _stem(word: str) -> str:
    return re.sub(r"(ing|ed|es|s)$", "", re.sub(r"ies$", "y", word))


def _words(text: str) -> List[str]:
    return [word for word in re.split(r"[\W_]+", text.lower()) if word and word not in STOP]


def _by_keyword(query: str, entries: List[dict]) -> List[dict]:
    """Every entry, best keyword match first (BM25, a word of the name counting three times)."""
    docs = []
    for entry in entries:
        counts: Dict[str, float] = {}
        for text, weight in ((f"{entry['name']} {entry['app']['slug']}", 3), (entry["description"], 1)):
            for word in _words(text):
                counts[_stem(word)] = counts.get(_stem(word), 0) + weight
        docs.append((entry, counts, sum(counts.values())))
    average = (sum(length for _, _, length in docs) / len(docs) if docs else 0) or 1
    terms: Dict[str, float] = {}
    for word in _words(query):
        terms[_stem(word)] = 1
        for other in _words(SYNONYMS.get(word, "")):
            terms.setdefault(_stem(other), 0.6)
    having = {term: sum(1 for _, counts, _ in docs if term in counts) for term in terms}

    def score(counts: Dict[str, float], length: float) -> float:
        total = 0.0
        for term, weight in terms.items():
            count = counts.get(term)
            if count:
                rarity = math.log(1 + (len(docs) - having[term] + 0.5) / (having[term] + 0.5))
                total += weight * rarity * count * 2.2 / (count + 1.2 * (0.25 + 0.75 * length / average))
        return total

    return [entry for entry, _, _ in sorted(docs, key=lambda doc: -score(doc[1], doc[2]))]


def _by_catalog(viasocket: ViaSocket, query: str, entries: List[dict]) -> Optional[List[str]]:
    """
    The ids of the entries the catalog finds for the query, best first. None, so keywords decide, when it fails or finds
    none of them: it looks for the query's own words, so finding nothing does not mean that no action fits.
    """
    by_action_id = {entry["action"]["action_id"]: entry["id"] for entry in entries}
    deadline = time.monotonic() + CATALOG_TIMEOUT

    def ask(words: str) -> "tuple[List[str], bool]":
        params = urllib.parse.urlencode({"query": words[:CATALOG_MAX_QUERY], "type": "action", "limit": CATALOG_LIMIT})
        left = max(0.1, deadline - time.monotonic())
        rows = viasocket._request("GET", f"{CATALOG_SEARCH}?{params}", timeout=left)["data"]
        return [by_action_id[row["action_id"]] for row in rows if row["action_id"] in by_action_id], len(rows) >= CATALOG_LIMIT

    try:
        ids, full = ask(query)
        # Other apps filled the answer: an app searched alone is asked for by name. Not at first, as its name can worsen the order.
        names = {entry["app"]["name"] for entry in entries}
        if not ids and full and len(names) == 1:
            ids, _ = ask(f"{min(names)} {query}")
        return ids or None
    except Exception as error:  # noqa: BLE001 - whatever went wrong, keywords answer
        logger.warning("viaSocket: the catalog search failed, so keywords decide: %s", error)
        return None


def _plain(value: Any) -> str:
    """A choice as text, the same for `true` and `"true"`, `1` and `1.0`."""
    if isinstance(value, bool):
        return str(value).lower()
    return str(int(value)) if isinstance(value, float) and value.is_integer() else str(value)


# A number as text, in the forms JavaScript and Python both read.
NUMBER = re.compile(r"\s*[+-]?([0-9]+\.?[0-9]*|\.[0-9]+)(e[+-]?[0-9]+)?\s*", re.I)


def _mistyped(field: JsonSchema, value: Any) -> Optional[str]:
    """Why a value cannot be the field's, or None. A number or boolean as text is let through: viaSocket reads it."""
    kind = field.get("type")
    if kind == "array":
        if not isinstance(value, list):
            return "must be a list"
        return "must be a list of plain values" if any(_mistyped(field.get("items") or {}, one) for one in value) else None
    if kind == "object":
        if not isinstance(value, dict):
            return "must be an object"
        each = field.get("additionalProperties")
        plain = not isinstance(each, dict) or not any(one is not None and _mistyped(each, one) for one in value.values())
        return None if plain else "must be an object of plain values"
    if isinstance(value, list) or (isinstance(value, dict) and not field.get("enum")):
        return "must be one plain value, not a list or an object"
    if kind == "number":
        number = NUMBER.fullmatch(value) if isinstance(value, str) else not isinstance(value, bool) and math.isfinite(value)
        return None if number else "must be a number"
    if kind == "boolean" and str(value).lower() not in ("true", "false"):
        return "must be true or false"
    return None


def _problems(schema: JsonSchema, value: Dict[str, Any], at: str = "") -> List[str]:
    """What is wrong with an input, against the action's schema: the model API checked only that it is an object."""
    properties = schema.get("properties") or {}
    found = [f'"{at}{name}" is required' for name in schema.get("required") or [] if value.get(name) in (None, "")]
    for name, given in value.items():
        field = properties.get(name)
        if field is None:
            found.append(f'"{at}{name}" is not a field')
            continue
        if given in (None, ""):
            continue
        mistyped = _mistyped(field, given)
        if mistyped:
            found.append(f'"{at}{name}" {mistyped}')
            continue
        allowed = field.get("enum") or (field.get("items") or {}).get("enum")
        if allowed:
            for one in given if isinstance(given, list) else [given]:
                if _plain(one) not in [_plain(choice) for choice in allowed]:
                    found.append(f'"{at}{name}" is one of {", ".join(_json(choice) for choice in allowed)}')
        if field.get("properties") and isinstance(given, dict):
            found.extend(_problems(field, given, f"{at}{name}."))
    return found


def _enabled(flows: List[dict], service_id: str, auth_ids: Optional[List[str]] = None) -> Optional[dict]:
    return next(
        (
            flow
            for flow in flows
            if flow["service_id"] == service_id and flow["status"] in ("active", "paused") and (auth_ids is None or flow["auth_id"] in auth_ids)
        ),
        None,
    )


def search_tools(
    viasocket: ViaSocket,
    user: str,
    apps: List[str],
    actions: Optional[Dict[str, List[str]]] = None,
    search_strategy: Union[Rank, str] = "catalog",
    approve: Optional[Approve] = None,
) -> List[AgentTool]:
    slugs = list(dict.fromkeys(apps or []))
    if not slugs:
        return []
    named = actions or {}

    def load_one(slug: str) -> Any:
        try:
            return _app_actions(viasocket, user, slug, named.get(slug))
        except ViaSocketError as error:
            return f"{slug}: {error}"
        except Exception:  # noqa: BLE001 - a malformed listing of one app must not end the search in the others
            return f"{slug}: could not be read"

    def load(only: List[str]) -> "tuple[List[dict], List[str]]":
        """The apps that could be read, and why the others could not. Kept by the client once read."""
        if len(only) == 1:
            read = [load_one(only[0])]
        else:
            with ThreadPoolExecutor(max_workers=min(8, len(only))) as pool:
                read = list(pool.map(load_one, only))
        return [one for one in read if isinstance(one, dict)], [one for one in read if isinstance(one, str)]

    def entries_of(app: dict) -> List[dict]:
        entries: List[dict] = []
        taken: set = set()
        for action in app["actions"]:
            # An action that waits answers only a placeholder here: offered when the product names it, never found by itself.
            if action.get("pauses") and not named.get(app["slug"]):
                continue
            key = action.get("key") or _event_path(action.get("name", ""))
            if key in taken:
                key = action["action_id"]
            taken.add(key)
            text = action.get("description") or action.get("name") or ""
            entries.append(
                {
                    "id": f"{app['slug']}/{key}",
                    "name": action.get("name") or "",
                    "description": f"{text[:MAX_DESCRIPTION]}…" if len(text) > MAX_DESCRIPTION else text,
                    "app": app,
                    "action": action,
                }
            )
        return entries

    def input_of(entry: dict) -> JsonSchema:
        def hint(field: str, keyed: bool = False) -> str:
            return _lookup_hint(entry["app"]["name"], f'{LIST_OPTIONS} (action "{entry["id"]}", field "{field}")', keyed)

        return action_input_schema(entry["action"].get("input_schema") or {}, hint)

    def find_action(name: Any) -> Any:
        """The action a model named, among the allowed ones only; a sentence when it is not one."""
        wanted = name if isinstance(name, str) else ""
        unknown = f'Unknown action "{wanted}". Find its id with {SEARCH}.'
        slug = next((one for one in slugs if wanted.lower().startswith(f"{one.lower()}/")), None)
        if not slug:
            return unknown
        read, unread = load([slug])
        if not read:
            return unread[0]
        return next((entry for entry in entries_of(read[0]) if entry["id"].lower() == wanted.lower()), unknown)

    flows: Dict[str, dict] = {}
    secrets = _Secrets()

    def list_flows() -> List[dict]:
        every = viasocket.list_flows(user)
        for one in every:
            secrets.flow(one)
        return every

    def enable(app: dict, auth_id: str) -> dict:
        # Enabling twice leaves two flows for one app, and frameworks run tools in threads: one at a time.
        with viasocket._enable_lock:
            flow = _enabled(list_flows(), app["service_id"], [auth_id] if app["requires_auth"] else None)
            if not flow:
                flow = {"id": viasocket.enable(user, app["slug"], auth_id)["script_id"], "auth_id": auth_id}
                secrets.flow(flow)
            flows[app["slug"]] = flow
            return flow

    def state_of(app: dict) -> "tuple[List[dict], List[dict], Optional[dict], Optional[dict]]":
        """Whether the user can act in the app now: connections, live ones, a flow on a live one, any flow."""
        every_connection = viasocket.list_connections(user)
        for one in every_connection:
            secrets.learn(one.get("id"), "<auth_id>")
        connections = [one for one in every_connection if one.get("service_id") == app["service_id"]]
        live = [one for one in connections if not one.get("isExpired")]
        every = list_flows()
        # A flow outlives its connection, so one on a live connection comes first.
        return connections, live, _enabled(every, app["service_id"], [one["id"] for one in live]), _enabled(every, app["service_id"])

    def flow_for(app: dict) -> Optional[dict]:
        if app["slug"] in flows:
            return flows[app["slug"]]
        if not app["requires_auth"]:
            return enable(app, "NoAuth")
        connections, live, flow, any_flow = state_of(app)
        found = flow or (None if connections else any_flow)
        if found:
            flows[app["slug"]] = found
            return found
        return enable(app, live[0]["id"]) if len(live) == 1 else None

    def not_connected(app: dict) -> str:
        return f'{app["name"]} is not connected for this user. Call {CONNECT} with app "{app["slug"]}", then try again.'

    def answering(what: str, run: Callable[[Dict[str, Any]], str]) -> Callable[[Dict[str, Any]], str]:
        """A refusal is the tool's answer, not the end of the agent's run."""

        def invoke(given: Dict[str, Any]) -> str:
            try:
                return run(given if isinstance(given, dict) else {})
            except ViaSocketError as error:
                return f"{what} failed: {secrets.hide(str(error))}"

        return invoke

    def by_own(query: str, candidates: List[Dict[str, str]]) -> Optional[List[Any]]:
        """The ids the product's own ranking answers; None, so keywords decide, when it fails or answers something else."""
        try:
            answer = search_strategy(query, candidates)
            return answer if answer is None else [answer] if isinstance(answer, str) else list(answer)
        except Exception as error:  # noqa: BLE001 - the product's own ranking failing must not end the search
            logger.warning("viaSocket: search_strategy failed, so keywords decide: %s", error)
            return None

    def ranked(query: str, entries: List[dict]) -> "tuple[List[dict], List[str], bool]":
        """The best matches, a note when they are in doubt, and whether keywords alone decided."""
        keyword = _by_keyword(query, entries)
        # So few are all shown: there is nothing to pick.
        if len(keyword) <= MATCHES:
            return keyword, [], False
        candidates = [{"id": entry["id"], "description": entry["description"]} for entry in keyword]
        ids: Optional[List[Any]] = None
        if callable(search_strategy):
            ids = by_own(query, candidates)
        elif search_strategy != "keywords":
            ids = _by_catalog(viasocket, query, entries)
        by_id = {entry["id"]: entry for entry in entries}
        picked = [one for one in ids or [] if isinstance(one, str) and one in by_id]
        # Keywords alone also decided when every id picked was made up.
        by_keyword = ids is None or (bool(ids) and not picked)
        order = list(dict.fromkeys(picked + [entry["id"] for entry in keyword]))
        note = []
        if by_keyword:
            note = ["Matched by keyword only: when none of these fits, look for a better id in other_actions. When none is there either, perhaps no action does this."]
        elif not ids:
            note = ["Probably no action does this: these matches are only the closest by keyword."]
        return [by_id[one] for one in order[:MATCHES]], note, by_keyword

    def search(given: Dict[str, Any]) -> str:
        exact = given["actions"][:MAX_EXACT] if isinstance(given.get("actions"), list) else []
        query = str(given.get("query") or "").strip()
        if not exact and not query:
            return 'Give a "query", or action ids in "actions".'
        matches: List[dict] = []
        notes: List[str] = []
        entries: List[dict] = []
        every_app = False
        if exact:
            for found in map(find_action, exact):
                if isinstance(found, str):
                    notes.append(found)
                else:
                    matches.append(found)
        else:
            read, notes = load([given["app"]] if given.get("app") in slugs else slugs)
            entries = [entry for app in read for entry in entries_of(app)]
            matches, note, every_app = ranked(query, entries)
            notes = notes + note
        size = 0
        shown = []
        for index, entry in enumerate(matches):
            schema = input_of(entry)
            length = len(_json(schema))
            one = {"action": entry["id"], "description": entry["action"].get("description") or entry["name"]}
            if index == 0 or size + length <= MAX_SEARCH_RESULT:
                size += length
                one["input"] = schema
            else:
                one["input_left_out"] = f'Too long to show here: call {SEARCH} with actions ["{entry["id"]}"].'
            shown.append(one)
        found_ids = {entry["id"] for entry in matches}
        found_apps = list(dict.fromkeys(entry["app"]["slug"] for entry in matches))

        def ids_of(slug: str) -> List[str]:
            return [entry["id"] for entry in entries if entry["app"]["slug"] == slug and entry["id"] not in found_ids]

        others = [one for slug in found_apps for one in ids_of(slug)]
        # The right app can be missed altogether, so no allowed app goes unmentioned: listed when keywords decided, else named.
        left = []
        for slug in dict.fromkeys(entry["app"]["slug"] for entry in entries):
            if slug in found_apps:
                continue
            more = ids_of(slug)
            if every_app and len(_json(others + more)) <= MAX_OTHERS:
                others.extend(more)
            else:
                left.append(slug)
        if left:
            notes = notes + [f'Not listed here: the actions of {", ".join(left)}. When the task is for one of these, search again with its "app".']
        return _json({"matches": shown, **({"other_actions": others} if others else {}), **({"notes": notes} if notes else {})})

    def connect(given: Dict[str, Any]) -> str:
        slug = str(given.get("app") or "")
        if slug not in slugs:
            return f'Unknown app "{slug}": use one of {", ".join(slugs)}.'
        read, unread = load([slug])
        if not read:
            return unread[0]
        app = read[0]
        connected = f"{app['name']} is connected. Its actions can be run."
        if not app["requires_auth"]:
            flow_for(app)
            return connected

        def link(why: str, auth_id: Optional[str] = None) -> str:
            made = viasocket.connect_link(user, slug, auth_id=auth_id)
            message = f"{why} Ask the user to open this link; it works once."
            return _json({"connected": False, "message": message, "url": made.get("url"), "expires_at": made.get("expires_at")})

        flows.pop(slug, None)
        connections, live, flow, _ = state_of(app)
        if flow:
            return connected
        if not live:
            if connections:
                return link(f"The user's {app['name']} connection has expired.", connections[0]["id"])
            return link(f"{app['name']} is not connected for this user.")
        # Two accounts can carry one label; numbered, each can be named.
        plain = [one.get("connection_label") or app["name"] for one in live]
        labels = [f"{label} ({index + 1})" if plain.count(label) > 1 else label for index, label in enumerate(plain)]
        account = str(given.get("account") or "")
        chosen = live[0] if len(live) == 1 else live[labels.index(account)] if account in labels else None
        if not chosen:
            message = f'Ask the user which {app["name"]} account to use, then call this again with "account".'
            return _json({"connected": False, "message": message, "accounts": labels})
        enable(app, chosen["id"])
        return connected

    def list_options(given: Dict[str, Any]) -> str:
        found = find_action(given.get("action"))
        if isinstance(found, str):
            return found
        flow = flow_for(found["app"])
        if not flow:
            return not_connected(found["app"])
        return secrets.hide(_lookup_values(viasocket, user, found["app"]["slug"], found["action"], flow["auth_id"], given))

    def run(given: Dict[str, Any]) -> str:
        found = find_action(given.get("action"))
        if isinstance(found, str):
            return found
        fields = {} if given.get("input") is None else given["input"]
        # Some models send an open object as JSON text.
        if isinstance(fields, str):
            try:
                fields = json.loads(fields)
            except ValueError:
                pass
        if not isinstance(fields, dict):
            return '"input" is an object: the fields of the action, by name.'
        schema = input_of(found)
        wrong = _problems(schema, fields)
        if wrong:
            return f"Not run: {'; '.join(wrong)}. The input's schema: {_json(schema)}"
        flow = flow_for(found["app"])
        if not flow:
            return not_connected(found["app"])
        refusal = _refusal(approve, found["id"], fields)
        if refusal:
            return refusal
        return _run_text(viasocket, "Running the action", flow["id"], found["action"]["action_version_id"], fields, secrets)

    action_field = {"type": "string", "description": f'The action\'s id from {SEARCH}, such as "slack/Send_Message".'}
    return [
        AgentTool(
            name=SEARCH,
            description=(
                f"Finds actions in the user's apps ({', '.join(slugs)}) by what they do. Answers the best matches, each with its id "
                f"and the JSON Schema of its input, and the ids of the other actions of those apps. Call it before {RUN}; when a "
                'better id is among the others, call it again with that id in "actions" to read its schema.'
            ),
            parameters={
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": 'One task in a few words, without its details: what to do, and the app when known: "send a direct message on Slack". No personal data.'},
                    "app": {"enum": slugs, "description": "Only this app."},
                    "actions": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": f"Exact action ids to read the schemas of, instead of a query. At most {MAX_EXACT}.",
                    },
                },
            },
            invoke=answering("Searching actions", search),
        ),
        AgentTool(
            name=CONNECT,
            description=(
                "Tells whether the user has connected an app, and gives the link to connect it when they have not. Show the user the "
                "link; once they say it is done, carry on. Call it when a tool says an app is not connected."
            ),
            parameters={
                "type": "object",
                "properties": {
                    "app": {"enum": slugs, "description": "The app."},
                    "account": {"type": "string", "description": "With several accounts connected: the label of the one the user chose."},
                },
                "required": ["app"],
            },
            invoke=answering("Connecting", connect),
        ),
        AgentTool(
            name=LIST_OPTIONS,
            description=(
                "Lists the values a field of an action accepts (a channel, a sheet, a list), or the fields inside it, read from the "
                "user's own account. Call it before filling a field whose description names this tool; send the value, show the label."
            ),
            parameters={"type": "object", "properties": {"action": action_field, **LOOKUP_PROPERTIES}, "required": ["action", "field"]},
            invoke=answering("Listing values", list_options),
        ),
        AgentTool(
            name=RUN,
            description=f"Runs one action in the user's own account and answers its result. Read the action's input schema with {SEARCH} first.",
            parameters={
                "type": "object",
                "properties": {"action": action_field, "input": {"type": "object", "description": "The action's input, following its schema."}},
                "required": ["action", "input"],
            },
            invoke=answering("Running the action", run),
        ),
    ]
