# Actions, options and events

Back to the skill: https://viasocket.com/docs/skill.md

Contents: Find what to call; The tags on an action's keys; Flow or enabled app; Keys, versions and values; Once, or per run; Options; Your own code with the user's connection; Events; When it goes wrong

Your product works in each user's connected apps: it runs actions, reads lists from the user's account and hears
about new events. This page goes in that order. Find the action or trigger and read the tags on its keys. Choose
the enabled app or a flow, and decide every value and when the user gives it. Then list a field's options, run
your own code where no action fits, and subscribe to events. The last section matches errors to their causes. Each
call starts from the user's `auth_id`, which they get by connecting the app
(connect.md).

**Names in code:** an app by its slug (`gmail`, never its display name), an action or trigger by its key
(`Send_Email`), a version by its number (`v55`, or `V55` as a listing prints it). A slug is exact and case-sensitive
(`ZohoFSM`, not `zohofsm`); an unknown one answers 404: report it, do not retry.

An **event** is what a trigger reports when it fires ("Events" below).

The functions named here (`findEnabledApp`, `runAction`, …) are in https://viasocket.com/docs/apps-api.md: copy its
module once.

## Find what to call

1. **The app.** <!--sdk-->`viasocket.catalog.search(name)` returns the matching apps, each with the `serviceId` that
   opens its page.<!--/sdk-->`searchApps(name)` returns the apps whose name starts with the text; `appslugname` is the
   slug. Before any code exists, search with no sign-in:
   `https://plug-service.viasocket.com/plugins/search?prefix=<name>`.
2. **The app's page,** `https://viasocket.com/docs/<app_slug>.md`: its slug,
   sign-in and icon, and every action and trigger, one per line. `?search=<words>` filters them.
3. **The action's or trigger's page,** linked from the app's page: its key, its version, and its `inputData` as a
   TypeScript type. Code uses the key (`Send_Email`, exact and case-sensitive), not the page's path (`send-email`).
