"""The four tools of `search` mode, against a fake transport: what the model is answered, and what was sent."""

import asyncio
import json
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from http.client import BadStatusLine, IncompleteRead, RemoteDisconnected
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from viasocket import ViaSocket, ViaSocketError, agent_tools

NAMES = ["viasocket_search_actions", "viasocket_connect_app", "viasocket_list_options", "viasocket_run_action"]


def text(label, required=True):
    return {"type": "string", "label": label, "required": required}


def form(**blocks):
    return {"steps": {"root": list(blocks)}, "blocks": {key: {"key": key, **block} for key, block in blocks.items()}}


ACTIONS = [
    ("Send_Message", "Send Message", "Sends a message to a channel.", None, form(channel={"type": "dropdown", "label": "Channel", "required": True}, text=text("Message"), bot={"type": "dropdown", "label": "As bot", "options": [{"value": True}, {"value": False}]})),
    ("Send_Direct_Message", "Send Direct Message", "Sends a direct message to a user.", None, form(user=text("User"), text=text("Message"))),
    ("Create_Channel", "Create Channel", "Creates a channel.", None, form(name=text("Name"))),
    ("Add_Row", "Add Row", "Adds a row.", None, form(values={"type": "input groups", "label": "Column Values"})),
    ("Huge", "Huge Report", "Builds a huge report.", None, form(**{f"f{i}": text("x" * 60, False) for i in range(300)})),
    ("Ask_Approval", "Ask Approval", "Sends a message and waits.", "intervention", form(text=text("Message"))),
]


def flow(auth_id="authSECRET", id="scriSECRET"):
    return {"id": id, "status": "active", "service_id": "rowslack", "auth_id": auth_id}


def connection(id="authSECRET", **more):
    return {"id": id, "service_id": "rowslack", "connection_label": "Work", "isExpired": False, **more}


def setup(flows=(), connections=(), jev=None, enable_status=200, options=None, hook=None):
    calls = []
    state = {"flows": list(flows), "connections": list(connections)}

    def transport(method, url, headers, body, timeout):
        body = json.loads(body) if body else None
        calls.append({"url": url, "body": body, "token": headers.get("authorization")})
        ok = lambda data: (200, json.dumps({"success": True, "data": data}))  # noqa: E731
        special = hook(url, body) if hook else None
        if special:
            return special
        if url.endswith("/embed/services/decisionmaker/actions"):
            return ok({"service_id": "rowdecide", "actions": []})
        if url.endswith("/embed/services/decisionmaker/enable/NoAuth"):
            return ok({"script_id": "scriDECIDE"})
        if url.endswith("/func/scriDECIDE"):
            picks = jev(body["inputData"], len(to(calls, "/func/scriDECIDE"))) if callable(jev) else [jev] if jev else 402
            if isinstance(picks, int):
                return picks, json.dumps({"success": False, "message": "Plan credits are exhausted"})
            count = int(body["inputData"]["question_count"])
            return ok({"answers": {f"q{i + 1}": {"answer": picks[i] if i < len(picks) else "none", "confidence": i / 10} for i in range(count)}})
        if url.endswith("/options"):
            return ok({"options": options or [{"label": "#general", "value": "C1"}], "has_more": False})
        if url.endswith("/embed/connect-link"):
            return ok({"url": "https://connect.example/once", "expires_at": "2026-12-24T12:00:00Z"})
        if url.endswith("/embed/authentications"):
            return ok(state["connections"])
        if "/integrations" in url:
            return ok({"flows": state["flows"]})
        if "/enable/" in url:
            if enable_status != 200:
                return enable_status, ""
            time.sleep(0.01)
            state["flows"].append(flow(url.rsplit("/", 1)[1], "scriNEW"))
            return ok({"script_id": "scriNEW"})
        if url.endswith("/embed/services/slack/actions"):
            return ok({"service_id": "rowslack", "actions": [{"key": key, "name": name, "type": "action", "action_id": f"id-{key}", "action_version_id": f"row{key}", "pauses": pauses} for key, name, _, pauses, _ in ACTIONS]})
        if url.endswith("/plugins/rowslack/actions"):
            return 200, json.dumps({"service": {"name": "Slack", "auth_type": "OAuth2"}, "actions": [{"name": name, "description": about, "action_id": f"id-{key}", "action_version_id": f"row{key}", "input_schema": schema} for key, name, about, _, schema in ACTIONS], "triggers": []})
        if "/func/" in url:
            return ok({"sent": True})
        return 404, json.dumps({"success": False, "message": "No such app"})

    return ViaSocket("o", "p", "s", transport=transport), calls, state


