# The product's own automations: one action now, or a workflow

Back to the skill: https://viasocket.com/docs/skill.md

Contents: The calls; One action now; Building a workflow; Step code; Finished when

Sometimes the product itself needs work done in an app: a message in the team's Slack now, a row in a sheet, or a
workflow that runs every morning, on every new lead, or whenever the product's code calls it. These automations
belong to the product, not to one of its users. They live in the developer's own viaSocket workspace (its default
project `proj<org_id>`, not the embed project) and use the apps the developer connected there. viaSocket handles
each app's sign-in and tokens, and keeps every run under Automations at https://flow.viasocket.com.

"The calls" lists every call this page uses. Then it covers two jobs:

- **Run one action, once, now:** like posting in the team's Slack or adding a row, and the work ends there. Read
  "The calls", then "One action now".
- **A workflow that runs again and again:** one trigger (an app's event, a schedule, or a web address the product's
  code calls) and ordered JavaScript steps that call actions in the developer's apps. The calls name it a flow.
  viaSocket runs it and keeps its history. Read "The calls", then "Building a workflow" and "Step code".

"Finished when" says what the report must show for either.

**What Save Steps writes.** JavaScript steps: a branch is an `if` inside a step's code, and an app's action is a call
from a step's code. It publishes at once, with no draft. That is the shortest way to a working flow. The editor's
other kinds of step (an if/else block, an app action, an API call or a variable as its own step) and a draft to
review are on edit-flows.md, which changes one step at a time. A flow that was
built in viaSocket's editor is changed there, because Save Steps would replace its steps.

The other two kinds of automation have their own pages. One per end user, on that user's own connections:
https://viasocket.com/docs/automations.md. End users building their own: https://viasocket.com/docs/embed.md. They
never share a connection with this page: the developer's connections serve the product, never an end user.

After the plan's yes, sign in as "3. Sign in" on working.md says. How the calls carry
the developer's token (`VIASOCKET_AGENT_TOKEN`, or the connector's own tools), and the check that it works:
agent-access.md. The three catalog reads below need no sign-in. Every other call
does.

## The calls

Fifteen calls. Each sends `Content-Type: application/json`, the JSON body shown, and
`Authorization: <VIASOCKET_AGENT_TOKEN>`.

- **Through the MCP:** `call_any_api_of_viasocket` for a POST, `call_any_read_api_of_viasocket` for a GET, with
  `Authorization` empty.
- **A server with its own tools for these calls:** use those. On the viaSocket connector: `create_flow`,
  `save_flow_trigger`, `save_flow_steps`, `get_flow`, and `list_field_options` for Options on an action field (it
  takes no `trigger_id` and no `paginate`). On another server: `create_empty_flow`, `save_trigger`, `save_steps` and
  `get_flow_by_id`.

Eight calls are `POST https://flow.sokt.io/func/<id>`. They answer HTTP 200 even when refused, and the refusal is in
the body (`success: false`, or `error`). The seven that build and test a flow are routes on `flow-api.viasocket.com`
and answer real statuses: 400 names the field, 401 is a missing or wrong token, 403 a flow or connection of another
workspace, 404 an id that names nothing. A flow id (`script_id`) is exactly 12 letters and digits: a malformed one
answers 400 `Invalid scriptId`. Reads change nothing. Writes need the developer's yes.

**On `POST https://flow.sokt.io/func/<id>`:**

- **Search Services** (`scriPdfrkbGo`, read, public catalog): `{ "searchquery": "slack" }` → `services[]` with
  `service_id`, `service_name`, `service_description`.
- **List Actions** (`scricjNm9JHL`, read, public catalog): `{ "serviceId": "<service_id>" }` (camelCase) →
  `actions[]` with `action_id`, `action_name`, `action_description`, `fields_for_action_details`,
  `sample_response_format`.
- **List Triggers** (`scriSpsx1eK3`, read, public catalog): `{ "service_id": "<service_id>" }` (snake_case) →
  `triggers[]` with `trigger_id`, `trigger_name`, `description`, `sample_payload_to_flow` (what the flow receives).
- **List Connections** (`scridj7tAr3d`, read): `{}` → `auth_id`, `service_id`, `service_name`, `connection_label`
  (a JSON string: parse it before showing it).
- **Create Connection Link** (`scri5aQxBVDS`, read: it only makes a sign-in URL):
  `{ "service_ids": ["<service_id>"] }` → `data[]` with `connection_url` per service.
- **List Flows** (`scri9AcTXQz6`, read): `{}` → `flows[]` with `script_id`, title and trigger type.
- **Build Trigger Input** (`scriLeYwDcRh`, saves nothing): `{ "service_id", "trigger_id", "auth_id",
  "instructions": "<plain words>", "thread_id": "<your id>" }` → `inputData` (pass it to Save Trigger verbatim) and
  `trigger_response` (a sample payload the steps can read).