4. **At run time,** `listActions(userId, '<app_slug>')` returns the same list live. Each action and trigger has
   its `key`, published `version`, all `versions`, and `pauses`: `null`, or why a step with it waits ("Flow or
   enabled app").

## The tags on an action's keys

An action's page shows its `inputData` as a TypeScript type, with notes after some keys:

- **`PICK`**: an id the user picks from a list (`listOptions`), or one an event or record already names (the pull
  request number in a pull-request event).
- **`KEYS`**: an object whose keys are the `value`s from `listOptions`, one entry per chosen option.
- **`after <keys>`**: this list needs those keys chosen first. Send them in `existingFields`.
- **`searchable`**: the list can filter by the text the user types (`search`).
- **`WHEN <condition>`**: send the key only while the condition holds. **`REQUIRED WHEN`**: then it must be sent.
- **`default`** and **`format`**: the value used when the key is left out, and the shape a text value must have.
- **`AI-WRITTEN`**: in viaSocket's builder an AI writes this value from the person's words. Your code sends the
  finished value itself, as the instruction on the action's details page describes it.

## Flow or enabled app

Two ways to run an action:

- **Run one action now and get the answer:** the enabled app. Use it when your server makes the call and needs
  only the answer. Your code runs a fixed action (send this email, add this row), or your AI picks one from tools.
  Enabling makes one flow for one user and connection (`auth_id`), and that flow can run any action of the app.
  Enabling again makes a second flow. So look for the existing one first, and save its `script_id` with the
  `auth_id`.
- **Several steps, a start of its own, or a wait:** a flow. Use it for work that is more than one call from your
  server: several steps, a start your server does not make (a schedule, an app's event), an action the user sets
  up once to run later, a step that waits, or a run viaSocket should retry and keep in the user's run history.
  Make a flow whose steps call the actions (https://viasocket.com/docs/automations.md). If your product needs the
  result, add its own API as the next step.

An action whose `pauses` is set always needs a flow. It waits: `intervention` for a person, `delay` for a set time,
`async` for the app's reply. Only a flow can continue after the wait (ai-steps.md).
The enabled app runs once and returns.

**A `script_id` is a secret** (the root's "Rules"). Store it on your server with its `auth_id`, per user and
connection, and keep both out of logs. The browser holds an `auth_id` only to reconnect an expired connection
(connect.md). A reply can carry the `script_id` too (Slack's Send Message puts it in
`metadata`), so send the browser only the fields it needs.

**Your server checks who owns an id.** viaSocket checks only that a connection belongs to your product. So before
any call, your server checks in its own records that the signed-in user owns the `auth_id` or `script_id` it uses.

The enabled app's calls (a flow's are under "The steps" on https://viasocket.com/docs/automations.md):

```js
const slug = '<app_slug>'

// run an action (enable once per user and connection)
const scriptId = (await findEnabledApp(userId, slug, authId)) || (await enableApp(userId, slug, authId)) // authId: this connection's flow, for a user with two connections to one app
const { options } = await listOptions(userId, slug, '<action_key>', { fieldKey: '<dotted.key>', authId, existingFields }) // per PICK key
const result = await runAction(scriptId, '<action_key>', actionInput, { version: '<version>' })
```

- **What goes in:** `<action_key>` is the action's key ("Find what to call"), `<version>` its version (`v55`), and
  `actionInput` its `inputData`. `authId` is the `id` of that connection in the user's connections, not its
  `auth_row_id`. For an app without sign-in it is `NoAuth`.
- **What comes back:** `runAction` answers the action's result itself, the object under "Sample result" on the
  action's page. If that sample is wrapped as `{ success, data }`, your code gets only the part under `data`.
- **A paused enabled app** (`status: 'paused'` in the flow list) refuses every run ("Flow is currently paused").
  Resume it with `setFlowStatus(userId, scriptId, 1)`. Do not enable it again.
Your own AI agent with the user's apps as tools (LangChain, Vercel AI SDK, any framework) runs through the enabled
app: agent-tools.md.

## Keys, versions and values

- **One key per action or trigger.** Running, options and subscribing name it by its key, plus a version.
  The sample event, automations, the prebuilt UI and Connect's `filteredActions`
  take the plain `action_id` / `trigger_id` instead (`action_id` in the listing, and on its page).
- **Pass the version whose fields you send.** A newer version may rename or add fields. So code that fills the
  `inputData` pins its version. A form the user fills sends the version it was drawn for, on `listOptions` and on
  the run (https://viasocket.com/docs/form-renderer.md does this). With no version, the run uses the published one,
  which may have changed since. A version the listing does not show fails with 404 (on a run, as status 404 in
  `errorMsg`).
- **Copy keys, never type them from memory.** An action's key and its field keys are case-sensitive, and field keys
  differ between actions of one app (`spreadsheet_Id`, `spreadSheet_id`). Nested keys are full dotted paths.
- **Decide every key.** Send it or leave it out on purpose. Never drop a required key because it looks technical.
  - A `PICK` key, and any value that depends on the user's own account (their workspace, personal or shared, admin
    or not): the user chooses it on screen, from `listOptions`.
  - A value that differs on every run: your product's own data or its AI fills it.
  - A constant in code only when one value is right for every user.
  - Never a text box for an id, and never the first option by default. A guessed id acts on the wrong record, or
    fails.

## Once, or per run

Some `PICK` values are the same on every run for one user: their site, property, workspace, team, calendar, account
or board. Ask for these **once, right after Connect**, not in every action's form:

- show the list on the connection's own screen;
- store the choice with the `auth_id`, show it there, and let the user change it;
- fill the key from it on every run.

A page with `PICK` or `KEYS` keys has a **Pickers** section. It gives each key's `fieldKey` and the keys it needs
first. When there is one, it also names another action or trigger that lists the key with less chosen first
(`Get_Site` lists `siteUrl` for Search Console). A value that changes with each run (a message, a row, a date
range, a recipient) goes in the action's own form, or your product fills it.

## Options

- `fieldKey` is the full dotted path (`destination.channel_id`).
- `existingFields` holds the values chosen so far, nested like `inputData`. Clear a key when what it depends on
  changes.
- **Search:** send what the user types in `search`. Only a `searchable` field filters on viaSocket's side. Filter
  the others in your product. New text starts a new list, with no `paginate`.
- **More pages:** a long list answers `hasMore: true` and a `paginate` value (opaque: a page number or a cursor).
  Send it back with the same `search` and `existingFields` for the next page. It is `null` when there is no more.
- A field can answer a `message` with its list, such as why it is empty or what to choose first. Show it.
- Show `label`, send `value` verbatim. A `KEYS` key takes one entry per option `value`.
- A list asked once after Connect is read the same way, from the action or trigger its Pickers section names
  ("Once, or per run"):

```js
// right after Connect: the user's Search Console sites, once, stored with the auth_id
const { options } = await listOptions(userId, slug, 'Get_Site', { fieldKey: 'siteUrl', authId }) // from the Pickers section of an action's page

// a long, searchable list, as the user types and scrolls
const page = await listOptions(userId, slug, '<action_key>', {
  fieldKey: 'spreadsheet_id',
  authId,
  existingFields,
  search: typed,
  paginate: lastPage?.paginate
})
// page.options, page.hasMore, page.paginate, page.message
```

## Your own code with the user's connection

For an API the app's actions do not cover, `runCode(scriptId, code, inputData, { action })`
runs a string of JavaScript where the action would run. `scriptId` is the enabled app's.

- **Input and credentials:** `context.inputData` is the input, and `context.authData` the connection's credentials
  (an OAuth connection's `access_token` among them).
- **Calls:** `axios` and `fetch` add the credentials to calls to the app's own domains, when the app's connection
  lists them. Elsewhere, add them from `context.authData` yourself.
- **Result:** `return` the value the caller gets, as it is. A throw answers `400` with its message in
  `errorMsg.message`.
- **Helpers:** name an `action`, and its helper functions are in scope.

Prefer an action whenever one exists. Custom code is yours to fix when the app's API changes, and the report lists
it as such.

The endpoint comes from the app's own API reference. This is the one exception to the root page's "Call only the
hosts the pages name". Name the endpoint and its source in the plan and the report, and mark it UNTESTED until it
ran on a test connection. Report the missing action too (feedback.md, "When
viaSocket lacks it").

## Events

A subscription switches a trigger on for one user. For each event, viaSocket runs a **handler**: a string of
JavaScript with `context`, `fetch` and `axios` in scope (no imports) and the event at `context.req.body`.

- **The handler lives on viaSocket.** Your server builds it when it subscribes. So it may hold what it needs to
  act: another app's `script_id`, an action key and version, or a bearer token that your product's own events
  endpoint accepts for this user. Never commit or log it.
- **Map its keys from a real event** (`sampleEvent`) for the same connection, not from the page's sample.
- **Subscribing needs only the `auth_id`.** For an app without sign-in, leave it out (`NoAuth` here answers 404
  "Authentication does not exist."). `triggerInput` is the trigger's own settings, from its page.
```js
const slug = '<app_slug>'
const { actions } = await listActions(userId, slug)
const trigger = actions.find((entry) => entry.key === '<trigger_key>')
const event = await sampleEvent(trigger.action_id, authId, null, triggerInput) // map the handler from this
const subscriptionId = await subscribeEvent(userId, slug, '<trigger_key>', authId, triggerInput, { code: handler }, { version: '<version>' })
```

Send the event to your product's own API, with its own auth header, so the endpoint stays protected:

```js
const handler = `await axios.post("https://your-app.com/api/viasocket-events", { event: context.req.body, user: "${userId}" },
  { headers: { authorization: "Bearer ${apiKeyForThisUser}" } })`
```

Or run another app's action, with no server of yours involved. Before subscribing, enable that app for this user
(its `script_id`). The key and the version are baked into the string, so update the handler when your code moves to
a newer version:

```js
const handler = `
const body = context.req.body
const res = await axios.post("https://flow.sokt.io/func/${otherScriptId}", {
  action: "${otherActionKey}",
  version: "${otherActionVersion}",
  inputData: { /* built from body: keys from a real sampleEvent, values decided as above */ }
})
const out = res.data
const failed = typeof out?.success === "boolean" && "data" in out ? !out.success : out?.success === false
if (failed) throw new Error(out?.errorMsg?.message || out?.message || "action failed")  // shows in the run history
return out`
```

- Save `{ userId, app, trigger_key, version, script_id, auth_id, inputData, handler }` in your product's database, in
  the same write that records the subscribe result. The flow list returns neither `inputData` nor the handler.
  `readFlow` (https://viasocket.com/docs/automations.md) does.
- `scheduledTime` in `inputData` sets how often a trigger that polls checks, in minutes, as a string: `"5"`, `"15"`
  (used when it is left out), `"60"`, `"720"` or `"1440"`. Send it even though the trigger's page does not list it
  in its `inputData` type. Some trigger pages say each poll covers a shorter window (Gmail's New Email Arrives:
  5 minutes). Then set `scheduledTime` to that window, so no event falls between two polls.
- `{ webhook: url }` instead of `{ code }` posts each raw event to that URL with no header of your product's own.
  So the endpoint cannot tell viaSocket from anyone else. Use it only when the developer asks for exactly that.

## When it goes wrong

| symptom | cause |
| --- | --- |
| 401 `unauthorized user` or `Invalid token structure`; 498 `invalid token` | 401: wrong secret, a `Bearer` prefix (the token goes bare), or a claim missing (`Invalid token structure`). 498: no `Authorization` header. |
| 404 unknown app or action, or `errorMsg.status` 404 for a version | A slug, key or version typed from memory, or the page's path (`send-email`) used as the key. Copy it from the page or the listing. |
| Empty option list | `existingFields` is flat or misses a dependency; or the field answered a `message`: show it. |
| 400 `'<key>' has no options to list. Fields with options: …` | The `fieldKey` is not the full path of a field with a list (often the leaf of a nested key): send one the error names. |
| A run fails with `Auth data not found`, or options with `Invalid authentication selected` | The connection was disconnected or deleted, or the `auth_id` is not one of your product's. Show the user a Connect button for that app, not the raw error. Then save the new `auth_id` and enable it once. |
| `Flow is currently paused` | The enabled app or the flow is paused. Resume it with status `1`. |
| `runAction` throws "no flow has this script_id" | The `script_id` was deleted or mistyped. Find the enabled app again, or enable it. |
| The app rejects the action | An invented value for a `PICK` key, or a `WHEN` key sent while its condition is false. |
| A run fails with the app's message | The reply is `400` with `errorMsg: { status, message, data }`: the app's own status and message are in there. |
| The user is asked the same thing in every action | A once-per-user `PICK` (site, property, workspace) built per run: choose it once after Connect. |
| Code reads `undefined` from a result or an event | The shape came from a sample, not from a real run or a real event. |
| `sampleEvent` throws, with `"No response"` in its message | It got a version id or a key. It takes the plain `trigger_id` (`action_id` in the listing). |
| The fields changed under the code | The app published a newer version and the code names none: pin the version, or reread the page. |
| The same event fires twice, or two `script_id`s for one app | Subscribed or enabled twice: check the saved record and the enabled app first. |
| A user's connections seem lost | A different `userId` (`unique_identifier`) for the same person. |

END OF PAGE