def to(calls, part):
    return [call for call in calls if part in call["url"]]


def tools(viasocket, apps=("slack",), **options):
    return {t.name.replace("viasocket_", ""): t.invoke for t in agent_tools(viasocket, "user_123", list(apps), **options)}


def ids(answer):
    return [match["action"] for match in json.loads(answer)["matches"]]


CONNECTED = {"flows": [flow()], "connections": [connection()]}


def test_four_tools_by_default_made_without_a_request():
    viasocket, calls, _ = setup()
    assert [t.name for t in agent_tools(viasocket, "u", ["slack"])] == NAMES
    assert calls == []
    assert [t.name for t in agent_tools(viasocket, "u", ["slack"], {"slack": ["Create_Channel"]})] == ["slack_create-channel"]
    assert len(agent_tools(viasocket, "u", ["slack"], {"slack": ["Create_Channel"]}, mode="search")) == 4
    with pytest.raises(ViaSocketError, match="mode is"):
        agent_tools(viasocket, "u", ["slack"], mode="both")


def test_search_asks_jev_through_decision_maker_enabled_once():
    viasocket, calls, _ = setup(jev="slack/Huge")
    search = tools(viasocket)["search_actions"]
    with ThreadPoolExecutor(2) as pool:
        for answer in pool.map(search, [{"query": "dm someone"}] * 2):
            assert ids(answer)[:2] == ["slack/Huge", "slack/Send_Direct_Message"]
    (enable,) = to(calls, "/decisionmaker/enable/")
    assert enable["token"] == viasocket.token_for("viasocket-tools-search-user_123")
    sent = to(calls, "/func/scriDECIDE")[0]["body"]
    assert (sent["action"], sent["version"], sent["inputData"]["user_message"]) == ("Decision_Maker", "v6", "dm someone")
    assert sent["inputData"]["questions"]["q1_criteria"]["slack/Send_Message"] == "Sends a message to a channel."


def test_keywords_answer_when_jev_fails_or_makes_an_action_up():
    viasocket, calls, _ = setup()
    search = tools(viasocket)["search_actions"]
    assert ids(search({"query": "dm someone"}))[0] == "slack/Send_Direct_Message"
    search({"query": "create"})
    assert len(to(calls, "/func/scriDECIDE")) == 1
    viasocket, _, _ = setup(jev="slack/Made_Up")
    assert ids(tools(viasocket)["search_actions"]({"query": "dm someone"}))[0] == "slack/Send_Direct_Message"


def test_two_tasks_nothing_fitting_and_groups(monkeypatch):
    viasocket, _, _ = setup(jev=lambda given, call: ["slack/Create_Channel", "slack/Huge"])
    assert ids(tools(viasocket)["search_actions"]({"query": "both"}))[:2] == ["slack/Create_Channel", "slack/Huge"]
    viasocket, _, _ = setup(jev=lambda given, call: ["none", "none"])
    assert "Probably no action" in json.loads(tools(viasocket)["search_actions"]({"query": "book a flight"}))["notes"][0]
    monkeypatch.setattr("viasocket._search_tools.MAX_CHOICES", 2)
    viasocket, calls, _ = setup(jev=lambda given, call: [next(iter(given["questions"][f"q{n}_criteria"])) for n in (1, 2, 3)])
    found = ids(tools(viasocket)["search_actions"]({"query": "message"}))
    questions = to(calls, "/func/scriDECIDE")[0]["body"]["inputData"]["questions"]
    assert found == [next(iter(questions[f"q{n}_criteria"])) for n in (3, 2, 1)]


