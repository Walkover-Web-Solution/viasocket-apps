# Edit a flow one step at a time

Back to the skill: https://viasocket.com/docs/skill.md

Contents: When to use this page; How a flow is stored; The calls; Read the flow; Add a step; What to send for each
kind of step; If/else; Move, rename, pause, delete, duplicate; Publish or discard; Pitfalls; Not run yet; Finished when

Flows built in the editor at https://flow.viasocket.com are made of steps of several kinds: JavaScript, an API call,
an app action, a variable, a comment, an if/else with paths. Save Steps on my-automations.md
cannot touch them: it replaces every step with JavaScript steps. The calls on this page are the editor's own. They
change one step and leave the rest alone, so you can edit a flow a person built by hand.

## When to use this page

Save Steps is the shorter way to build a flow: one call, where a branch is an `if` in a step's code and an app's
action is a call from a step's code. This page does what Save Steps cannot:

- change, move, pause or delete one step of a flow that was built in the editor, and keep the rest;
- add an if/else, an app action, an API call or a variable as its own block, which a person then sees and edits in
  the editor;
- keep the change in a draft until it is published.

| the job | use |
| --- | --- |
| build a new flow of JavaScript steps | Save Steps, my-automations.md |
| change, add, move or delete one step of an existing flow | this page |
| add an app action, an API call, a variable, a comment or an if/else as its own block | this page |
| change the trigger | Save Trigger, my-automations.md ("The trigger") |

Every call here edits the **draft**. The live flow keeps running its published copy until you publish (last section).

Sign in and the token: agent-access.md. Every call below goes to
`https://flow-api.viasocket.com` with `Content-Type: application/json` and `Authorization: <VIASOCKET_AGENT_TOKEN>`.
Through the viaSocket MCP: `call_any_read_api_of_viasocket` for a GET, `call_any_api_of_viasocket` for the rest.
These calls take the developer's own token only, never a product user's token. Reads change nothing. Each write
needs the developer's yes, as "2. Plan, then a yes" on working.md says; one yes for
the whole edit is enough when the plan named every step it changes.

## How a flow is stored

A flow keeps a draft (`json_script`) and a live copy (`published_json_script`) of the same shape. Two parts matter
for editing: `order` is the layout, `blocks` is one entry per step.

```json
{
  "order": {
    "root": ["JS_Code", "swtcjqxqxc71", "Send_Message"],
    "swtcjqxqxc71": ["hello_world", "ifcbEEA77ihg"],
    "hello_world": [],
    "ifcbEEA77ihg": []
  },
  "blocks": {
    "JS_Code": { "type": "function", "status": "ACTIVE", "identifier": "funcayeEXAhT" },
    "swtcjqxqxc71": { "type": "ifGroup", "parent": "root", "identifier": "swtcjqxqxc71" },
    "hello_world": { "type": "ifBlock", "parent": "swtcjqxqxc71", "status": "ACTIVE",
      "condition": "context.res?.JS_Code?.hello === 'world'", "identifier": "ifcbjqxqxc71" },
    "ifcbEEA77ihg": { "type": "ifBlock", "parent": "swtcjqxqxc71", "isElseBlock": true, "identifier": "ifcbEEA77ihg" },
    "Send_Message": { "type": "plugin", "status": "ACTIVE", "identifier": "funcTaETyARf",
      "service": { "eventId": "row1jrbor", "serviceId": "rowbu58rc", "authVersionId": "auth2mHzakL1", "actionVersionId": "rowfbatr4n6g" } }
  },
  "trigger": { "triggerType": "webhook" }
}
```

- **`order`**: the step titles under each parent. `root` is the main line. An if/else group and each of its paths
  are parents too.
- **`blocks`**: one entry per step, keyed by the step's title.
- **title**: the step's name and its key everywhere: in `blocks`, in `order`, in the call URLs, and in
  `context.res.<title>` when a later step reads its result. A title already in use comes back with `_1` added.
- **`stepId` / `identifier`**: an id you make when you place the step. Letters and digits only. It never changes,
  even when the title does. Make it from the prefix of the kind plus 8 random letters or digits.
- **`status`**: `DRAFTED` is placed but not filled in, `ACTIVE` runs, `INACTIVE` is paused.

