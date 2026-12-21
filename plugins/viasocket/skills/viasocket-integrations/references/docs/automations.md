# Automations for each user, from the product’s code

Back to the skill: ../../SKILL.md

Contents: The module; The trigger; The steps; Example: daily news to a sheet; After it is saved; Run history; Finished when; When it goes wrong

The functions named here from outside this page (`embedToken`, `sampleEvent`, `listFlows`, `setFlowStatus`, `renameFlow`) are in the module of apps-api.md

The product’s code builds an automation for each user (“send me my inbox summary every day at 9”, “post each new
lead to my Slack”), and viaSocket runs it on that user’s own connections and keeps its run history.

An automation is a **flow**: one trigger (an app event, a schedule, or a call from the product) and ordered
JavaScript steps that call the user’s apps. Steps are JavaScript only: the API makes no IF/ELSE (condition) block
(branch with `if` in a step’s code).

Use another page when:

- end users build their own in viaSocket’s ready screens: embed.md (a flow built here shows there too);
- the automation belongs to the product itself, on the developer’s token: ../my-automations.md;
- a flow in the developer’s own workspace was built in viaSocket’s editor (if/else, app action or API call steps) and one step must change: ../edit-flows.md;
- one event needs one reaction and no steps: subscribe to it, ../actions-and-events.md.

The calls, in order:

1. `automationToken(userId)`: a short-lived token for this user.
2. `createFlow`: once per automation and user. Keep its `script_id`.
3. `setTrigger`: what starts it.
4. `saveSteps`: what it does; it publishes the flow.
5. Later: `readFlow` to change it, `runHistory` to show its runs.

## The module

Copy it into the product’s server once. Server only. It imports `embedToken` from the apps module, apps-api.md.

```js
// viasocket-automations.js (an ES module: name it .mjs on a CommonJS project)
import { embedToken } from './viasocket.js'

const API = 'https://flow-api.viasocket.com'

// Throws with the real status: 400 says what is wrong (or a malformed scriptId), 403 is a flow this user did not make (or an unknown one).
async function call(method, url, headers, body) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) })
  const text = await res.text()
  let payload
  try { payload = JSON.parse(text) } catch { payload = { message: text.slice(0, 200) } } // a 429/502 may answer text
  if (!res.ok) throw Object.assign(new Error(payload?.message || `${method} ${url}: ${res.status}`), { status: res.status, body: payload })
  return payload.data
}
const as = (token) => ({ proxy_auth_token: token })

// Derive it at the start of each build, edit or read; never store it.
export const automationToken = async (userId) =>
  (await call('GET', `${API}/users/register`, {
    authorization: embedToken(userId),
    ...(process.env.VIASOCKET_ORIGIN && { Origin: process.env.VIASOCKET_ORIGIN }) // an embed with allowed domains
  })).token

export const createFlow = async (token, { title, description }) => // → script_id
  (await call('POST', `${API}/automations`, as(token), { title, description })).script_id

export const setTrigger = (token, scriptId, trigger) => // → the trigger; a webhook one also has webhook_url
  call('POST', `${API}/automations/${scriptId}/trigger`, as(token), trigger)

export const saveSteps = (token, scriptId, steps) => // replaces every step, then publishes → the flow
  call('POST', `${API}/automations/${scriptId}/steps`, as(token), { steps })

export const readFlow = (token, scriptId) => // { script_id, title, status, trigger, steps, webhook_url_of_flow, … }
  call('GET', `${API}/automations/${scriptId}`, as(token))

export const runHistory = (token, scriptId, { page = 1, limit = 40, count = false } = {}) =>
  call('GET', `${API}/logs/orgId/${process.env.VIASOCKET_ORG_ID}?projectId=${process.env.VIASOCKET_PROJECT_ID}&scriptId=${scriptId}&page=${page}&limit=${limit}${count ? '&getCount=true' : ''}`, as(token))
```

- **No publish call.** `saveSteps` publishes. A schedule or webhook flow stays `draft` until then; `setTrigger` with
  an app event publishes at once, so that flow is `active` before its steps are saved.