def test_one_failure_costs_one_search_and_three_pause_jev(caplog):
    viasocket, _, _ = setup(jev=lambda given, call: 500 if call == 1 else ["slack/Huge"])
    assert ids(tools(viasocket)["search_actions"]({"query": "dm someone"}))[0] == "slack/Huge"
    viasocket, calls, _ = setup(jev=lambda given, call: 500)
    search = tools(viasocket)["search_actions"]
    for _ in range(5):
        assert ids(search({"query": "dm someone"}))[0] == "slack/Send_Direct_Message"
    assert len(to(calls, "/func/scriDECIDE")) == 6
    assert len([one for one in caplog.records if "keywords only" in one.message]) == 1


def test_failures_together_are_one(caplog):
    viasocket, _, _ = setup(jev=lambda given, call: time.sleep(0.05) or (500 if call <= 10 else ["slack/Huge"]))
    search = tools(viasocket)["search_actions"]
    with ThreadPoolExecutor(5) as pool:
        list(pool.map(search, [{"query": "dm someone"}] * 5))
    assert ids(search({"query": "dm someone"}))[0] == "slack/Huge"
    assert not caplog.records


def test_over_the_rate_limit_is_not_asked_again_at_once():
    viasocket, calls, _ = setup(jev=lambda given, call: 429)
    assert ids(tools(viasocket)["search_actions"]({"query": "dm someone"}))[0] == "slack/Send_Direct_Message"
    assert len(to(calls, "/func/scriDECIDE")) == 1


def test_approve_in_both_modes():
    approve = lambda action, given: {"ok": True, "why": "ask the owner first"}.get(given["name"], False)  # noqa: E731
    viasocket, calls, _ = setup(**CONNECTED)
    run = tools(viasocket, approve=approve)["run_action"]
    (direct,) = agent_tools(viasocket, "u", ["slack"], {"slack": ["Create_Channel"]}, approve=approve)
    for call in (lambda name: run({"action": "slack/Create_Channel", "input": {"name": name}}), lambda name: direct.invoke({"name": name})):
        assert call("no") == "Not run: slack/Create_Channel was not approved."
        assert call("why") == "Not run: ask the owner first"
        assert call("ok") == '{"sent":true}'
    assert len(to(calls, "/func/")) == 2


def test_search_strategy():
    viasocket, calls, _ = setup(jev="slack/Huge")
    plain = tools(viasocket, search_strategy="keywords")["search_actions"]({"query": "dm someone"})
    assert ids(plain)[0] == "slack/Send_Direct_Message"
    assert "by keyword only" in json.loads(plain)["notes"][0]
    with pytest.raises(ViaSocketError, match="search_strategy is"):
        tools(viasocket, search_strategy="magic")
    assert ids(tools(viasocket, search_strategy=lambda query, all: ["slack/Create_Channel"])["search_actions"]({"query": "send"}))[0] == "slack/Create_Channel"
    assert not to(calls, "decisionmaker") and not to(calls, "DECIDE")


def test_search_leaves_long_schemas_and_waiting_actions_out_and_notes_a_bad_app():
    viasocket, _, _ = setup(jev="slack/Send_Message")
    search = tools(viasocket, apps=["slack", "nope"])["search_actions"]
    answer = json.loads(search({"query": "huge report"}))
    assert "slack/Huge" in answer["matches"][1]["input_left_out"]
    assert "slack/Ask_Approval" not in answer["other_actions"] + ids(json.dumps(answer))
    assert answer["notes"][0].startswith("nope:")
    assert "f299" in json.loads(search({"actions": ["slack/huge"]}))["matches"][0]["input"]["properties"]


