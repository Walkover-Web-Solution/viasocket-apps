# The prebuilt UI: viaSocket’s integration screens in your product

Back to the skill: ../../SKILL.md

Contents: 1. Mount it; 2. Configure it; 3. Flow events; 4. Use what they built; 5. Manage what users built; Finished when; When it goes wrong; Older pages: floating overlays

The functions named here (`listFlows`, `setFlowStatus`, `renameFlow`) are in the module of apps-api.md

A product can show its users viaSocket’s own integration screens instead of drawing its own: every app viaSocket
connects to, Connect, each action’s form, and the user’s flows with their runs. Users build their automations there
and viaSocket runs them. The product mounts the screens in a box on its page with a per-user embed token, and hears
of each flow through an event. The screens share the ids, token, connections and flows of the Apps API, so a product
can use both.

Related pages:

- The ids: ../setup.md. The embed token and `serviceIds`: the token endpoint in ../connect.md
- The product drawing its own screens instead: product-integrations-page.md. Moving off these
  screens one feature at a time: ../going-native.md
- An assistant whose tools are the product’s own endpoints (not `chatbot: true`): ai.md

## 1. Mount it

The component fills the element it is given. The product’s own UI owns that box (a page, tab, drawer or modal) and
opens and closes it.

```html
<div id="integrations" style="height: 640px"></div> <!-- needs a height -->
<script src="https://embed.viasocket.com/prod-embedcomponent.js"></script>
<script type="module">
  // Per user, per page load, from the token endpoint; ?apps= adds the serviceIds that `open` / filteredServices take.
  const { token: embedToken, serviceIds } = await fetch("/api/viasocket/token?apps=<app_slug>").then((r) => r.json())
  const embed = viaSocket.mount({
    embedToken,
    parent: "#integrations",
    config: {}
    // open: { serviceId: serviceIds["<app_slug>"] } | { actionId } | { triggerId } | { flowId } | { templateId }
  })
  embed.on("flow", (flow) => { /* section 3 */ })
</script>
```

- `viaSocket.mount({ embedToken, parent, config, open? })` mounts it in `parent` (an element or a selector) and returns
  `embed`. Once per box.
- `embed.update(config)` changes the config live, with no reload.
- `embed.on(event, fn)` listens for `"flow"` (section 3), `"ready"` and `"error"`.
- `embed.open(flowId?, options?)` moves to a flow, or to one of the places below.
- `embed.destroy()` removes it, when the product’s drawer or modal closes.

### Where it opens

Without `open` it shows the user’s flows or the app list (`showEnabled`, section 2). `open: { … }` on `mount`, or
`embed.open(flowId, options)`, opens it on one of these. With `embed.open` a flow’s id is the first argument, and
`config` is not taken. A flow made with the Automation API (automations.md) opens by its `script_id` too.

- `flowId` (string): Open one flow instead of the list.
- `flowHitId` (string): With a flow id (`flowId` on `mount`, or `embed.open`’s first argument): open that flow on one
  run’s log.
- `dummy_payload` (object): Sample JSON, so users get suggestions while mapping fields.
- `meta` (string): Data saved with a new flow, or with one that has none yet, such as the user’s plan or a source tag.
- `create_default_flow_with_api` (boolean): Create and open a new flow that runs when the product POSTs to its URL, with
  one HTTP request step to fill in.
- `create_default_flow_with_function` (boolean): Create and open a new flow that runs when the product POSTs to its URL,
  with one code step to fill in.
- `templateId` (string): Create a flow from a template and open it.
- `serviceId` (string): Open one app: `serviceIds["<app_slug>"]` from the token endpoint, passed whole.
- `actionId` (string): Open one action’s form, in a new flow that the product’s POST starts. The action’s `action_id`
  from the app list (not its version id). The `initiated` event carries the new flow’s id.
- `triggerId` (string): Open one trigger’s form, in a new flow that starts from that event in the user’s app. The
  trigger’s `trigger_id` (not its version id).
- `configurationJson` (object): Prefill the connection and the fields (section 4c).
- `configurationJsonEncrypted` (string): `configurationJson`, encrypted on the server (section 4c). Use it in
  production.
- `embed_in_llm` (boolean): Turn agent-tools mode (`chatbot`) on or off for this opening.
- `config` (object): any key from section 2, on `mount` only.

