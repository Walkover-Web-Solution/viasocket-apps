# Plug actions

What to build for a plug's action: its pattern, `category` and `subCategory`, fields and `perform` code. The steps
(research, plan, save, dry run, report) are in `../skills/SKILL-ACTION.md` and
`dh-workflow.md`; this file is what those steps cite. Read this page up to the end of "Action Perform", then go to the
one pattern section the table in "Choosing the Pattern" names. Do not read the other patterns.

| For… | Read |
| --- | --- |
| rules every code block follows: error path, payload filter, loops, responses, files, the sample | `code-runtime.md` "Checklist" (before the first save), "Universal Rules", "Code Rules", "Runtime Reference", "errorComponent", "Samples" |
| field JSON, field design, order, naming, custom mapping, dynamic fields | `input-fields.md` "Field Design", "UX Field Ordering", "Naming Conventions", "Dynamic Fields", the type's section |
| the save body (`category`, `subCategory`, `scopes`, `components`, `sample`); the dry run | `dh-agent-api.md` "Save action or trigger", "Dry run" |
| the plug's existing actions, research, a sample from a dry run | `dh-workflow.md` "Find What Exists", "Research the API", "Dry Run" |
| the connection an action uses, its hosts and scopes | `connections.md` |
| the review of an action | `plug-review.md` checks 1-12, 16-20 |
| who may publish; wins over every file | `publish-policy.md` |

## Always

- Read the plug's existing actions first (`dh-workflow.md` "Find What Exists"): change the action that already does
  the job, never add a second, and reuse the plug's field keys. The same record id has the same key in the plug's Get,
  List, Update and Delete actions (`eventId` in all four).
- Help or custom help that names an action says `You can get it from <Action Name>.`, with the action's name exactly
  as the plug saves it ("You can get it from List Tasks."; two: "from List Tasks or a New Task trigger"). Check each
  name against the plug's actions (`dh-workflow.md` "Find What Exists") before the save; one that does not exist is
  built, or the sentence goes.
- This file holds only what is action-specific: code rules are in `code-runtime.md`, field rules in `input-fields.md`.

## Actions

An action is one `perform` block that runs when the flow reaches its step, with the form's values in
`context.inputData`. Its return value becomes the step's output, which later steps map from; a throw (through
`errorComponent`) fails the step.

| Key | Set |
| --- | --- |
| `category` | the Developer Hub's method list: `GET`, `CREATE`, `UPDATE` or `DELETE`, per "Choosing the Pattern". The dry run executes only `GET` actions, so an action whose code changes anything is never `GET` |
| `subCategory` | on every action: the flow builder groups a plug's actions by it and flags the ones without it |
| `scopes` | the OAuth scopes this action's endpoints need beyond the connection's own, joined by the connection's separator |
| `preferredStepName` | empty |

- A write action is not executed by the dry run: review its code by reading; its sample comes from the docs' response
  example (`code-runtime.md` "Samples").
- Get, List and Search fields: never `list: true` on a `string` field. A parameter that takes an SQL query is an
  `aifield` whose prompt states the exact output format (`input-fields.md` "AI Field").
- Name and description: `input-fields.md` "Naming Conventions".

## Choosing the Pattern

One action per job. Get, List and Search are always separate actions (team decision, 3 Dec 2026), as on viaSocket's
most used plugs: never one action that switches between patterns with a mode field. Variants of one job (send now or
later, one or many recipients) stay one action with a field. Opposite jobs (add tags, remove tags) are two actions.

