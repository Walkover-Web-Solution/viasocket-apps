"""
The actions of apps a user connected, as tools an AI agent can call — framework-neutral: a name, a
description, a JSON Schema for the input and an `invoke`. The same tools, built the same way, as
`agentTools` in the `viasocket-apps` npm package; `viasocket.langchain`, `viasocket.crewai` and
`viasocket.llamaindex` wrap them.
"""

from __future__ import annotations

import inspect
import json
import re
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional

from ._client import ViaSocket, ViaSocketError

MAX_RESULT = 20_000

JsonSchema = Dict[str, Any]


@dataclass
class AgentTool:
    """`name` is unique and inside the 64 characters model APIs allow (`slack_send-message`)."""

    name: str
    description: str
    parameters: JsonSchema
    # Runs the action and answers what the model reads: the result as JSON, or the error as a sentence
    # it can act on. Never raises for those, so one bad call does not end the agent's run.
    invoke: Callable[[Dict[str, Any]], str]


def _event_path(name: str) -> str:
    """`Send Message` -> `send-message`, as the app's page names an event."""
    return re.sub(r"^-+|-+$", "", re.sub(r"[^a-z0-9]+", "-", (name or "").lower()))


def _tool_name(slug: str, action: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_-]", "_", f"{slug}_{_event_path(action)}")[:64]


def _static_values(block: dict) -> Optional[list]:
    """The fixed values of a dropdown, or None for a picker whose values come from the user's account."""
    if block.get("enableSearchApi") or block.get("willDynamicFetchOptions"):
        return None
    values = [option.get("value") for option in block.get("options") or [] if isinstance(option, dict)]
    values = [value for value in values if value is not None and value != ""]
    return values or None


def _describe(block: dict, picker: Optional[str]) -> str:
    parts = [block.get("label"), block.get("help") or block.get("customHelp")]
    if picker:
        parts.append(picker)
    if block.get("dateFormat"):
        parts.append(f"Format: {block['dateFormat']}.")
    # A choice field's placeholder is UI copy ("Select Channel"); only a typed value's is an example.
    if block.get("placeholder") and block.get("type") not in ("dropdown", "multiselect", "boolean"):
        parts.append(f"Example: {block['placeholder']}")
    # The condition is JavaScript over the other fields, which a model reads well once the prefix is gone.
    if block.get("visibilityCondition"):
        parts.append("Only when: " + re.sub(r"context\??\.inputData\??\.?", "", block["visibilityCondition"]))
    return " — ".join(part for part in parts if part)


# Says where a field's values come from, by its full key; the second argument is True for a group whose own
# keys come from the account (Google Sheets' "Column Values"), whose options are fields, not choices.
PickerHint = Callable[..., str]


def _field_schema(block: dict, key: str, steps: dict, blocks: dict, hint: PickerHint) -> Optional[JsonSchema]:
    kind = block.get("type")
    picker = lambda: hint(block.get("key") or key)  # noqa: E731
    if kind in ("string", "markdown", "html", "aifield", "date"):
        return {"type": "string", "description": _describe(block, None)}
    if kind == "number":
        return {"type": "number", "description": _describe(block, None)}
    if kind == "boolean":
        return {"type": "boolean", "description": _describe(block, None)}
    if kind == "dropdown":
        values = _static_values(block)
        if values:
            return {"enum": values, "description": _describe(block, None)}
        return {"type": "string", "description": _describe(block, picker())}
    if kind == "multiselect":
        values = _static_values(block)
        return {
            "type": "array",
            "items": {"enum": values} if values else {"type": "string"},
            "description": _describe(block, None if values else picker()),
        }
    if kind == "dictionary":
        return {"type": "object", "additionalProperties": {"type": "string"}, "description": _describe(block, None)}
    if kind == "input groups":
        if not steps.get(key):
            return {"type": "object", "additionalProperties": True, "description": _describe(block, hint(block.get("key") or key, True))}
        return {**_object_schema(key, steps, blocks, hint), "description": _describe(block, None)}
    return None


def _object_schema(parent: str, steps: dict, blocks: dict, hint: PickerHint) -> JsonSchema:
    properties: Dict[str, JsonSchema] = {}
    required: List[str] = []
    for key in steps.get(parent) or []:
        block = blocks.get(key)
        if not isinstance(block, dict):
            continue
        schema = _field_schema(block, key, steps, blocks, hint)
        if schema is None:
            continue
        # The field takes several values of its type.
        if block.get("list") and schema.get("type") != "array":
            description = schema.pop("description", "")
            schema = {"type": "array", "items": schema, "description": description}
        # `destination.channel_id` is `channel_id` inside `destination`, as inputData nests it.
        name = key[key.rfind(".") + 1 :]
        properties[name] = schema
        # A field shown only under a condition cannot be required of every call.
        if block.get("required") and not block.get("visibilityCondition"):
            required.append(name)
    return {"type": "object", "properties": properties, **({"required": required} if required else {})}


