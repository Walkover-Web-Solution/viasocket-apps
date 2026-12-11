# Your product’s own integrations page

Back to the skill: ../../SKILL.md

A product can have its own integrations page, in its own design, built on viaSocket. On it, the product’s users
search or browse every app viaSocket connects to, connect the ones they use, and fill a form to run any action or
follow any trigger.

viaSocket also has these screens ready-made, to mount in the product instead of drawing them: embed.md.

The apps, their actions and triggers, and each action’s form come from viaSocket’s public app list, which anyone
can read without signing in.
The functions named on this page are in the apps module: apps-api.md.

## Finding apps

- `searchApps(text)`: apps whose name starts with the text, for a search box.
- `listApps({ offset, category })`: every app, most used first, one page at a time. An empty page is the end.
- Each app has `appslugname`, the slug the other calls take, and `iconurl`.

## What one app gives back

`listEvents(slug)` returns the app and its actions and triggers (`null` when nothing is published), and
`listActions(userId, slug)` the key and version of each. apps-api.md shows both.

- **Its sign-in:** `service.requires_auth`. `false` means the app has no sign-in: show no Connect button, and send
  `NoAuth` as the `auth_id`. To subscribe to its trigger, pass `undefined` as the `authId` of `subscribeEvent`
  instead: `NoAuth` answers 404 "Authentication does not exist."
- **What a call names:** the `key` and `version` from `listActions`. A version can be sent as `V107`, `v107` or `107`.
- **The form:** `input_schema`, drawn as form-renderer.md explains.
- **What Connect’s `filteredActions` takes:** the `action_id`.

## Calls for each part of your integrations page

The product designs its screens. For each part it may have, the call that serves it and what to save:

- **Search and browse:** `searchApps` as the user types, or `listApps`.
- **Connect:** the Connect button of ../connect.md, showing only the actions the product uses
  (`filteredActions`). Save the `auth_id` it gives under the user.
- **The app’s page:** its actions and triggers, from `listActions` and `listEvents` (above).
- **An action’s form:** draw `input_schema` with the form renderer, and fill its pick lists with `listOptions`.
  A value that never changes can be asked once, right after Connect (../connect.md). Save the
  `inputData`.

## Tokens, caching and feedback

- `searchApps`, `listApps` and `listEvents` need no token; `listActions` needs the user’s embed token.
- The module keeps `listEvents` and `listActions` for 10 minutes. The product may keep them up to a day.

END OF PAGE
