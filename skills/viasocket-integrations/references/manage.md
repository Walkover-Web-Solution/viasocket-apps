# Manage what a user has

Back to the skill: https://viasocket.com/docs/skill.md

Your product can show each user their own connections and flows, and let them disconnect an app or pause, delete or
rename a flow. Each is one call, listed in the table. The notes under it say what the answers hold, what to do before
disconnecting an app, and how long a deleted flow can be restored.

| to | function (of https://viasocket.com/docs/apps-api.md) |
| --- | --- |
| list their connections | `listConnections(userId)` |
| disconnect an app | `revokeConnection(userId, authId)` |
| list their flows (enabled apps, subscriptions, automations) | `listFlows(userId)` |
| pause (`2`), delete (`0`), resume or restore (`1`) a flow | `setFlowStatus(userId, scriptId, n)` |
| rename a flow | `renameFlow(userId, scriptId, { title?, description?, meta? })` |
| change a subscription's handler, connection or inputs | `updateSubscription(userId, scriptId, { code? or webhook?, auth_id?, inputData? })`: only what you send changes. A new `auth_id` or `inputData` (merged over the saved inputs) subscribes the trigger again |

**A connection's** `id` is its `auth_id` (not `auth_row_id`; there is no `identifier` key). `service_name` is the app. `connection_label` is the
account, which tells two accounts of one app apart. The label is often a JSON string (`{"Email":"…"}`), so parse it
before you show it. `isExpired: true` means the user reconnects it in place
(connect.md). To hear of an expiry without polling:
alerts.md.

**A flow's** `id` is its `script_id`. Its `status` is `'active'`, `'paused'`, `'deleted'` or `'drafted'` (an
automation not yet fully saved). Setting the status it already has throws 400
`Status is already set to this value`.

**Before disconnecting an app,** delete (`0`) every flow of that user that uses the connection. While one is active
or paused, disconnecting answers 400 `Failed to delete authentication data`, and its `data` says the connection is in
use by one or more flows. A flow in the bin does not block it. To find the flows on a connection: an enabled app's
entry in the flow list names it in `auth_id`. For a subscription or
an automation, `readFlow` (https://viasocket.com/docs/automations.md) gives
`trigger.auth_id` and each `steps[].service_action_functions[].auth_id`.

**Delete (`0`) is a bin.** The trigger stops at once. Within 7 days, `1` restores the flow, if it was ever published.
After that it is gone for good.

To show a flow's runs, and how long they are kept: `runHistory` on https://viasocket.com/docs/automations.md.

END OF PAGE
