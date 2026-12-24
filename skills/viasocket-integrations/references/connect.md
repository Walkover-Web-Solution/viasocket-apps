# Connecting a user's app

Back to the skill: https://viasocket.com/docs/skill.md

Contents: 1. Connect by link; 2. The Connect popup, when the user must stay on the page; 3. Letting the user limit a
connection; 4. Right after Connect; Rules

The product's server makes one link and sends the user to it; the user signs in on viaSocket's pages and comes back to
the product connected (section 1). A product whose user must stay on the page, with unsaved work, opens viaSocket's
popup instead (section 2). Either way the user can limit what the connection may do (section 3), and some apps need a
few choices right after (section 4). Each connection answers an `auth_id`; the rules at the end say how to store it.

An app without sign-in has no Connect step. Its `auth_id` is `NoAuth`.

Every function named here (`connectLink`, `embedToken`, `serviceIdFor`, `listConnections`) is in
https://viasocket.com/docs/apps-api.md. Copy its module once.

## 1. Connect by link

Two routes on the product's server, nothing in the browser: no script, no popup, no token on the page. It works in a
mobile browser, in a webview and from a link in an email.

1. The product's server asks viaSocket for a link for the signed-in user and sends the browser to it (a plain redirect,
   or a link on the page). The link is for that user, lasts 15 minutes and works once.
2. The user picks the app's actions (unless the product named them), signs in to the app on viaSocket's pages and
   picks any fixed fields (section 3).
3. viaSocket sends the browser back to the product's `returnTo` page with `?app=<slug>&auth_id=<id>`, with
   `&error=<message>` when the app refused, or with `&status=cancelled` when the user clicked Cancel. A `state` the
   product passed comes back unchanged. A closed tab sends nothing; the link expires.

```js
// 1. Send the user to viaSocket
app.get('/connect/:app', requireLogin, async (req, res) => {
  const { url } = await connectLink(req.user.id, req.params.app, {
    returnTo: 'https://myapp.com/connect/done', // https; http://localhost while you build
    state: 'settings', // optional, comes back unchanged: where to send the user next
    actions: ['<action_id or trigger_id>'], // optional; consent asks only for these; ids from each action's page
    skipActionSelection: true // with actions: straight to the app's sign-in
    // authId: '<auth_id>' reconnects an expired connection in place
  })
  res.redirect(url)
})

// 2. The user comes back here
app.get('/connect/done', requireLogin, async (req, res) => {
  const { app, auth_id, state, error, status } = req.query
  if (status === 'cancelled') return res.redirect('/settings')
  if (error) return res.render('settings', { error })

  const mine = (await listConnections(req.user.id)).some((c) => c.id === auth_id) // never save an auth_id you did not check
  if (!mine) return res.status(400).send('Not your connection')

  await db.saveConnection(req.user.id, app, auth_id)
  res.redirect(state === 'onboarding' ? '/onboarding/next' : `/settings?connected=${app}`)
})
```

`connectLink` is `POST /embed/connect-link` with the user's token: body `{ app, return_to, state?, actions?,
skip_action_selection?, limit_to_actions?, fixed_fields?, fixed_fields_title?, fixed_fields_text?, auth_id? }`, answer
`{ url, expires_at }`.

## 2. The Connect popup, when the user must stay on the page

Use the popup only when leaving the page would lose the user's work. It needs code in the browser too, and a popup
opened after an `await` is blocked.

### The token endpoint

The popup runs in the browser, so it needs proof of which user is connecting. The product's server signs an embed
token for the signed-in user with `VIASOCKET_EMBED_SECRET` and returns it only to that user, from behind the product's
login. The token goes to the browser; the secret never does.

```js
app.get('/api/viasocket/token', requireLogin, async (req, res) => {
  const token = embedToken(req.user.id, { expiresIn: '1h' }) // without expiresIn it never expires
  const slugs = String(req.query.apps || '').split(',').filter(Boolean) // ?apps=slack,google-sheets
  const serviceIds = Object.fromEntries(
    await Promise.all(slugs.map(async (s) => [s, await serviceIdFor(req.user.id, s)]))
  )
  res.json({ token, serviceIds })
})
```

### The product's Connect button

The product draws its own Connect button.
Load viaSocket's script, `https://flow.viasocket.com/connect.js?v=2026-12-22`. The button's click calls the script's
`openViasocketConnection`, which opens viaSocket's popup. Keep the `?v=`: a browser holds the script for up to two
days, and a copy from before that date ignores the options of section 3.
Nothing else opens it: a viaSocket URL built by hand, `window.open` or an iframe shows "Page not found".

