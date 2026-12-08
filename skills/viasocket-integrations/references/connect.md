# Connecting a user's app

Back to the skill: https://viasocket.com/docs/skill.md

Contents: 1. The token endpoint; 2. The product's Connect button; 3. Right after Connect; Rules

The product's server signs a token for the Connect button (section 1), the button opens viaSocket's popup
(section 2), and some apps need a few choices right after (section 3). Each connection answers an `auth_id`; the rules
at the end say how to store it, and cover the token and the app's `service_id`.

An app without sign-in has no Connect button. Its `auth_id` is `NoAuth`.

Every function named here (`embedToken`, `serviceIdFor`, `listConnections`) is in
https://viasocket.com/docs/apps-api.md. Copy its module once.

## 1. The token endpoint

The Connect popup runs in the browser, so it needs proof of which user is connecting. The product's server signs an
embed token for the signed-in user with `VIASOCKET_EMBED_SECRET` and returns it only to that user, from behind the
product's login. The token goes to the browser; the secret never does.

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


## 2. The product's Connect button

The product draws its own Connect button.
Load viaSocket's script, `https://flow.viasocket.com/connect.js`. The button's click calls the script's
`openViasocketConnection`, which opens viaSocket's popup.
Nothing else opens it: a viaSocket URL built by hand, `window.open` or an iframe shows "Page not found".

The popup first lists the app's triggers and actions for the user to pick, then shows the app's sign-in.
To skip the list, pass them in `filteredActions` and set `skipActionSelection: true`.
A reconnect (with `authId`) always shows the list.

```html
<script src="https://flow.viasocket.com/connect.js"></script>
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
      filteredActions: ['<action_id or trigger_id>'], // consent asks only for these; ids from listActions
      skipActionSelection: true,
      onSuccess: ({ data }) => save(data.id), // data.id is the auth_id
      onError: ({ error }) => showError(error?.message)
      // authId: '<auth_id>' reconnects an expired connection in place
    })
</script>
```

## 3. Right after Connect

Some apps need a few choices from each user before anything works: an id that stays the same on every run, such as
their site in Google Search Console. Ask for it once, right after Connect, save it in the product's database next to
that connection's `auth_id`, and use it on every run. The action's page names the action or trigger that lists it
(Pickers, "also listed by").

## Rules

**The embed token**

- **Sign it for as long as a page stays open.** It is fetched on page load, so an expired one makes the later click
  fail ("unauthorized user").
**The `auth_id`**

- **Store it per user and app.** A user can connect one app more than once (a work and a personal Gmail), and each
  connection has its own `auth_id`.
- **Check the owner before you save it.** viaSocket doesn't check which user owns an `auth_id`, so first find it in
  that user's connections (`listConnections(userId)`).
- **Reconnect an expired connection with its `authId`** (`isExpired: true` in the user's connections). Connect
  returns the same `auth_id`, so nothing stored against it changes. To hear of an expiry without polling:
  alerts.md.

**The `service_id`**

- **The Connect popup takes the app's `service_id`, not its slug.** Section 1's `serviceIdFor` returns it; pass it as
  it comes.

END OF PAGE