| The job | Pattern | `category` / `subCategory` | Returns | Nothing found | Read |
| --- | --- | --- | --- | --- | --- |
| one record by its id | Get | `GET` / `Search` | the record as sent | `{ found: false }` when the docs say 404 means missing | "Get" |
| browse one resource's records | List | `GET` / `List All` | `{ data, message }` | empty list, `message` | "List" |
| records matching criteria (an email, a query) | Search | `GET` / `Search` | `{ data, message }` | empty list, `message` | "Search" |
| make a new record | Create | `CREATE` / `Add` | the API's answer | — | "Create" |
| create or update in one call (the API's upsert) | Create or Update | `CREATE` / `Add` | the saved record | it creates | "Create or Update" |
| look up by criteria, create when none matches | Find or Create | `CREATE` / `Add` | the record, `created` | it creates | "Find or Create" |
| change a record whose id the flow has | Update | `UPDATE` / `Update` | the API's answer | the error | "Update" |
| change a record found by a value the flow has | Find and Update | `UPDATE` / `Update` | the API's answer | a clear error | "Find and Update" |
| delete or archive one record | Delete | `DELETE` / `Remove` | the API's answer, even empty | the error | "Delete" |

- An upsert only where the API has an upsert endpoint; with a search and a create endpoint, Find or Create.
- Find and Update only when the write endpoint needs an internal id the flow does not have; when it takes the
  natural key itself (an email), Update.
- A report endpoint (analytics or totals for a period) is a Get. A "Find" is a Search, with every Search
  rule. An endpoint that archives instead of deleting is a Delete named "Archive …".

## Action Perform

Every pattern's `perform` is the one block shape of `code-runtime.md` "Code Rules": one `try` that reads the inputs,
checks the required ones, builds the request from the filled fields, calls and returns; its `catch` awaits
`errorComponent(error)`. Each pattern section shows only what it changes; hosts, paths and keys in its example come
from that app's docs. What is particular to actions:

| Part | For an action |
| --- | --- |
| Calls | one request per call the job needs. Find or Create, Find and Update, and an Update whose API replaces the whole record make two, each once |
| Return | `response?.data` as the API sends it. List and Search wrap it ("List output"); Find or Create adds `created` |
| Nothing found | a Get returns `{ found: false }` (404 per the docs); Find and Update throws; every other error, a Delete's 404 included, goes to `errorComponent` |

**List output** (List and Search). Return `{ data, message }`. `data` is `response?.data` whole, so the API's paging
values (the next cursor) stay in the output for a later step; `message` is `null` unless the list is empty. Test the
list itself: when the API wraps it (`response.data.items`), `response.data.length` is undefined and the message would
show on every run. With a response-fields multiselect, keep only the picked fields of each record, every field when
none is picked:

```javascript
const items = response?.data?.items ?? [];
const data = response_fields?.length ? { ...response?.data, items: items.map((item) => _.pick(item, response_fields)) } : response?.data;
return { data, message: items.length ? null : 'No items found.' };
```

An API that answers a bare array: `const items = response?.data ?? [];` and
`data = response_fields?.length ? items.map((item) => _.pick(item, response_fields)) : items`.

**Paging** (List and Search). Only the paging fields the docs give (limit, then cursor, page or offset), optional and
last. The limit's `help` states the API's default and maximum; the cursor's `help` says where its value comes from
("the `nextPageToken` of an earlier List Events step"). The code passes the user's values as given, never a cap or a
page size of its own, and makes one request per run: never a loop over pages.

### Templates

Start every `perform` from its pattern's template, then add only what that endpoint needs. Hosts, paths and keys are
placeholders. Find or Create, Find and Update and Create or Update follow their own sections.

Every template filters the payload once with the standard `_.omitBy` filter (`code-runtime.md` "Code Rules",
Requests), written inline: never as a named function.

**Get**

```javascript
try {
  const { record_id } = context?.inputData || {};
  if (!record_id) throw new Error('Record ID is required.');

  const response = await axios.get(`https://api.example.com/v1/records/${encodeURIComponent(record_id)}`);
  return response?.data;
} catch (error) {
  if (error?.response?.status === 404) return { found: false };
  await errorComponent(error);
}
```

Keep the 404 line only when the docs say 404 means the record does not exist.

**List** (and Search, with its criteria in `params`)

```javascript
try {
  const { status, limit, cursor, response_fields } = context?.inputData || {};

  const params = _.omitBy({ status, limit: limit || undefined, cursor }, (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length));
  const response = await axios.get('https://api.example.com/v1/records', { params });
  const items = response?.data?.items ?? [];
  const data = response_fields?.length ? { ...response?.data, items: items.map((item) => _.pick(item, response_fields)) } : response?.data;
  return { data, message: items.length ? null : 'No records found.' };
} catch (error) {
  await errorComponent(error);
}
```

**Create**

```javascript
try {
  const { name, quantity, line_items, notes } = context?.inputData || {};
  if (!name) throw new Error('Name is required.');
  if (!line_items) throw new Error('Line Items is required.');
  const items = JSON.parse(line_items);
  if (!Array.isArray(items)) throw new Error('Line Items must be a JSON array.');

  const payload = _.omitBy({ name, quantity: quantity || undefined, line_items: items, notes }, (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length));
  const response = await axios.post('https://api.example.com/v1/records', payload);
  return response?.data;
} catch (error) {
  await errorComponent(error);
}
```

`quantity || undefined`: an optional number the user cleared arrives as `0`. Drop it only where `0` is not a value the
user means.

**Update**

```javascript
try {
  const { record_id, name, quantity } = context?.inputData || {};
  if (!record_id) throw new Error('Record ID is required.');

  const payload = _.omitBy({ name, quantity: quantity || undefined }, (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length));
  const response = await axios.patch(`https://api.example.com/v1/records/${encodeURIComponent(record_id)}`, payload);
  return response?.data;
} catch (error) {
  await errorComponent(error);
}
```

Check only the record id and the parents in the path ("Update").

**Delete**

```javascript
try {
  const { record_id } = context?.inputData || {};
  if (!record_id) throw new Error('Record ID is required.');

  const response = await axios.delete(`https://api.example.com/v1/records/${encodeURIComponent(record_id)}`);
  return response?.data;
} catch (error) {
  await errorComponent(error);
}
```

An empty answer is returned as it is (`''`): never a made-up `{ deleted: true }`.

**File download** (`code-runtime.md` "Code Rules", Files)

```javascript
try {
  const { record_id } = context?.inputData || {};
  if (!record_id) throw new Error('Record ID is required.');

  const response = await axios.get(`https://api.example.com/v1/records/${encodeURIComponent(record_id)}/file`, { responseType: 'arraybuffer' });
  const disposition = response?.headers?.['content-disposition'] || '';
  return {
    content_type: response?.headers?.['content-type'],
    file_name: disposition.match(/filename="?([^";]+)"?/)?.[1] || `${record_id}.pdf`,
    content_base64: Buffer.from(response?.data).toString('base64'),
  };
} catch (error) {
  await errorComponent(error);
}
```

A text file (CSV, XML) skips `responseType` and returns `content: response?.data` in place of `content_base64`.

## Get

Get returns one record by its id, as the API sends it. `category: "GET"`, `subCategory: "Search"`.

**Fields, in order**: parent dropdowns, the record's id, then the endpoint's optional parameters.

- The id is a dynamic dropdown over the endpoint that lists those records, below the parents that list needs. Its
  custom mapping is how a flow passes an id from an earlier step, so `customHelp` names the actions that return it
  ("You can get it from List Events or an event trigger.").
- A parameter that shapes the response (fields to include, expansions, format) is a field: a static multiselect when
  the docs list its values. Never trim the response in code instead.
- A report endpoint (analytics or totals for a period): the period is two dates (`input-fields.md` "Dates"),
  required when the docs require them. Metrics, dimensions and breakdowns are multiselects or dropdowns built from the docs' list of values,
  with the docs' default named in `help`; never a fixed set written into the code.

**Perform**: one `GET`, `return response?.data`. When the docs say 404 (or 410, gone) means the record does not
exist, `catch` returns `{ found: false }` before `errorComponent`, so a flow can branch on it. When the API answers 404
for other causes too, return early only on the error the docs give for a missing record. Every other failure goes to
`errorComponent`.

**Example: Google Calendar: Get Event by ID**. `GET https://www.googleapis.com/calendar/v3/calendars/{calendarId}/events/{eventId}`.

- `calendarId` lists calendars with `GET https://www.googleapis.com/calendar/v3/users/me/calendarList`, one page per
  load (`canPaginate`, `nextPageToken`). `primary` is the ID of the account's main calendar.
- `eventId` is a dropdown even in a Get, because `GET .../calendars/{calendarId}/events` lists events. That endpoint
  takes a search text (`q`) and pages (`pageToken`), so the field sets both flags. Its component asks for
  `orderBy: 'updated'` and `singleEvents: true`.
- The endpoint's optional query parameters are in Google's docs; each is one more field after the event.

<!-- UNTESTED -->
```json
[
  { "key": "calendarId", "type": "dropdown", "label": "Calendar", "help": "Select the calendar that holds the event.", "placeholder": "Select calendar", "required": true, "canPaginate": true,
    "optionsGenerator": "try {\n  return await listCalendars(context?.paginateData?.calendarId);\n} catch (error) {\n  await errorComponent(error);\n}",
    "customInputLabel": "Calendar ID", "customHelp": "Enter the calendar ID, or primary for your main calendar. You can get IDs from List Calendars.", "customPlaceholder": "primary" },
  { "key": "eventId", "type": "dropdown", "label": "Event", "help": "Select the event. Type to search by title.", "placeholder": "Select event", "required": true, "canPaginate": true, "enableSearchApi": true,
    "optionsGenerator": "try {\n  return await listEvents(context?.inputData?.calendarId, __searchText, context?.paginateData?.eventId);\n} catch (error) {\n  await errorComponent(error);\n}",
    "customInputLabel": "Event ID", "customHelp": "Enter the event ID. You can get it from List Events or an event trigger.", "customPlaceholder": "0a1b2c3d4e5f6g7h8i9j0k1l2m" }
]
```