def test_run_checks_the_input_and_the_allowed_actions():
    viasocket, calls, _ = setup(**CONNECTED)
    run = tools(viasocket)["run_action"]
    wrong = run({"action": "slack/Send_Message", "input": {"channel": "C1", "bot": "ghost", "txt": "hi"}})
    assert '"text" is required; "bot" is one of true, false; "txt" is not a field' in wrong
    only = tools(viasocket, actions={"slack": ["Create_Channel"]}, mode="search")
    assert "Unknown action" in only["run_action"]({"action": "slack/Send_Message", "input": {}})
    assert not to(calls, "/func/")
    assert run({"action": "slack/Send_Message", "input": '{"channel": "C1", "text": "hi", "bot": "true"}'}) == '{"sent":true}'
    assert to(calls, "/func/")[0]["body"]["inputData"] == {"channel": "C1", "text": "hi", "bot": "true"}


def test_a_keyed_group_lists_its_fields():
    viasocket, _, _ = setup(**CONNECTED, options=[{"key": "Name", "label": "Name", "type": "string", "required": False}])
    invoke = tools(viasocket)
    values = json.loads(invoke["search_actions"]({"actions": ["slack/Add_Row"]}))["matches"][0]["input"]["properties"]["values"]
    assert values["additionalProperties"] is True and 'field "values"' in values["description"]
    assert json.loads(invoke["list_options"]({"action": "slack/Add_Row", "field": "values"}))["options"][0]["key"] == "Name"
    assert invoke["run_action"]({"action": "slack/Add_Row", "input": {"values": {"Name": "Priya"}}}) == '{"sent":true}'


def test_connecting_in_the_middle_of_a_chat_enables_the_app_once():
    viasocket, calls, state = setup()
    invoke = tools(viasocket)
    create = {"action": "slack/Create_Channel", "input": {"name": "ops"}}
    assert "viasocket_connect_app" in invoke["run_action"](create)
    assert json.loads(invoke["connect_app"]({"app": "slack"}))["url"] == "https://connect.example/once"
    state["connections"].append(connection())
    with ThreadPoolExecutor(4) as pool:
        assert set(pool.map(invoke["run_action"], [create] * 4)) == {'{"sent":true}'}
    assert len(to(calls, "/enable/")) == 1


def test_connect_expired_and_several_accounts():
    viasocket, calls, _ = setup(flows=[flow()], connections=[connection(isExpired=True)])
    assert "has expired" in tools(viasocket)["connect_app"]({"app": "slack"})
    assert to(calls, "/connect-link")[0]["body"]["auth_id"] == "authSECRET"

    viasocket, calls, _ = setup(connections=[connection("authA"), connection("authB"), connection("authC", connection_label="Home")])
    connect = tools(viasocket)["connect_app"]
    assert json.loads(connect({"app": "slack"}))["accounts"] == ["Work (1)", "Work (2)", "Home"]
    assert "is connected" in connect({"app": "slack", "account": "Work (2)"})
    assert to(calls, "/enable/")[0]["url"].endswith("authB")


def test_no_answer_carries_a_credential():
    answers = []
    for viasocket, _, _ in (setup(**CONNECTED), setup(connections=[connection()], enable_status=500)):
        invoke = tools(viasocket)
        answers += [
            invoke["search_actions"]({"query": "send"}),
            invoke["connect_app"]({"app": "slack"}),
            invoke["list_options"]({"action": "slack/Send_Message", "field": "channel"}),
            invoke["run_action"]({"action": "slack/Create_Channel", "input": {"name": "ops"}}),
        ]
    assert "failed" in answers[-1]
    assert "SECRET" not in "".join(answers)


# Each framework: its import name, viasocket's module, and how a tool of it is named and called.
FRAMEWORKS = {
    "langchain": ("langchain_core", lambda t: t.name, lambda t, given: t.invoke(given)),
    "llamaindex": ("llama_index.core", lambda t: t.metadata.name, lambda t, given: t.call(**given).content),
    "openai_agents": ("agents", lambda t: t.name, lambda t, given: asyncio.run(t.on_invoke_tool(None, json.dumps(given)))),
    "adk": ("google.adk", lambda t: t.name, lambda t, given: asyncio.run(t.run_async(args=given, tool_context=None))),
    "haystack": ("haystack", lambda t: t.name, lambda t, given: t.invoke(**given)),
    "pydantic_ai": ("pydantic_ai", lambda t: t.name, lambda t, given: asyncio.run(t.function_schema.call(given, None))),
    "crewai": ("crewai", lambda t: t.name, lambda t, given: t.run(**given)),
}