- **`saveSteps` replaces every step.** To edit, `readFlow`, change `steps`, and send them all back. `readFlow` lists
  only code steps (and `variables`, which `saveSteps` here does not send), so a save deletes any other step, such as an
  app action the user added in the prebuilt UI, and the flow’s variables: edit that flow in the prebuilt UI
  (`open: { flowId }`).
- **The token acts as that user,** so it stays on the server.
- **An embed with allowed domains** (its **Whitelist domains** card in viaSocket) needs `VIASOCKET_ORIGIN` set to
  a full origin, scheme included (`https://app.example.com`), whose host is one of them or a subdomain, or
  `automationToken` answers 403 “Origin not allowed by whitelist”.

## The trigger

Send one of three shapes to `setTrigger`.

**An app event:** `{ triggerType: "plugin", trigger_id, auth_id, inputData }`

- `trigger_id` and `inputData` come from the trigger’s page, `https://viasocket.com/docs/<app_slug>/<event>.md`; `auth_id` is the
  user’s connection (`"NoAuth"` for an app without sign-in). Never send `inputData.hookUrl`: viaSocket fills it.
- A polling trigger takes `scheduledTime` in `inputData` (minutes, as a string; default `"15"`).
- Saving subscribes with the app at once and fetches one live event, so it can take seconds: set no short timeout.
  The event comes back as `sampleData` (the catalog’s sample if the fetch failed). Deleting the flow unsubscribes.
- Steps read the event at `context.req.body`. Map it from `sampleEvent(trigger_id, auth_id, authType)`
  (../actions-and-events.md).

**A schedule:** `{ triggerType: "cron", cronStatement: "Every day at 9am", timezone: "Asia/Kolkata" }`

- `cronStatement` is plain words or five-field cron; unreadable text is refused.
- Send the user’s IANA `timezone` for their local time; left out, every user gets the workspace’s zone. A wrong zone
  is refused with `Cron add failed` when the flow is published (`saveSteps` on a new flow, `setTrigger` on a live one).
- `readFlow` gives the schedule in words (`"At 9:00 AM every day"`): compare meaning, not text.

**A call from the product:** `{ triggerType: "webhook" }`. POST to `https://flow.sokt.io/func/<script_id>` (`webhook_url`).

- Steps read the parsed body at `context.req.body`. The caller gets the last step’s return value, or
  `customResponse: "<text>"` if set.
- `runOncePerItem: true` runs once per element of the posted array (first 1000). If the array is not the whole
  body, add `arrayKey: "orders"` or `transformCode: "return context.req.body.orders.filter(o => o.paid)"`. Each run
  gets one element and no caller headers, so the key is checked in `transformCode`, which runs once on the caller’s
  request and answers the items to run (`arrayKey` is then not needed):
  `transformCode: "if (context.req.headers['x-flow-key'] !== '<key>') return []; return context.req.body.orders"`;
  the caller gets `Flow Queued`, and results are only in `runHistory`. `customResponse` is refused with these options.

No trigger for what you need? Use `cron` plus a step that fetches only new items, remembering the last one in the
Memory action.

## The steps

`saveSteps` takes `[{ stepname, code, service_action_functions }]`:

- **`stepname`:** lowercase letters, digits and `_`, starting with a letter, unique. Later steps read its result at
  `context.res.<stepname>`.
- **`code`:** one JavaScript string; its `return` value is the step’s result.
- **`service_action_functions`:** each action the code calls, as `{ name, auth_id, action_id }`. `auth_id` is required:
  `"NoAuth"` for an app without sign-in. `action_id` is from the action’s page (a version id is refused). `[]` if the
  step calls none.
- A step runs the action version current when it was saved; save again to move to a newer one.

Decide each `inputData` key as ../actions-and-events.md says. Map `context` paths from a real
event and a real run, not from a page’s sample, which came from another account.