```javascript
try {
  const { calendarId, eventId } = context?.inputData || {};
  if (!calendarId) throw new Error('Calendar is required.');
  if (!eventId) throw new Error('Event is required.');

  const response = await axios.get(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`);
  return response?.data;
} catch (error) {
  if (error?.response?.status === 404) return { found: false };
  await errorComponent(error);
}
```

## List

List returns the records of one resource, narrowed by the list endpoint's own filters, one page per run. It is its
own action: a field that switches it into a Get or a Search is two actions in one. `category: "GET"`,
`subCategory: "List All"`.

**Fields, in order**: parent dropdowns, required filters, optional filters, sort, the response-fields multiselect,
then the paging fields last.

- Every query parameter of the list endpoint is a field, its free-text query (`q`, `search`) included.
- A filter that takes several values (statuses, types, labels, owners) is a multiselect, dynamic when the values are
  ids. The code sends the array in the docs' shape: a repeated parameter, a comma-joined string or a JSON array.
- A date or time filter (`created_after`, `timeMin`) is a date (`input-fields.md` "Dates").
- A parameter the docs say works only with another states the pair in its `help`, and the code throws a clear error
  when the user sets one without the other.
- More filters than the form threshold: the common ones stay visible, the rest go behind "Additional Fields"
  (`input-fields.md` "UX Field Ordering").
- Add a `response_fields` multiselect; its option values are the field names of
  a real response. It is the one field the docs do not list (`code-runtime.md` "Universal Rules", rule 3).
- Output and paging fields: "Action Perform" ("List output", "Paging").

**Example: Google Calendar: List Events**. `GET https://www.googleapis.com/calendar/v3/calendars/{calendarId}/events`,
query `timeMin`, `timeMax`, `q`, `eventTypes`, `timeZone`, `showDeleted`, `showHiddenInvitations`, `singleEvents`,
`orderBy`, `maxResults`, `pageToken`; the answer has `items` and `nextPageToken`.

- `event_types` is a multiselect, sent as one `eventTypes` per value (`paramsSerializer: { indexes: null }`, as
  viaSocket's published plug does). `timeMin` and `timeMax` are dates (`input-fields.md` "Dates") with signed days,
  since events are past or future; sent as `toISOString()`. `orderBy: 'startTime'` needs `singleEvents: true`: its help says so, the code checks.
- Not shown: `calendarId` (the Get's paged dropdown, same key), `timeMin`, `timeMax`, `search_query` (`q`),
  `timeZone` (a dropdown of common IANA zones), `order_by` (`startTime`, `updated`), `show_deleted`, `single_events`,
  `show_hidden_invitations` (booleans). Seventeen fields, at most fifteen shown (each date shows its days or its exact field):
  within the threshold, so all show.

<!-- UNTESTED -->
```json
[
  { "key": "event_types", "type": "multiselect", "label": "Event Types", "help": "Select the kinds of events to list. Leave empty for every kind.", "placeholder": "Select event types",
    "options": [{ "label": "Regular Events", "value": "default", "sample": "default" }, { "label": "Focus Time", "value": "focusTime", "sample": "focusTime" }, { "label": "Out of Office", "value": "outOfOffice", "sample": "outOfOffice" }],
    "customInputLabel": "Event Types", "customHelp": "Enter an array of event types (default, focusTime, outOfOffice).", "customPlaceholder": "[\"default\",\"outOfOffice\"]" },
  { "key": "response_fields", "type": "multiselect", "label": "Response Fields", "help": "Select the event fields to return. Leave empty to return every field.", "placeholder": "Select response fields",
    "options": [{ "label": "ID", "value": "id", "sample": "id" }, { "label": "Title", "value": "summary", "sample": "summary" }, { "label": "Start", "value": "start", "sample": "start" }, { "label": "Status", "value": "status", "sample": "status" }],
    "customInputLabel": "Response Fields", "customHelp": "Enter an array of event field names (id, summary, start).", "customPlaceholder": "[\"id\",\"summary\"]" },
  { "key": "maxResults", "type": "number", "label": "Max Results", "placeholder": "250",
    "help": "Enter how many events to return (250). Google's default is 250, its maximum 2500." },
  { "key": "pageToken", "type": "string", "label": "Page Token", "placeholder": "CigKGmFiY2RlZmdoaWprbG1ub3BxcnN0",
    "help": "Enter the nextPageToken of an earlier List Events step to get the following page." }
]
```

```javascript
try {
  const { calendarId, timeMin_date_type, timeMin_days, timeMin, timeMax_date_type, timeMax_days, timeMax, search_query, event_types, timeZone, show_deleted, single_events, order_by, response_fields, maxResults, pageToken } = context?.inputData || {};
  if (!calendarId) throw new Error('Calendar is required.');
  if (order_by === 'startTime' && !single_events) throw new Error('Order by Start Time needs Expand Recurring Events set to Yes.');

  let minDate;
  if (timeMin_date_type === 'relative' && ![undefined, null, ''].includes(timeMin_days)) minDate = moment.utc().startOf('day').add(Number(timeMin_days), 'days');
  else if (timeMin_date_type === 'exact' && timeMin) minDate = /^\d{4}-\d{2}-\d{2}$/.test(timeMin) ? moment.utc(timeMin, 'YYYY-MM-DD', true) : moment.utc(timeMin, moment.ISO_8601, true);
  if (minDate && !minDate.isValid()) throw new Error('Earliest End must be YYYY-MM-DD or ISO 8601 (2026-08-01T09:00:00Z).');
  let maxDate;
  if (timeMax_date_type === 'relative' && ![undefined, null, ''].includes(timeMax_days)) maxDate = moment.utc().startOf('day').add(Number(timeMax_days), 'days');
  else if (timeMax_date_type === 'exact' && timeMax) maxDate = /^\d{4}-\d{2}-\d{2}$/.test(timeMax) ? moment.utc(timeMax, 'YYYY-MM-DD', true) : moment.utc(timeMax, moment.ISO_8601, true);
  if (maxDate && !maxDate.isValid()) throw new Error('Latest Start must be YYYY-MM-DD or ISO 8601 (2026-08-31T18:00:00Z).');

  const params = _.omitBy({
    timeMin: minDate?.toISOString(),
    timeMax: maxDate?.toISOString(),
    q: search_query, eventTypes: event_types, timeZone, showDeleted: show_deleted, singleEvents: single_events,
    orderBy: order_by, maxResults, pageToken
  }, (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length));
  const response = await axios.get(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`, { params, paramsSerializer: { indexes: null } });

  const items = response?.data?.items ?? [];
  const data = response_fields?.length ? { ...response?.data, items: items.map((item) => _.pick(item, response_fields)) } : response?.data;
  return { data, message: items.length ? null : 'No events found.' };
} catch (error) {
  await errorComponent(error);
}
```

## Search

Search returns the records that match what the user gives: an email, a name, a query. It is its own action even when
the plug has a List: Search matches, List browses. `category: "GET"`, `subCategory: "Search"`.

**Fields, in order**: parent dropdowns, the criteria, optional filters, sort, the fields each result carries, then
the paging fields.

- Build it on the API's search endpoint, or on the list endpoint's filter parameters when there is none. Send the
  criteria as the API's own parameters; never fetch records and filter them in code.
- Shape the criteria like the endpoint:
  - a query string (`q`): one `string`; its `help` names the syntax with an example (`from:jane@example.com is:unread`);
  - a field, an operator and a value: a dynamic dropdown of the searchable fields (label `Display Name (api_name)`,
    value and sample the API name), a static dropdown of exactly the operators the docs list, and a `string` value;
  - fixed criteria (email, phone): one field each, required as the docs say.
- A parameter that picks the fields a result carries (`columns`, `properties`) is a multiselect, dynamic when the
  account defines the fields. With no such parameter, add a `response_fields` multiselect whose option values are the
  field names of a real response.
- When the search endpoint returns only ids, return them as sent; the description says so and names the Get that
  fetches one record.
- A "Find" (first match only) is a Search: one request, `{ data, message }`, the user's paging fields as given; no
  `found` key, no second call.
- No match is a result, not an error. Output and paging fields: "Action Perform" ("List output", "Paging").

**Example: LeadSquared: Search Leads by Criteria**.
`POST https://{apiHost}.leadsquared.com/v2/LeadManagement.svc/Leads.Get`, body `Parameter` (`LookupName`,
`LookupValue`, `SqlOperator`), `Columns.Include_CSV`, `Sorting` (`ColumnName`, `Direction`), `Paging` (`PageIndex`,
`PageSize`). The answer is the list, or the list under `Data`.

