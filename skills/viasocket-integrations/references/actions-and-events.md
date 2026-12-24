# Actions, options and events

Back to the skill: https://viasocket.com/docs/skill.md

Each call starts from the user's `auth_id`, which they get by connecting the app
(connect.md).

Contents:

- **Find what to call:** the app, its actions and triggers, and the names every call uses for them.
- **Who gives each input, and when:** the user picks or types it, or the product fills it.
- **Run an action:** call one action from your server and get its result back.
- **Your own code with the user's connection:** a call no action covers.
- **Events:** reacting when something happens in the user's app.
- **When it goes wrong:** the errors whose cause is not obvious, and the fix for each.

The functions named here are in https://viasocket.com/docs/apps-api.md: copy its module once.

## Find what to call

1. **The app.** `searchApps(name)` returns the apps whose name starts with the text. You can run the
   same search yourself, with no code: `https://plug-service.viasocket.com/plugins/search?prefix=<name>`. Every call to
   viaSocket names the app by its slug (`appslugname`), exact and case-sensitive, never its display name. An unknown
   slug answers 404: report it, do not retry.
2. **The app's page,** `https://viasocket.com/docs/<app_slug>.md`: every action
   and trigger, one per line, with its key, version and what it does. `?search=<words>` filters them. Every call names an
   action or trigger by its key, not its page name. Each line links to its own page: its full inputs, with a note
   explaining the marks after them.

## Who gives each input, and when

Running an action or subscribing to a trigger sends its `inputData` to viaSocket. Send every required input, even one
whose name looks technical. Each input comes from one of three places:

- **The user picks it from a list.** For an id in the user's account, such as a channel or a sheet, the product shows a
  dropdown filled from `listOptions`: the action's page gives the call ("Inputs the user picks"), and
  https://viasocket.com/docs/form-renderer.md draws whole forms, with search and pages. If the event that started the
  run already has the id, use it instead. Never ask the user to type an id, and never pick the first option for them: a
  wrong id acts on the wrong record.
- **The user types it, or the product fills it.** For a value that changes on every run, such as a message or a row:
  a field on the product's screen, the product's own data, or its AI.
- **The product's code sets it.** Only when one value is right for every user.

An id that stays the same on every run, such as the user's site or workspace, is picked once, right after Connect:
connect.md, "Right after Connect". The Connect popup can ask for it instead, and
viaSocket then fills it on every run: the same page, "Letting the user limit a connection".

## Run an action

Your server makes two calls:

1. **Enable the app** once per user and connection (`auth_id`). viaSocket makes a flow for that user, the enabled app,
   that can run any of the app's actions, and returns its `script_id`. Save it with the `auth_id`. Each enable makes
   a new flow, so look for the saved one first.
2. **`runAction`** with that `script_id`, the action's key and version from its page, and its `inputData`. It runs
   the action and returns its result. Always send the version: with none, viaSocket runs the newest published one,
   whose inputs may differ from the ones your code fills.

In code, with the action's key and version from its page:

```js
// 1. enable once per user and connection; later calls find the saved one
const scriptId = (await findEnabledApp(userId, '<app_slug>', authId)) || (await enableApp(userId, '<app_slug>', authId))

// 2. run the action: its key and version come from its page
const result = await runAction(scriptId, '<action_key>', inputData, { version: '<version>' })
```

- **What goes in:** `inputData` is the action's inputs ("Who gives each input, and when"). `authId` is the `id` of
  that connection in the user's connections, not its `auth_row_id`. For an app without sign-in it is `NoAuth`.