def action_input_schema(input_schema: dict, hint: Optional[PickerHint] = None) -> JsonSchema:
    """An action's `input_schema` — the form viaSocket renders — as the JSON Schema a model fills."""
    hint = hint or (lambda _field, keyed=False: "Its keys come from the user's account." if keyed else "An id from the user's account, not a display name.")
    return _object_schema("root", (input_schema or {}).get("steps") or {}, (input_schema or {}).get("blocks") or {}, hint)


def _lookup_hint(app_name: str, lookup: str, keyed: bool = False) -> str:
    """What a field's description says of the tool that lists its values."""
    if keyed:
        return f"Its keys come from the user's {app_name} account, never a guess: get them with {lookup}, and name each value by a field's \"key\", verbatim."
    return f"An id from the user's {app_name} account, never a display name or a guess: get it with {lookup}."


class _Secrets:
    """The credentials seen so far, taken out of what the model reads: a message of the server or an app may repeat one."""

    def __init__(self) -> None:
        self._known: Dict[str, str] = {}

    def learn(self, id: Any, shown: str) -> None:
        # Too short to be a credential, it would only garble the text.
        if isinstance(id, str) and len(id) >= 6 and id != "NoAuth":
            self._known[id] = shown

    def flow(self, flow: Dict[str, Any]) -> None:
        self.learn(flow.get("id"), "<script_id>")
        self.learn(flow.get("auth_id"), "<auth_id>")

    def hide(self, text: str) -> str:
        # A copy: frameworks run tools in threads.
        for id, shown in list(self._known.items()):
            text = text.replace(id, shown)
        return text


def _run_text(viasocket: ViaSocket, what: str, script_id: str, version: str, input: Dict[str, Any], secrets: _Secrets) -> str:
    """Runs an action and answers what the model reads. With no answer to the request the action may have run all the same."""
    try:
        result = viasocket.run_action(script_id, version, input)
    except ViaSocketError as error:
        unanswered = " No answer came back, so it may have run: check before running it again." if error.status in (None, 502, 504) else ""
        return f"{what} failed: {secrets.hide(str(error))}{unanswered}"
    return _clip(secrets.hide(result if isinstance(result, str) else _json(result)))


def _json(value: Any) -> str:
    """JSON as the npm package writes it: no spaces, and text in any language as itself, not as escapes the model pays for."""
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _clip(text: str) -> str:
    return f"{text[:MAX_RESULT]}… (truncated)" if len(text) > MAX_RESULT else text


def _app_actions(viasocket: ViaSocket, user: str, slug: str, wanted: Optional[List[str]] = None) -> dict:
    """
    The app's actions with everything a tool needs: the key and version id from viaSocket's own
    listing, the name, description and `input_schema` from the public catalog, joined by `action_id` and
    narrowed to the `wanted` ones: `{ slug, service_id, name, requires_auth, actions }`.
    """
    listing = viasocket.list_actions(user, slug)
    service_id = listing["service_id"]
    app = viasocket.versions(service_id) if service_id else None
    if not app:
        raise ViaSocketError(f'agent_tools: "{slug}" has nothing published')
    listed = {entry.get("action_id"): entry for entry in listing["actions"] if entry.get("type") != "trigger"}
    merged = []
    for action in app["actions"]:
        entry = listed.get(action.get("action_id")) or {}
        merged.append({**action, "key": entry.get("key"), "pauses": entry.get("pauses"), "action_version_id": entry.get("action_version_id") or action.get("action_version_id")})
    service = app["service"]
    if wanted is not None:
        chosen = []
        for event in wanted:
            match = next((action for action in merged if _matches(action, event)), None)
            if not match:
                raise ViaSocketError(f'agent_tools: {service["name"]} has no published action "{event}"')
            chosen.append(match)
        merged = chosen
    auth_type = str(service.get("auth_type") or "").lower()
    # Some of viaSocket's built-ins (Decision Maker) are listed as needing auth but name no kind: they take NoAuth.
    built_in = any("built-in plug" in str(category).lower() for category in service.get("category") or [])
    requires_auth = service.get("requires_auth") is not False and auth_type != "noauth" and not (built_in and not auth_type)
    return {"slug": slug, "service_id": service_id, "name": service["name"], "requires_auth": requires_auth, "actions": merged}