- **Build Action Input** (`scri0xjrcFYO`): the same body with `action_id`. It saves nothing, but it **runs the action
  once for real** to test it: a message is sent, a row is added. Say so, and get a yes when the action writes. It
  answers text: the JSON after `## inputData` (paste it into the step code, replacing a `{{name}}` placeholder with
  the context path) and after `## sample response format`.

**On `https://flow-api.viasocket.com`:**

- **Get Flow** (read): `GET /automations/<script_id>` → `{ script_id, title, status, trigger, steps, variables,
  other_steps, version, webhook_url_of_flow }` (`webhook_url_of_flow` only for a webhook trigger). `other_steps`
  lists the steps built in the editor (`stepname`, `type`: an app action, an API call, an if/else, a comment).
- **Options** (read: runs the field's own lookup on the connection): `POST /automations/options`,
  `{ "action_id" or "trigger_id", "auth_id", "fieldKey": "<the PICK key, its full dotted path>",
  "existingFields": { <the keys picked so far> }, "search": "<typed text, optional>",
  "paginate": <the last answer's paginate, optional> }` → `data.options[]` with `label` and `value`;
  `data.has_more`, `data.paginate` (send it back for the next page), `data.message`.
- **Run Action** (**runs a real action**, once, with exactly that input): `POST /automations/run-action`,
  `{ "action_id", "auth_id", "inputData": { <every key decided> }, "version": "<v3, optional: pins the version the
  page shows>" }` → `data`, what the app answered. A refusal carries the app's own status and message.
- **Sample Event** (read: the app lists its latest events): `POST /automations/sample-event`, `{ "trigger_id",
  "auth_id", "inputData": { <the trigger's keys> } }` → `data`, one event as `context.req.body` holds it on a run.
  404 when the app lists none yet.
- **Create Empty Flow** (**write**): `POST /automations`, `{ "title": "<title>", "description": "<one line>" }` →
  `script_id`.
- **Save Trigger** (**write**, replaces the trigger): `POST /automations/<script_id>/trigger`,
  `{ "triggerType": "plugin" | "cron" | "webhook" }` plus only the fields that type takes: `trigger_id`, `auth_id`,
  `inputData` (plugin); `cronStatement`, `timezone` (cron, `timezone` optional); `runOncePerItem`, `arrayKey`
  (webhook) → the saved trigger.
- **Save Steps** (**write**, replaces all steps and publishes): `POST /automations/<script_id>/steps`,
  `{ "steps": [{ "stepname", "code", "service_action_functions": [{ "name": "<what the code calls>",
  "auth_id": "<auth_id, or NoAuth for an app without sign-in>", "action_id" }] }] }` → the flow, as Get Flow
  answers it.

**The fields of an event** are on its page, `https://viasocket.com/docs/<service_id>/<event>.md` (the app's slug works
too). The page gives its `inputData` as a type, marks `PICK` each key the person chooses from a list, and shows a
sample. `.details.md` adds the labels and the fixed choices.
`https://viasocket.com/docs/<service_id>.md?search=<words>` finds the event. `action_id` and `trigger_id` are the
ids that List Actions, List Triggers and that page give, never a version id. The key-and-version names on the Apps
API pages belong to those calls, not these.

Options, Run Action and Sample Event build and prove an `inputData` here. The two builders do the same work through
an AI, from plain words. They are for a client whose only viaSocket tools are `build_trigger_input` and
`build_action_input` (no `call_any_api_of_viasocket`, no HTTP call). They are slower. Build Action Input also runs
the action once for real with the text it guesses, so it needs the same yes as Run Action. Do not call a
`run_action_once` tool, even when a server still shows it: it runs an AI inside a flow with the 58-second limit and
does not answer in time.

`thread_id`: one id you make per trigger or step (`slack-send-message-sales`). Reuse it for later changes to the same
step, so the builder keeps its context.

An app without sign-in (`sign-in: none` on its page) has no connection to find or make. Send `"auth_id": "NoAuth"` to
Options, Run Action, Sample Event, Save Trigger and Save Steps.

Field docs and samples: `https://app.docstar.io/p/automations/llms.txt?collectionId=eInXd9-ETenX` and
`https://app.docstar.io/p/app-catalog-and-connections/llms.txt?collectionId=eInXd9-ETenX` (each endpoint links its
`.openapi.yml`). Fetch raw.

**An empty answer is not proof.** A `flow.sokt.io/func` call with a missing or wrong token still answers HTTP 200,
with `{ "flows": [] }`, `{ "error": {} }` or `null`. List Actions sent `service_id` instead of `serviceId` gives
`{ "actions": [] }`. Before you conclude there is nothing, run the agent-access check. Then confirm the id and its
key spelling came from the right list call (`serviceId` for List Actions, `service_id` for List Triggers).

Never put the agent token in a step, an `inputData` or a log.

## One action now

"Post this in the team Slack", "add this row to the sheet": one action, run once, from the product.

1. **The app and the action:** Search Services with the app's name → `service_id`. Then List Actions →
   `action_id`. No match → send a `missing_capability` report (feedback.md, "When
   viaSocket lacks it"), and tell the developer.
2. **Say exactly what it will do, and wait for their yes.** Run Action runs a real action on their real account:
   it sends the message, it adds the row.
3. **The connection,** after the yes and the sign-in. Connections made here live in the developer's workspace (the
   org the sign-in check answers). List Connections and match on `service_id` → `auth_id`. Several accounts for
   one app → ask which. None → Create Connection Link with the `service_ids`, give them the `connection_url`, wait
   until they say they signed in, and List Connections again. Nothing runs until the `auth_id` is there.
4. **Build the `inputData`** from the action's page. Fill each `PICK` key from Options: match its label to what they
   said, and when several match or none, ask. Fill the rest from their words, every key decided on purpose. Then
   **Run Action** with it, and tell them what happened, from what the app answered. With only the builders (no HTTP
   call), Build Action Input with their words, after the yes, is the run, and its answer is what the app did.

## Building a workflow

1. **Each app they name:** Search Services → `service_id`. Then List Triggers or List Actions, to be sure it can do
   the job before anyone signs in to anything. No match → send a `missing_capability` report
   (feedback.md, "When viaSocket lacks it"), and tell the developer.
2. **The plan, then their yes,** as "2. Plan, then a yes" on working.md says: what
   starts the workflow and what happens, before any sign-in.
3. **Sign in, then List Flows.** After the yes, sign in as "3. Sign in" says. Once the check of
   agent-access.md passes, List Flows. If a flow already does the job, or the request
   is really an edit, change that flow (Get Flow, then change it). Never make a second flow for the same automation.

   The plan's yes covers Create Empty Flow, Save Trigger, Save Steps and Run Action's one test run, when the plan
   said what is saved and what the test sends. Ask again only for what it did not say. The reads, Options and Sample
   Event need no confirmation. The real run of the finished flow is the click left in the report.

   Names become ids through Options. With only the builders (no HTTP call), Build Trigger Input and Build Action
   Input resolve the names from plain words. When they can't, ask the person for the id (the app's own screen shows
   it) instead of guessing.