The popup first lists the app's triggers and actions for the user to pick, then shows the app's sign-in.
To skip the list, pass them in `filteredActions` and set `skipActionSelection: true`.
A reconnect (with `authId`) always shows the list.

```html
<script src="https://flow.viasocket.com/connect.js?v=2026-12-22"></script>
<script type="module">
  // on page load, not in the click: the browser blocks a popup opened after an await
  const { token, serviceIds } = await fetch('/api/viasocket/token?apps=<app_slug>').then((r) => r.json())
  const save = (authId) =>
    fetch('/api/viasocket/connected', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app: '<app_slug>', authId })
    })
  button.onclick = () =>
    openViasocketConnection(token, serviceIds['<app_slug>'], {
      filteredActions: ['<action_id or trigger_id>'], // consent asks only for these; ids from each action's page
      skipActionSelection: true,
      onSuccess: ({ data }) => save(data.id), // data.id is the auth_id
      onError: ({ error }) => showError(error?.message)
      // authId: '<auth_id>' reconnects an expired connection in place
    })
</script>
```

## 3. Letting the user limit a connection

Skip this section unless the product needs only a fixed job from the app: a few actions, or one channel, sheet or
project. Two options do it, on the link (section 1) or on the popup (section 2). Use either one or both: viaSocket
enforces them on every run, and only the user can change them, by connecting again.

| Option | What the user sees | What it does |
| --- | --- | --- |
| `limitToActions: true` | Before sign-in, the actions you passed, to read. They cannot switch one off. | The connection runs only those actions. |
| `fixedFields: ['<input_key>']` | Right after sign-in, one dropdown per entry, filled from their own account, under the names of the actions it limits. | viaSocket sends the value they picked on every run, whatever `inputData` says. |

```js
const { url } = await connectLink(userId, '<app_slug>', {
  returnTo: 'https://myapp.com/connect/done',
  actions: ['<action_id>'], // the only actions this connection will run
  limitToActions: true,
  fixedFields: ['<input_key>'] // the user picks it on viaSocket's page; do not ask for it, store it or send it
})
// the popup takes the same: openViasocketConnection(token, serviceId, { filteredActions, limitToActions, fixedFields })
```

**What still works, and what answers `403`.** A limited connection is used like any other: enable the app once,
then run each action on its list, from your server, on your own schedule, or as your own agent's tools. An action off
the list, your own code (`custom_code`), events, automations and viaSocket's own AI-tool flows answer `403` with it.
Passing actions with neither option limits nothing in viaSocket: it only narrows the permissions the app's own
sign-in screen asks the user for.

**Which actions**

- **Name actions, not triggers.** A limited connection runs actions only, so a trigger you name is left out. So is an
  action that uses another sign-in of the app than the rest.
- **With `limitToActions` the user always sees the list,** also with `skipActionSelection`: it is what they agree to.
  With no actions passed, they choose among all of the app's actions.

**Which fields**

- **An entry of `fixedFields` is the input's key on the action's page** ("Inputs the user picks"). An input inside a
  group takes its path, `group.key`.
- **One entry is one question to the user,** answered with one value from a dropdown. It limits every action of the
  connection that has that key. An action that has none of the keys is not limited, and the user is told so.
  List an entry after the one its options depend on: the sheet after its spreadsheet.
- **A fixed field holds its form of the action.** Slack's `Send_Message` can post to a channel, a person or a thread.
  With `destination.channel_id` fixed it posts to that channel only: a run that asks for a person or a thread goes to
  the channel. The action's page says so: an input listed with `when` belongs to that choice.
- **Fix a field only when it is the action's one way of naming its target.** An action whose page lists two target
  inputs with no `when` between them (a channel and a user id, both plain) can still be pointed at the other one by
  a run, and viaSocket cannot tell the two apart. Do not fix either: pick another action, or ask for the value
  yourself (section 4). This holds for every action of the connection that has the key. Limiting the actions works
  as before.