| kind of step | `type` | id prefix | its content lives in |
| --- | --- | --- | --- |
| JavaScript | `function` | `func` | `code` (Read the steps) |
| API call | `api` | `func` | `code` (Read the steps) |
| app action | `plugin` | `func` | `code` (Read the steps), a JSON string |
| variable | `variable` | `vari` | `data` on its block |
| comment | `comment` | `cmnt` | `data` on its block |
| if/else group | `ifGroup` | `swtc` | nothing: it only holds paths |
| one path of a group | `ifBlock` | `ifcb` | `condition` on its block |
| what a webhook caller gets back | `response` | the title is always `response` | `data` on its block |

## The calls

Every write answers the whole updated flow under `script` (its `json_script` holds the new `order` and `blocks`), so
no read is needed after a write. Use that answer for the next call. `<project_id>` is the project the flow is in: the
developer's default is `proj<org_id>`, and the editor's address bar shows it as
`flow.viasocket.com/projects/<org_id>/<project_id>/...`. Refusals come as real statuses: 400 names the problem,
401 is a missing or wrong token.

| to | call | body |
| --- | --- | --- |
| read the flow (layout) | `GET /projects/<project_id>/scripts/<script_id>?type=flow` | none |
| read every step's content | `GET /scripts/<script_id>/functions/` | none |
| read one step's content | `GET /scripts/<script_id>/functions/<stepId>` | none |
| place a new step | `POST /scripts/<project_id>/<script_id>/stepv2` | `{ type, title, stepId, orderGroup, position?, actionId?, stepChildDetails?, data? }` |
| fill, edit or rename a step | `PUT /scripts/<script_id>/stepv2/<title>` | by kind, below; always `type` |
| move a step | `POST /scripts/<script_id>/reorder/<title>` | `{ "parent", "newIndex" }` |
| pause or resume a step | `PUT /scripts/<script_id>/stepv2/<title>/changestatus` | `{ "status": "INACTIVE" }` or `"ACTIVE"` |
| delete a step | `DELETE /scripts/<script_id>/stepv2/<title>` | `{ "title": "<title>_DELETED" }` (see Delete) |
| publish the draft | `PUT /projects/<project_id>/scripts/<script_id>/publish` | `{}` |
| discard the draft | `PUT /projects/<project_id>/scripts/<script_id>/revert` | `{}` |

## Read the flow

Two reads. The flow read says where each step sits; the steps read says what is inside each one.

```bash
curl -s "https://flow-api.viasocket.com/projects/$PROJECT_ID/scripts/$SCRIPT_ID?type=flow" \
  -H "Authorization: $VIASOCKET_AGENT_TOKEN"
```

Under `data`: `id`, `title`, `status`, `json_script` (the draft: `order`, `blocks`, `trigger`),
`published_json_script` (the live copy), `project_id`, `org_id`, `metadata`.

```bash
curl -s "https://flow-api.viasocket.com/scripts/$SCRIPT_ID/functions/" -H "Authorization: $VIASOCKET_AGENT_TOKEN"
```

Under `data`, one object per step that has content: `{ id, title, type, code, published_code, auth_id, action_id,
action_version_id, ... }`. `id` is the step's `identifier`. `code` is the draft, `published_code` the live one
(`null` until the first publish). For a `function` step `code` is the JavaScript. For a `plugin` step it is a JSON
string of the action's whole definition plus the chosen connection and inputs: parse it. Variables, comments, paths
and the response block have no entry here; their content is on the block in `json_script`.

List the workspace's flows and their `script_id`: List Flows on my-automations.md.

## Add a step

Adding a step is two calls: **place** it, then **fill** it. A step that is only placed sits in the flow as
`DRAFTED` with no content.

```bash
# 1. place
curl -s -X POST "https://flow-api.viasocket.com/scripts/$PROJECT_ID/$SCRIPT_ID/stepv2" \
  -H "Authorization: $VIASOCKET_AGENT_TOKEN" -H "Content-Type: application/json" \
  -d '{ "type": "function", "title": "clean_lead", "stepId": "funcTestA002", "orderGroup": "root", "position": 0 }'

# 2. fill
curl -s -X PUT "https://flow-api.viasocket.com/scripts/$SCRIPT_ID/stepv2/clean_lead" \
  -H "Authorization: $VIASOCKET_AGENT_TOKEN" -H "Content-Type: application/json" \
  -d '{ "type": "function", "title": "clean_lead", "code": "return { ok: true }" }'
```