**Only the form:** `showEnabled: false` and `hideadvancedflowbutton: true`, opened on an action or a flow, show just
the title, the form and Publish. This suits a product whose own UI surrounds the box and reopens saved flows by id.

## 2. Configure it

`config` on `mount`, or `embed.update(config)`, sets these keys. A key the code leaves out keeps the value saved on
the dashboard, or else its default; nothing has to be set on the dashboard.

- `pageheading` (default `"Integration"`): The noun for one thing a user builds, used in every title ("Add New
  {pageheading}"). A noun, not a sentence.
- `pagesubheading` (default `"Enhance your experience with a diverse range of powerful integrations."`): The line under
  the app list’s title and in the empty state.
- `showSubHeading` (default `true`): `false` hides that line.
- `helpdoclink`, `helpdoctitle` (default none): A help link at the top right, opened in a new tab. Set both or neither.
- `showEnabled` (default `true` on new embeds, `false` when nothing is saved): `true` opens on the user’s list of flows,
  which also shows flows made with the Apps API (to keep those out, use `false` or a second embed). `false` opens on the
  app list, with no Back button inside a flow.
- `filteredServices` (default `{}`, every app): Show only these apps and events:
  `{ [serviceIds["<app_slug>"]]: { "<action_id or trigger_id>": true } }`. An app shows when one of its events is
  listed.
- `hideApps` (default `false`): Hide the app list (search and grid). Templates and cards stay.
- `hideWebhook` (default `false`): Hide the "Webhook" and "Repeater/Scheduler" cards.
- `hideApi` (default `false`): Hide the "HTTP/API Request" card.
- `hideFunction` (default `false`): Hide the "Custom Logic (JS)" and "Add Custom {pageheading}" cards.
- `showAskAItoFlow` (default `false`): An "Ask AI" button by the search, which drafts a flow from a description.
- `showTemplates`, `templatesHeading` (default `false`, none): A row of templates under the app list, with that heading.
- `chatbot` (default `false`): Agent-tools mode (section 4b): "Fill with AI" on each field, a "Tool settings" menu, and
  a name and description step on first publish.
- `llm_referring_text` (default `"Fill with AI"`): With `chatbot`: the label of that "Fill with AI" checkbox.
- `serviceId`, `serviceName`, `serviceType` (default `"webhook"`, `"webhook"`, `"trigger"`): The product’s own connector
  as the first app (section 4c): `serviceIds["<your connector’s slug>"]`, that slug, and `"both"`. `serviceId` works
  only with `serviceType: "both"`.
- `directFlow` (default `false`): Skip the list and open a new flow. Use it with `serviceId` or a single
  `permittedEvents` entry.
- `permittedEvents` (default `"all"`): With the product’s connector: the events of it a flow may start from
  (`unpermittedEvents`: the ones it may not).
- `hideadvancedflowbutton` (default `false`): Hide the switch to the multi-step editor inside a flow.
- `themeJson` (default none): CSS variables of the UI, e.g.
  `{ "--primary-color": "#1B3FA0", "--font-family": "Inter" }`.

To show only some apps, set `filteredServices`, and `open: { serviceId }` for the main one:

```js
embed.update({ filteredServices: { [serviceIds["<app_slug>"]]: { "<action_id>": true } } })
```

## 3. Flow events

Each change to a user’s flow reaches `embed.on("flow", fn)` as one object. The same object is also posted to the
page’s window: a product that listens there instead checks `event.origin === "https://embedfrontend.viasocket.com"`
first. Handle each event in one of the two places, not both.

```js
embed.on("flow", (flow) => {
  switch (flow.action) {
    case 'published': case 'updated': /* save it under flow.id (section 4) */ break
    case 'paused':                    /* stop using it */ break
    case 'deleted':                   /* drop it */ break
    case 'initiated':                 /* a draft with no live URL; keep flow.id to reopen it */ break
  }
})
```

The events, by `action`, with the flow’s `status` after each:

- `initiated` (`drafted`): A user started a flow, or paused one never published. It has no live URL.
- `published` (`active`): A user published the flow, or resumed or restored it.
- `updated` (`active`): A published flow was edited or renamed.
- `paused` (`paused`): Stop calling its URL until it is active again.
- `deleted` (`deleted`): Drop what you saved for it.

The fields of each event:

- `webhookurl`: The URL that runs the flow. Save the one the backend reads itself (section 4a), not this browser copy.
- `action`: The event, from the list above.
- `status`: The flow’s state after it: `drafted`, `active`, `paused` or `deleted`.
- `id`: The flow’s id (`script_id`). It stays the same across the flow’s events: save what you keep under it.
- `title`: The flow’s title, as the user typed it.
- `description`: The flow’s description, as the user typed it.
- `payload`: What the flow reads from its request, as `{ body, query }` (and `headers` when it reads one), with
  placeholder values: send `payload.body` as the JSON body, `payload.query` as the query string and `payload.headers` as
  headers.
- `sampleDataFromTriggerInBody`: Sample trigger data, useful for showing your users an example.
- `mcpToolJson`: MCP tool definition (name, description, inputSchema, and annotations when the user set them) for this
  flow.
- `openaiToolJson`: The same schema shaped as an OpenAI function tool.
- `outputSchema`: JSON Schema of the flow’s response, when the user set one (section 4b).
- `staticVariables`: Static variables saved on the published flow.
- `detailedUsedVariables`: Detailed breakdown of the variables the flow consumes.
- `serviceIcons`: Icon URLs of the apps used in the flow, for rendering it in your own UI.
- `metadata`: The `meta` passed when opening, or later through `renameFlow` (section 5).

### On the product’s server

The product’s server can hear of the same changes. Save a URL as `webhook` in the embed project’s settings `config`:
on the dashboard’s Prebuilt UI guide (“Get notified on your server”), or from code as
../alerts.md, “Save the addresses”, says. That URL gets a POST
`{ webhookurl, payload, action, id, title, description, state }` on each event. The body names no user: `state` is
the `state` claim of the user’s embed token, if it has one. Each POST is sent once and is not signed.

## 4. Use what they built

What the product does with a published flow depends on the config. A flow’s URL runs the user’s apps: keep it on the
server, like a credential.

### a. The product’s code runs the flow (default config)

On `published` or `updated`, the page sends `flow.id` to the product’s backend. The backend reads that flow itself
rather than trust a URL from the browser: in `listFlows(userId)`, the entry with that `id` gives its `status` and its
`webhook` URL. It saves the URL and the event’s `payload` for the user. When the event happens in the product, it
POSTs to that URL:

```js
// flow.webhookurl is always https://flow.sokt.io/func/<flow_id>
const res = await fetch(storedWebhookUrl, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(bodyShapedLikePayloadBody) // flow.payload.body; flow.payload.query goes in the URL
})
// res body = the flow’s output
```

### b. The flows are tools for the product’s AI agent (`chatbot: true`)

On `published` or `updated`, save `flow.openaiToolJson` or `flow.mcpToolJson`, and the flow’s URL read as in a, under
`flow.id`, and register the tool for that user. A rename comes as `updated`, so replace the tool; on `paused` or
`deleted`, remove it. When the model calls the tool, POST its arguments to the URL and return the response body.
Every flow event carries both tool objects, in any mode.

- `openaiToolJson` = `{ type: "function", function: { name, description, parameters } }`; `mcpToolJson` =
  `{ name, description, inputSchema, annotations? }`.
- `name` is the flow’s title reduced to `[A-Za-z0-9_]`, at most 60 characters. The schema is exactly the body the flow
  expects. `annotations` (MCP hints such as `readOnlyHint`) appear only when the user set them; register them as they
  are.
- `flow.outputSchema`, when set: add it to the MCP tool and return `structuredContent` matching it, since MCP clients
  reject a tool with an output schema and no structured content. Without it, return text.
- A user either gives the agent a whole app (one tool per app, with the arguments `instructions`, `action_name` and
  `thread_id`) or sets up one action (one tool per action, its arguments the fields the user left open).
- viaSocket’s own AI (ai.md, “Ask”) takes no tool objects: register the flow as a `flow` tool
  on that user’s MCP server (../mcp-users.md) and pass the server’s URL in `mcp_servers`.

### c. The product itself is the first app (`serviceId` = its connector)

viaSocket runs these flows, so the product saves nothing; the events only keep its own UI up to date. The connector
(the product listed as an app) must be published in the Developer Hub (../plugs.md). Use its
own slug, never a public app’s.

To prefill what the product already knows, pass `configurationJson` when opening (`actionId` instead of `serviceId`
opens one action’s form):

```js
embed.open(undefined, { serviceId: serviceIds["<your connector’s slug>"], configurationJson: { /* shape below */ } })
```

```js
// configurationJson: the connection, then the fields of each action, keyed by its action_id
{
  authValues: { api_key: "your_api_key_here", workspace_id: "workspace_123" }, // the app’s credentials
  "<action_id>": { inputValues: { /* pre-filled fields */ } }
}
```

In production pass `configurationJsonEncrypted` instead, so credentials never cross the browser in clear. It is the
same JSON, encrypted on the server: base64(salt[16] ‖ iv[16] ‖ AES-256-CFB ciphertext), key = PBKDF2-SHA256(secret,
salt, 100000, 32 bytes). The secret is the **workspace’s own key**, on its Configuration page. A project secret, such
as the `VIASOCKET_EMBED_SECRET` that setup writes, fails with 400 “Invalid plugin data”.

```js
import crypto from 'node:crypto'
function encryptConfiguration(configurationJson, secret) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(16)
  const key = crypto.pbkdf2Sync(secret, salt, 100000, 32, 'sha256')
  const cipher = crypto.createCipheriv('aes-256-cfb', key, iv)
  const data = Buffer.concat([cipher.update(JSON.stringify(configurationJson), 'utf8'), cipher.final()])
  return Buffer.concat([salt, iv, data]).toString('base64')
}
```

The dashboard’s Prebuilt UI guide has the same function in Python, Java, PHP and Ruby.

## 5. Manage what users built

`listFlows`, `setFlowStatus` (pause `2`, delete `0`, resume or restore `1`) and `renameFlow` (its `meta` becomes the
event’s `metadata`): ../manage.md.
To hear on the product’s server when a user’s flow fails: ../alerts.md.

## Finished when

1. With a test user’s token, the UI rendered in the product’s box.
2. A flow published as that user reached the handler as `published`.
3. What section 4 says for this config worked: the POST, the tool call, or the flow started by the product’s event.
4. Pausing that flow in the UI reached the handler as `paused`.
5. It also resolves the ids in `open` and `filteredServices`.

## When it goes wrong

- **“Could not load”, or an empty box:** the token was signed with the wrong secret or lacks a claim (`org_id`,
  `project_id`, `unique_identifier`); the box has no height; or a script tag’s `config` is not valid JSON in single
  quotes.
- **It floats over the page:** no `parent` was given and the dashboard saved a floating `type`. Pass `parent`.
- **A config key seems ignored:** the dashboard saved it and the code never set it; check the `config` passed to
  `mount`. `serviceId` also needs `serviceType: "both"`.
- **`open` lands on the app list with an error, or on an unknown app or an empty box:** `actionId` or `triggerId` is a
  version id, or the event is not published; `serviceId` is a slug, name or composed id (`rowbu58rc_gmail`) instead of
  `serviceIds[slug]` from the token endpoint.
- **No flow event arrives:** a window listener checks the wrong origin, or was added after the user published.
- **A user cannot see their flows:** the same person got a different `unique_identifier`.
- **The POST to a flow URL fails:** the body or query does not match `payload.body` / `payload.query`, or the flow is
  paused (400 “Flow is currently paused”) or deleted.
- **The product’s connector does not appear:** it is not published in the Developer Hub, or `serviceId` came from a
  public app’s slug.

## Older pages: floating overlays

Older pages let the script float the UI over the page (a slider or popup) and toggle it with
`viaSocket.init({ embedToken, config })`, `viaSocket.open()` and `viaSocket.close()` (older globals: `openViasocket`,
`handleclose`). They still work; new code mounts the component in its own drawer or modal. Older pages also load it
from one script tag:

```html
<script id="viasocket-embed-main-script" src="https://embed.viasocket.com/prod-embedcomponent.js" embedToken="…" parentId="integrations" config='{"type":"all_space"}'></script>
```

`config` there is JSON in single quotes; with `parentId` it must say `"type": "all_space"`, or the UI floats. Keys only
the floating mode reads:

- `type` (default `"right_slider"`, or `"all_space"` with a `parent`): Anything but `all_space` floats, hidden until
  `viaSocket.open()`.
- `height`, `heightUnit`, `width`, `widthUnit` (default `100 %`, `40 %`): The size of the floating UI.
- `buttonType`, `buttonName` (default `"custom"`, `"Integrations"`): `default` adds a floating open button with that
  label.
- `backdrop` (default `false`): Dim the page; a click outside closes it.

END OF PAGE
