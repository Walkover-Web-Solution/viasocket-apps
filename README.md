# viasocket-apps

viaSocket, for the product you are building and for the coding agent building it. One signing
secret gives your product:

| what                 | your users get                                                                                                        | where                                                  |
| -------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| **App integrations** | connect Slack, GitHub, Google Sheets or any of 2,300+ apps; your product runs their actions and reacts to their events | this package: [Server](#server), [Events](#events)     |
| **AI assistant**     | a chat assistant or AI behind a feature, any model, your own endpoints and any MCP server as its tools                | this package: [AI assistant](#ai-assistant)            |
| **Agent tools**      | your own AI agent (LangChain, OpenAI Agents SDK, Vercel AI SDK, …) acting in the apps each user connected              | this package: [Agent tools](#agent-tools)              |
| **MCP servers**      | each user makes MCP URLs for the agents or AI products they build in your product, with your tools behind them        | this package: [MCP servers your users make](#mcp-servers-your-users-make) |
| **AI memory**        | an AI that remembers each user's rules, facts and corrections; they can see and delete it                             | this package: [AI memory](#ai-memory)                  |
| **Login and orgs**   | sign-up, login, profile, team members and organisations with roles, no users table                                    | `viasocket.login` and the skill's login-and-orgs page  |
| **Automations**      | multi-step flows across their apps on an event, a schedule or a webhook, created by your product for each user        | the skill's automations page (plain HTTP)              |

The OAuth, token refresh, per-app request shapes, polling, retries and AI billing are viaSocket's
problem, not yours. The same skill also builds **your own automations** in your viaSocket workspace
and **plugs** (an app's integration) in the Developer Hub; see [For coding agents](#for-coding-agents),
`npx viasocket-apps login` to give an agent a way into your workspace, and `npx viasocket-apps mcp` to
create your product's MCP server from one file.

Zero dependencies. Node 20+, Bun, Deno and edge runtimes.

```sh
npm install viasocket-apps
```

The same calls are documented as plain HTTP in your viaSocket dashboard under
**Integrations → your Apps API integration → API reference**. Use whichever suits your stack;
this package is a thin, typed layer over those endpoints and adds nothing they don't have.

## For coding agents

[![skills.sh](https://skills.sh/b/Walkover-Web-Solution/viasocket-apps)](https://skills.sh/Walkover-Web-Solution/viasocket-apps)

This repo also carries the **viaSocket integrations skill** — what a coding agent reads to
integrate any app into your product, with or without this package. Install it into Claude Code,
Cursor, Codex, Copilot, Gemini CLI, Windsurf, Cline and 20+ other agents:

```sh
npx skills add Walkover-Web-Solution/viasocket-apps
```

Add `-g` to install it for every project. No install? Paste this into your agent:
`Read https://viasocket.com/docs/skill.md?format=sdk and follow it.` (Without `?format=sdk` the same
skill speaks plain HTTP, for a backend in any language.)

The agent gets the three values a product needs (`VIASOCKET_ORG_ID`, `VIASOCKET_PROJECT_ID`,
`VIASOCKET_EMBED_SECRET`) itself with `npx viasocket-apps setup`: one click on Allow in your browser,
and they are in `.env`. Without a terminal it sends you to **Integrations → the embed → Install Code**,
where they sit with Copy buttons.
[skills/viasocket-integrations/SKILL.md](skills/viasocket-integrations/SKILL.md) is the skill itself,
with its reference pages beside it, so what you install is what the security audits read. The folder is
rebuilt from the served skill by `npm run sync-skill` (a workflow runs it every six hours), never edited by hand. It names
the live skill, `https://viasocket.com/docs/skill.md`, and tells the agent to follow that one whenever
its version is newer, so an install never goes stale.

Before you ship — with or without an agent — check the code against the live catalog:

```sh
npx viasocket-apps check src
```

It finds every viaSocket slug, key, id and URL in your code and says whether each names a real app, action
or trigger (keys are case-sensitive), is used where its call expects it, and whether any viasocket URL was
built by hand. No dependencies; exits 1 on a failure, so it can be a test. It reads no `.env` file and prints
no line of code.

Have your own OAuth app with a provider (your own client ID and client secret for Slack, say)? Your users can
sign in through it instead of viaSocket's: your name on the consent screen, nothing else changes, no code.

```sh
npx viasocket-apps oauth-app slack                                   # the redirect URL to register, and what is saved
npx viasocket-apps oauth-app slack --id-env SLACK_CLIENT_ID --secret-env SLACK_CLIENT_SECRET
```

You pass the names of the two variables in your `.env`, never the values: the command reads them and sends
them to viaSocket, which keeps the secret encrypted and never shows it again. `--remove` goes back to
viaSocket's OAuth app. The same form is in your embed's Settings in the dashboard.

### Set up from the command line

Everything a product needs in `.env`, with one command and one click in the browser:

```sh
npx viasocket-apps setup
```

It signs you in (below), then reuses your workspace's embed project, creates one if there is none, or
asks which if there are several, and writes `VIASOCKET_ORG_ID`,
`VIASOCKET_PROJECT_ID` and `VIASOCKET_EMBED_SECRET` next to `VIASOCKET_AGENT_TOKEN`. It never changes
billing, limits or an existing project's settings. The dashboard's **Install Code** page shows the same
values for anyone without Node.js.

With several embed projects, `setup` shows a numbered list in a terminal and you type the number; the last
number makes a new project. Without a terminal (a coding agent, CI, a pipe) it lists them and exits 3: run it
again with `--project <id>`, or `--new` for a new one. Either flag skips the question.

### Log in from the command line

An agent working in your own viaSocket workspace (your automations, your plugs) acts as you and needs
your agent token. Instead of copying it from the dashboard:

```sh
npx viasocket-apps login
```

It is the OAuth sign-in the viaSocket MCP uses: it opens viaSocket's authorize page in your browser;
sign in, pick the workspace, click **Allow**, and the token is written to `.env` as
`VIASOCKET_AGENT_TOKEN` (and `VIASOCKET_ORG_ID`, if the file has none). The browser redirects only to
`127.0.0.1`, the exchange is PKCE-bound to this run, and nothing prints the token. `--no-open` prints the URL instead of opening a browser,
`--env <file>` picks another file, `--timeout <s>` changes the five-minute wait.

When the browser is on another computer (a cloud sandbox such as Replit, a remote shell), run `login --remote`
or `setup --remote`. It prints a link that ends on a viaSocket page with a one-time code; run the same command
with `--code <code>` to finish, within five minutes. The code is useless without the file the first command keeps
on that machine.

### The product's MCP server from the command line

Describe the server once in `viasocket.mcp.json` (its name and slug, its login as `none`, `api-key` or
`oauth`, its tools as your own endpoints with a JSON Schema each, its skills and prompts; a secret goes in
as `"${ENV_NAME}"` and is read from `.env`, never from the shell's environment), then:

```sh
npx viasocket-apps mcp
```

It mints `VIASOCKET_MCP_TOKEN` from your agent token (signing you in first if `.env` has none), creates
or updates the server, its tools, skills and prompts on `mcp.viasocket.com`, removes what the file no
longer lists, keeps every id in `viasocket.mcp.ids.json` (commit it: it is what makes a rerun update
instead of duplicate), and tests the URL with `tools/list` and `prompts/list`. `--call <tool> --args
'<json>'` calls one tool as a client would, with `--token <t>` on a login server. The file's shape and
every field: [viasocket.com/docs/skill/mcp.md](https://viasocket.com/docs/skill/mcp.md).

### Connect an app from the command line

To try the [agent tools](#agent-tools) before your product has a connect button:

```sh
npx viasocket-apps connect slack --user me
```

It reads the three values `setup` wrote and prints a viaSocket connect link for that app (by its slug:
`slack`, `gmail`, `google-sheets`). Open the link and sign in; viaSocket's page says when the app is
connected. The command sees the new connection and enables the app for that user, reusing it if it is
already enabled. The link opens in any browser, so this works in a remote shell or a cloud sandbox:
`--no-open` only prints the link. It works once, until the time the command prints. `--user` is the end user it
is for (default `me`), the same id your agent tools take. The command waits five minutes (`--timeout <seconds>`)
and hears of a success only: if the page shows an error, or you cancel, run it again for a new link. When the
sign-in lands after the command stopped waiting, `connect slack --user me --check` finishes without a new link.

## Server

```js
import { ViaSocket } from 'viasocket-apps'

const viasocket = new ViaSocket({
  orgId: process.env.VIASOCKET_ORG_ID,
  projectId: process.env.VIASOCKET_PROJECT_ID,
  secret: process.env.VIASOCKET_EMBED_SECRET // server-side only
})

// Everything is done for one of your end users, identified by an id you choose.
const user = viasocket.user('user_123')

// 1. Connect an app: send the user to a link. They sign in on viaSocket's pages and come back to
//    returnTo with ?auth_id=<id> (or error=<message>, or status=cancelled). The link is for this user,
//    lasts 15 minutes and works once. Check the auth_id in user.listConnections() before saving it.
const { url } = await user.connectLink('google-sheets', { returnTo: 'https://myapp.com/connect/done' })
// Or, for a page the user must not leave, the connect popup: your frontend needs a token and the service_id.
const embedToken = await user.token()
const serviceId = await user.serviceIdFor('google-sheets')

// The app is named by its slug and each action or trigger by its key, as the app's page lists them
// (https://viasocket.com/docs/google-sheets.md) and as listActions returns them. Pin
// the version your code fills the inputData for; a newer version may change the fields.
const { actions } = await user.listActions('google-sheets') // [{ key, name, type, version, versions, … }]

// 2. After the popup posts back an auth_id: enable the app, once, to run actions. A paused app is
//    found too, and resumed with enableFlow rather than enabled twice.
const scriptId = (await user.findEnabled('google-sheets')) ?? (await user.enable('google-sheets', authId)).scriptId

// 3. Fill a dropdown with the user's real data. `search` is what they typed; `paginate` gets the next page.
const { options, hasMore, paginate } = await user.listOptions('google-sheets', 'Add_Row', {
  fieldKey: 'spreadsheet_Id',
  authId,
  existingFields: {},
  search: 'sales'
})

// 4. Run an action. No token — the script_id is the credential.
const result = await viasocket.runAction(
  scriptId,
  'Add_Row',
  { spreadsheet_Id: options[0].value, grid_Id: '0', column_key: true },
  { version: 'v12' }
)

// 5. Or subscribe to an event. Needs only the connection, not enable(). `code` is a handler we
//    run on our servers when the event fires — see "Events" below. Save the scriptId it returns
//    together with the inputData and handler you sent: the flows list never returns those.
const subscription = await user.subscribe('slack', 'New_Message', {
  authId,
  inputData: { channel_id: ['C08SXCV3J85'] },
  code: handler,
  meta: { user_id: 'user_123' }
})

// 6. Your own code with the user's connection, for an API the app's actions do not cover.
const profile = await viasocket.runCode(scriptId, 'const r = await axios.get("https://gmail.googleapis.com/gmail/v1/users/me/profile"); return r.data')

// 7. An automation of the user's own: a flow with a trigger and steps, built from code. The product
//    posts { orders: [...] } to the flow's URL and it runs once per order; each step is JavaScript that
//    calls the actions it registers. Known action: a flow. The product's AI picking the action at run
//    time: the enabled app above. See https://viasocket.com/docs/automations.md.
const { scriptId: flowId } = await user.createFlow({ title: 'Thank-you note per order' })
const { webhookUrl } = await user.setTrigger(flowId, { triggerType: 'webhook', runOncePerItem: true, arrayKey: 'orders' })
await user.saveSteps(flowId, [
  {
    stepname: 'note',
    code: 'return await askAi({ inputData: { query: `One-line thank-you for an order of ${context.req.body.item}` } })',
    serviceActionFunctions: [{ name: 'askAi', authId: 'NoAuth', actionId: 'rowskkqydb6f' }] // Run AI Model, no sign-in
  }
])
// Later: user.readFlow(flowId) before changing steps; user.runHistory(flowId) for what each run did.
```

## Browser

The popup is for a page the user must not leave (unsaved work). Otherwise `user.connectLink()` on the server needs
nothing here.

```js
import { connect } from 'viasocket-apps/browser'

// embedToken and serviceId come from your backend: user.token(), signed for the signed-in user,
// and user.serviceIdFor('slack'). actions (optional): the action_ids and trigger_ids you use
// (actionId in listActions) — the popup then asks only for their scopes; skipActionSelection
// goes straight to the app's consent screen.
const { authId } = await connect({ embedToken, serviceId: 'rowbu58rc', actions: ['<action_id>'], skipActionSelection: true })
// Send authId to your backend, which enables the app and stores the script_id.

// When user.listConnections() shows a connection with isExpired: true, sign in to it again:
await connect({ embedToken, serviceId: 'rowbu58rc', authId }) // updates it in place; resolves with the same authId
```

`serviceId` is the app's `service_id` exactly as the catalog returns it — a bare id such as
`rowbu58rc`, never the app's name or slug, never the id with a name joined on. `connect()` loads
viaSocket's connect script from `https://flow.viasocket.com/connect.js` and lets it open the popup;
that script is the only supported way to open it, so never build a viasocket URL for it by hand.

Two options let the user limit what the connection may do. viaSocket enforces the choice on every run, and only
the user can change it, by connecting again:

```js
const { authId, allowedActions } = await connect({
  embedToken,
  serviceId: 'rowbu58rc',
  actions: ['<action_id>'],
  limitToActions: true, // the popup always shows its actions page; the user leaves on what they allow
  fixedFields: ['<input_key>'] // the user picks this input once in the popup; never send it in inputData
})
```

- `limitToActions`: the connection runs only the actions the user leaves on, returned as `allowedActions`.
- `fixedFields`: input keys (a Slack channel, a spreadsheet) the user picks once, right after the app's sign-in,
  from their own account. viaSocket uses those values on every run, whatever `inputData` says. An input inside a
  group takes its path (`group.key`). `fixedFieldsTitle` and `fixedFieldsText` put your own heading and line above
  the fields, as plain text.

A connection made with either option runs actions only: `custom_code`, events, automations and AI tools answer
`403` with it. Enable it by the app's slug (`user.enable('slack', authId)`), not its `service_id`.

`connect()` rejects with a `ViaSocketConnectError` whose `code` is `'closed'` (the user seems to
have given up), `'rejected'` (the app or viaSocket said no), `'invalid'` (`serviceId` is not a
service id) or `'script'` (the connect script did not load). `'closed'` is best-effort: once the
popup is on the app's own sign-in page a close can only be inferred, and arrives about a minute
later; if the user then finishes anyway, `onLateSuccess` is called with the same result a resolved
`connect()` gives. Treat `'closed'` as "nothing yet", not as a verdict.

## AI assistant

The assistant's tools are the product's own endpoints (`tools`) and any MCP servers (`mcpServers`: name, url,
headers), the product's own MCP server among them.

A chat assistant we run for each of your users: threads and history kept per user, your prompt per
call, your own endpoints as its tools — one of which can run an action in the user's apps. Backend
only, like everything else here: the prompt and the tools' headers are yours.

```js
const reply = await user.ai.send({
  threadId: 'support-7f3a9c', // your own string per conversation; omit to start one
  message: 'Where is the order for customer 4471?',
  prompt: 'You are an order assistant. Use lookup_order to fetch orders. Answer in one sentence.',
  model: 'gtwy:chat:fast', // a job tag: viaSocket runs the best model for it. A model name needs service: 'openai'
  tools: [
    {
      name: 'lookup_order',
      description: 'Fetches an order by customer id',
      url: 'https://api.your-product.com/orders/lookup',
      headers: { Authorization: `Bearer ${process.env.ORDERS_API_KEY}` },
      fields: { id: { type: 'string', description: 'Customer id to look up' } },
      requiredParams: ['id']
    }
  ]
})
reply.content // the answer; with responseType 'json_object' or 'json_schema', the parsed object

// Nobody waiting: a 202 now, the answer POSTed to your endpoint under the same messageId (viasocket.com/docs/ai/webhook.md)
const { messageId } = await user.ai.send({ message, delivery: 'webhook', webhook: { url: 'https://app.example.com/ai-answers/4471', headers: { 'x-webhook-secret': process.env.AI_WEBHOOK_SECRET } } })

// The answer as it is written: events, `done` last (viasocket.com/docs/ai/stream.md)
for await (const event of await user.ai.send({ threadId, message, delivery: 'stream' })) {
  if (event.event === 'delta') process.stdout.write(event.content)
}

// Your own provider key for this call, instead of viaSocket's: apikey, with the service it belongs to
await user.ai.send({ message, model: 'gpt-6-luna', service: 'openai', apikey: process.env.OPENAI_API_KEY })

// Files the user attached: up to 10 public https URLs. Images, PDFs and documents go to models that take them; video needs a Gemini model.
await user.ai.send({ threadId, message: 'What happens in this clip?', service: 'gemini', model: 'gemini-3.1-pro-preview', attachments: [{ url: 'https://cdn.example.com/clip.mp4', type: 'video' }] })

const threads = await user.ai.threads() // [{ threadId, title, updatedAt }] — title is null until the AI writes it
const page = await user.ai.history(threadId, { page: 1 }) // { messages, page, hasMore } — 40 exchanges a page, page 1 the latest
const socket = await user.ai.rtlayerToken() // for a chat UI: the browser subscribes with it, then you send with delivery: 'rtlayer'
```

The whole contract — tools, JSON answers, the websocket path and what arrives on it — is
[viasocket.com/docs/ai.md](https://viasocket.com/docs/ai.md).

## Agent tools

Your own AI agent acting in the apps each user connected: four tools that find, connect and run any
action of those apps, on that user's own connection. Slack's Send Message, Google Sheets' Add New Row, HubSpot's Create Deal —
any of 2,300+ apps, no connector code and no OAuth on your side. The tools are plain JSON Schema, so
any agent framework takes them; LangChain, the Vercel AI SDK and the OpenAI Agents SDK have ready wrappers.

**Example projects** you can run and fork: a [Next.js chat app on the Vercel AI SDK](https://github.com/amgaurav5/viasocket-examples/tree/main/nextjs-ai-sdk-chat)
(with a Deploy to Vercel button), a [LangChain meeting-notes agent](https://github.com/amgaurav5/viasocket-examples/tree/main/langchain-meeting-notes),
a [CrewAI deal-desk crew](https://github.com/amgaurav5/viasocket-examples/tree/main/crewai-deal-desk) and
[Python quickstarts](https://github.com/amgaurav5/viasocket-examples/tree/main/python-quickstarts) for five more frameworks,
all in [viasocket-examples](https://github.com/amgaurav5/viasocket-examples).

### Try it in 5 minutes

No frontend needed: you are the end user, and the terminal connects your own Slack.

1. **Sign up** at [flow.viasocket.com](https://flow.viasocket.com) (free).
2. **Get your keys:** in your project folder, run `npx viasocket-apps setup`. It opens the browser — sign in,
   pick the workspace, click **Allow** — and writes `VIASOCKET_ORG_ID`, `VIASOCKET_PROJECT_ID` and
   `VIASOCKET_EMBED_SECRET` to `.env`.
3. **Connect an app for yourself:** `npx viasocket-apps connect slack --user me`. It opens viaSocket's
   sign-in page for Slack (and prints its link); sign in, and the command enables it.
4. **Run an agent** with `user: 'me'` and `apps: ['slack']`, as below. Ask it to post in a channel.

In your product, step 3 is the [connect popup](#browser) your users click, and `user` is each user's own id.

### The four tools

However many apps you list, the model gets four tools. Ten large apps have about 250 actions, whose definitions
fill the model's context before the user has said a word; here it reads only the ones a task needs.

| Tool | What it does |
| --- | --- |
| `viasocket_search_actions` | finds actions by what they do: the best three with their input schemas, and the ids of the others |
| `viasocket_connect_app` | tells whether the user has connected an app; when not, gives the link they connect it by |
| `viasocket_list_options` | lists the values of a field that holds an id (a channel, a sheet), from the user's own account |
| `viasocket_run_action` | checks the input and runs one action |

- **`apps` and `actions` are the limit**: nothing outside them is found, listed or run. The model never sees a
  `script_id` or an `auth_id`.
- **The user can connect an app in the chat**: the agent shows the link, and the next call works. A user with one
  connection to the app has it enabled on the first run; with several, the agent asks which account.
- **How search picks an action** is `searchStrategy`:
  - `'catalog'` (default): viaSocket's catalog search, with nothing to set up and no credits. It reads the search query
    and looks for its words in the actions of every app; those of your `apps` come first, and keywords fill in the
    rest. When it finds none of them, or does not answer within 5 seconds, keywords decide. A search usually takes under a second.
  - `'keywords'`: the words in common, on your own server: no request or wait. In our test of 32 requests over ten apps
    the right action was among the three matches 22 times (`'catalog'`: 23), and came first 16 times (19).

    When keywords decide, the answer also lists the other actions of every app, or names the apps when the list is long,
    so the agent can find the right one with a second search call. When the catalog decides, it names the other apps.
  - `async (query, candidates) => ids`: your own ranking.
- **An error from the app** (a wrong channel, a missing permission) comes back to the model as text, not as an
  exception, so one bad call does not end the run. When no answer came back at all, the text says the action may have run,
  so the agent checks before running it again.
- **Approvals**: `approve: async ({ action, input }) => true` is asked before every action runs, in any framework.
  Answer `false`, or a sentence for the model, and it does not run. `action` is `slack/Send_Message`. A framework's own
  approval rules see one tool, `viasocket_run_action`: have them read its `action` argument, not the tool's name.

**One tool per action instead.** For a few actions you know in advance, name them and each is its own tool, with no
search step: `actions: { slack: ['send-message'] }`. Name them by key (`Send_Message`, as `user.listActions` lists
them), by `action_id` or by path. The tools are `<app>_<action>` (`slack_send-message`), and an app with fields that
hold an id also gets `<app>_list-options`. `mode: 'direct'` or `mode: 'search'` sets it whatever `actions` says.

An empty list allows nothing: `actions: { slack: [] }`. Leave an app out of `actions` to allow every action it has.

> **Coming from 0.26 or earlier?** Without `actions`, you got one tool per action. Add `mode: 'direct'` to keep that.

### LangChain

New here? Start with [Try it in 5 minutes](#try-it-in-5-minutes): it gets you the three keys and a connected app.

```sh
npm install viasocket-apps @langchain/core
```

```js
import { ViaSocket } from 'viasocket-apps'
import { viasocketTools } from 'viasocket-apps/langchain'
import { createAgent } from 'langchain'

const viasocket = new ViaSocket({
  orgId: process.env.VIASOCKET_ORG_ID,
  projectId: process.env.VIASOCKET_PROJECT_ID,
  secret: process.env.VIASOCKET_EMBED_SECRET
})

const tools = await viasocketTools(viasocket, {
  user: 'user_123', // the uniqueIdentifier the user connected their apps under
  apps: ['slack', 'google-sheets']
})

const agent = createAgent({ model: 'anthropic:claude-sonnet-5-5', tools })
await agent.invoke({ messages: [{ role: 'user', content: 'Post our Q3 numbers in #finance' }] })
```

What the agent gets, and how to change it: [The four tools](#the-four-tools).

Needs `@langchain/core` 0.3 or later.

### Vercel AI SDK

The same tools for the [AI SDK](https://ai-sdk.dev), keyed by name as `generateText`, `streamText` and
agents take them. New here? Start with [Try it in 5 minutes](#try-it-in-5-minutes).

```sh
npm install viasocket-apps ai @ai-sdk/anthropic
```

```js
import { ViaSocket } from 'viasocket-apps'
import { viasocketTools } from 'viasocket-apps/ai-sdk'
import { generateText, stepCountIs } from 'ai'
import { anthropic } from '@ai-sdk/anthropic'

const viasocket = new ViaSocket({
  orgId: process.env.VIASOCKET_ORG_ID,
  projectId: process.env.VIASOCKET_PROJECT_ID,
  secret: process.env.VIASOCKET_EMBED_SECRET
})

const tools = await viasocketTools(viasocket, {
  user: 'user_123', // the uniqueIdentifier the user connected their apps under
  apps: ['slack', 'google-sheets']
})

const { text } = await generateText({
  model: anthropic('claude-sonnet-5-5'), // any model the AI SDK supports
  tools,
  stopWhen: stepCountIs(5),
  prompt: 'Post our Q3 numbers in #finance'
})
```

Needs `ai` 5 or later.

### Mastra

[Mastra](https://mastra.ai) agents take AI SDK tools as they are, so `viasocket-apps/ai-sdk` is all it needs:

```js
import { Agent } from '@mastra/core/agent'
import { ViaSocket } from 'viasocket-apps'
import { viasocketTools } from 'viasocket-apps/ai-sdk'

const viasocket = new ViaSocket({
  orgId: process.env.VIASOCKET_ORG_ID,
  projectId: process.env.VIASOCKET_PROJECT_ID,
  secret: process.env.VIASOCKET_EMBED_SECRET
})

const agent = new Agent({
  id: 'ops-agent',
  name: 'Ops agent',
  instructions: 'Keep the team updated in Slack.',
  model: 'openai/gpt-6-luna',
  tools: await viasocketTools(viasocket, { user: 'user_123', apps: ['slack', 'google-sheets'] })
})
```

### OpenAI Agents SDK

The same tools for the [OpenAI Agents SDK](https://openai.github.io/openai-agents-js/), as function tools.

```sh
npm install viasocket-apps @openai/agents
```

```js
import { Agent, run } from '@openai/agents'
import { ViaSocket } from 'viasocket-apps'
import { viasocketTools } from 'viasocket-apps/openai-agents'

const viasocket = new ViaSocket({
  orgId: process.env.VIASOCKET_ORG_ID,
  projectId: process.env.VIASOCKET_PROJECT_ID,
  secret: process.env.VIASOCKET_EMBED_SECRET
})

const agent = new Agent({
  name: 'Ops agent',
  instructions: 'Keep the team updated in Slack.',
  tools: await viasocketTools(viasocket, { user: 'user_123', apps: ['slack', 'google-sheets'] })
})
const result = await run(agent, 'Post our Q3 numbers in #finance')
```

In `direct` mode the SDK turns `-` in a tool name into `_` (`slack_send_message`, `slack_list_options`); an id
field's description names the list-options tool the same way. The tools are not strict: an action's form has
optional fields and open objects. Needs `@openai/agents` 0.1 or later. Python: `viasocket.openai_agents`.

### Python

The same tools for Python agents (LangChain, CrewAI, LlamaIndex, Google ADK, the OpenAI Agents SDK, Haystack and Pydantic AI) are the PyPI package
[`viasocket`](https://pypi.org/project/viasocket/), from the same catalog and with the same names:

```sh
pip install "viasocket[langchain]"     # or [crewai], [llamaindex], [adk], [openai-agents], [haystack], [pydantic-ai]
```

```python
from viasocket import ViaSocket
from viasocket.langchain import viasocket_tools

tools = viasocket_tools(viasocket, user="user_123", apps=["slack", "google-sheets"])
```

Its README: [python/README.md](python/README.md).

### Any other framework

`agentTools(viasocket, options)` takes the same options and gives each tool as `{ name, description,
parameters, invoke }`: `parameters` is a JSON Schema and `invoke(input)` answers a string for the
model. Wrap them the way your framework takes a tool, for example the OpenAI Agents SDK:

```js
import { tool } from '@openai/agents'
import { agentTools } from 'viasocket-apps'

const tools = (await agentTools(viasocket, { user: 'user_123', apps: ['slack'] })).map((t) =>
  tool({ name: t.name, description: t.description, parameters: t.parameters, strict: false, execute: (input) => t.invoke(input) })
)
```

The same list works with Mastra, the Claude Agent SDK or a plain
tool-calling loop.

## MCP servers your users make

When your users build agents or AI products inside your product, each can have MCP servers of its own: an MCP URL
they add to Claude, ChatGPT, Cursor or another agent, with the tools they chose behind it. `user.mcp` makes them from
your server, signed by your embed secret; every server, skill and prompt is that user's alone, and they see no other
user's, nor yours. (Your product's own single server is the command-line `mcp` above.)

```js
const user = viasocket.user(String(userId))
const { ids, url, changes } = await user.mcp.sync(
  {
    name: 'Order desk',
    instructions: 'Looks up and refunds orders. Start with get_order.',
    login: { mode: 'api-key', validationUrl: 'https://api.example.com/me' },
    tools: [
      {
        name: 'get_order',
        description: 'Gets one order by its id.',
        api: { url: 'https://api.example.com/orders/{{id}}', method: 'GET', tokenPrefix: 'Bearer' },
        inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'The order id' } }, required: ['id'] }
      }
    ]
  },
  savedIds // what the last sync returned for this server, or nothing the first time
)
// save `ids` with the user's agent; show them `url`
```

- **The definition** is the shape of `viasocket.mcp.json` without `slug`: name, instructions, branding, login (`none`,
  `api-key` or `oauth`), tools, skills and prompts.
- **`ids`** are what make the next `sync` update instead of duplicate: keep them per server in your database. If
  `sync` throws, `error.ids` holds what it made so far; save those too.
- **`user.mcp.list()`** gives the user's servers with their URLs; **`user.mcp.remove(ids)`** deletes one with its tools,
  skills and prompts; **`user.mcp.call(method, path, body)`** is any other call of the
  [management API](https://mcp.viasocket.com/api-reference.md), as that user.
- Each user's servers are on an account of their own, apart from yours and every other user's. A slug and a custom
  domain are for your product's own server.

## AI memory

What your AI remembers about each user — their rules, facts and corrections — and what a team or
customer account knows. Recall before answering, learn after:

```js
const user = viasocket.user('maya', { memorySpaces: { 'teams/acme': 'append' } }) // shared spaces: optional

const { me } = await user.memory.token() // the user's own space; viaSocket names it
const recalled = await user.memory.call('POST', '/search', { query: message })
const reply = await user.ai.send({ threadId, message, prompt: `${BASE_PROMPT}

${recalled.prompt}` })
await user.memory.call('POST', '/learn', {
  space: me,
  messages: [{ role: 'user', content: message }, { role: 'assistant', content: reply.content }],
  source: { type: 'thread', id: reply.threadId }
})
```

`memory.call` takes any path of the memory service and reuses one memory token until it runs out.
Every path, body and reply is in
[memory-api.viasocket.com/guide.md](https://memory-api.viasocket.com/guide.md).

## Login and organisations

Sign-up, login, profiles, team members and organisations with roles, from 36Blocks (free up to 1,000
users): its screens run in the browser, and your server makes these calls with the signed-in user's
`proxy_auth_token`, which the login callback hands you. Keep the token in an HTTP-only cookie.

```js
const me = await viasocket.login.details(proxyAuthToken)
// { id, name, email, companies: [{ id, name, roleId, roleName }], currentCompany: { id, role, permissions } }
const user = viasocket.user(String(me.id)) // the login decides whose connections and flows they are

const { jwt } = await viasocket.login.switchCompany(proxyAuthToken, companyId) // the session for that organisation
await viasocket.login.logout(proxyAuthToken) // then clear your cookie
```

The screens, the callback and the setup are in
[viasocket.com/docs/skill/login-and-orgs.md](https://viasocket.com/docs/skill/login-and-orgs.md).

## Methods

| Call | What it does |
| --- | --- |
| `viasocket.user(id, { memorySpaces })` | Scope every call below to one end user. `memorySpaces` grants shared AI-memory spaces (`{ 'teams/acme': 'append' }`); omit it for none. |
| `user.token()` | Signed embed token for that user; hand it to the frontend. |
| `user.listActions(app, { type })` | The app's actions and triggers by its slug (`'gmail'`): each one's `key`, published `version`, every version, and `pauses` (why a flow waits after a step with it: `intervention`, `delay`, `async`, or `null`; an action that waits belongs in a flow step), plus the app's `serviceId`. What every call below names things by. Cached 10 minutes. |
| `user.connectLink(app, { returnTo, state, actions, skipActionSelection, limitToActions, fixedFields, fixedFieldsTitle, fixedFieldsText, authId })` | A link this user connects the app by, as `{ url, expiresAt }`: send their browser to it, they sign in on viaSocket's pages and come back to `returnTo` with `?app=<slug>&auth_id=<id>` (your `state` unchanged; `error=<message>` or `status=cancelled` instead). No script, popup or token in the browser. One user, 15 minutes, one use: make a fresh one per click. Find the `auth_id` in `listConnections()` before saving it. Without `returnTo` (a chat bot, a command line: no page to come back to) the user ends on viaSocket's own "connected" page, and the new connection is in `listConnections()`. |
| `user.serviceIdFor(app)` | The app's `service_id` by its slug, read from the listing: what the connect popup takes. |
| `user.enable(app, authId)` | Turn a connection into a `scriptId` for running the app's actions. Once per connection. `app` is the slug (a `service_id` still works, but that flow then takes only version ids). |
| `user.findEnabled(app)` | The `scriptId` if this app is already enabled, else `null`. Call before `enable`. |
| `user.listOptions(app, action, { fieldKey, authId, existingFields, search, paginate, version })` | The values a field accepts, as `{ options, paginate, hasMore, message }`: send `paginate` back for the next page, `search` for what the user typed. The id-based form `listOptions(actionVersionId, params)` still works; it cannot search or page. |
| `viasocket.runAction(scriptId, action, inputData, { version, customCode })` | Run one action by its key (`'Send_Email'`), optionally pinned to a version (`'v55'`). Returns the app's own response; a failure throws with the app's message and its status in `error.body.errorMsg`. An `action_version_id` is still taken in place of the key. |
| `viasocket.runCode(scriptId, code, inputData, { action, version })` | Run your own JavaScript with the user's connection: `context.inputData`, `context.authData`, `axios` and `fetch` with the credentials attached. Name an `action` to get its helper functions in scope. |
| `viasocket.catalog.search(key)` | The best 30 apps for what the user typed, as `{ serviceId, name, iconUrl, description }`. No token. |
| `viasocket.catalog.list({ limit, offset, category })` | Every app, most used first, 200 a page; an empty page ends it. Drop apps whose `versions()` is `null` or empty. No token. |
| `viasocket.catalog.versions(serviceId)` | One app and every published action and trigger of it, as `{ service, actions, triggers }`. Each action has `action_id` and `action_version_id`, each trigger `trigger_id` and `trigger_version_id`, named as the calls take them: the version id for `runAction`, `listOptions` and `subscribe`; the other for `connect`, automations and the prebuilt UI. `versionid` is the published version (`V107`). `input_schema` is the form schema. `null` for an unknown id. No token. |
| `viasocket.catalog.serviceIdFor(slug)` | The `service_id` of the app with this slug (`slack`, `google-sheets`). Exact and case-sensitive; an unknown slug throws. Cached. No token. |
| `viasocket.catalog.versionIdFor(serviceId, event, version?)` | Deprecated: name actions by key with `user.listActions` instead. The version id the id-based routes take, for one event. |
| `viasocket.catalog.listBuiltIn()` | The built-in plugs (Run AI Model, Pause Workflow, Memory, scraping, GST…): every plug tagged `SDK`, with its actions and whether it needs a sign-in. No token. |
| `viasocket.sampleEvent(triggerId, authId, authType?, inputData?)` | One real event of a trigger for one connection: what a handler reads at `context.req.body`. Takes the `trigger_id`; `authType` (`service.auth_type`) may be left out. Map from this, never from `sample_output`. |
| `user.subscribe(app, trigger, { authId, inputData, version, code \| webhook, meta })` | Subscribe to an app event, by the app's slug and the trigger's key, with a handler we run per event. Returns `{ scriptId, hookUrl, … }`. The id-based form `subscribe(triggerVersionId, params)` still works. |
| `user.updateSubscription(scriptId, { code, meta })` | Change a live subscription in place. |
| `user.createFlow({ title, description })` | An empty automation for this user; answers its `scriptId`. One flow per automation: create it once, send every change to it. |
| `user.setTrigger(scriptId, trigger)` | What starts it: `{ triggerType: 'webhook', runOncePerItem, arrayKey, transformCode, customResponse }`, `{ triggerType: 'cron', cronStatement, timezone }` or `{ triggerType: 'plugin', triggerId, authId, inputData }`. Answers the saved trigger, with `webhookUrl` for a webhook. |
| `user.saveSteps(scriptId, steps)` | Replaces every step (`{ stepname, code, serviceActionFunctions: [{ name, authId, actionId }] }`) and publishes the flow. A step left out is deleted: `readFlow` first when editing. |
| `user.readFlow(scriptId)` | The flow as saved: trigger, every step with its code, variables, version. |
| `user.runHistory(scriptId, { page, limit })` | The flow's runs of the last 30 days, newest first: `status`, `requestTimestamp`, `output`, `console`, `steps`. Runs appear about a minute after they happen. |
| `user.listFlows()` | Every enabled app, subscription and automation this user has, each `active`, `paused` or `deleted`. |
| `user.setFlowStatus(scriptId, n)` | Pause (`2`), resume or restore (`1`), or delete (`0`) one flow. Setting the state it is already in succeeds. |
| `user.disableFlow(scriptId)` / `user.enableFlow(scriptId)` / `user.deleteFlow(scriptId)` | Pause, resume, delete. |
| `user.renameFlow(scriptId, { title, description, meta })` | Rename a flow; `meta` comes back as `metadata` in the prebuilt UI's events. |
| `user.listConnections()` | Every app this user has connected: `id` is the `auth_id` (no `identifier` key), with `service_id`, `service_name`, `connection_label` and `isExpired`; `isExpired: true` means reconnect it in place with `connect({ authId })`. |
| `user.revokeConnection(authId)` | Disconnect an app. Pause its flows first. |
| `user.ai.send({ message, threadId, prompt, tools, mcpServers, attachments, responseType, model, service, apikey, delivery, webhook })` | One message to the assistant we run for this user. Returns `{ threadId, messageId, content, finishReason }`; `{ threadId, messageId, channel }` with `delivery: 'rtlayer'`; `{ threadId, messageId }` with `delivery: 'webhook'` (the answer is POSTed to `webhook.url`); an async iterable of events with `delivery: 'stream'`. `apikey` runs the call on your own provider key. |
| `user.ai.threads()` / `user.ai.history(threadId, { page })` | This user's threads, newest first (`title` is `null` until the AI writes it); one thread's messages, 40 exchanges a page. |
| `user.ai.rtlayerToken()` | A 48-hour subscribe token for the browser, with the `channelPrefix` every thread's channel starts with. |
| `user.memory.token({ expiresIn })` | A fresh AI-memory token, `{ token, url, mcpUrl, me, spaces, expiresIn }`; 60 to 86400 seconds, default 3600. Take a short one for an AI's tool headers or an agent. |
| `user.memory.call(method, path, body)` | One call to the memory service as this user (`'POST', '/search', { query }`). Returns its reply; the token is reused and renewed for you. |
| `viasocket.login.details(proxyAuthToken)` | The signed-in 36Blocks user, their organisations, and the current one with their role and `permissions`. A bad or ended session throws a `ViaSocketError` with status 401. |
| `viasocket.login.switchCompany(proxyAuthToken, companyId)` | Moves the session to another of the user's organisations; returns `{ jwt, reply }`, the JWT being that organisation's session. |
| `viasocket.login.logout(proxyAuthToken)` | Ends the 36Blocks session. |
| `signEmbedToken({ orgId, projectId, uniqueIdentifier, secret, memorySpaces })` | The signing step on its own, if you want it without a client. |

**Upgrading to 0.17:** apps are named by slug and actions by key, so no ids are copied into code:
`user.enable('gmail', authId)`, `viasocket.runAction(scriptId, 'Send_Email', input, { version: 'v55' })`,
`user.listOptions('gmail', 'Send_Email', { …, search, paginate })`, `user.subscribe('gmail', 'New_Email_Arrives', …)`.
Every id-based call still works as it did. An app enabled with a `service_id` before 0.17 has a flow that
takes only `action_version_id`s: pass the version id to `runAction` for it, or enable the app again by its slug.
`listOptions` now answers `{ options, paginate, hasMore }`; `offset` stays as an alias of `paginate`.

**Upgrading from 0.6:** `disableFlow` now pauses a flow (status `2`). In 0.6 it sent status `0`,
which deletes — a deleted flow is still listed as `deleted` and `enableFlow` restores it.
`findEnabled` now also returns a paused app.

## Events

Subscribing to an event means telling us **what to do when it fires**. That is `code`: a handler we
run on viaSocket's servers per event, with the event in `context.req.body`. Your server is not in
the path. Most often the handler runs an action in another app the user connected — the run URL
takes no token, the `script_id` is the credential — or calls your own API with your own auth header
baked in. It is a string executed away from your process, so it must stand alone: no imports,
nothing from your codebase; `axios`, `fetch` and `context` are in scope.

```js
// A string, not a function: it runs on viaSocket's servers each time the event fires.
// In scope there: axios, fetch, context. The event the app sent is context.req.body.
// ${…} are YOUR variables, baked in per user when you subscribe.
const handler = `
  const event = context.req.body
  const response = await fetch("https://flow.sokt.io/func/${slackScriptId}", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "Send_Message",
      version: "v107",
      // Slack Send Message v107's inputData; the keys of event come from a real sampleEvent
      inputData: {
        destination: { messageto: "channel", channel_id: ["${channelPickedAtSetup}"] },
        markdown_content: "New mail from " + event.from + ": " + event.subject
      }
    })
  })
  const result = await response.json()
  // Envelope { success, data }, or the action's own body: throw so the run history shows the failure.
  if ("data" in result ? !result.success : result.success === false) throw new Error(result.message || "action failed")
  return result
`

await user.subscribe('gmail', 'New_Email_Arrives', { authId, inputData: {}, code: handler, meta: { user_id: uniqueIdentifier } })
```

`webhook` is the edge case: a public, unauthenticated URL of yours that we POST every raw event to.
Use it only when that is what you want, and never both.

Some triggers are polled rather than pushed. For those, `inputData` may carry `scheduledTime`, the
minutes between checks, as a string: `"5"` or `"15"`.

Every failure — a non-2xx status or a body with `success: false` — throws a `ViaSocketError`
carrying the API's own `message`, the HTTP `status`, and the parsed `body`.

## Rules the API holds you to

1. **The secret and the token stay on the server.** The frontend gets a token per popup, nothing more.
2. **A `scriptId` is a credential.** Anyone holding it can run that app as that user.
3. **Ids are fetched, never guessed.** Spreadsheet ids, channel ids, repository ids all come from `listOptions`;
   action keys and versions from `listActions` or the app's page, never typed from memory.
4. **`existingFields` is not optional when a field depends on another.** Options are scoped by it.
5. **One `uniqueIdentifier` per end user, forever.** Connections and subscriptions are isolated by it.
6. **Enable only for actions, and check `findEnabled` first.** Subscriptions need just the connection.

## Environments

Defaults target production: `https://flow-api.viasocket.com` for the API and
`https://flow.sokt.io` for running actions. Pass `apiBaseUrl` / `runBaseUrl` to point elsewhere,
and `scriptUrl` to `connect()` for a non-production connect script — the script picks its own API
and auth hosts from the origin it is served from, so that is that stack's copy
(`https://dev-flow.viasocket.com/connect.js`).

## License

MIT