@pytest.mark.parametrize("framework", FRAMEWORKS)
def test_every_framework_goes_from_search_to_run(framework):
    needs, name_of, call = FRAMEWORKS[framework]
    pytest.importorskip(needs)
    module = pytest.importorskip(f"viasocket.{framework}")
    viasocket, calls, _ = setup(**CONNECTED, jev="slack/Send_Message")
    made = module.viasocket_tools(viasocket, "user_123", ["slack"])
    assert [name_of(t) for t in made] == NAMES
    search, _, list_options, run = made
    action = json.loads(call(search, {"query": "post in general"}))["matches"][0]["action"]
    channel = json.loads(call(list_options, {"action": action, "field": "channel"}))["options"][0]["value"]
    assert call(run, {"action": action, "input": {"channel": channel, "text": "hi"}}) == '{"sent":true}'
    assert to(calls, "/func/scriSECRET")[0]["body"]["inputData"] == {"channel": "C1", "text": "hi"}
    if hasattr(module, "viasocket_toolset"):
        assert module.viasocket_toolset(viasocket, "user_123", ["slack"], mode="search")


TYPED = (
    "Typed", "Typed", "Typed fields.", None,
    {"steps": {"root": ["n", "flag", "text", "tags", "group", "pairs", "pick", "several"], "group": ["group.inner"]}, "blocks": {
        "n": {"type": "number", "label": "N"}, "flag": {"type": "boolean", "label": "Flag"}, "text": {"type": "string", "label": "Text"},
        "tags": {"type": "multiselect", "label": "Tags"}, "group": {"type": "input groups", "label": "Group"}, "group.inner": text("Inner"),
        "pairs": {"type": "dictionary", "label": "Pairs"}, "pick": {"type": "dropdown", "label": "Pick", "options": [{"value": "a"}]},
        "several": {"type": "string", "label": "Several", "list": True},
    }},
)  # fmt: skip


def answer_ok(data):
    return 200, json.dumps({"success": True, "data": data})


def raising(error):
    raise error


def test_an_empty_action_list_allows_nothing_in_both_modes():
    viasocket, _, _ = setup(**CONNECTED)
    assert agent_tools(viasocket, "u", ["slack"], {"slack": []}) == []
    search_mode = tools(viasocket, actions={"slack": []}, mode="search")
    assert ids(search_mode["search_actions"]({"query": "send a message"})) == []
    assert "Unknown action" in search_mode["run_action"]({"action": "slack/Create_Channel", "input": {"name": "x"}})


def test_whatever_malformed_answer_jev_gives_keywords_answer(monkeypatch):
    def at(part, answer):
        return lambda url, body: answer() if part in url else None

    def jev(answers):
        return at("/func/scriDECIDE", lambda: answer_ok({"answers": answers}))

    html = lambda: (200, "<html>oops</html>")  # noqa: E731
    hooks = [at("/decisionmaker/actions", html), at("/integrations", html), at("/func/scriDECIDE", html)]
    for error in (IncompleteRead(b"{"), BadStatusLine("x"), ValueError("x"), RuntimeError("x"), ConnectionResetError("x")):
        hooks.append(at("/func/scriDECIDE", lambda error=error: raising(error)))
    hooks += [jev(None), jev("text"), jev({"q1": {"answer": None}}), jev({"q1": "text"})]
    for hook in hooks:
        answer = tools(setup(hook=hook)[0])["search_actions"]({"query": "dm someone"})
        assert ids(answer)[0] == "slack/Send_Direct_Message"
        assert "by keyword only" in json.loads(answer)["notes"][0]
    for q2 in ("text", ["x"], 5, {"answer": 5}):
        hook = jev({"q1": {"answer": "slack/Huge"}, "q2": q2})
        assert ids(tools(setup(hook=hook)[0])["search_actions"]({"query": "dm someone"}))[0] == "slack/Huge"
    monkeypatch.setattr("viasocket._search_tools.MAX_CHOICES", 2)
    for confidence in ("high", [1], None):
        hook = jev({f"q{n}": {"answer": "slack/Huge", "confidence": confidence} for n in (1, 2, 3)})
        assert ids(tools(setup(hook=hook)[0])["search_actions"]({"query": "dm someone"}))[0] == "slack/Huge"


