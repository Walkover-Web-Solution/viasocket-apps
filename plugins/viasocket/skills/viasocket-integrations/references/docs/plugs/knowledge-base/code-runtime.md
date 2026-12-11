# Code runtime

The rules every code block of a plug follows (action `perform`, trigger blocks, dynamic-field code, and connection
code where this file says so), and what the runtime gives each block and does with its return value. The steps
(plan, save, dry run, review) are in the guides and `dh-workflow.md`; this file is what they cite.

| For… | Read |
| --- | --- |
| perform code per action pattern, the list shape, an action's fields | `actions.md` |
| trigger blocks: subscribe, poll, sample, modify, transfer | `triggers.md` |
| field JSON, field design, dynamic-field code, reusable components | `input-fields.md` |
| connection code, `requestParams`, `domains` | `connections.md` "Code Blocks", "Request Params and Hosts" |
| the dry run, saving a component | `dh-agent-api.md` "Dry run", "Save component" |
| taking a sample from a dry run | `dh-workflow.md` "Dry Run" |
| the review of the code | `plug-review.md` checks 1-5, 10, 16 |

## Always

- Never print, log or return keys, tokens or secrets: `console.log` writes to the step's log
  (`console.log(context.authData)` included).
- Hosts, paths and keys in this file's examples are placeholders: take the real ones from the app's docs.

## Checklist

Read it before the first save of a run, and check every block against it before each save. Each line is short for a
rule below or in the file it names; the rule wins.

1. One `try` and one `catch`; the `catch` only awaits `errorComponent(error)` (a Get's `{ found: false }` return may
   come first). No nested `try`, nothing after the call, no `{ success: false }` or made-up results ("Code Rules").
2. No helper or inner functions, no wrappers, no reusable component called from a `perform` or a trigger block:
   components are only for a field's generator ("Code Rules", Plain and short; `input-fields.md` "Reusable
   Components").
3. Order: read the inputs, check the required ones, build the request, call, return.
4. Each required input is checked (`if (!x) throw new Error('<Label> is required.')`) before it is used: before the
   URL, before `JSON.parse`, before any conversion. Nothing else is checked, beyond a pair the pattern's section
   names (two parameters that only work together).
5. `?.` on every property read, `encodeURIComponent` on every id in a URL.
6. The payload is built once and filtered once with the standard filter ("Code Rules", Requests). An optional
   `number` where `0` is not a value the user means is sent as `x || undefined` ("Code Rules", Inputs).
7. A JSON text field: `input-fields.md` "Arrays of Objects" (required: check, then parse; optional: parse only when
   filled).
8. No `require`, `import`, `process`, `URL`, `btoa`, `setInterval`, `axios.create` or another missing global; no
   reserved name declared ("Code Rules", Globals, Reserved names).
9. Errors reach `errorComponent`: no `validateStatus` or other setting that turns an error status into a returned
   value.
10. No credential, auth header or `context.authData` outside a host or path ("Universal Rules", rule 2).
11. No loop over pages, records or selected items, no `Promise.all` ("Code Rules", Loops).
12. Nothing hardcoded that the docs let the user choose ("Universal Rules", rule 7).
13. Return `response?.data` as sent; a List or Search returns `{ data, message }` (`actions.md` "List"); a file:
    "Code Rules", Files.
14. A 2xx body that says it failed throws the app's own message.
15. The template of the action's pattern: `actions.md` "Templates".

## Which Rules Apply

| Block | Error path | Follows |
| --- | --- | --- |
| Action `perform`; trigger `performsubscribe`, `performunsubscribe`, `perform`, `performlist`, `modifytriggerdata`, `transferoption`; field code (`optionsGenerator`, `fieldsGenerator`, `suggestionGenerator`) | one `try`, `catch` → `await errorComponent(error)`; an instant or manual `performlist` calls nothing, so it is a bare `return` of the sample, no `try` | this whole file |
| A reusable component (the fetching code a field calls) | `catch (error) { throw error; }`; the field code that calls it awaits `errorComponent` | this file but the one block shape (`input-fields.md` "Reusable Components") |
| `errorComponent` itself | throws, never returns | "errorComponent" |
| Connection `testCode`, `accessTokenCode`, `refreshTokenCode`, `revokeCode` | one `try` returning `response?.data`, `catch (error) { throw error; }`; no `errorComponent`, no rebuilt message; `testCode` on a 200 error body: `throw new Error(response?.data?.error)` in the `try` | "Code Rules" (Plain and short, Globals, Reserved names) and rule 10; the rest: `connections.md` "Code Blocks" |
| Connection `requestParams` values | synchronous; a throw drops every param | `connections.md` "Request Params and Hosts" (own globals) |