- One field, one operator: three criteria fields. The lead field is a dynamic dropdown from
  `GET .../LeadsMetaData.Get`, labelled `DisplayName (SchemaName)`; the operators are the seven the published plug
  offers (`=`, `LIKE`, `>`, `<`, `>=`, `<=`, `<>`).
- `Include_CSV` is LeadSquared's own fields parameter: the dynamic multiselect `customColumns`, joined by the code.
- `Sorting` needs both keys: `sortDirection` (`1` descending, `0` ascending) shows, and is required, once `sortField`
  is set (`visibilityCondition: "context?.inputData?.sortField"`).
- One component, `listLeadFields(apiHost)`, feeds three fields:
  `components: [{ name: "listLeadFields", usedIn: ["searchField", "customColumns", "sortField"] }]`. `apiHost` comes
  from the connection and is used only in the host.
- Not shown: `searchValue` (a required `string`), `sortField` (like `searchField`), `sortDirection`, `pageIndex` and
  `pageSize` (numbers, up to 1000 a page).

<!-- UNTESTED -->
```json
[
  { "key": "searchField", "type": "dropdown", "label": "Lookup Field", "help": "Select the lead field to search.", "placeholder": "Select lookup field", "required": true,
    "optionsGenerator": "try {\n  return await listLeadFields(context?.authData?.apiHost);\n} catch (error) {\n  await errorComponent(error);\n}",
    "customInputLabel": "Lookup Field", "customHelp": "Enter the field's schema name (EmailAddress).", "customPlaceholder": "EmailAddress" },
  { "key": "operator", "type": "dropdown", "label": "Operator", "help": "Select how the field is compared with the value.", "placeholder": "Select operator", "required": true,
    "options": [{ "label": "Equals", "value": "=", "sample": "=" }, { "label": "Contains", "value": "LIKE", "sample": "LIKE" }, { "label": "Not Equal", "value": "<>", "sample": "<>" }],
    "customInputLabel": "Operator", "customHelp": "Enter one of =, LIKE, >, <, >=, <= or <>.", "customPlaceholder": "=" },
  { "key": "customColumns", "type": "multiselect", "label": "Columns", "help": "Select the lead fields each result carries. Leave empty for LeadSquared's default fields.", "placeholder": "Select columns",
    "optionsGenerator": "try {\n  return await listLeadFields(context?.authData?.apiHost);\n} catch (error) {\n  await errorComponent(error);\n}",
    "customInputLabel": "Columns", "customHelp": "Enter an array of schema names (ProspectID, EmailAddress).", "customPlaceholder": "[\"ProspectID\",\"EmailAddress\"]" }
]
```

