# viasocket (Python)

Your own agent, acting in the apps each of your users connected through viaSocket: every action of
an app is a tool, run on that user's own connection. Slack's Send Message, Google Sheets' Add New
Row, HubSpot's Create Deal — any of 2,300+ apps, with no connector code and no OAuth on your side.
Works with LangChain, CrewAI, LlamaIndex, Google ADK, the OpenAI Agents SDK, Haystack and Pydantic AI.

It is the Python side of the [`viasocket-apps`](https://www.npmjs.com/package/viasocket-apps) npm
package, and builds the same tools from the same catalog. No dependencies of its own; Python 3.10+.

```sh
pip install "viasocket[langchain]"     # pick your framework: [langchain], [crewai], [llamaindex], [adk], [openai-agents], [haystack] or [pydantic-ai]
```

The part in brackets installs that framework with the package. Plain `pip install viasocket` is enough when the
framework is already installed, or for any other framework (`viasocket.agent_tools`, below).

## For coding agents

Working with Claude Code, Cursor, Codex, Copilot or another coding agent? Give it the viaSocket skill: it walks
the agent through the whole integration (the three keys, connecting a user's apps, the calls, testing) on the
live catalog.

```sh
npx skills add Walkover-Web-Solution/viasocket-apps
```

No Node.js? Paste this into your agent: `Read https://viasocket.com/docs/skill.md?format=http and follow it.`

You need three values: `VIASOCKET_ORG_ID`, `VIASOCKET_PROJECT_ID` and `VIASOCKET_EMBED_SECRET`. With Node.js,
`npx viasocket-apps setup` writes them to `.env` after one click in the browser; without it, copy them from the
viaSocket dashboard (**Integrations → Create embed → Install Code**). The secret stays on your server.

To try it before your product has a connect button, connect an app for yourself from the terminal:
`npx viasocket-apps connect slack --user me`, then build the tools with `user="me"`.

```python
import os
from viasocket import ViaSocket

viasocket = ViaSocket(
    org_id=os.environ["VIASOCKET_ORG_ID"],
    project_id=os.environ["VIASOCKET_PROJECT_ID"],
    secret=os.environ["VIASOCKET_EMBED_SECRET"],
)
```

## Examples

Full projects you can run and fork, in [viasocket-examples](https://github.com/amgaurav5/viasocket-examples):
a [LangChain meeting-notes agent](https://github.com/amgaurav5/viasocket-examples/tree/main/langchain-meeting-notes)
(notes to Google Sheets rows and a Slack summary), a [CrewAI deal-desk crew](https://github.com/amgaurav5/viasocket-examples/tree/main/crewai-deal-desk)
(HubSpot plus Slack), and [quickstarts](https://github.com/amgaurav5/viasocket-examples/tree/main/python-quickstarts) for the
OpenAI Agents SDK, Pydantic AI, LlamaIndex, Haystack and Google ADK.

## LangChain

```python
from langchain.agents import create_agent
from viasocket.langchain import viasocket_tools

tools = viasocket_tools(
    viasocket,
    user="user_123",  # the unique identifier the user connected their apps under
    apps=["slack", "google-sheets"],
)

agent = create_agent("anthropic:claude-sonnet-5-5", tools)
agent.invoke({"messages": [{"role": "user", "content": "Post our Q3 numbers in #finance"}]})
```

## CrewAI

```python
from crewai import Agent
from viasocket.crewai import viasocket_tools

agent = Agent(
    role="Operations assistant",
    goal="Keep the team updated in Slack",
    backstory="You post updates where the team reads them.",
    tools=viasocket_tools(viasocket, user="user_123", apps=["slack", "google-sheets"]),
)
```

## LlamaIndex

```python
from llama_index.core.agent.workflow import FunctionAgent
from viasocket.llamaindex import viasocket_tools

agent = FunctionAgent(
    tools=viasocket_tools(viasocket, user="user_123", apps=["slack", "google-sheets"]),
    llm=llm,
)
```

## Google ADK

```python
from google.adk.agents import Agent
from viasocket.adk import viasocket_tools

root_agent = Agent(
    model="gemini-flash-latest",
    name="ops_agent",
    instruction="Keep the team updated in Slack.",
    tools=viasocket_tools(viasocket, user="user_123", apps=["slack", "google-sheets"]),
)
```

Each tool hands the model its JSON Schema as its declaration and runs the call off the event loop.

## OpenAI Agents SDK

```python
from agents import Agent, Runner
from viasocket.openai_agents import viasocket_tools

agent = Agent(
    name="Ops agent",
    instructions="Keep the team updated in Slack.",
    tools=viasocket_tools(viasocket, user="user_123", apps=["slack", "google-sheets"]),
)
result = Runner.run_sync(agent, "Post our Q3 numbers in #finance")
```

The tools are function tools with a JSON Schema, not strict (an action's form has optional fields), and
each call runs off the event loop.

## Haystack

```python
from haystack.components.agents import Agent
from haystack.components.generators.chat import OpenAIChatGenerator
from haystack.dataclasses import ChatMessage
from viasocket.haystack import viasocket_toolset

agent = Agent(
    chat_generator=OpenAIChatGenerator(model="gpt-6-luna"),
    system_prompt="Keep the team updated in Slack.",
    tools=viasocket_toolset(viasocket, user="user_123", apps=["slack", "google-sheets"]),
)
result = agent.run(messages=[ChatMessage.from_user("Post our Q3 numbers in #finance")])
```

Each tool is a Haystack `Tool` with its JSON Schema; `viasocket_tools` gives the same tools as a list.

## Pydantic AI

```python
from pydantic_ai import Agent
from viasocket.pydantic_ai import viasocket_toolset

agent = Agent(
    "openai:gpt-6-luna",
    instructions="Keep the team updated in Slack.",
    toolsets=[viasocket_toolset(viasocket, user="user_123", apps=["slack", "google-sheets"])],
)
result = agent.run_sync("Post our Q3 numbers in #finance")
```

Each tool of the toolset has its JSON Schema, which Pydantic AI checks the arguments against;
each call runs off the event loop.

## How the tools behave

However many apps you list, the model gets four tools: `viasocket_search_actions` finds actions by what they do and
gives their input schemas, `viasocket_connect_app` gives the link the user connects an app by,
`viasocket_list_options` lists the values of a field that holds an id, and `viasocket_run_action` runs one action.

- **`apps` and `actions` are the limit**: nothing outside them is found, listed or run. The model never sees a
  script_id or an auth_id.
- **The user can connect an app in the chat**: the agent shows the link, and the next call works.
- **How search picks an action** is `search_strategy`:
  - `'catalog'` (default): viaSocket's catalog search, with nothing to set up and no credits. It reads the search query
    and looks for its words in the actions of every app; those of your `apps` come first, and keywords fill in the
    rest. When it finds none of them, or does not answer within 5 seconds, keywords decide. A search usually takes under a second.
  - `'keywords'`: the words in common, on your own server: no request or wait. In our test of 32 requests over ten apps
    the right action was among the three matches 22 times (`'catalog'`: 23), and came first 16 times (19).

    When keywords decide, the answer also lists the other actions of every app, or names the apps when the list is long,
    so the agent can find the right one with a second search call. When the catalog decides, it names the other apps.
  - `lambda query, candidates: ids`: your own ranking.

  This and `approve` are plain functions: an `async def` one is refused when the tools are made.
- **Approvals**: `approve=lambda action, input: True` is asked before every action runs, in any framework. Answer
  `False`, or a sentence for the model, and it does not run. `action` is `slack/Send_Message`. A framework's own approval
  rules see one tool, `viasocket_run_action`: have them read its `action` argument, not the tool's name.
- An error from the app comes back to the model as text, not as an exception, so one bad call does not
  end the run. When no answer came back at all, the text says the action may have run, so the agent checks before running
  it again.
- **One tool per action instead**: name the actions, `actions={"slack": ["send-message"]}`, by key (`Send_Message`, any
  case), by `action_id` or by path. The tools are `<app>_<action>`, and an app with fields that hold an id also gets
  `<app>_list-options`. `mode="direct"` or `mode="search"` sets it whatever `actions` says.

**Coming from 0.5 or earlier?** Without `actions`, you got one tool per action. Add `mode="direct"` to keep that.
An empty list now allows nothing (`actions={"slack": []}` used to allow every action): leave the app out of `actions` for
all of them. Results are compact JSON, `{"ok":true}` and not `{"ok": true}`.

The same tools without a framework — a name, a description, a JSON Schema and `invoke` — are
`viasocket.agent_tools(viasocket, user, apps, actions, mode, search_strategy, approve)`.

## Calls without a framework

The client underneath names things the way the catalog does: the app by its slug, an action or trigger by
its key, a version by its number. `user` is the unique identifier the user connected their apps under.

```python
listing = viasocket.list_actions("user_123", "slack")          # {"app", "service_id", "actions": [{"key", "name", "version", "pauses", ...}]}

# Connect an app: send the user to this link. They sign in on viaSocket's pages and come back to
# return_to with ?auth_id=<id> (or error=<message>, or status=cancelled). One user, 15 minutes, one use.
url = viasocket.connect_link("user_123", "slack", return_to="https://myapp.com/connect/done")["url"]

# Once per user and app: the flow that runs its actions on their connection.
script_id = viasocket.find_enabled("user_123", "slack")
if not script_id:
    script_id = viasocket.enable("user_123", "slack", auth_id="auth8f3a9c2d")["script_id"]

# Run an action by key; pin a version when your code fills the input.
viasocket.run_action(script_id, "Send_Message", {"text": "hi", "channel": "C1"}, version="v3")

# The values a field accepts, with search and paging.
page = viasocket.field_options("user_123", "slack", "Send_Message", "channel", "auth8f3a9c2d", search="gen")
while page["has_more"]:
    page = viasocket.field_options("user_123", "slack", "Send_Message", "channel", "auth8f3a9c2d", search="gen", paginate=page["paginate"])

# Your webhook (or `code=` JavaScript) on every event of a trigger.
viasocket.subscribe("user_123", "slack", "New_Message", auth_id="auth8f3a9c2d", webhook="https://example.com/hooks/slack")

# An automation of the user's own, for an action known before it runs (an action whose "pauses" is set always
# goes here): the product posts {"orders": [...]} to its URL and it runs once per order.
flow = viasocket.create_flow("user_123", "Thank-you note per order")
trigger = viasocket.set_trigger("user_123", flow["script_id"], {"triggerType": "webhook", "runOncePerItem": True, "arrayKey": "orders"})
viasocket.save_steps("user_123", flow["script_id"], [{
    "stepname": "note",
    "code": "return await askAi({ inputData: { query: `One-line thank-you for ${context.req.body.item}` } })",
    "service_action_functions": [{"name": "askAi", "auth_id": "NoAuth", "action_id": "rowskkqydb6f"}],  # Run AI Model
}])
# trigger["webhook_url"] is where the product posts; read_flow() and run_history() read it back.
```

The `script_id` is the credential for `run_action` and `run_code`: keep it on your server.

## License

MIT