```js
// A registered action, called by its name with the inputData from its page (Slack’s Send Message):
const sent = await sendMessage({ inputData: {
  destination: { messageto: "channel", channel_id: ["C0123ABCD"] },
  markdown_content: `New lead: ${context?.req?.body?.name}`
}})

// fetch and axios reach any HTTP API, the product’s own included:
return await axios.post("https://your-product.com/api/hook", { id: sent?.ts }, { headers: { "x-key": "<key>" } })
```

How a step runs:

- **In scope:** the registered actions, `context` (read-only), `fetch`, `axios`, `await`, `_` (lodash), `moment`,
  `crypto`, `Buffer`, `cheerio`, `jwt`. No `import`.
- **58 seconds per run,** then it is aborted. Never sleep: the Delay action pauses the run outside the limit.
  Split longer work across runs; slow AI work is Run AI Model in Background (../ai-steps.md).
- **An app called once per item of a list** (a message per contact, a row per order) goes in a webhook flow of its own,
  `runOncePerItem: true`, whose steps handle one item; the product, or a step of another flow (`axios.post` to its
  address; a scheduled flow does it this way), posts it the whole list. A loop inside one run breaks as the list grows:
  the 58 seconds run out, and the app’s rate limit refuses a burst of calls. viaSocket starts one run per item, each 3
  seconds after the one before started (it does not wait for it to finish, so runs overlap). Only the first 1000 items
  of a POST run; the rest are dropped with no error, so a longer list is posted in parts. What is posted must be a list:
  anything else runs once, as it is. In each run `context.req.body` is that one item and `context.res` holds only that
  run’s steps. The caller gets `Flow Queued` and no result, so when it needs the answer right away, the calls stay in
  one ordinary run.
- **A failed step does not stop the run.** Its result is `{ "error": {} }`, so check `context.res.<stepname>?.error`.
  A webhook caller still gets 200. The message is in the run history under `console.<stepname>`.
- **Let errors throw.** A swallowing `try/catch` records the step as successful.
- **An action that waits** (an approval email, Delay, an app’s later reply) pauses the run; its answer is at
  `context.res.<stepname>` when it continues, and a webhook caller never sees it (../ai-steps.md).
- **A webhook address is open to anyone who has it.** Check a key in every step that acts, since `return` ends only
  that step: `if (context.req.headers["x-flow-key"] !== "<key>") return { refused: true }` (header names are lower
  case; the query is `context.req.query`). A refused call still answers 200.
- **Runs overlap and events repeat.** Before an act that must not happen twice, check a record (the app, an
  idempotency key, or Memory).
- **App lists are paged;** loop for everything. **`console.log`** writes the run history: no secrets.

Run AI Model, Delay and Memory need no search: ../built-in-actions.md.

## Example: daily news to a sheet

```js
import { automationToken, createFlow, setTrigger, saveSteps } from './viasocket-automations.js'

const fetchNews = `
return await runAiModel({ inputData: {
  query: "Look up today's major news. Return up to 10 stories.",
  prompt: "Return ONLY valid JSON: { news: [{ date, headline, summary, url }] }.",
  response_type: "json_object",
  response_json_structure: '{"news":[{"date":"","headline":"","summary":"","url":""}]}'
}})`

const storeNews = `
if (context?.res?.fetch_news?.error) return { skipped: true }
const news = JSON.parse(context?.res?.fetch_news?.content || "{}").news || []
if (!news.length) return { skipped: true }
const result = await addMultipleRows({ inputData: {
  spreadSheet_Id: "${spreadsheetId}", sheet_id: "${sheetId}", use_json_rows: true, rows_json: JSON.stringify(news)
}})
console.log('### Stored ' + (result?.appendedRows || 0) + ' rows')
return result`

const token = await automationToken(userId)
const scriptId = await createFlow(token, { title: 'Daily news', description: 'Every day at 8am, today’s news into the sheet.' })
await setTrigger(token, scriptId, { triggerType: 'cron', cronStatement: 'Every day at 8am' })
await saveSteps(token, scriptId, [
  { stepname: 'fetch_news', code: fetchNews, service_action_functions: [{ name: 'runAiModel', auth_id: 'NoAuth', action_id: 'rowskkqydb6f' }] },
  { stepname: 'store_news', code: storeNews, service_action_functions: [{ name: 'addMultipleRows', auth_id: sheetsAuthId, action_id: 'rowfudy5tu2q' }] }
])
```