def test_the_limit_covers_a_setup_that_hangs_and_later_searches_do_not_wait_for_it(monkeypatch):
    monkeypatch.setattr("viasocket._search_tools.DECISION_TIMEOUT", 0.4)
    released = threading.Event()
    hung = []

    def hook(url, body):
        if "/decisionmaker/enable/" in url and not hung:
            hung.append(url)
            released.wait(10)

    viasocket, _, _ = setup(jev="slack/Huge", hook=hook)
    search = tools(viasocket)["search_actions"]
    try:
        began = time.monotonic()
        with ThreadPoolExecutor(5) as pool:
            for answer in pool.map(search, [{"query": "dm someone"}] * 5):
                assert ids(answer)[0] == "slack/Send_Direct_Message"
        assert time.monotonic() - began < 2
        monkeypatch.setattr("viasocket._search_tools.DECISION_TIMEOUT", 5.0)
        assert ids(search({"query": "dm someone"}))[0] == "slack/Huge"
    finally:
        released.set()


def test_when_keywords_decide_every_app_is_listed_or_named(monkeypatch):
    def hook(url, body):
        if url.endswith("/embed/services/sheets/actions"):
            return answer_ok({"service_id": "rowsheets", "actions": [{"key": "Zed", "name": "Zed", "type": "action", "action_id": "z", "action_version_id": "rowz", "pauses": None}]})
        if url.endswith("/plugins/rowsheets/actions"):
            return 200, json.dumps({"service": {"name": "Sheets", "auth_type": "OAuth2"}, "actions": [{"name": "Zed", "description": "Zed.", "action_id": "z", "action_version_id": "rowz", "input_schema": form()}], "triggers": []})

    def ask(jev=None, **options):
        return json.loads(tools(setup(jev=jev, hook=hook)[0], apps=("slack", "sheets"), **options)["search_actions"]({"query": "send channel message"}))

    assert "sheets/Zed" in ask(search_strategy="keywords")["other_actions"]
    made_up = ask(jev="slack/Made_Up")
    assert "sheets/Zed" in made_up["other_actions"] and "by keyword only" in made_up["notes"][0]
    assert "sheets/Zed" not in ask(jev="slack/Huge")["other_actions"]
    monkeypatch.setattr("viasocket._search_tools.MAX_OTHERS", 10)
    long = ask(search_strategy="keywords")
    assert "sheets/Zed" not in long["other_actions"] and "the actions of sheets." in long["notes"][1]


def test_a_run_without_an_answer_is_text_and_may_have_run_in_both_modes():
    given = {"action": "slack/Create_Channel", "input": {"name": "x"}}
    failures = [RemoteDisconnected("gone"), IncompleteRead(b"{"), TimeoutError("timed out"), RuntimeError("from another HTTP library"), None]
    for error in failures:
        hook = lambda url, body, error=error: (raising(error) if error else (504, "")) if "/func/" in url else None  # noqa: E731
        viasocket, _, _ = setup(**CONNECTED, hook=hook)
        (direct,) = agent_tools(viasocket, "u", ["slack"], {"slack": ["Create_Channel"]})
        for answer in (tools(viasocket)["run_action"](given), direct.invoke({"name": "x"})):
            assert "failed: " in answer and "may have run: check before" in answer
    refused = setup(**CONNECTED, hook=lambda url, body: (400, json.dumps({"success": False, "message": "channel_not_found"})) if "/func/" in url else None)[0]
    assert tools(refused)["run_action"](given) == "Running the action failed: channel_not_found"