def _matches(action: dict, event: str) -> bool:
    """An action is named by its key (`Send_Message`, any case), its `action_id`, or its path (`send-message`)."""
    return (
        (action.get("key") or "").lower() == event.lower()
        or action.get("action_id") == event
        or _event_path(action.get("name", "")) == event
    )


# Asked before every action runs, with its id (`slack/Send_Message`) and input: True runs it; False, or a
# sentence for the model, does not.
Approve = Callable[[str, Dict[str, Any]], Any]


def _refusal(approve: Optional[Approve], action: str, input: Dict[str, Any]) -> Optional[str]:
    """Why an action may not run, by the product's own `approve`; None when it may."""
    if approve is None:
        return None
    answer = approve(action, input)
    if answer is True:
        return None
    return f"Not run: {answer}" if isinstance(answer, str) and answer else f"Not run: {action} was not approved."


LOOKUP_PROPERTIES: Dict[str, JsonSchema] = {
    "field": {"type": "string", "description": 'The field, exactly as its description names it, such as "destination.channel_id".'},
    "chosen": {
        "type": "object",
        "description": (
            "What is already chosen for that tool, in the same shape as its input. A field that depends on "
            "another (a sheet inside a spreadsheet) lists nothing until that one is here."
        ),
    },
    "search": {"type": "string", "description": "Words to narrow a long list, such as part of a channel name."},
    "paginate": {
        "description": (
            'The "paginate" value the previous answer gave, to get its next page; same search and chosen.'
        )
    },
}


def _lookup_values(viasocket: ViaSocket, user: str, slug: str, action: dict, auth_id: str, input: Dict[str, Any]) -> str:
    """A lookup tool's answer: a field's values, or a keyed group's fields, from the account behind `auth_id`."""
    chosen = input.get("chosen") if isinstance(input.get("chosen"), dict) else {}
    search = str(input["search"]) if input.get("search") else None
    field = str(input.get("field") or "")
    if not field:
        return '"field" is required: the field, exactly as its description names it.'
    if action.get("key"):
        result = viasocket.field_options(user, slug, action["key"], field, auth_id, existing_fields=chosen, search=search, paginate=input.get("paginate"))
        more, next_page, note = result["has_more"], result["paginate"], result["message"]
    else:
        # An action viaSocket's listing does not name: the older route, which searches through a field.
        existing = {**chosen, "_searchText": search} if search else chosen
        result = viasocket.list_options(user, action["action_version_id"], field, auth_id, existing)
        more, next_page, note = bool(result["offset"]), None, None
    if not result["options"]:
        return f"No values. {note}" if note else 'No values. If this field depends on another, put that one in "chosen" first, or try other search words.'
    values = [{name: o.get(name) for name in (("key", "label", "type", "required") if "key" in o else ("label", "value"))} for o in result["options"]]
    answer: Dict[str, Any] = {"options": values, "more": more}
    if more and next_page is not None:
        answer["paginate"] = next_page
    return _clip(_json(answer))


def agent_tools(
    viasocket: ViaSocket,
    user: str,
    apps: List[str],
    actions: Optional[Dict[str, List[str]]] = None,
    mode: Optional[str] = None,
    search_strategy: Any = "jev",
    approve: Optional[Approve] = None,
) -> List[AgentTool]:
    """
    The tools an agent acts with in the apps of one end user (`user`, the unique identifier their
    connections were made under). The user's connection is looked up when a tool first runs.

    `mode`: `search` is four tools whatever the number of apps (search the actions, connect an app, list a
    field's values, run an action); `direct` is one tool per action. Default: `direct` when `actions` is
    given, `search` otherwise. An app left out of `actions` has every published action.

    `search_strategy` is how search picks the actions matching a query. `jev` (default): Jev, a decision model, picks
    through viaSocket's built-in Decision Maker action; it reads the query and uses viaSocket credits, and when it does
    not answer, keywords decide. `keywords`: by the words in common, on your own server, with no model, credits or wait;
    the best action is first less often, and the model finds it among the other ids of the answer. A function
    `(query, candidates)` is your own ranking, answering action ids, best first.

    `approve(action, input)` is asked before every action runs, in both modes: `True` runs it; `False`, or a
    sentence for the model, does not. `action` is `slack/Send_Message`.
    """
    mode = ("search" if actions is None else "direct") if mode is None else mode
    search_strategy = "jev" if search_strategy is None else search_strategy
    if mode not in ("search", "direct"):
        raise ViaSocketError('agent_tools: mode is "search" or "direct"')
    if not callable(search_strategy) and search_strategy not in ("jev", "keywords"):
        raise ViaSocketError('agent_tools: search_strategy is "jev", "keywords" or a function')
    # Nothing here awaits: an async `approve` would never say yes.
    for name, given in (("approve", approve), ("search_strategy", search_strategy)):
        if inspect.iscoroutinefunction(given):
            raise ViaSocketError(f"agent_tools: {name} is a plain function, not an async one")
    if mode == "search":
        from ._search_tools import search_tools

        return search_tools(viasocket, user, apps, actions, search_strategy, approve)

    taken: set = set()

    def unique_name(slug: str, action: str) -> str:
        base = _tool_name(slug, action)
        name, n = base, 2
        while name in taken:
            name, n = f"{base[:60]}_{n}", n + 1
        taken.add(name)
        return name

    tools: List[AgentTool] = []
    for slug in apps or []:
        app = _app_actions(viasocket, user, slug, (actions or {}).get(slug))
        tools.extend(_app_tools(viasocket, user, slug, app["service_id"], app["name"], app["actions"], unique_name, taken, approve))
    return tools