The sheet’s ids are fixed for this user, so they are written into the code; what varies per run comes from `context`.

## After it is saved

- **Every user gets their own flow,** with their own `auth_id`s and choices. `createFlow` has no idempotency key:
  list first, create once.
- **The user sees it** in the prebuilt UI with `open: { flowId: "<script_id>" }`, runs in its History tab.
- **List, rename, pause (`2`), resume (`1`), delete (`0`):** `listFlows`, `renameFlow`, `setFlowStatus`
  (../manage.md). Titles: 75 characters at most
  (longer answers 400 `All attributes are mandatory`).
- **A paused flow takes no changes.** `saveSteps` answers 400 `The flow can't be published because it's paused.` and
  keeps the steps as a draft, but resuming runs the old version: resume first, then save again.
- **`listFlows` lists deleted flows too** (status `'deleted'`: the bin on the manage page) and says `drafted` for
  `draft`.
- **No rate limit** on these calls. Paid actions need credits (the built-in page).

## Run history

`runHistory(token, scriptId)` → `{ finalResponse: [runs] }`, newest first; `{ count: true }` → `{ successCount, failedCount }`; kept 14 days (30 for failed or paused). Show users only these fields, never the raw entry, whose
`requestSnapshot` holds request headers:

| field | meaning |
| --- | --- |
| `status` | `success`, `failed` (any step failed, or the time limit), `PAUSED` (waiting) or `ABORTED` (a waiting run stopped instead of continued, or skipped by the trigger’s condition) |
| `createdAt` | when it ran |
| `console` | each step’s logs and error message |
| `stepOrderJsonData` | per step: `id` (its name), `status`, `timeTaken` |
| `output` | the last step’s result as a JSON string (seen as `"null"` on app-event runs: log what you need) |
| `flowHitId` | the run’s id; `open: { flowId, flowHitId }` shows it in the prebuilt UI |

To hear on the product’s server when a user’s flow fails, without polling: ../alerts.md.

## Finished when

1. `automationToken` returned a token for the test user (../test-connection.md).
2. `createFlow`, `setTrigger` and `saveSteps` returned, and `readFlow` shows the trigger and every step.
3. With an app trigger, `sampleEvent` returned a real event with every `context.req.body` path the steps read.
4. It ran once for real, and the effect or `runHistory` shows it.

## When it goes wrong

| symptom | cause |
| --- | --- |
| `automationToken` 401 | Wrong embed secret or ids. |
| A call throws about the token | Expired, missing, or another project’s: derive a fresh one. |
| 400 on a call | Its message says what is wrong (an unreadable `cronStatement`, a missing `auth_id`). A refused `saveSteps` leaves the live flow as it was. |
| 403 on a call | Another user’s flow, or an unknown `scriptId` (a malformed one is 400 `Invalid scriptId`). |
| `Trigger not found.` (404) | A trigger version id was sent instead of `trigger_id`. |
| `… is not in the catalog` (400) | An action version id was sent instead of `action_id`. |
| `<name> is not defined` | The name is not in the step’s `service_action_functions`. |
| A step fails inside the action | `inputData` keys not from the action’s page, or another app’s or user’s `auth_id`. |
| `undefined` from `context.res` | That step failed, returned nothing, or has another `stepname`. |
| `Flow aborted because of the 58 seconds execution limit` | Use Delay or split the work across runs. |
| `Flow is currently paused` / `Flow has been deleted` | `setFlowStatus(userId, scriptId, 1)` resumes or restores it. |
| The flow is missing in the prebuilt UI | Built for another user, or the UI was mounted with `showEnabled: false`. |

END OF PAGE