def test_a_connection_dropped_or_cut_by_a_real_server_is_a_viasocket_error():
    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            if "cut" in self.path:
                self.send_response(200)
                self.send_header("Content-Length", "100")
                self.end_headers()
                self.wfile.write(b'{"a')
            self.close_connection = True

        def log_message(self, *_):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        viasocket = ViaSocket("o", "p", "s", run_base_url=f"http://127.0.0.1:{server.server_port}")
        for script in ("cut", "drop"):
            with pytest.raises(ViaSocketError, match="failed") as raised:
                viasocket.run_action(script, "row1", {})
            assert raised.value.status is None
    finally:
        server.shutdown()
        server.server_close()


def test_a_search_strategy_that_fails_or_answers_something_else_leaves_keywords(caplog):
    viasocket, _, _ = setup()

    def first(answer):
        strategy = answer if callable(answer) else lambda query, candidates: answer
        return ids(tools(viasocket, search_strategy=strategy)["search_actions"]({"query": "dm someone"}))[0]

    for answer in (["slack/Huge"], ("slack/Huge",), "slack/Huge", [5, None, {}, [], "slack/Huge"]):
        assert first(answer) == "slack/Huge"
    for answer in (None, ["nope"], [{}]):
        assert first(answer) == "slack/Send_Direct_Message"
    assert not caplog.records
    for bad in (5, lambda query, candidates: raising(ValueError("x"))):
        assert first(bad) == "slack/Send_Direct_Message"
    assert len(caplog.records) == 2


def test_a_value_of_the_wrong_type_is_refused_before_anything_runs(monkeypatch):
    monkeypatch.setitem(globals(), "ACTIONS", [*ACTIONS, TYPED])
    viasocket, calls, _ = setup(**CONNECTED)
    run = lambda given: tools(viasocket)["run_action"]({"action": "slack/Typed", "input": given})  # noqa: E731
    wrong = {
        "n": ["notnum", True, " ", [1], {}, "nan"], "flag": ["maybe", 1, []], "text": [{"a": 1}, ["a"]], "tags": ["a", {"a": 1}, [["a"]]],
        "group": ["str", ["a"], {}], "pairs": ["str", {"a": {"b": 1}}], "pick": [["a"], {"a": 1}, "b"], "several": ["a", [{"a": 1}]],
    }  # fmt: skip
    for name, values in wrong.items():
        for value in values:
            assert run({name: value}).startswith(f'Not run: "{name}'), (name, value)
    assert "is not a field" in run({"constructor": "x"})
    assert "is an object" in run([])
    assert to(calls, "/func/") == []
    for given in ({"n": 0, "flag": False, "text": "a", "tags": ["a"], "group": {"inner": "x"}, "pairs": {"a": "b", "c": 1}, "pick": "a"}, {"n": "5", "flag": "true", "text": 5}, {"n": None, "tags": []}, {"several": ["a.com", "b.com"]}):
        assert run(given) == '{"sent":true}'