- **An input that depends on a fixed one,** such as the columns of the fixed sheet: call `listOptions` as usual and
  leave the fixed keys out of `existingFields`. viaSocket fills them. `listOptions` answers `403` for the fixed input
  itself and for an action off the list.
- **Two actions that name one thing differently: join the keys with `=`.** Google Sheets' `Add_New_Row_to_Sheet`
  takes `spreadsheet_Id` and its `List_Rows_in_Sheet` takes `spreadSheet_id`. As one entry,
  `'spreadsheet_Id=spreadSheet_id'`, the user picks the spreadsheet once and it limits both. Listed apart, they are
  asked twice and can pick two different ones.
- **Leave a fixed input out of `inputData`,** also one the action's page marks required: viaSocket fills it.
- **Fix a field here, or ask for it yourself (section 4)?** Here, when the value should never change without the user
  connecting again. Yourself, when the user changes it often.
- **Optional:** `fixedFieldsTitle` and `fixedFieldsText` put your own heading and line above the fields, as plain
  text.

**Showing the user what they chose**

- **Read it from the user's connections**
  (`listConnections(userId)`), after a link or a
  popup and on any later page load. A limited connection carries `allowed_actions`, the `action_id`s it runs, and
  `fixed_fields`, one `{ key, label, value }` per entry: `key` is the entry as you passed it, `label` the name the
  user picked ("#sales"), `value` its id.
- **Show `label`** ("Posting to #sales"). It can be `null` on an older connection: use your own words then.
- **`limit_pending: true`** on a connection means its user left before picking, so it runs nothing. Offer Connect
  again with that connection's `id` as the `authId`.

**A connection that already exists, or has expired**

- **To limit a connection that exists, reconnect it with its `authId` and the options.** Its `auth_id` and
  `script_id` stay the same, now limited.
- **Any later reconnect needs only the `authId`:** after an expiry, to finish a connection its user left before
  picking, or for a "Change channel" button. viaSocket shows the user the actions the connection has and asks its
  fields again, with the last pick selected. Pass the options again only to change which actions or fields it has.

## 4. Right after Connect

Some apps need a few choices from each user before anything works: an id that stays the same on every run, such as
their site in Google Search Console. Ask for it once, right after Connect, save it in the product's database next to
that connection's `auth_id`, and use it on every run. The action's page lists it under "Inputs the user picks".

Or let viaSocket ask for it: pass the input's key in `fixedFields`, when section 3 allows it. The product then skips this step for
that input.

## Rules

**The connect link**

- **Make a fresh one on every click.** It is for one user, lasts 15 minutes and works once; a stored link is a dead
  link. Never show one user's link to another.
- **`returnTo` is an `https` page of the product's own** (`http://localhost` while you build), behind the product's
  login, so the page knows which user came back.
- **Read the result from the query and nothing else.** `auth_id`, `error`, `status`, and your own `state`, as section
  1 shows. There is no message, callback or token to handle.
- **A product with no page to come back to** (a chat bot, a command line) leaves `returnTo` out. The user then ends
  on viaSocket's own "connected" page, and the product finds the new connection in
  `listConnections(userId)`.

**The embed token** (popup only)

- **Sign it for as long as a page stays open.** It is fetched on page load, so an expired one makes the later click
  fail ("unauthorized user").
**The `auth_id`**

- **Store it per user and app.** A user can connect one app more than once (a work and a personal Gmail), and each
  connection has its own `auth_id`.
- **Check the owner before you save it.** viaSocket doesn't check which user owns an `auth_id`, and on the link it
  arrives in a query string anyone can type, so first find it in
  that user's connections (`listConnections(userId)`).
- **Reconnect an expired connection with its `authId`** (`isExpired: true` in the user's connections). Connect
  returns the same `auth_id`, so nothing stored against it changes. To hear of an expiry without polling:
  alerts.md.

**The `service_id`** (popup only)

- **The Connect popup takes the app's `service_id`, not its slug.** The token endpoint's `serviceIdFor` returns it,
  the same id the app's page prints; pass it as it comes. The link takes the slug.

END OF PAGE