Keys of the place call:

| key | needed | meaning |
| --- | --- | --- |
| `type` | yes | `function`, `api`, `plugin`, `variable`, `comment`, `ifGroup` or `ifBlock` |
| `title` | yes | the step's name: letters, digits and `_`. A name already taken comes back with `_1` added, so read the real name from the answer's `order` |
| `stepId` | yes | the id you made: letters and digits only, 12 characters at most (the prefix plus 8). Anything else is a 400 that names the rule |
| `orderGroup` | yes | the parent: `root`, the title of an if path, or a group's id when adding a path to it |
| `position` | no | the index of the step this one goes **right after**. `0` lands it second. Left out, it goes last. No value puts a step first: place it, fill it, then move it with `newIndex: 0` |
| `actionId` | `plugin` only | the action's `action_id` from List Actions |
| `stepChildDetails` | `ifGroup` only | the group's first path, see If/else |
| `data` | `comment` only | the comment text; a comment is complete after the place call |

The fill call needs `type`; `title` is a new name, sent only to rename the step. Its answer is 201 `function created successful` for every kind.
A fill on a title that was never placed answers 400 `Step does not exist. Please refresh.`

## What to send for each kind of step

Each body goes to `PUT /scripts/<script_id>/stepv2/<title>`.

**JavaScript.** `code` is the function body; the rules of
https://viasocket.com/docs/automations.md ("The steps") apply, and `context.res.<title>` reads an earlier step's
result.

```json
{ "type": "function", "title": "clean_lead", "code": "return { ok: true }" }
```

A JavaScript step that calls a registered app action (`await sendMessage({ inputData })`) carries the registration
as `subfunctions`. A fill that leaves `subfunctions` out keeps the step's own; send the whole list to change them, or
`[]` to remove them:

```json
{ "type": "function", "title": "with_action",
  "code": "return await sendMessage({ inputData: { ... } })",
  "subfunctions": [{ "name": "sendMessage", "authId": "auth2mHzakL1", "actionId": "row1jrbor" }] }
```

`authId` is the connection and `actionId` the action's `action_id` (Save Steps stores its
`service_action_functions` under these names).

**API call.** `code` is an object. `headers` and `queryString` are lists of `{ name, value }`; a value may hold
`${context.req.body.email}`, which is filled in at run time. `postData.text` is the body as a string, and it is read
as a JavaScript object literal, not as JSON: a context value goes in bare (`context.req.body.email`), while
`${...}` inside a quoted string is sent as-is.

```json
{ "type": "api", "title": "notify_server",
  "code": {
    "url": "https://api.example.com/leads",
    "method": "POST",
    "headers": [{ "name": "Content-Type", "value": "application/json" }],
    "queryString": [{ "name": "source", "value": "${context.req.body.source}" }],
    "postData": { "mimeType": "application/json", "params": [], "text": "{\"email\": context.req.body.email, \"fixed\": 1}", "comment": "" },
    "customHeaders": "",
    "customQueryParams": "" } }
```

A later step reads the reply at `context.res.<title>` (for a JSON reply, the parsed body).

**App action (`plugin`).** Three moves, because the fill must send the action's full definition back.

1. Place it with the action's id: `{ "type": "plugin", "title": "Send_Message", "stepId": "funcTaETyARf",
   "orderGroup": "root", "actionId": "<action_id>" }`.
2. In the answer, the new block `script.json_script.blocks.<title>` carries `service` (`eventId`, `serviceId`,
   `actionVersionId`) and `metaData`: the action's definition (`source`, `inputJson`, `inputFields`, `authType`,
   `actionName`, `sampleData`, `selectedValues` and more). Keep all of it.
3. Fill with the whole `metaData` as `code`, plus the connection and the inputs. `auth_id` is the connection
   (`auth_id` of List Connections). `action_id` here is `service.actionVersionId` from the block, not the
   `actionId` of the place call. The keys of `inputData` are the action's page keys
   (https://viasocket.com/docs/<service_id>/<action>.md), built and proved as "Building a workflow" step 6 on
   my-automations.md says (Options for `PICK` keys, Run Action once).

```json
{ "type": "plugin", "title": "Send_Message",
  "auth_id": "auth2mHzakL1",
  "action_id": "rowfbatr4n6g",
  "code": { "...every key of metaData...": "",
    "selectedValues": {
      "authData": { "id": "auth2mHzakL1" },
      "inputData": { "destination": { "messageto": "channel", "channel_id": ["C0123ABCD"] }, "markdown_content": "New lead" } } } }