```javascript
try {
  const { searchField, operator, searchValue, customColumns, sortField, sortDirection, pageIndex, pageSize } = context?.inputData || {};
  if (!searchField) throw new Error('Lookup Field is required.');
  if (!operator) throw new Error('Operator is required.');
  if (!searchValue) throw new Error('Lookup Value is required.');
  if (sortField && !sortDirection) throw new Error('Sort Direction is required when Sort By is set.');

  const body = _.omitBy({
    Parameter: { LookupName: searchField, LookupValue: searchValue, SqlOperator: operator },
    Columns: customColumns?.length ? { Include_CSV: customColumns.join(',') } : undefined,
    Sorting: sortField ? { ColumnName: sortField, Direction: sortDirection } : undefined,
    Paging: pageIndex || pageSize ? { PageIndex: pageIndex || undefined, PageSize: pageSize || undefined } : undefined
  }, (v) => v === undefined);
  const response = await axios.post(`https://${context?.authData?.apiHost}.leadsquared.com/v2/LeadManagement.svc/Leads.Get`, body);

  const leads = Array.isArray(response?.data) ? response?.data : (response?.data?.Data ?? []);
  return { data: response?.data, message: leads.length ? null : 'No leads match.' };
} catch (error) {
  await errorComponent(error);
}
```

## Create

Create makes one record and returns it as the API answers. `category: "CREATE"`, `subCategory: "Add"`.

**Fields, in order** of importance, not the docs' order: parent dropdowns, required fields, common optional fields,
rarely used fields (behind "Additional Fields" past the form threshold, `input-fields.md` "UX Field Ordering"). Objects
are input groups, one per category (Contact Details, Address, Billing); key-value maps last.

- Fields the account defines (custom fields, a sheet's columns, a board's fields) come from a `fieldsGenerator` under
  the parent dropdown: one field per property, its type, `required` and options taken from the account's schema
  (`input-fields.md` "Input Groups"). The fixed parameters stay static fields.
- A reference to another record (customer, owner, list) is a dynamic dropdown. When the API takes either that id or
  the record's details inline (`customer_id` or a `customer` object), both are fields: the dropdown first, the inline
  group after it, shown only while the dropdown is empty (`!context?.inputData?.customer_id`). The code throws when
  both are empty.
- Variants of one job (send now or at a set time): a static dropdown picks the variant, and each variant's fields show
  only for it and are required there. Never let an empty `date` mean "now": it arrives as the current time.
- Paired parameters (accepting partial payments and the minimum first payment) show and are required together, and
  the code checks the pair.
- A parameter with a single documented value (a callback method that can only be `get`) is no field: the code sends
  it whenever its pair is set.
- An amount in the API's smallest unit keeps that unit; `help` says so with an example (30000 for 300.00 INR).
- An array of objects (line items): `input-fields.md` "Arrays of Objects".
- A date the user sets is Relative (days) or Exact (`YYYY-MM-DD` or ISO 8601), converted in code; no type sends no
  date (`input-fields.md` "Dates").

**Perform**: build the payload from the fields, drop the empty ones once, send it, `return response?.data`. A 2xx
answer whose body says it failed throws the app's message.

**Example: Razorpay: Create Payment Link**. `POST https://api.razorpay.com/v1/payment_links`, body `upi_link`,
`amount`, `currency`, `description`, `reference_id`, `expire_by`, `customer`, `accept_partial`,
`first_min_partial_amount`, `notify`, `reminder_enable`, `notes`, `callback_url`, `callback_method`.

- `upi_link` (a boolean) makes a UPI-only link (INR only, no partial payments), so `accept_partial` shows only while
  it is off. `customer` (`name`, `email`, `contact`) and `notify` (`sms`, `email`) are objects: input groups. Keys are
  unique across the form, so the `notify` children are `sms_notify` and `email_notify`, mapped back in code.
- `expire_by` is a Unix time within six months: a date (`input-fields.md` "Dates"), days from today, sent as
  `.unix()`. `notes` is up to 15 key-value pairs: a `dictionary`. `callback_method` can only be `get`: no field.
- Not shown: `upi_link`, `currency` (ISO code), `description` (up to 2048 characters), `reference_id`,
  `callback_url` (strings), `expire_by` (a date), `notify`, `reminder_enable` (a boolean).

<!-- UNTESTED -->
```json
[
  { "key": "amount", "type": "number", "label": "Amount", "placeholder": "30000", "required": true,
    "help": "Enter the amount in the currency's smallest unit (30000 for 300.00 INR; at least 100 for INR)." },
  { "key": "customer", "type": "input groups", "label": "Customer", "help": "Enter who pays. Leave empty to let the payer fill in their details.",
    "fields": [
      { "key": "name", "type": "string", "label": "Name", "help": "Enter the customer's name (Jane Doe).", "placeholder": "Jane Doe" },
      { "key": "email", "type": "string", "label": "Email", "help": "Enter the customer's email (jane@example.com).", "placeholder": "jane@example.com" }
    ] },
  { "key": "accept_partial", "type": "boolean", "label": "Accept Partial Payments", "help": "Select Yes to let the customer pay in parts. Defaults to No.", "placeholder": "Select accept partial payments",
    "visibilityCondition": "!context?.inputData?.upi_link", "options": [{ "label": "Yes", "value": true }, { "label": "No", "value": false }],
    "customInputLabel": "Accept Partial Payments", "customHelp": "Enter true to allow partial payments, or false to require the full amount.", "customPlaceholder": "false" },
  { "key": "first_min_partial_amount", "type": "number", "label": "Minimum First Payment", "placeholder": "10000", "required": true,
    "help": "Enter the smallest first payment, in the smallest unit (10000 for 100.00 INR).",
    "visibilityCondition": "!context?.inputData?.upi_link && context?.inputData?.accept_partial" },
  { "key": "notes", "type": "dictionary", "label": "Notes", "help": "Enter up to 15 key-value pairs to store with the link (order_id: 1042).",
    "template": { "key": { "type": "string", "placeholder": "order_id" }, "value": { "type": "string", "placeholder": "1042" } } }
]
```

```javascript
try {
  const { upi_link, amount, currency, description, reference_id, customer, accept_partial, first_min_partial_amount, notify, reminder_enable, expire_by_date_type, expire_by_days, expire_by, notes, callback_url } = context?.inputData || {};
  if (!amount) throw new Error('Amount is required.');
  const partial = accept_partial && !upi_link;
  if (partial && !first_min_partial_amount) throw new Error('Minimum First Payment is required when partial payments are accepted.');
  let expireBy;
  if (expire_by_date_type === 'relative' && ![undefined, null, ''].includes(expire_by_days)) expireBy = moment.utc().startOf('day').add(Number(expire_by_days), 'days');
  else if (expire_by_date_type === 'exact' && expire_by) expireBy = /^\d{4}-\d{2}-\d{2}$/.test(expire_by) ? moment.utc(expire_by, 'YYYY-MM-DD', true) : moment.utc(expire_by, moment.ISO_8601, true);
  if (expireBy && !expireBy.isValid()) throw new Error('Expire By must be YYYY-MM-DD or ISO 8601 (2026-04-30T23:59:00Z).');

  const payload = _.omitBy({
    upi_link, amount, currency, description, reference_id,
    customer: _.isEmpty(customer) ? undefined : customer,
    accept_partial: upi_link ? undefined : accept_partial,
    first_min_partial_amount: partial ? first_min_partial_amount : undefined,
    notify: _.isEmpty(notify) ? undefined : { sms: notify?.sms_notify, email: notify?.email_notify },
    reminder_enable,
    expire_by: expireBy?.unix(),
    notes: _.isEmpty(notes) ? undefined : notes,
    callback_url,
    callback_method: callback_url ? 'get' : undefined
  }, (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length));
  const response = await axios.post('https://api.razorpay.com/v1/payment_links', payload);
  return response?.data;
} catch (error) {
  await errorComponent(error);
}
```

## Create or Update

Create or Update is the API's own upsert: one call that matches an existing record and updates it, or creates it.
Build it only on an upsert endpoint; with a search and a create endpoint build Find or Create, and with an update
endpoint, Update. `category: "CREATE"`, `subCategory: "Add"`.

