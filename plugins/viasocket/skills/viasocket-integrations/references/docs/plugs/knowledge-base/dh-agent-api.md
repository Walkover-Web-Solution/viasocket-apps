# Developer Hub agent API

Every HTTP call the plug guides make. Writes go through the agent API: one call per plug, connection, component,
action or trigger, plus the dry run and the publish. The server builds the table rows behind each call (step form,
component links, the plug's `errorComponent`, the draft copy of a published version, encrypted secrets, `aiLogs`) and
refuses a call that breaks a rule before it writes anything. The few writes it does not cover, and every read, are
listed under "Other calls".

## Calling it

- **URL**: `<API_BASE>/developers/<ORG_ID>/agent/plugs` plus the path in "Calls" (`<API_BASE>`: `dh-workflow.md`
  "Tools").
- **Auth**: through the viaSocket MCP, send the call with `call_any_api_of_viasocket` and the header `Authorization`
  set to `""` (the MCP fills in the token). Without the MCP, send the token yourself as `Authorization: <token>`
  (the agent token) or `proxy_auth_token: <token>` (the Developer Hub login token). Never print a token.
- **Two required headers** on every agent API call, or the call is refused with `header_required`:
  - `x-dh-agent-via`: `mcp` (through the MCP), `token` (a token without the MCP), `chatbot` (the in-product
    builder) or `request-integration`.
  - `x-dh-agent-skill`: the value the guide you follow names (`viasocket-developer-hub-plug`,
    `viasocket-developer-hub-action`, `viasocket-developer-hub-connection` or
    `viasocket-developer-hub-request-integration`).

  The server writes both into every `metadata.aiLogs` entry and sets `isaiaction` and `aiorgid` itself.
- **Body**: JSON with only the keys listed below; any other key is refused (`invalid_input`). Code is always plain
  JavaScript text, never wrapped in `{"source": …}`.
- **One write at a time per plug**: a second write while one is running is refused with `save_in_progress` (409);
  send it again when the first answers. The plug-row MERGE ("Other calls") takes no lock, so never send it in parallel
  with an agent API write on the same plug.
- `?verbose=true` adds the saved row to each item (and a dry run's full output). Rows carry code and forms; ask only
  when you need them.

## Answers

Success: `{ success: true, message, data: { ok, summary, items, warnings } }`.

- `ok` is `false` when any item failed. `summary` counts items per outcome plus `total`.
- Each item: `entity` (`plug`, `connection`, `component`, `action`, `trigger`, `field`), `id`, `name`, `outcome`
  (`created`, `updated`, `unchanged`, `published`, `passed`, `failed`, `skipped`), `refs` (ids for later calls),
  `url` (where a person opens it in the Developer Hub), `facts`, `warnings`; a `failed` or `skipped` item also has
  `code` and `detail`.
- Report item and top-level `warnings` to the person.

Refused: `{ success: false, message, data: { code } }` with status 400, 403, 404, 409 or 502, and nothing was
written. Act on `code`, never on the wording of `message`:

| `code` | Meaning and what to do |
| --- | --- |
| `invalid_input` | The body broke the schema. `data.errors: [{ field, rule }]` lists every problem: fix them all and send once. |
| `header_required` | Add `x-dh-agent-via` and `x-dh-agent-skill`. |
| `plug_not_found`, `plug_deleted` | The plug is not this org's, or is deleted. |
| `save_in_progress` | Another write on this plug is running: send the same call again. |
| `create_failed` | The plug row was not created (502): send again once. |
| `ai_context_too_large` | The merged `aiContext` would pass 4 KB: keep only durable findings. |
| `connection_not_found` | The connection is not a version of this plug (dry run: also 403 when this org may not use it). |
| `connection_in_use` | A published action or trigger uses this connection version: save a new version instead. |
| `component_not_found` | Save the named components first. |
| `component_in_use` | Versions link this component: save the new behaviour under a new name and link that. |
| `action_not_found` | The action is not part of this plug. |
| `key_type_mismatch` | The key already belongs to the other type (action vs trigger): use another key. |
| `version_missing` | The action has no version yet: save it with a full PUT first. |
| `code_block_missing`, `code_block_not_allowed` | Send exactly the blocks of its type ("Save action or trigger"). |
| `field_not_found`, `field_exists`, `field_key_locked` | PATCH named a field that is not there, added one that is, or tried to change a `key`. |

Item codes (the call ran, one item failed or was skipped): `run_failed`, `empty_result`, `no_code`,
`write_not_run`, `version_missing` (dry run); `description_required`, `connection_required`, `dry_run_required`,
`dry_run_skip_not_allowed`, `plug_incomplete`, `slug_invalid`, `slug_taken`, `blocked_by_other_item` (publish).

## Calls

| Step | Call |
| --- | --- |
| Create plug | `POST /` |
| Save connection | `PUT /<PLUGIN_ID>/connection` |
| Save component | `PUT /<PLUGIN_ID>/components` |
| Save action or trigger | `PUT /<PLUGIN_ID>/actions` |
| Patch action or trigger | `PATCH /<PLUGIN_ID>/actions/<ACTION_ID>` |
| Dry run | `POST /<PLUGIN_ID>/dry-run` |
| Publish | `POST /<PLUGIN_ID>/publish` |

`aiContext` (on create plug, save connection and save action; never on PATCH): durable findings deep-merged into the
plug's `metadata.aiContext` (objects merged, lists replaced, `updatedAt` set), under 4 KB, no secrets.

### Create plug

Body: `name` (required, 1–100), `domain` (required, the app's host: no scheme, no path), `description` (≤5000),
`category` (≤20 strings), `tags` (≤50), `iconUrl` (http or https), `brandColor` (hex, `#1A2B3C`), `domains` (hosts
the plug's code calls; default `[domain]`), `aiContext`.

Creates a private, unpublished plug (`plugin_origin: "Community"` outside viaSocket's own org). When the org already
has a plug that is not deleted on that `domain`, the answer is `unchanged` with that plug's id and nothing is
created. `refs.pluginId` is the id for every later call.

### Save connection

One connection version (an `oauth_details` row). No `connectionId` → a new version, named `V<highest + 1>`. With
`connectionId` → that version is updated.

| Body key | Required | Value | Stored as |
| --- | --- | --- | --- |
| `type` | yes | `Basic`, `Auth2.0`, `Auth1` or `NoAuth` | `type`, `authfields.authentication.type` |
| `label` | yes | `{ key, path, masked? }`: `key` is the label's name (≤200); `path` a bare property path such as `context.authData.testcode.email` (≤500, no `${}`) | `connectionlabelkey`, `connectionlabelvalue`, `_connectionlabelvalue` (`${path}`), `isconnectionlabelmasked` |
| `requestParams` | yes | `{ headers, body, queryParams }`, each `[{ name, value }]`; `value` is a synchronous JS function body that returns the value (only `context` and plain globals: no `await`, `axios` or components) | `authenticationpaths` |
| `domains` | yes | every host the plug's code calls (≥1) | a new version's `whitelistdomains` (with the plug's hosts); always added to the plug's. An update leaves the version's own list as it was, so a new host needs a new version |
| `grantType` | OAuth 2.0 | `Authorization Code`, `Implicit`, `Client Credentials` or `Password Credentials` | `granttype` |
| `fields` |  | the fields the user fills in the sign-in window | `authfields.authentication.fields` |
| `customScreen` |  | `true` for a scan-or-approve screen | `authfields.authentication.customScreen` |
| `testCode`, `accessTokenCode`, `refreshTokenCode`, `revokeCode` |  | plain JS function bodies; `null` or left out when unused | `testcode`, `accesstokencode`, `refreshtokencode`, `revokeapicode`, stored as `{"source": …}` |
| `authorizeUrl` | Auth Code, Implicit | the provider's authorize URL | `authrequrl` |
| `redirectUrl` | Auth Code, Implicit, OAuth 1.0 | `<AUTH_URL>/redirect/auth2.0` (OAuth 2.0) or `<AUTH_URL>/redirect/auth1` (OAuth 1.0) | `redirecturl` |
| `queryParams` |  | an object of static authorize-URL params (`response_type`, minimal `scope`, PKCE) | `queryparams` (a JSON string) |
| `scopeSeparator` | OAuth 2.0 with scopes | `space` or `comma` | `scopeseperatedby` |
| `auth1Parameters` | OAuth 1.0 | `{ requestTokenUrl, authorizeUrl, accessTokenUrl, signatureMethod }` | `auth1parameters` |
| `iconPath` |  | path to the account's avatar in the test response | `iconurlpath` |
| `clientId`, `clientSecret` |  | the app-level client id and secret, only as the guide's connection step allows | `clientid`, `clientsecret` (encrypted, never returned) |
| `preferred` |  | `true` makes it the plug's preferred connection (the plug's first connection becomes it anyway) | plug `preferedauthversion` |

- **Every save writes every column from the body.** A key you leave out is saved empty: an edit sends the whole body
  with the change, never only the changed keys. The client id and secret are the exception: a save without them keeps
  the stored ones.
- To edit, rebuild the body from the stored row with `connections.md` "Stored Columns and Body Keys".
- The answer has `refs.connectionId` and `url`.

### Save component

Body: `name` (required, a JavaScript name), `params: [{ name, sample? }]` (`name` a JavaScript name), `code`
(required, the function body), `description`.

Found by `name`. A new one is created as `userGenerated`; the server wraps the body as
`async function <name>(<params>) { … }`. The same body again answers `unchanged`. A component that live versions link
keeps its code and params (`component_in_use`), so a new behaviour gets a new name; only its description may change.
`errorComponent` is the exception: a save changes it at once in every version that links it, published ones included,
so adapt it to the app's error keys before the first publish.

### Save action or trigger

Body:

| Key | Required | Value |
| --- | --- | --- |
| `key` | yes | letters, digits and `_` (≤100); never changes |
| `name` | yes | ≤200 |
| `description` | yes | 1–5000 characters |
| `type` | yes | `action` or `trigger` |
| `triggerType` | triggers only | `hook` (instant), `polling` (scheduled) or `manual_webhook` (manual) |
| `inputFields` | yes | the input-field JSON of `input-fields.md` (`[]` when the form has no fields) |
| `code` | yes | `{ <block>: "<JS>" }` with the blocks of its type (below) |
| `connectionId` |  | the connection version; never on a manual trigger |
| `scopes` |  | this action's own OAuth scopes, one string joined by the connection's separator; never on a manual trigger |
| `category`, `subCategory` | actions | `actions.md` "Actions" (saved `''` on triggers) |
| `preferredStepName` |  | ≤200 |
| `sample` |  | an object: the output a run returns (`code-runtime.md` "Samples") |
| `canPaginate`, `scheduleTimeOptions` | scheduled only | `canPaginate: true` when `perform` pages with `context.paginationData`; allowed poll minutes from `5`, `15`, `60`, `720`, `1440` (`[]` = all) |
| `components` |  | `[{ name, usedIn: [<block name or field key>] }]`: every component the code or a dynamic field calls, saved first |
| `aiContext` |  | durable findings |

Blocks per type (a missing required block is `code_block_missing`; a block the type does not have is
`code_block_not_allowed`):

| Type | Required | Optional |
| --- | --- | --- |
| Action | `perform` | — |
| `hook` | `performsubscribe`, `performunsubscribe`, `performlist` | `modifytriggerdata`, `transferoption` |
| `polling` | `perform`, `performlist` | `transferoption` (`modifytriggerdata` is accepted but never runs on a scheduled trigger: leave it out) |
| `manual_webhook` | `performlist` | `modifytriggerdata` |

What the server does:

- **Found by `key`.** A new key creates the action and its V1. A known key updates the action row and its writable
  version: the newest draft, or, when it has none, a new draft copied from its newest version (an item warning names
  both). A key never changes type (`key_type_mismatch`). A different key always makes a new action, even with the
  same name.
- **A full save replaces the version's form and code.** It rebuilds the form from `inputFields`, writes every block
  of the type (blocks you leave out are saved empty) and the connection. `sample` and `scopes` change only when sent.
  So send the complete current form and every block, never only the part you changed: for a partial change use
  PATCH.
- **Connection**: the one sent, else the one the action already uses, else the plug's preferred one. A manual trigger
  has none. With no connection on the plug yet, the item warns: save one and save the action again.
- **Components**: links `errorComponent` (created when the plug has none) to every block with code and every dynamic
  field, and each named component. Every named component must exist (`component_not_found`).
- The answer: `refs.versionId` and `refs.version` (`V<n>`), `url`, `facts.fields` (the number of fields saved),
  `facts.status`.

### Patch action or trigger

Changes only what it names, on the same version rules (no `aiContext`). At least one of:

- `name`, `description`: the action row only; no new version.
- `fields: [{ key, set: { <property>: <value or null> } }]` or `[{ key, remove: true }]`: finds the field by key at
  any depth; `null` removes that property; `key` itself never changes (`field_key_locked`).
- `addFields: [{ field, after?, group? }]`: adds after the field `after`, inside the input group `group` when given,
  at the end when `after` is left out. A field cannot be added first: to put one first, send a full save.
- `code: { <block>: "<JS>" }`: only the blocks named, each allowed for the type.
- `sample`, `components`.

`category`, `subCategory`, `scopes`, the connection and the schedule settings change only with a full save. Every
check runs before the first write. The answer is the same item as a full save.

### Dry run

Body: `authId` (required: the user connection's `id` from "User connections"), `actionIds` (≤100; none = every
action and trigger of the plug), `inputs: { <ACTION_ID>: { <fieldKey>: <value> } }` (a field inside an input group:
`{ <groupKey>: { <childKey>: <value> } }`), `alsoRun`, `doNotRun`.

Runs the newest version of each action, through the same engine as the Developer Hub test buttons, one at a time:

1. **Every field with code** (`optionsGenerator`, `fieldsGenerator`, `suggestionGenerator`, dynamic help `source`),
   in form order. It passes only when it returns a non-empty list: an array, or `{ data: [...] }` /
   `{ children: [...] }`. Anything else, `{ message }` included, fails with `empty_result`. A passed field's first
   option becomes the value for the fields after it, unless `inputs` sets that field (put a multiselect's value there
   as an array). A field without code (a static dropdown, a boolean, text) gets a value only from `inputs`. Fields a
   `fieldsGenerator` builds are not run.
2. **The blocks**: an action's `perform` when its `category` is `GET`, `LIST`, `FIND`, `SEARCH` or `FIND/SEARCH`
   (any case) or it is in `alsoRun`, and it is not in `doNotRun`; any other action is skipped (`write_not_run`). A
   scheduled trigger's `perform`, then `performlist`; any other trigger's `performlist`. Subscribe, unsubscribe,
   modify and transfer never run.

Each run gets `context` = `{ req: { body: {}, query: {}, headers: {} }, res: {}, vals: {}, paginateData: {} }` plus
`inputData` (the `inputs` and the values chosen above); no `scheduledTime`, no `paginationData`. A run stops at the
runtime's time limit (about 15 s). An
item answers the output's shape in `facts` (`type`, up to 12 `keys`, `count`, `ms`), never its records
(`?verbose=true` adds them). A failed run is `run_failed` with the app's status and message in `detail`.

**A version passes** when all its items passed; a skipped write action passes when its fields passed. The pass lasts
24 hours and is for the version as saved: any later save of it needs a new dry run before publish. Ids in
`actionIds` that are not the plug's come back as a warning. The connection must belong to this plug and be usable by
this org (404 not found, 400 another plug's, 403 not this org's).

### Publish

Body: `visibility` (required, `private` or `public`), `note` (required, ≤500: saved as the version's publish note),
`actionIds` (≤100; none = every action and trigger with a draft: name them), `skippedDryRun`, `appSlugName` (the
plug's URL slug on its first publish: lowercase letters, digits and single hyphens).

Checks every chosen action before the first write, then publishes the plug first, then each version and its action.

- **Each action with a draft needs** a description (`description_required`), a connection when its version uses one
  (`connection_required`), and a passed dry run of the version as saved within 24 hours (`dry_run_required`).
  `skippedDryRun: true` replaces the dry run only for a version with no connection (manual trigger, `NoAuth`) or with
  a `Basic` connection without a custom screen; any other is refused (`dry_run_skip_not_allowed`). It applies to
  every action in the call, so publish OAuth actions in a separate call without it.
- **An unpublished plug** also needs `name`, `description`, `domain`, a `category` and a connection
  (`plug_incomplete`), and a free, valid slug (`slug_taken`, `slug_invalid`; default: the saved slug, else one made
  from the name). It gets `status: "published"`, the slug and `audience` (`Private` or `Public`). A published plug's
  `audience` only changes to `Public`, when public is chosen. If the plug fails these checks, nothing is published
  (`blocked_by_other_item` on the rest).
- **Each passing version** becomes `published` with the note, and `L1_VERIFIED` when its dry run passed and it was
  `NOT_VERIFIED` or `L2_REJECTED` (never after a skip). The previous published version is recorded in the new version's `metadata.aiLogs` for rollback. Its action
  points at it and gets `isvisible: true` for public, `false` for private: publishing privately hides an action that
  was public.
- A published action named in `actionIds` without a draft only gets the visibility. What fails stays a draft and
  comes back `failed` with its code. Nothing to publish answers `items: []` and a warning.
- A skip is logged on the plug's `metadata.aiLogs` as `published without dry run: skipped by the developer`.

## Other calls

Not agent API calls: no `x-dh-agent-*` headers. Paths start at `<API_BASE>`. Table routes take `identifier` and
`filter` as query params and answer `{ success, message, data }` with `data` a list of rows. Always send `fields`
(comma-separated columns, `rowid` first) on a table read: a connection read without it returns the client secret in
plain text. A column the table does not have fails the whole read (400 `Error fetching from table …`): send only
columns named in these files.

| What | Call |
| --- | --- |
| Search a plug by name | `GET /dbdash/getPluginByQuery?query=<name>&mode=dh` → `data`: plug rows fuzzy-matched on name and search key, not domain (compare the domain yourself), across the token's org (viaSocket's own org sees every org's plugs). `fields` is ignored. |
| The org's plugs | `GET /developers/<ORG_ID>/get/plugins?identifier=<ORG_ID>&filter=getAllPlugins&fields=…` |
| One plug | `GET /developers/<ORG_ID>/get/plugins?identifier=<PLUGIN_ID>&filter=getPluginDetails&fields=…` |
| Connection versions | `GET /developers/<ORG_ID>/get/oauth_details?identifier=<PLUGIN_ID>&filter=getAuthDetails&fields=…` |
| Connection usage | `GET /developers/<ORG_ID>/GetUsedInCountForAuth?pluginId=<PLUGIN_ID>` → `[{ authid, count, authtype, actionstatus }]` per connection version and action status |
| Actions and triggers | `GET /developers/<ORG_ID>/get/actions?identifier=<PLUGIN_ID>&filter=getAllActions&fields=…` (deleted ones left out) |
| Versions of an action | `GET /developers/<ORG_ID>/get/action_version?identifier=<ACTION_ID>&filter=getActionVersions&fields=…` (skip `isdeleted: true`) |
| Components | `GET /developers/<ORG_ID>/get/reusable_components?identifier=<PLUGIN_ID>&filter=dhGetReusableComponentDetails&fields=rowid,function_name,params,code,description` |
| Components linked to a version | `GET /developers/<ORG_ID>/get/action_version_component_table?identifier=<VERSION_ID>&filter=dhGetUsedComponentInActionVersionDetails&fields=rowid,component_id,action_version_id,metadata` |
| Versions linking a component | `GET /developers/<ORG_ID>/get/action_version_component_table?identifier=<COMPONENT_ID>&filter=dhGetUsedActionVersionForComponent&fields=…` |
| User connections | `GET /authtoken/orgid/<ORG_ID>/serviceid/<PLUGIN_ID>/version/<AUTH_ID>` → every connection of the plug, all versions: keep rows whose `auth_version_id` is `<AUTH_ID>`. Each row: `id` (the `authId` for a dry run), `connection_label` (`"<key> : <value>"`), `auth_version_id`, `type`, `isExpired`. Credentials are never returned; ignore the row's `userDetails` and never show it. |
| Current user | `GET /users/me` → `data.id` |
| Branding (new plug) | `POST /openai/dh/getBrandDetails` `{ pluginDomain, pluginName, pluginId }`: looks up logo and colour, then writes them, the `name` and `domain` you send, and whatever columns its AI lookup returns onto the plug row (it may overwrite any column). Re-read the plug afterwards and fix what it got wrong with the MERGE. |
| Plug-row MERGE | `PUT /developers/<ORG_ID>/update/plugins?identifier=<PLUGIN_ID>&filter=updatePluginDetails` with the changed columns and the full `metadata` (`dh-workflow.md` "Plug Row MERGE"). It replaces `metadata` whole. Never send `status` or `audience` here: publish sets them. |
| Unlink a component from a draft | `PATCH /developers/<ORG_ID>/delete/action_version_component_table` `{ action_version_id, component_id, status }`: `status` is the version's real status, read first; a published version is refused. The server trusts the `status` you send. |
| Plug analytics | `GET /developers/<ORG_ID>/analytics/plugins?identifier=<PLUGIN_ID>&filter=getPluginDetails` (optional `startTime`, `endTime`); failures by status: `GET /developers/<ORG_ID>/analytics/error-codes/action_version?identifier=<VERSION_ID>&filter=getActionVersions&type=action` (`type`: `action`, `sheduleTrigger` or `instantTrigger`) |

Never call: `/openai/dh/getActionTriggersSuggestions` (it creates actions), the table `create/` routes, or `update/`
and `delete/` routes for anything the agent API covers (plugs other than the MERGE, connections, components, actions,
versions). `delete/` routes delete for good.

END OF PAGE