```

A fill with only `selectedValues`, or `selectedValues` plus `source`, answers 400 `Failed to update the step.`
An app without sign-in takes `"auth_id": "NoAuth"`. A value such as `"limit": "${context.req.body.limit}"` inside
`inputData` is filled in at run time; the editor's display keys (`_limit`) are not needed. A step saved this way ran
for real (Slack, List all Public Channels) with the value the webhook sent.

**Variable.** `data` is the value as a string; a later step reads it at `context.vals.<title>`.

```json
{ "type": "variable", "title": "tax_rate", "data": "0.18" }
```

**Comment.** Complete after the place call: `{ "type": "comment", "title": "cmntTestD002", "stepId": "cmntTestD002",
"orderGroup": "root", "data": "note for humans" }`. Its title is its id, and it always sits in `root`.

**Response.** The block titled `response` sets what a webhook caller gets back. `data` is a JavaScript expression.

```json
{ "type": "response", "title": "response", "data": "context.res.with_action", "responseType": "custom" }
```

The block exists only once the flow has one (Save Steps and the editor make it). `context.res` answers every step's
result.

## If/else

An if/else is a group (`ifGroup`) that holds paths (`ifBlock`). Each path has a JavaScript condition and its own
list of steps in `order`. The server makes and keeps the ELSE path itself.

1. **Place the group with its first, empty path.** One call makes both. The group's title is its own id.

```json
{ "type": "ifGroup", "title": "swtcjqxqxc71", "stepId": "swtcjqxqxc71", "orderGroup": "root",
  "stepChildDetails": { "type": "ifBlock", "title": "ifcbjqxqxc71", "stepId": "ifcbjqxqxc71", "orderGroup": "swtcjqxqxc71" } }
```

2. **Give the path its condition and a readable title.** The URL uses the path's current title, which is still its
   id. The path's key becomes `hello_world`, and an ELSE path appears in the group with `isElseBlock: true`.

```
PUT /scripts/<script_id>/stepv2/ifcbjqxqxc71
{ "type": "ifBlock", "title": "hello_world", "condition": "context.res?.JS_Code?.hello === 'world'" }
```

3. **Put steps inside a path.** Place them with `orderGroup` set to the path's title (`"orderGroup": "hello_world"`),
   then fill them as usual.
4. **Another path (else-if).** Place an `ifBlock` in the group (`"orderGroup": "swtcjqxqxc71"`), then give it a
   condition as in step 2. The server keeps it in front of ELSE.

The ELSE path's condition is "none of the other paths"; the server rewrites it whenever a path's condition is saved
or a path is deleted. Its title stays its id: read it from `order[<group id>]`. Steps go inside ELSE the same way,
with `orderGroup` set to its id. A group may sit inside a path (`"orderGroup": "hello_world"` on an `ifGroup`
place call): nested if/else runs. Steps that follow the group in `root` run after it for every path.

A group itself cannot be deleted (400 `ifGroup cannot be deleted`): delete its paths. Deleting a path takes the
steps inside it along.

## Move, rename, pause, delete, duplicate

**Move** (the editor's drag and drop). `newIndex` is the index the step ends at in that parent's list, from 0.
`parent` is `root` or a path's title; a different parent moves the step into or out of an if path.

```
POST /scripts/<script_id>/reorder/Send_Message
{ "parent": "root", "newIndex": 2 }
```

`position` (place) and `newIndex` (move) count differently: `position: 0` lands a step at index 1,
`newIndex: 0` at index 0.

**Rename.** The fill call to the old title, with the new title in the body and the step's content:

```
PUT /scripts/<script_id>/stepv2/old_name
{ "type": "function", "title": "new_name", "code": "return 1" }
```

`blocks` and `order` change to the new title; the identifier stays. Other steps and conditions that read
`context.res.old_name` are not rewritten (a condition on the old name went false on the next run): fill each of
them again with the new name.

**Pause and resume.** `{ "status": "INACTIVE" }` pauses the step, `{ "status": "ACTIVE" }` resumes it, on
`PUT /scripts/<script_id>/stepv2/<title>/changestatus`.

**Delete.** `DELETE /scripts/<script_id>/stepv2/<title>`. For a step that is in the live copy, send
`{ "title": "<title>_DELETED" }`: the draft keeps it as `<title>_DELETED` with status `DELETE`, the live flow keeps
running it, and the next publish removes it from both. A `DRAFTED` step needs no body. Deleting a path works the
same way: it and every step inside it get `_DELETED`, and ELSE is rebuilt without it.

**Duplicate.** No call of its own (`POST /scripts/<script_id>/duplicatestep/<title>` answers 400 `Block ... not
found` for a title and for an id): place a new step right after the original (`position` = the original's index),
then fill it with the original's content from the steps read.

## Publish or discard

Step edits stay in the draft; the live flow keeps running its published copy until you publish.

```bash
curl -s -X PUT "https://flow-api.viasocket.com/projects/$PROJECT_ID/scripts/$SCRIPT_ID/publish" \
  -H "Authorization: $VIASOCKET_AGENT_TOKEN" -H "Content-Type: application/json" -d '{}'