**Fields, in order**: parent dropdowns, the property the API matches on and its value when the caller chooses it,
then the record's fields by importance: required, common optional, rarely used. Objects are input groups, one per
category; key-value maps last.

- When the docs let the caller choose the matching property, it is a dropdown of the properties the API accepts for
  matching (dynamic when the account defines unique properties), and its value is a required `string`. When the API
  matches on its own, the fields it matches on follow the docs' rule (an email or a phone, at least one), their `help`
  says so, and the code checks it.
- With hundreds of account-defined properties, a dynamic multiselect picks the ones to set and a `fieldsGenerator`
  builds a field for each pick. A generated field is required only where the docs or the account's schema require it.
- The description says what it matches on, as the docs say, and that it returns the saved record.

**Perform**: one call to the upsert endpoint with the filled fields, `return response?.data`. A 2xx answer whose body
says it failed throws the app's message.

**Example: Gallabox: Create or Update Contact**. `POST https://server.gallabox.com/devapi/contacts/upsert`, body
`name`, `email` (array), `phone` (array), `contactOwnerId`, `tags` (array of `{ name }`), `fieldValues` (object). Its
docs say on what it matches.

- `email` and `phone` take several values each, and `tags` several names: each is a `string` with `list: true`, and
  the code sends the arrays (`tags` as `[{ name }]`). viaSocket's published plug asks for comma-separated text here.
  <!-- OPEN: the team's "never `list: true` on a `string` field" is written for Get, List and Search; does it cover
  write actions, and what replaces `list: true` for several emails if so? -->
- The API needs an email or a phone: both are optional, their help says so, and the code throws when both are empty.
- `contactOwner` lists the account's users (`GET https://server.gallabox.com/devapi/accounts/{accountid}/users`) and
  sends the chosen user's email as `contactOwnerId`. `accountid` comes from the connection, used only in the path.
- `fieldValues` is custom field names and values the user names: a `dictionary`.
- Not shown: `contact_phone` ("Contact Phone Numbers") and `tags`, `string` fields with `list: true` like
  `contact_email`.

<!-- UNTESTED -->
```json
[
  { "key": "contact_name", "type": "string", "label": "Contact Name", "placeholder": "Jane Doe", "required": true, "help": "Enter the contact's full name (Jane Doe)." },
  { "key": "contact_email", "type": "string", "label": "Contact Emails", "placeholder": "jane@example.com", "list": true,
    "help": "Enter one email per entry (jane@example.com). Enter an email or a phone number, or both." },
  { "key": "contactOwner", "type": "dropdown", "label": "Contact Owner", "help": "Select the user who owns this contact. Leave empty for no owner.", "placeholder": "Select contact owner",
    "optionsGenerator": "try {\n  return await listAccountUsers(context?.authData?.accountid);\n} catch (error) {\n  await errorComponent(error);\n}",
    "customInputLabel": "Contact Owner Email", "customHelp": "Enter the owner's email address as it is in Gallabox.", "customPlaceholder": "agent@example.com" },
  { "key": "field_values", "type": "dictionary", "label": "Custom Field Values", "help": "Enter custom field names and their values (City: Pune).",
    "template": { "key": { "type": "string", "placeholder": "City" }, "value": { "type": "string", "placeholder": "Pune" } } }
]
```

```javascript
try {
  const { contact_name, contact_email, contact_phone, tags, contactOwner, field_values } = context?.inputData || {};
  if (!contact_name) throw new Error('Contact Name is required.');
  if (!contact_email?.length && !contact_phone?.length) throw new Error('Enter at least one email or phone number.');

  const payload = _.omitBy({
    name: contact_name, email: contact_email, phone: contact_phone, contactOwnerId: contactOwner,
    tags: tags?.map((name) => ({ name })),
    fieldValues: _.isEmpty(field_values) ? undefined : field_values
  }, (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length));
  const response = await axios.post('https://server.gallabox.com/devapi/contacts/upsert', payload);
  return response?.data;
} catch (error) {
  await errorComponent(error);
}
```

## Find or Create

Find or Create searches with the user's criteria, returns the first match, and creates the record when nothing
matches. `category: "CREATE"`, `subCategory: "Add"`.

**Fields, in order**: parent dropdowns, the criteria, then the fields only the create call takes, by importance.

- The criteria are the values the search matches on, and the create call sends the same values (the folder name
  searched is the name created), so each is one field.
- Fields only the create endpoint takes come after, required as that endpoint's docs say, and are sent only on create.
- It always creates when nothing matches. An action that may only search is a Search.
- Look the record up with a search or list endpoint that answers an empty list when nothing matches: a GET by id
  answers 404 instead, which lands in `catch` and never reaches the create.
- Match exactly as the user typed, with the API's own filters, never in code: equality operators, quotes in the value
  escaped inline as the query syntax requires, trashed or archived records left out, one result asked for.

**Perform**: the search, then the create only when nothing matched, each once. Return the record with
`created: false` or `created: true`, so a flow can branch. When several match it returns the first in the API's order,
and the description says so. A 2xx answer whose body says it failed throws the app's message.

**Example: Google Drive: Find or Create Folder**. `GET https://www.googleapis.com/drive/v3/files` (`q`, `fields`,
`pageSize`), then, when nothing matches, `POST https://www.googleapis.com/drive/v3/files` (body `name`, `mimeType`,
`parents`). Scopes: `https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly`, as the
published Create Folder action asks.

- `parent_folder_id` narrows the search to the folders directly inside it and becomes the new folder's parent: one
  field, a dropdown of folders that pages and searches. Empty, the search covers every folder and the new folder goes
  in the root of My Drive; its help says so.
- The query is `mimeType='application/vnd.google-apps.folder' and trashed=false and name='<name>'`, plus
  `'<parent>' in parents`, with `\` and `'` escaped.
- The answer is the folder (`id`, `name`, `mimeType`, `parents`) with `created`. The create body's other properties
  are in Drive's docs; each is a field after these two.

<!-- UNTESTED -->
```json
[
  { "key": "folder_name", "type": "string", "label": "Folder Name", "placeholder": "Invoices 2026", "required": true,
    "help": "Enter the folder's exact name (Invoices 2026). It is found if it exists, created if not." },
  { "key": "parent_folder_id", "type": "dropdown", "label": "Parent Folder", "placeholder": "Select parent folder", "canPaginate": true, "enableSearchApi": true,
    "help": "Select the folder to look in and create in. Leave empty to search every folder and create in the root of My Drive.",
    "optionsGenerator": "try {\n  return await listFolders(__searchText, context?.paginateData?.parent_folder_id);\n} catch (error) {\n  await errorComponent(error);\n}",
    "customInputLabel": "Parent Folder ID", "customHelp": "Enter the parent folder's ID. You can get it from Search Folder.", "customPlaceholder": "1AbCdEfGhIjKlMnOpQrStUvWxYz01234" }
]
```