- **An action that waits** (`pauses` in `listActions`: for a person, a set time or the app's reply) does not wait here.
  An approval email still goes out, but the person's answer reaches nothing, because the enabled app has no step
  after it. Make it a step of an automation instead: https://viasocket.com/docs/automations.md, "The steps".
- **What comes back:** `runAction` answers the action's result itself, the object under "Sample result" on the action's
  page. If that sample is wrapped as `{ success, data }`, your code gets only the part under `data`. A result can carry
  the `script_id`: send the browser only the fields it needs.

## Your own code with the user's connection

When viaSocket has no action for what you need, `runCode(scriptId, code, inputData)` runs your own
JavaScript with the user's connection. `scriptId` is the same one "Run an action" uses for that user and app, and the
code reads `inputData` at `context.inputData`.

Call the app's API with the `axios` and `fetch` your code is given, at an endpoint from the app's own API docs. They
add the user's credentials only on the app's own domains (subdomains count); a call to any other domain goes out
without them. Some connections allow every domain. A connection that lists no domains gets nothing added: read the
real values from `context.authData` (the user's connection) and add them yourself.

Prefer an action whenever one exists: custom code is yours to fix when the app's API changes, so tell the developer
which calls are custom. Report the missing action too (feedback.md, "When viaSocket
lacks it").

## Events

To react when something happens in the user's app (a new email, a new row), subscribe to that trigger for the user.
Each time it happens, viaSocket runs your **handler**: a short piece of JavaScript your server sends when it
subscribes. It runs on viaSocket, finds the event at `context.req.body`, and has `axios` and `fetch` (no imports). Its
usual job is to send the event to an endpoint of your product.

1. **Get a real event** with `sampleEvent`, to see the keys the handler reads. It takes the `trigger_id` from the
   trigger's page. If the user's account has no such event yet, use the "Sample event" on that page, and check its keys
   on the first real event.
2. **Write the handler.** It posts the event to your product's own endpoint with a token that endpoint accepts for
   this user, so no one else can post to it. The token sits inside the handler on viaSocket: never commit or log it.
3. **Subscribe** with the trigger's key and version, the `auth_id` (none for an app without sign-in),
   the trigger's settings (`triggerInput`, its `inputData` from its page) and the handler.

```js
const slug = '<app_slug>'

// 1. a real event
const event = await sampleEvent('<trigger_id>', authId, null, triggerInput)

// 2. the handler: sends each event to your product, with this user's token
const handler = `await axios.post("https://your-app.com/api/viasocket-events", { event: context.req.body, user: "${userId}" },
  { headers: { authorization: "Bearer ${tokenForThisUser}" } })`

// 3. subscribe
const subscriptionId = await subscribeEvent(userId, slug, '<trigger_key>', authId, triggerInput, { code: handler }, { version: '<version>' })
```

To run another app's action when the event happens, build an automation with this trigger instead:
https://viasocket.com/docs/automations.md, "The trigger".

- `listFlows(userId)`, which lists the user's flows, does not return a subscription's `inputData` or handler.
  To show or change them later, keep them in your product's database.
- **A URL instead of a handler:** `{ webhook: url }` posts each event straight to that URL. viaSocket adds no token,
  so anyone who knows the URL can post fake events to it. Use it only when the developer asks for it.

## When it goes wrong

| error | cause and fix |
| --- | --- |
| 401 `unauthorized user` or `Invalid token structure`; 498 `invalid token` | The embed token: a wrong secret or a missing claim, a `Bearer` prefix (send it bare), or no `Authorization` header. |
| The action's inputs stopped matching | A newer version was published and the call names none. Send the version your code fills. |
| 404 for an app, an action or a version | A name typed from memory, or the page name used as the key. Copy it from the app's page or the listing. |
| An empty option list | `existingFields` is flat or misses a value the field needs; or the field answered a `message`: show it. |
| 400 `'<key>' has no options to list` | The `fieldKey` is not the full dotted path. Send one the error names. |
| `Auth data not found` on a run, `Invalid authentication selected` on options | The connection was removed, or the `auth_id` is not your product's. Show the user a Connect button for that app, save the new `auth_id`, and enable it once. |
| 403 `This connection was limited by its user after this app was enabled` | Only for an app enabled before December 2026, when viaSocket could not yet limit a connection: its flow cannot apply the limit. Delete that flow (`setFlowStatus(userId, scriptId, 0)`), enable the app again and store the new `script_id`. |
| `Flow is currently paused` | The enabled app was paused (status `2`). Resume it with status `1` (manage.md); do not enable it again, which makes a second one. |
| `runAction` throws "no flow has this script_id" | The `script_id` was deleted or mistyped. Find the enabled app again, or enable it. |
| `sampleEvent` throws with `"No response"` | It got a version id or a key. Send the `trigger_id` from the trigger's page. |
| The same event fires twice, or one app has two `script_id`s | It was subscribed or enabled twice. Check the saved record first. |
| A user's connections seem lost | A different `userId` (`unique_identifier`) for the same person. |

END OF PAGE