def test_no_credential_in_what_the_model_reads():
    echo = "flow scriSECRET, auth authSECRET"
    refusal = (400, json.dumps({"success": False, "message": echo}))

    def at(part, answer):
        return setup(**CONNECTED, hook=lambda url, body: answer if part in url else None)[0]

    def direct(viasocket):
        return [tool.invoke for tool in agent_tools(viasocket, "u", ["slack"], {"slack": ["Send_Message"]})]

    create = {"action": "slack/Create_Channel", "input": {"name": "x"}}
    lookup = {"action": "slack/Send_Message", "field": "channel"}
    answers = [
        tools(at("/func/", refusal))["run_action"](create),
        tools(at("/func/", answer_ok({"echo": echo})))["run_action"](create),
        tools(at("/options", refusal))["list_options"](lookup),
        tools(at("/options", answer_ok({"options": [{"label": echo, "value": "C1"}], "has_more": False})))["list_options"](lookup),
        direct(at("/func/", answer_ok({"echo": echo})))[0]({"text": "x"}),
        direct(at("/func/", refusal))[0]({"text": "x"}),
        direct(at("/options", refusal))[1]({"tool": "slack_send-message", "field": "channel"}),
    ]
    for answer in answers:
        assert "SECRET" not in answer
        assert "flow <script_id>, auth <auth_id>" in answer
    expired = setup(connections=[connection(isExpired=True)], hook=lambda url, body: refusal if url.endswith("/embed/connect-link") else None)[0]
    assert "authSECRET" not in tools(expired)["connect_app"]({"app": "slack"})


# What follows is answered the same by the npm package: test/search-tools.test.mjs has the same cases.


def test_results_are_compact_json_with_text_in_any_language_as_itself():
    viasocket, _, _ = setup(**CONNECTED, hook=lambda url, body: answer_ok({"text": "é नमस्ते 🎉", "n": 1}) if "/func/" in url else None)
    assert tools(viasocket)["run_action"]({"action": "slack/Create_Channel", "input": {"name": "x"}}) == '{"text":"é नमस्ते 🎉","n":1}'


def test_what_a_failed_app_says_is_told_however_it_says_it():
    def told(answer):
        viasocket, _, _ = setup(**CONNECTED, hook=lambda url, body: (400, json.dumps(answer)) if "/func/" in url else None)
        return tools(viasocket)["run_action"]({"action": "slack/Create_Channel", "input": {"name": "x"}}).replace("Running the action failed: ", "")

    assert told({"success": False, "errorMsg": "channel_not_found"}) == "channel_not_found"
    assert told({"success": False, "errorMsg": {"message": "nested"}}) == "nested"
    assert told({"success": False, "error": {"message": "first"}, "errorMsg": {"message": "second"}}) == "first"
    assert told({"message": "second", "errorMsg": "first"}) == "first"
    assert told({"error": "text"}).startswith("viaSocket responded 400")


def test_input_that_is_not_an_object_and_numbers_as_text(monkeypatch):
    monkeypatch.setitem(globals(), "ACTIONS", [*ACTIONS, TYPED])
    viasocket, _, _ = setup(**CONNECTED)
    four = tools(viasocket)
    for bad in ("abc", 5, True, None, []):
        assert four["search_actions"](bad).startswith('Give a "query"')
        assert four["connect_app"](bad) == 'Unknown app "": use one of slack.'
        assert four["run_action"](bad).startswith('Unknown action ""')
        assert four["list_options"](bad).startswith('Unknown action ""')
        assert agent_tools(viasocket, "u", ["slack"], {"slack": ["Send_Message"]})[1].invoke(bad) == 'Unknown tool "": use one of slack_send-message.'
    assert four["list_options"]({"action": "slack/Send_Message"}).startswith('"field" is required')
    for number, fine in {"5": True, " 5 ": True, "+5": True, ".5": True, "5.": True, "-1.5e-3": True, "0x10": False, "1_000": False, "1e": False, "nan": False, "Infinity": False, "٥": False}.items():
        assert four["run_action"]({"action": "slack/Typed", "input": {"n": number}}).startswith("Not run") is not fine, number


def test_options_none_is_the_default_and_async_functions_are_refused():
    viasocket, _, _ = setup(jev="slack/Huge")
    assert ids(tools(viasocket, search_strategy=None)["search_actions"]({"query": "dm someone"}))[0] == "slack/Huge"
    with pytest.raises(ViaSocketError, match="mode is"):
        agent_tools(viasocket, "u", ["slack"], mode="")

    async def later(*_):
        return True

    for name in ("approve", "search_strategy"):
        with pytest.raises(ViaSocketError, match=f"{name} is a plain function"):
            agent_tools(viasocket, "u", ["slack"], **{name: later})