```javascript
try {
  const { folder_name, parent_folder_id } = context?.inputData || {};
  if (!folder_name) throw new Error('Folder Name is required.');

  let q = `mimeType='application/vnd.google-apps.folder' and trashed=false and name='${String(folder_name).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  if (parent_folder_id) q += ` and '${String(parent_folder_id).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}' in parents`;

  const found = await axios.get('https://www.googleapis.com/drive/v3/files', { params: { q, pageSize: 1, fields: 'files(id,name,mimeType,parents)' } });
  const existing = found?.data?.files?.[0];
  if (existing) return { ...existing, created: false };

  const body = { name: folder_name, mimeType: 'application/vnd.google-apps.folder', ...(parent_folder_id ? { parents: [parent_folder_id] } : {}) };
  const response = await axios.post('https://www.googleapis.com/drive/v3/files', body);
  return { ...response?.data, created: true };
} catch (error) {
  await errorComponent(error);
}
```

## Update

Update changes one known record and returns it. `category: "UPDATE"`, `subCategory: "Update"`.

**Fields, in order**: parent dropdowns the path needs, the record ID, the important fields, an "Additional Fields"
multiselect, then the fields it reveals.

- The record ID is a required `string` near the top, usually mapped from an earlier step, never a dropdown. Its
  `help` says where to get it and names the action that returns it ("Enter the task ID. You can get it from List
  Tasks."). The same key as the plug's Get, List and Delete.
- Show the important fields directly. Put the others behind an optional multiselect (`additional_fields`) whose
  option values are the field keys; each pick reveals its field
  (`context?.inputData?.additional_fields?.includes('description')`). Never put an important field in it. A shown or
  picked field is required only if the docs say so.
- Say once, in the `help` of a field near the top, that empty fields keep their current value.
- Account-defined fields: a `fieldsGenerator` under the parent dropdown, every generated field optional.
- A date is Relative or Exact (`input-fields.md` "Dates"); no type sends no date, so the current one stays.
- Dropping empty values means the action cannot clear a field. When users need that, give them a separate way.

**Perform**: check the required inputs (the record ID and every parent in the path), nothing else. Send only the filled fields, and a field behind the multiselect only when it is
picked (`_.pick(context?.inputData, additional_fields || [])`). Use the API's partial update (`PATCH`) when it has
one; when its update replaces the whole record, read the record first and send it back with the changes. Check in the
docs whether sending part of an object (an address) replaces the whole object. `return response?.data`; a 2xx answer
whose body says it failed throws the app's message.

**Example: Cin7 Core: Update Customer**. `PUT https://inventory.dearsystems.com/ExternalApi/v2/customer`, body `ID`
and the fields that change (`Name`, `PaymentTerm`, `Status`, `Discount`, and more).