## Universal Rules

1. **The app's API docs are the source of truth.** Build from the current, generally available version of the API
   (when docs exist in several versions, the newest one). Never use anything the docs mark deprecated or legacy. Never
   guess or invent an endpoint, parameter, value or capability (sorting, searching, paging): if the docs do not show
   it, the plug does not use it, and the report says what was missing.
2. **Auth never goes in code.** The connection's `requestParams` add the credentials to every request to a
   whitelisted host. Action, trigger and component code never sets an auth header, key, token or secret: in code,
   `context.authData` values are placeholders such as `"${context.authData.api_key}"`, which the runtime replaces only
   in the URL's host and path and in the connection's `requestParams`. So read `context?.authData?.<key>` only to
   build a host or path (a subdomain, a region, an account id); never put it in a query, a body or a header. Code
   cannot sign a request with a secret (an HMAC signature): only the connection's own code (its test, token and request
   params code) sees real values. On a connection with credentials, every host the code calls must be in its
   `domains` (`connections.md` "Request Params and Hosts").
3. **Every documented parameter is a field, exactly once.** Before designing, list every request parameter the docs
   give for each endpoint the action calls: path, query and body, nested properties included, optional and advanced
   ones too. Each one becomes one field (static, or produced by a `fieldsGenerator`). The only ones left to code:
   authentication, values the engine supplies (`hookUrl`, a scheduled trigger's time window and paging) and a value the
   action's name fixes to its one documented value (an action named "Archive Task" sends `archived: true`); never a
   limit, page size, sort or filter the user could choose. Never two fields for one parameter,
   and never a field the docs do not list, even one that works (the one exception: the `response_fields`
   multiselect of a List, and of a Search without its own fields parameter, `actions.md` "List"). A scheduled trigger adds only the fields it needs (`triggers.md` "Scheduled
   Trigger"). After the save, check that the saved fields cover that list (`input-fields.md` "Editing a Form").
4. **Each field mirrors its parameter** (`input-fields.md` "Field Design"): required only where the docs say required
   (a path parameter always is), the docs' type, and its list of allowed values.
5. **One error path.** Each block that calls an API is one `try { … } catch (error) { await errorComponent(error); }`
   ("Code Rules"); a block that only returns a fixed object has no `try`.
   The plug's `errorComponent` reports the failure; nothing else catches, rethrows or returns errors.
6. **Runtime is Node.js in a sandbox.** Libraries are globals; nothing is imported ("Code Rules", Globals).
7. **Nothing hardcoded that the docs let the user choose.** A limit, page size, sort, filter or format the API takes
   is a field with the API's default (and, for a limit, its maximum) named in `help`. A default goes in perform code
   only (`context?.inputData?.limit || 50`), never in the input JSON and never as a `defaultValue` key. Never a default
   on an Update's record fields: it overwrites the saved value on every run. Pass the user's values as given: never
   cap them or hardcode a maximum page size. Code that pages on its own (a dropdown's component, a poll), a sample
   (`limit: 1`) or a transfer page uses a fixed page size: the largest the docs allow, or the engine's cap.
8. **Dropdowns for ids.** An input that takes an id is a dynamic dropdown (or a dynamic multiselect when the
   parameter takes several) whenever the API has an endpoint that lists those records, with its parent dropdowns in
   place. A text id is right only for the record an Update or Delete changes (one required `string`, usually mapped
   from an earlier step; `actions.md` "Update", "Delete") or when nothing lists the records. When the API can list a
   resource, the plug also has a List action for it.
9. **Backward compatible.** Never rename or remove a field `key`, an action `key` or a connection field `key`: live
   flows read them. Moving an existing field into an input group changes its path, so live flows lose the value.
   Change labels, help and visibility, or add optional fields.
10. **Optional chaining on every path** in every block and generator: `response?.data?.items`,
    `context?.inputData?.email`. A missing key otherwise throws `TypeError` in production.

## Code Rules

Templates per block: `actions.md` (action patterns), `triggers.md` (trigger blocks), `input-fields.md` "Dynamic Field
Code" (field code).

- **Plain and short.** A block holds only what its request needs, in this order: read the inputs, check the required
  ones, build the request, call, return. No helper or inner functions of any kind (no `const quote = (v) => …` inside
  the block) and no wrappers. No checks beyond the required inputs. Map each field straight to its API key and use the
  value as the form types it ("Values"): no type checks on strings and booleans; convert only what the API needs in
  another shape.
- **One shape for every block**:

  ```javascript
  try {
    const { contact_id, email } = context?.inputData || {};
    if (!contact_id) throw new Error('Contact ID is required.');

    const response = await axios.patch(`https://api.example.com/v1/contacts/${encodeURIComponent(contact_id)}`, { email });
    return response?.data;
  } catch (error) {
    await errorComponent(error);
  }
  ```

  One `try` and one `catch` per block: no nested `try`, no `try` around a single call, nothing after
  `await errorComponent(error)` (it throws for you). A failure inside `try` is a `throw new Error('<clear message>')`:
  - a required input that is empty: check each before the call (the record id and every parent id in the path), because a
    mapped value can arrive empty and would call the wrong URL;
  - a 2xx response whose body says it failed (`{ "ok": false }`): throw the app's own message from the body.

  A returned value always counts as success. No fake success and no fallback: never return `{ success: false }`, an
  error message, or a made-up result (`{ deleted: true }`) in place of what the API answered; a `message` for an empty
  result is fine. The one handled case: a Get whose docs say 404 (or 410, "gone") means the record does not exist
  returns `{ found: false }` before the error call (`actions.md` "Get"). When the API answers 404 for other causes too,
  return early only on the error the docs give for a missing record. Every other error, a Delete's 404 included, goes
  to `errorComponent`.
- **Requests**: `axios` (or `fetch`), the API's own JSON. Send only fields the user filled: build the payload, then drop
  `undefined`, `null`, `''` and `[]` once (not field by field), so a cleared list never erases the record's list:

  ```javascript
  const payload = _.omitBy(raw, (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length));
  ```

  Encode ids in URLs (`encodeURIComponent`). An update sends only what changes, unless the API replaces the whole
  record (`actions.md` "Update").
- **Responses**: the API's data is `response?.data`. Return it as the API sends it: no unwrapping (`response?.data?.data`),
  no picked or renamed keys, no added `success`, `deleted` or `message` keys. Owned elsewhere: a list action's
  `{ data, message }` and its response-fields pick (`actions.md` "List"); a scheduled `perform`'s array (`triggers.md`
  "Scheduled Trigger"); a file ("Files").
- **Files**: an endpoint that answers a file (PDF, image, archive) instead of JSON. Never `JSON.parse` it. The step's
  output is JSON, so return one object: text (CSV, XML, plain) as
  `{ content_type, file_name, content }`; anything else read with `responseType: 'arraybuffer'` and returned as
  `{ content_type, file_name, content_base64: Buffer.from(response?.data).toString('base64') }`. `content_type` is the
  response's `content-type` header; `file_name` comes from its `content-disposition`, else the record's id and the
  type's extension. The description ends with `Note: returns the file as <the shape>.` (`actions.md` "Templates",
  File download).
- **Inputs**: `context?.inputData?.<key>`. An optional field the user never touched is `undefined`; one they cleared
  arrives as `''`, `[]`, `0` (number), `false` (boolean) or the current time (date). The payload filter drops `''` and
  `[]`; a cleared number, boolean or date looks like a real value. A cleared optional `number` is `0` and the filter
  keeps it, so where `0` is not a value the user means (a limit, an amount, an id), send `x || undefined`; where `0`
  is a real value and "not set" must differ, use a dropdown or a `string`. Use `??` for a boolean or number default,
  so `false` and `0` stay (`||` only where `0` is not valid, as for a limit). Units the user thinks in (days, a date) are converted in code; the user never computes a timestamp.
- **Loops**: none. Each call the job needs runs once per run: never loop over pages, records or selected items, never
  nested loops, never `Promise.all`. The engine pages for you: a scheduled trigger through
  `context.paginationData` (`triggers.md` "Scheduled Trigger"), a paged dropdown through `context.paginateData`
  (`input-fields.md` "Dynamic Fields"). A pattern whose job takes two calls (search then create, read then replace)
  makes each once (`actions.md`).
- **Globals**: `axios`, `fetch`, `FormData`, `URLSearchParams`, `Buffer`, `atob`, `crypto`, `jwt`, `_` (lodash),
  `moment` (moment-timezone), `cheerio`, `https`, `setTimeout`, `XMLParser`, `XMLBuilder`, `XMLValidator`,
  `__executionStartTime__` (a `Date`), `console.log`. Not available: `require`, `import`, `process`, `URL`, `btoa`
  (use `Buffer`), `TextEncoder`, `structuredClone`, `setInterval`, `clearTimeout`, `AbortController`, `Blob`.
  `axios` is a wrapper: call `axios(config)`, `.get`, `.post`, `.put`, `.patch`, `.delete` or `.request`, never
  `axios.create`, `axios.isAxiosError` (use `error?.isAxiosError`), defaults or interceptors.
- **Reserved names**: never declare `context`, `axios`, `fetch`, `console`, `authData`, `_`, `errorComponent`,
  `_getAccessToken`, `getBasicAuthData`, `datatypeValidator`, `changeDateFormat`, `fieldsChanges` or a component's
  name: the runtime's own code runs in the same scope ("How a block runs").
- **Time limits**: a dry run, subscribe and modify run about 15 s; a whole live flow about 30 s; a scheduled poll 5
  minutes.
- **A 401** from an action on an OAuth 2.0 connection marks the user's connection expired and emails them, so a
  missing or wrong auth setup breaks every user's connection, not only the run.

## Runtime Reference

What each block receives and what the engine does with its return value.

### How a block runs

Every block except a scheduled trigger's live `perform` runs inside this wrapper (a scheduled `perform` runs in the
poll loop of `triggers.md` "How a poll runs", with the same `context.authData`, `context.inputData` and components):

```text
async function <step>(contextToAppend) {
  let context = { ...contextToAppend };                 // what the caller passes: "Context per block"
  context.inputData = {};
  const console = { log, error };                       // lines go to the step's log
  const axios = <wrapper bound to the connection>;      // and fetch
  try {
    let authData = await _getAccessToken(<connection>); // getBasicAuthData for Basic, nothing without a connection
    context.authData = authData;
    <context.inputData filled from the form, each value converted to its field's type with _.set>
    <every component linked to the version>
    <your block>
  } catch (error) {
    throw { error, ... };                               // the step fails with error.status, 400 when none
  }
}
```

The names in this wrapper share your block's scope; that is why "Code Rules" reserves them.

### Context per block

| Block | Runs | `context` besides `inputData` and `authData` | Also in `context.inputData` | Time |
| --- | --- | --- | --- | --- |
| Action `perform` | at its step in a live flow | `req` (the trigger's `body`, `query`, `headers`), `res` (earlier steps), `vals`: read none of them | — | the whole flow's ~30 s |
| Any block in a dry run | the agent dry run | `{ req: { body: {}, query: {}, headers: {} }, res: {}, vals: {}, paginateData: {} }` (`dh-agent-api.md` "Dry run") | the dry run's `inputs` | 15 s |
| `optionsGenerator`, `fieldsGenerator`, `suggestionGenerator` | when the field loads or a field it reads changes | the flow builder's context, plus `paginateData` | the form's values so far; `__searchText` in a searchable dropdown | 15 s |
| `performsubscribe` | publish, switch on | `{}` | `hookUrl` | 15 s |
| `performunsubscribe` | pause, delete, trigger change | `{}` | `hookUrl`, `performsubscribe` | 15 s |
| `performlist` | Test | the flow builder's context | — | 15 s |
| `modifytriggerdata` | each live event; Test | `req`: `{ body, headers, query, url, requestType }` (on Test, `body` = the sample) | `hookUrl`, `performsubscribe` | 15 s |
| `transferoption` | each transfer page | — | `transferOption.offset` | 15 s |
| `perform` (scheduled) | each poll | `paginationData` (`0` at each poll's start) | `scheduledTime` | 5 min per poll, every page included |

### What the engine does with the return value

| Block | Return | Engine |
| --- | --- | --- |
| Action `perform` | the API's data, in its shape | becomes the step's output; a throw fails the step |
| `perform` (scheduled) | an array | one run per item, about 3 s apart, no cap, no dedupe; `[]` none; a non-array is one item; nothing is one empty run (`triggers.md` "How a poll runs") |
| `performlist` | one object | saved as the sample; on Test it feeds Modify |
| `performsubscribe` | what Unsubscribe needs | saved as `inputData.performsubscribe`; a throw stops the publish |
| `performunsubscribe` | anything | ignored, and so is its failure |
| `modifytriggerdata` | object, array or `[]` | the event; one run per element (first 1000, about 3 s apart); no run |
| `transferoption` | `{ data, offset, uniqueIdentifier }`, `data` always an array | at most 200 records per page, 15,000 in all, each a run that skips Modify |
| Field code | `input-fields.md` "Dynamic Fields" | options or fields in the form; a suggestion goes to the AI |

### Values

- `context.authData`: placeholders ("Universal Rules", rule 2). A nested key is a nested placeholder
  (`"${context.authData.account.region}"`); an OAuth 2.0 or OAuth 1.0 connection also has a copy under
  `accesstokencode`; with no connection it is undefined.
- `context.inputData`: each value arrives already typed by its field; the empty values of "Code Rules" (Inputs) apply
  to fields the user cleared; a field nobody filled is usually missing (`undefined`).

  | Field type | The code receives |
  | --- | --- |
  | `string`, `html`, `markdown` | a string |
  | `number` | a number |
  | `boolean` | `true` or `false` |
  | `multiselect`, or a field with `list: true` | an array |
  | `input groups` | an object (`context?.inputData?.address?.city`) |
  | `date` | a `Date`, or a string when the field sets `dateFormat` |

- `__executionStartTime__`: a `Date` in every block: when the live run or poll started, or the current time in a dry
  run.
- `_scriptId` names the runner, not the flow (the same value in every Subscribe): never use it.
- A caught axios error keeps `error.response.status`, `.statusText`, `.data` and `.headers`, `error.message`,
  `error.code` and `error.isAxiosError`; `error.config` and `error.request` are removed.
- `console.log` and `console.error` write to the step's log; `console` has nothing else.
- Requests to private network addresses are refused. Memory is 256 MB per run.

## errorComponent

Every plug has one `errorComponent`, which each action save creates and links (`dh-agent-api.md` "Save component").
Each block's `catch` calls `await errorComponent(error)`. It never returns: it throws
`{ message, status, code, originalError }`, and the engine takes that `status` as the step's status (400 when there is
none). Keep `status` the app's own HTTP status: a 401 has consequences ("Code Rules").

The default component (param `error`):

```javascript
const STATUS_MESSAGES = {
  400: 'The request is invalid or contains missing or incorrect parameters.',
  401: 'Authentication failed or credentials are missing.',
  403: 'You do not have permission to access this resource.',
  404: 'The requested resource could not be found.',
  408: 'The request took too long to complete.',
  409: 'The request conflicts with the current state of the resource.',
  422: 'One or more input values are invalid.',
  429: 'Rate limit exceeded. Please try again later.',
  500: 'An unexpected error occurred on the server.',
  502: 'Received an invalid response from an upstream service.',
  503: 'The service is temporarily unavailable.',
  504: 'The upstream service did not respond in time.',
};

if (!error?.isAxiosError) {
  throw {
    status: error?.status ?? 400,
    message:
    error?.message || JSON.stringify(error || {}) || 'Request Failed',
    originalError: {
      name:error?.name,
      message: error?.message,
      stack: error?.stack
    },
  };
}

const status = error.response?.status ?? 500;
const data = error.response?.data;

const message =
  data?.message ||
  error.message ||
  STATUS_MESSAGES[status] ||
  'Request Failed';

throw {
  message,
  status,
  code: error.code,
  originalError: data
};
```

- A `throw new Error('…')` from your block (not an axios error) leaves with status 400 and its message.
- An axios error leaves with the response's status (500 when there was no response) and `data.message`, else axios'
  own message, else the text for that status.

When the app puts its error message or code elsewhere (`error.message`, `errors[0].detail`, `error_code`), save
`errorComponent` again (`dh-agent-api.md` "Save component") with this code, changing only the lines that read the
message and the code. Keep `STATUS_MESSAGES` and the first branch: without them the component fails on the errors they
handle. For an app that answers `{ "error": { "message": "…", "type": "invalid_request" } }`, the two changed parts
are:

```javascript
const message = data?.error?.message || data?.message || error.message || STATUS_MESSAGES[status] || 'Request Failed';

throw { message, status, code: data?.error?.type || error.code, originalError: data };
```

## Samples

Every action and trigger saves a `sample`: one object in the shape a live run returns, so the next steps can map from
it. No real emails, names or ids in it.

- **Action**: the output of a real run, personal values replaced by neutral ones (taken as `dh-workflow.md` "Dry Run"
  says); one the dry run does not execute (it writes): built from the docs' response example, in the shape the code
  returns.
- **Trigger**: one object with a `viasocket_help` key, returned by `performlist` code: from an API call for a scheduled
  trigger, a fixed object in the webhook's shape for an instant or manual one (`triggers.md` "Sample").
- Option samples: `input-fields.md` "Field Design".

## Developer Hub (DH) URLs

Every agent API answer gives the item's `url`. Built by hand, on `https://flow.viasocket.com/` (production):

- Plug: `developer/<ORG_ID>/plugin/<PLUGIN_ID>/analytics`
- Action or trigger: `developer/<ORG_ID>/plugin/<PLUGIN_ID>/<action|trigger>/<ACTION_ID>?versionId=<VERSION_ID>`
- Connection: `developer/<ORG_ID>/plugin/<PLUGIN_ID>/auth/<CONNECTION_ID>`

Never write an id you do not have: link the plug instead.

END OF PAGE