4. **Connections:** List Connections and match on `service_id` → `auth_id`. Several accounts for one app → ask
   which. None → Create Connection Link with the `service_ids`, give them each `connection_url`, one per message,
   wait until they say they signed in, and List Connections again. Don't build on until the `auth_id` is there.
   Then Create Empty Flow once and keep `script_id`.
5. **The trigger.** One of three kinds. Save Trigger gets only the fields that kind takes.
   - **An app event:** build the trigger's `inputData` from its page. Fill `PICK` keys from Options with the
     `trigger_id`. A choice left at its default that they did not ask for is wrong. Then call Sample Event with that
     `inputData`. The event it answers is what `context.req.body` holds on each run, so every path a step reads comes
     from it. A 404 means one of two things. Either no event exists yet: cause one in the app and call again. Or the
     trigger cannot list events: read its event from the first run's history. Then Save Trigger with
     `triggerType: "plugin"`, `trigger_id`, `auth_id` and that `inputData`. It answers a sample as `sampleData` (Get
     Flow and the flow builder show it too). That sample is the live event it fetched, or the catalog's sample when
     the fetch failed, so read paths from Sample Event's answer.
   - **A schedule:** Save Trigger with `triggerType: "cron"` and `cronStatement` (five-field cron or plain words;
     unreadable text is refused).
   - **A call from the product's own code, a webhook:** Save Trigger with `triggerType: "webhook"`. The flow then
     runs on each `POST https://flow.sokt.io/func/<script_id>`, one run per POST, and the caller gets the last
     step's return value. Anyone with that address can run the flow. So the product keeps the address on its server
     and sends a key of its own in a header (`X-Flow-Key`, a long random value in the product's `.env`). The steps
     check it as "The steps" on https://viasocket.com/docs/automations.md says. With `runOncePerItem`, the trigger's
     `transformCode` checks it instead. The per-item options (`runOncePerItem`, `arrayKey`, `transformCode`) are
     under "The trigger" there. The values the caller sends are at `context.req.body`. The test run of each action
     uses a value of the same shape.

6. **The steps.** For each app action, build its `inputData` from the action's page (`PICK` keys from Options). Run
   Action with it once, on something made for the test (a message to themselves, a sheet named "viaSocket test"),
   after their yes when it writes. What the app answers is the shape the next step reads. That `inputData` goes into
   the step's code, with context values interpolated. Then Save Steps on that `script_id` with the **whole** `steps`
   array: `stepname`, `code`, `service_action_functions: [{ name, auth_id, action_id }]`. Add one entry per action
   the code calls. `name` is what the step code calls (`sendMessage`). A step that only decides or transforms gets
   `[]`. The rules for the code are under "Step code" below.
7. **Run it once** if they agree (POST the webhook, cause the event, or wait for the schedule), and check it ran.
   Tell them what the flow does and that it is in their viaSocket account, under Automations at
   https://flow.viasocket.com.

After it is saved, three calls on `flow-api.viasocket.com`, with the same `Authorization` as "The calls". `<org_id>`
is the org id the sign-in check answers. `<project_id>` is `proj<org_id>`. These calls find the flow by
`<script_id>`, so the project id is not checked:

| to | call |
| --- | --- |
| the last run and each step's result (about a minute after it ran) | `GET /logs/scriptid/<script_id>/recent` |
| every run, newest first | `GET /logs/orgId/<org_id>?projectId=<project_id>&scriptId=<script_id>&page=1&limit=40` → `data.finalResponse` |
| pause (`status=2`), resume (`1`), delete (`0`) | `PUT /projects/<project_id>/scripts/<script_id>/status?status=2`, `1`, `0` |

A `plugin` trigger subscribes with the app and puts the flow live the moment Save Trigger answers, even before any
step is saved. Pause (`2`) or delete (`0`) stops it. A cron runs in the workspace's timezone unless Save Trigger gets
`timezone` ("Asia/Kolkata"). Save Trigger takes the same body as `setTrigger` on
https://viasocket.com/docs/automations.md ("The trigger"). So a webhook trigger may also carry `transformCode` and
`customResponse`. A run in the history list has the fields that page's "Run history" describes.

**Edit.** Get Flow first; its `other_steps` says which way:

- **`other_steps` is empty:** change the steps and Save Steps with every step. A step left out is deleted.
- **`other_steps` is not empty:** Save Steps would replace those steps with JavaScript steps. Edit that flow one step
  at a time: edit-flows.md.

If Get Flow answers `steps: []` for a flow you know has steps, the read failed. Do not Save Steps: check the sign-in
and read again.

## Step code

The rules are those of a flow built for a product (https://viasocket.com/docs/automations.md, "The steps"). Here
`console.log` lines are markdown. **Every path a step reads is copied from a real answer.** `context.req.body.<path>`
comes from the event Sample Event gave (for a webhook, the body you posted in the test).
`context.res.<stepname>.<path>` comes from what Run Action answered for that step (its `return`). Always read with
`?.`, and never from the catalog's sample or from a guess. `undefined` at run time means a path that was guessed.

A step that would call an app for every item of a list goes in a flow of its own instead: the per-item webhook of
step 5 (`runOncePerItem: true`), whose steps handle one item. The product, or a step of the first flow, posts it the
whole list. https://viasocket.com/docs/automations.md, "The steps", says why, how the runs are spaced and the 1000-item
limit. Each run reads its item at `context.req.body`: test by posting a list of one real item, map the paths from
that item, and read the result in the run history, because the reply is only `Flow Queued`.

Which AI action fits which job, and a step whose reply comes later: ai-steps.md.
Here the `inputData` is the one Run Action accepted, with context values interpolated:

```js
// a step: the action registered as sendMessage, its inputData already run once through Run Action
if (context?.res?.fetch_news?.error) return { skipped: true }
const sent = await sendMessage({
  inputData: {
    destination: { messageto: 'channel', channel_id: ['C0123ABCD'] },
    markdown_content: `Today: ${context?.res?.fetch_news?.content}`
  }
})
console.log('### Posted to #news: ' + (sent?.ts || 'no ts'))
return sent
```

## Finished when

One action: it ran once, after their yes, on their own connection. The report says what it did and what the action
answered.

A workflow: the flow exists in their viaSocket account with the trigger and every step saved, and each connection it
uses is theirs. Each step's `inputData` ran once through Run Action, and a `plugin` trigger's paths come from Sample
Event. It ran once (a webhook posted, an event caused). A schedule or an app event that has not fired yet is not
UNTESTED when every step ran through Run Action: the report says the first run is the thing left, and when.

If they declined the run, the report lists the flow as **UNTESTED** and does not call it done. Save Trigger or Save
Steps already put it live, so pause it (status `2`) unless they say to leave it on, and the report says which. The
report names the flow and what each step does. Nothing was created twice, and nothing was saved before they said
yes.

END OF PAGE