- `customer` is the record ID: a `string` (viaSocket's published action offers a paged dropdown). Field keys follow
  the published action: the fields sit in the `selected_field_values` group, the chooser is `fields_to_update`.
- Name and Status are important, so they always show; Payment Term and Discount are picks. `payment_term` refers to
  another record: a dynamic dropdown even inside the group, its cursor under the full path
  (`context?.paginateData?.['selected_field_values.payment_term']`).
- A picked number is sent even when it is 0: the pick tells a deliberate 0 from an empty field.
- A 200 answer can be a list of errors (`[{ ErrorCode, Exception }]`): the code throws their text.
- Not shown: `status` (a dropdown, `Active` or `Deprecated`), `payment_term`, and the published action's other fields
  (`DisplayName`, `Currency`, `TaxRule`, `AccountReceivable`, `RevenueAccount`, `PriceTier`, `CreditLimit`, the
  addresses and contacts), more picks of the chooser.

<!-- UNTESTED -->
```json
[
  { "key": "customer", "type": "string", "label": "Customer ID", "placeholder": "00000000-0000-0000-0000-000000000000", "required": true,
    "help": "Enter the ID of the customer to update. You can get it from the trigger When a customer is created or updated. Fields left empty keep their values." },
  { "key": "fields_to_update", "type": "multiselect", "label": "Additional Fields", "help": "Select more fields to change. Fields you do not select keep their values.", "placeholder": "Select additional fields",
    "options": [{ "label": "Payment Term", "value": "payment_term", "sample": "payment_term" }, { "label": "Discount", "value": "discount", "sample": "discount" }],
    "customInputLabel": "Additional Fields", "customHelp": "Enter an array of field keys (payment_term, discount).", "customPlaceholder": "[\"discount\"]" },
  { "key": "selected_field_values", "type": "input groups", "label": "New Values", "help": "Enter the new values.",
    "fields": [
      { "key": "name", "type": "string", "label": "Name", "placeholder": "Acme Pty Ltd", "help": "Enter the customer's new name (Acme Pty Ltd)." },
      { "key": "discount", "type": "number", "label": "Discount", "placeholder": "5", "help": "Enter the default discount in percent, 0 to 100 (5).",
        "visibilityCondition": "context?.inputData?.fields_to_update?.includes('discount')" }
    ] }
]
```

```javascript
try {
  const { customer, fields_to_update, selected_field_values } = context?.inputData || {};
  if (!customer) throw new Error('Customer ID is required.');

  const apiNames = { name: 'Name', status: 'Status', payment_term: 'PaymentTerm', discount: 'Discount' };
  const picked = _.pick(selected_field_values, ['name', 'status', ...(fields_to_update ?? [])]);
  const changes = _.omitBy(_.mapKeys(picked, (value, key) => apiNames[key]), (v) => v === undefined || v === null || v === '');

  const response = await axios.put('https://inventory.dearsystems.com/ExternalApi/v2/customer', { ID: customer, ...changes });
  const errors = Array.isArray(response?.data) ? response?.data?.filter((item) => item?.ErrorCode) : [];
  if (errors.length) throw new Error(errors.map((item) => item?.Exception).join('; '));
  return response?.data;
} catch (error) {
  await errorComponent(error);
}
```

## Find and Update

Find and Update looks a record up by a value a flow already has (an email, a phone number) and changes it. Use it when
the API's write endpoint needs an internal id the flow does not have; when the write endpoint takes the natural key
itself, build Update. `category: "UPDATE"`, `subCategory: "Update"`.

**Fields, in order**: the lookup value, then the change.

- One lookup field per value the API can look records up by. With several, a static dropdown picks one, and only
  that value's field shows and is required.
- The change is the write endpoint's fields, optional: an empty field keeps its value, and the `help` of the first
  change field says so once. Related records the change applies several of (tags, labels, lists) are a dynamic
  multiselect. With many fields, show the important ones and put the rest behind an "Additional Fields" multiselect;
  a picked field is required only if the docs say so.
- Opposite operations (add tags, remove tags) are separate actions: their endpoints and options differ.

**Perform**: look the record up with the API's own filter, never by reading records and matching in code. A lookup
that finds nothing throws a clear error ("No contact has this email."): the user expected a record. Then one write with
the filled fields only, and `return response?.data` as the API sends it.

**Example: ActiveCampaign: Update Contact by Email**.
`GET https://{sub_domain}.activehosted.com/api/3/contacts?email=…` (answers `contacts`), then
`PUT https://{sub_domain}.activehosted.com/api/3/contacts/{id}` (body `contact: { email, firstName, lastName, phone }`;
answers `contact`).

- Flows hold the contact's email; the update endpoint needs its ID. The lookup uses the `email` filter of the
  published Find a Contact action. (The published Update Contact action reads every contact and matches in code,
  which misses contacts beyond the first page.)
- `sub_domain` comes from the connection and is used only in the host.

<!-- UNTESTED -->
```json
[
  { "key": "searchEmail", "type": "string", "label": "Contact Email", "placeholder": "jane@example.com", "required": true,
    "help": "Enter the email of the contact to update (jane@example.com)." },
  { "key": "email", "type": "string", "label": "New Email", "placeholder": "jane.doe@example.com",
    "help": "Enter the contact's new email (jane.doe@example.com). Fields left empty keep their values." },
  { "key": "firstName", "type": "string", "label": "First Name", "placeholder": "Jane", "help": "Enter the first name (Jane)." },
  { "key": "lastName", "type": "string", "label": "Last Name", "placeholder": "Doe", "help": "Enter the last name (Doe)." },
  { "key": "phone", "type": "string", "label": "Phone", "placeholder": "+15551234567", "help": "Enter the phone number (+15551234567)." }
]
```

```javascript
try {
  const { searchEmail, email, firstName, lastName, phone } = context?.inputData || {};
  if (!searchEmail) throw new Error('Contact Email is required.');

  const baseUrl = `https://${context?.authData?.sub_domain}.activehosted.com/api/3`;
  const found = await axios.get(`${baseUrl}/contacts`, { params: { email: searchEmail } });
  const contact = found?.data?.contacts?.[0];
  if (!contact) throw new Error(`No contact has the email ${searchEmail}.`);

  const changes = _.omitBy({ email, firstName, lastName, phone }, (v) => v === undefined || v === null || v === '');
  const response = await axios.put(`${baseUrl}/contacts/${encodeURIComponent(contact?.id)}`, { contact: changes });
  return response?.data;
} catch (error) {
  await errorComponent(error);
}
```

## Delete

Delete removes or archives one record. `category: "DELETE"`, `subCategory: "Remove"`.

**Fields, in order**: parent dropdowns the endpoint's path needs (dynamic dropdowns), the record's identifier, a
warning when the deletion cannot be undone, then the endpoint's optional parameters.

- The identifier is a required `string`, never a dropdown, usually mapped from an earlier step: the value the endpoint
  accepts that the user has most easily (an email or username when the API takes it, else the id), under the key Get
  and Update use. Its `help` says where to get it and names the action that returns it.
- When the app cannot restore what is deleted, a static `help` field below the identifier says what is lost.
- Only the endpoint parameters the docs give, and one record per run unless the docs offer a bulk delete.
- An endpoint that archives instead of deleting makes an action named "Archive …": the same code with the archive
  method and body.
- The dry run does not execute it: test only on a record made for testing.

**Perform**: check the required inputs (the identifier and every parent in the path; an empty mapped value would
call the wrong URL), nothing else; then one call.
`return response?.data` as the API gives it, even empty: no `success`, `deleted` or `message` keys of your own. Many
delete endpoints answer an empty body, so later steps have nothing to map. Every error, 404 included, goes to
`errorComponent`: treating 404 as success also reports success for a mistyped id or a record the account cannot see.

**Example: Google Calendar: Delete Event**.
`DELETE https://www.googleapis.com/calendar/v3/calendars/{calendarId}/events/{eventId}`, query `sendUpdates`. A
success answers 204 with no body.

- `eventId` is a `string`, mapped from an event trigger, Get Event by ID or List Events, under their key
  (viaSocket's published Delete Event offers a dropdown). `calendarId` is in the path and has a list endpoint, so it
  stays the paged dropdown of the Get and the List.
- `sendUpdates` takes `all`, `externalOnly` or `none`; left empty, Google sends no notifications.
- A deleted event can be restored from the calendar's trash, so the form has no warning field.

<!-- UNTESTED -->
```json
[
  { "key": "calendarId", "type": "dropdown", "label": "Calendar", "help": "Select the calendar that holds the event.", "placeholder": "Select calendar", "required": true, "canPaginate": true,
    "optionsGenerator": "try {\n  return await listCalendars(context?.paginateData?.calendarId);\n} catch (error) {\n  await errorComponent(error);\n}",
    "customInputLabel": "Calendar ID", "customHelp": "Enter the calendar ID, or primary for your main calendar. You can get IDs from List Calendars.", "customPlaceholder": "primary" },
  { "key": "eventId", "type": "string", "label": "Event ID", "placeholder": "0a1b2c3d4e5f6g7h8i9j0k1l2m", "required": true,
    "help": "Enter the ID of the event to delete (0a1b2c3d4e5f6g7h8i9j0k1l2m). You can get it from an event trigger, Get Event by ID or List Events." },
  { "key": "sendUpdates", "type": "dropdown", "label": "Notify Guests", "help": "Select who gets a cancellation email. Leave empty to notify no one.", "placeholder": "Select notify guests",
    "options": [
      { "label": "All Guests", "value": "all", "sample": "all" },
      { "label": "External Guests Only", "value": "externalOnly", "sample": "externalOnly" },
      { "label": "No One", "value": "none", "sample": "none" }
    ],
    "customInputLabel": "Notify Guests", "customHelp": "Enter all, externalOnly or none.", "customPlaceholder": "none" }
]
```

```javascript
try {
  const { calendarId, eventId, sendUpdates } = context?.inputData || {};
  if (!calendarId) throw new Error('Calendar is required.');
  if (!eventId) throw new Error('Event ID is required.');

  const response = await axios.delete(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, {
    params: sendUpdates ? { sendUpdates } : {}
  });
  return response?.data;
} catch (error) {
  await errorComponent(error);
}
```

END OF PAGE