def _app_tools(viasocket, user, slug, service_id, app_name, chosen, unique_name, taken, approve) -> List[AgentTool]:
    not_connected = f"{app_name} is not connected for this user. Ask them to connect it, then try again."
    # The user's enabled flow for this app: its id runs actions, its auth_id reads their account.
    # Only a found one is kept, so an app the user connects mid-conversation works on the next call.
    found: Dict[str, Any] = {}
    secrets = _Secrets()

    def find_flow() -> Optional[dict]:
        if "flow" not in found:
            flow = next(
                (f for f in viasocket.list_flows(user) if f["service_id"] == service_id and f["status"] in ("active", "paused")),
                None,
            )
            if flow is None:
                return None
            found["flow"] = flow
            secrets.flow(flow)
        return found["flow"]

    options_tool = unique_name(slug, "list options")
    with_pickers: Dict[str, dict] = {}
    tools: List[AgentTool] = []

    for action in chosen:
        name = unique_name(slug, action.get("name", ""))

        def hint(field: str, keyed: bool = False, name: str = name, action: dict = action) -> str:
            with_pickers[name] = action
            return _lookup_hint(app_name, f'{options_tool} (tool "{name}", field "{field}")', keyed)

        def invoke(input: Dict[str, Any], action: dict = action) -> str:
            input = {} if input is None else input
            try:
                flow = find_flow()
                if not flow:
                    return not_connected
                refusal = _refusal(approve, f"{slug}/{action.get('key') or _event_path(action.get('name', ''))}", input)
                if refusal:
                    return refusal
                return _run_text(viasocket, f"{app_name} {action.get('name')}", flow["id"], action["action_version_id"], input, secrets)
            except ViaSocketError as error:
                return f"{app_name} {action.get('name')} failed: {secrets.hide(str(error))}"

        tools.append(
            AgentTool(
                name=name,
                description=f"{app_name}: {action.get('description') or action.get('name')}",
                parameters=action_input_schema(action.get("input_schema") or {}, hint),
                invoke=invoke,
            )
        )

    if not with_pickers:
        taken.discard(options_tool)
        return tools

    def list_options(input: Dict[str, Any]) -> str:
        input = input if isinstance(input, dict) else {}
        named = str(input.get("tool") or "")
        action = with_pickers.get(named)
        if not action:
            return f'Unknown tool "{named}": use one of {", ".join(with_pickers)}.'
        try:
            flow = find_flow()
            if not flow:
                return not_connected
            return secrets.hide(_lookup_values(viasocket, user, slug, action, flow["auth_id"], input))
        except ViaSocketError as error:
            return f"{app_name}: listing values failed: {secrets.hide(str(error))}"

    tools.append(
        AgentTool(
            name=options_tool,
            description=(
                f"{app_name}: lists the values a field of another {app_name} tool accepts (a channel, a sheet, a list), "
                f"read from the user's own {app_name} account. Call it before filling a field whose description names "
                'this tool; send the value, show the label. A long list searches by "search" and pages by "paginate".'
            ),
            parameters={
                "type": "object",
                "properties": {
                    "tool": {"enum": list(with_pickers), "description": "The tool whose field needs values."},
                    **LOOKUP_PROPERTIES,
                },
                "required": ["tool", "field"],
            },
            invoke=list_options,
        )
    )
    return tools
