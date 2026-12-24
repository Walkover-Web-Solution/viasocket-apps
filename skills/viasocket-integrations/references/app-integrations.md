# Apps in the product, for its users

Back to the skill: https://viasocket.com/docs/skill.md

The product's users connect the apps they use, such as Gmail, Slack, HubSpot and more. The product can then run
actions in those apps and react to their events, as that user. viaSocket holds the sign-in and keeps each connection
alive, so you build no OAuth, no webhooks and nothing app-specific. The product's server keeps each connection's
`auth_id` per user and app, even when a user has several for one app. The ways below show what the product can do
with a connection.

## Ways to do it

Every way starts with the user's connection (connect.md). A product can use several.

- **Run a single action:** like sending an email or adding a row, with the result back right away. Enable the
  app for that user and run it. Read "Run an action" on
  actions-and-events.md
- **Several steps, a schedule, or an action set up to run later:** a flow per user.
  https://viasocket.com/docs/automations.md
- **React when something happens in the app:** a subscription. "Events" on
  actions-and-events.md
- **Every app on your own integrations page:** your users search or browse all 2,300+ apps in your product's
  screens, with a Connect button and a form for each action.
  https://viasocket.com/docs/product-integrations-page.md
- **Users build their own automations:** viaSocket's screens in your product. https://viasocket.com/docs/embed.md

## Steps

Follow the skill's five steps ("How to work", working.md), with these additions:

1. **Find the actions and triggers first, before any sign-in.** "Find what to call" on
   actions-and-events.md gives each one's app, key and version.
2. **Plan every input.** For each action or trigger, add a block to `viasocket-plan.md`: one line naming it, its
   version and its way ("Ways to do it"), then a table of every input with who gives it and when. The developer
   corrects it before you build, and the report repeats it. For example:

   `fetch_Search_Analytics` `v9` on google-search-console, run through the enabled app

   | input | who gives it | when |
   | --- | --- | --- |
   | `siteUrl` | the user, from a list of their sites | once, right after Connect |
   | `startDate`, `endDate` | the product: the last 28 days | per run |
   | `dimensions` | the product: `["date"]` | per run |
   | `dataState`, `type`, `rowLimit` and the other optional keys | left out on purpose | — |

   Here the user can change their site later on the product's Integrations page. How to fill the table: "Who gives
   each input, and when" on actions-and-events.md
3. **After the developer's yes, get the keys, then a test connection:** setup.md,
   then test-connection.md
4. **Build,** reading the page for each thing the product needs:

   - **Connect an app and store its `auth_id`:** connect.md
   - **Let the user limit a connection to one job** (these actions only, this channel or sheet only), when the
     product needs nothing else from the app: the same page, "Letting the user limit a connection"
   - **Read a connected app's options and run its actions:** actions-and-events.md
   - **List, pause, reconnect or disconnect a user's connections and flows:**
     manage.md
   - **Hear on the product's server when a connection expires or a flow fails:**
     alerts.md
   - **Show the product's own name on an app's consent screen,** only if the developer asks:
     own-oauth-app.md

## Limits

- **An app viaSocket does not have:** report it (feedback.md, "When viaSocket lacks
  it"), or build its plug (plugs.md).
- **A missing action or field on an app viaSocket has:** report it the same way; for a call the app's API makes and no
  action covers, "Your own code with the user's connection" on actions-and-events.md.

## Finished when

Every line holds for each action and trigger, however short the request, and the report says how.

- **Shared company accounts:** the company's admin connects it, and its `auth_id` is saved under the company, not
  the admin, so it outlives them. The server checks a member belongs to that company before using it.
- **Expiry:** reconnected in place, same `auth_id` (alerts.md).
- **A changed or removed account:** its flows and subscriptions are updated or deleted before it is revoked
  (manage.md).
- **No double writes:** a write triggered twice happens once.
- **The plan's table:** every input, and each action's way ("Ways to do it").
- **Where it runs:** on the server, each `script_id` only for its own user. The browser holds only the embed token,
  and an expired connection's `auth_id` to reconnect it (connect.md).
- **Tested:** each action ran and each subscription saw a real event; anything else is **UNTESTED**, with why.

END OF PAGE
