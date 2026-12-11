# From the prebuilt UI to your own screens

Back to the skill: ../SKILL.md

Your product mounted viaSocket's prebuilt UI (the iframe) and now wants its own screens. Your users keep everything
they built, and you replace the screens one feature at a time. "Keep" lists what must stay as it is, and "Replace"
names the call or page for each feature.

The functions named here (`listFlows`, `setFlowStatus`, `runAction`, `listOptions`, `listConnections`, `subscribeEvent`)
are in the module of docs/apps-api.md.

## Keep

- **The same user id** (`unique_identifier` in the embed token). A new id is a new user, with no connections and no
  flows.
- **The connections.** `listConnections(userId)` lists
  them, and each `id` is an `auth_id`. Reconnect only those with `isExpired: true`.
- **The old flows.** They keep running on their own URLs. List, pause or delete them with `listFlows` and
  `setFlowStatus` (manage.md). Never delete them because of the move.
- **The prebuilt UI, to edit an old flow.** `readFlow` (docs/automations.md) returns only a
  flow's code steps, so saving one back from code would drop its app steps. Keep a small "edit older automations"
  button that mounts the UI with `open: { flowId }` (docs/embed.md), or make old flows
  pause-only.

## Replace

- **Apps and actions** → your own list from the catalog, and forms built from each action's typed input and
  `listOptions`: docs/product-integrations-page.md, docs/form-renderer.md,
  actions-and-events.md.
- **The Connect button** → the Connect popup from your own button: connect.md.
- **A flow started by an app's event** → for one reaction, a subscription with a handler
  (`subscribeEvent`). For several steps, an automation with
  that trigger: actions-and-events.md, docs/automations.md.
- **A saved form the user runs later**, once per call or once per item → a webhook automation with one step that calls
  the action (`runOncePerItem` for the per-item case). The user can reopen it as a flow:
  docs/automations.md. The embed's custom response and per-item run become `customResponse` and
  `runOncePerItem` in that flow's `setTrigger`, never both on one flow.
- **Your AI acting in the user's apps** → an enabled app. Enable it once, then make one `runAction` per call, with the
  action chosen at run time: agent-tools.md.
- **`postMessage` events** → your server keeps its own record when it saves a flow, and reads `listFlows` for status:
  manage.md.

## Finished when

- Old users see their old flows and connections under the same id.
- One new feature runs through your own screens, on the test connection, once.
- The iframe is gone from every page except the "edit older automations" button, if kept.

END OF PAGE