```

201 `successfully published the flow`; `published_json_script` then matches the draft. Save Steps publishes as part
of its own call; a flow edited here needs this separate publish. Ask before it: publishing is what puts the change
in front of real runs. A paused flow refuses it (400 `The flow can't be published because it's paused.`): resume it
first (status `1`, the table after "Building a workflow" on my-automations.md),
or leave it paused and say the edit is unpublished.

Discard, `PUT .../revert` with `{}`, sets the draft back to the live copy. **It drops every draft change**, including
ones a person made in the editor, and on a never-published flow it leaves the flow empty.

After the publish, check a run and the flow's status with the three calls after "Building a workflow" on
my-automations.md (recent run, run history, pause or delete).

## Pitfalls

- **Never call `POST /scripts/<project_id>/<script_id>/addmultipleactions`.** It is the AI builder's route and
  replaces the whole draft: every existing step was marked `_DELETED` and a broken block appeared. Only discard
  undoes it.
- **Titles can change under you.** A duplicate title is stored with `_1` added; use the name in the answer.
- **Two ids for an app action.** `actionId` (place) is the action; `action_id` (fill) is `service.actionVersionId`.
- **An open editor does not refresh.** A person with the flow open in the editor does not see your changes until
  they reopen it, and a save from their stale copy can overwrite yours. Say when you edit a flow someone may have
  open.
- **Work from the last answer.** Every write returns the full new layout; indexes from an older read may be wrong.
- **A run error that names a wrong path** means the path was guessed: every `context.res.<title>.<path>` comes from
  that step's real result (the steps read, Run Action, or the run history).

## Not run yet

Everything above was run against test flows on 2026-12-16 (built, edited, published and run through their webhook),
except the rows below. Treat each as unproved: run it on a test flow first, and the report says so.

| area | what is known |
| --- | --- |
| Delay and Human Intervention steps | the place call carries `breakPoint: { "isDelay": true }` or `{ "isIntervention": true }` on a `plugin` step; the fill bodies are unrun |
| testing one step on its own | the editor posts to `POST /<org_id>/<script_id>/execute`; the body is undocumented. Test an app action's `inputData` with Run Action before the fill, and the whole flow through its trigger after the publish |

## Finished when

The flow in the developer's account has the step edits the plan named and nothing else: the reads show the new
`order` and `blocks`, every edited JavaScript step still lists its `subfunctions`, and every app action's
`inputData` ran once through Run Action. The draft was published if they said yes, and the report says whether it
was. A flow a person may have open in the editor was named as such. Nothing was discarded without their yes.

END OF PAGE
