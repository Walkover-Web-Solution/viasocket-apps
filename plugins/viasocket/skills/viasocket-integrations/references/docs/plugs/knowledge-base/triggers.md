# Plug triggers

What to build for a plug's trigger: the type, its fields, each code block and its sample. The steps (plan, save, dry
run, review, report) are in the guides and `dh-workflow.md`; this file is what those steps cite. Hosts, paths and keys
in the templates are placeholders: take the real ones from the app's docs. Read up to the end of "Triggers", then
fetch only the sections its last table names for your trigger type; do not read the others.

| For… | Read |
| --- | --- |
| rules every code block follows; what each block receives and what the engine does with its return | `code-runtime.md` "Universal Rules", "Code Rules", "Runtime Reference", "errorComponent" |
| what every sample shares | `code-runtime.md` "Samples" |
| field JSON (help, dropdown, multiselect, input groups), field order, names and help text | `input-fields.md` |
| auth, `requestParams`, the hosts a connection allows | `connections.md` "Request Params and Hosts" |
| blocks per type, `canPaginate`, `scheduleTimeOptions`; what the dry run runs | `dh-agent-api.md` "Save action or trigger", "Dry run" |
| the plug's existing triggers; reporting a missing capability | `dh-workflow.md` "Find What Exists", "Feedback" |
| the review of a trigger | `plug-review.md` checks 14, 15, 16 |

## Always

- Build from the app's current API docs and the plug's existing triggers; never invent an event, endpoint, filter or
  payload key (`code-runtime.md` "Universal Rules").
- Auth never goes in trigger code: no block, Subscribe included, sets an `Authorization` header, key or token. The
  connection's `requestParams` add it.
- Every block, Subscribe and Unsubscribe included, is one `try { … } catch (error) { await errorComponent(error); }`.
- Never rename or remove a trigger `key` or a field `key`: live flows read them.

## Triggers

| When the docs… | Build (`triggerType`) | Blocks (optional ones in brackets) |
| --- | --- | --- |
| give APIs to create and delete a webhook for the event | Instant (`hook`) | `performsubscribe`, `performunsubscribe`, `performlist` (sample); [`modifytriggerdata`, `transferoption`] |
| give no such APIs, but the user can set a webhook URL in the app's own settings | Manual (`manual_webhook`) | `performlist` (sample); [`modifytriggerdata`] |
| allow neither, and a list endpoint returns each record's created or updated time | Scheduled (`polling`) | `perform` (the poll), `performlist` (sample); [`transferoption`] |
| take one webhook URL for the whole app, set in its developer settings | not buildable on the plug service: "viaSocket's Plug Service" | — |

- Pick the first row the docs support, in this order. Scheduled is the last resort.
- **One trigger per event**, for every type. When the app sends several events, each is its own trigger, never one
  trigger with an event selector. Fields only narrow the event (which project, which records).
- **Triggers have no `aifield`.** Filters are fields (dropdown, multiselect, boolean, input group) or fixed in code.
- **Manual triggers** take no connection and no scopes and call no API; their one field is the setup guide ("Manual
  Trigger").

When each block runs:

| Block | Runs | Does |
| --- | --- | --- |
| Subscribe (`performsubscribe`) | the flow is published, or the trigger's settings change | registers the webhook with `context.inputData.hookUrl`; returns what Unsubscribe needs |
| Unsubscribe (`performunsubscribe`) | the flow is paused or deleted, or its trigger changes | reads `context.inputData.performsubscribe` (Subscribe's return) |
| Sample (`performlist`) | the user clicks Test | its output is what the next steps map from |
| Modify (`modifytriggerdata`), optional | every live event (input: `context.req.body`); for an instant trigger also on Test (input: the sample) | reshapes or drops the event |
| Perform (`perform`, scheduled) | every poll | returns the new records |
| Transfer (`transferoption`) | the user transfers past records | pages of past records; New-record triggers only, never "Updated" |

Which sections to fetch:

| Building… | Fetch |
| --- | --- |
| an instant trigger | "Instant Trigger" (with "Subscribe", "Unsubscribe", "viaSocket's Plug Service"), "Sample"; "Modify" when the webhook sends only an id or needs reshaping; "Transfer" for a New-record trigger; example "GitHub: New Issue" |
| a scheduled trigger | "Scheduled Trigger" (with its 4 parts), "Sample"; "Transfer" for a New-record trigger; example "Google Meet: New Upcoming Meeting" (upcoming events) or "RSS Feed: New Feed Item" (values set once) |
| a manual trigger | "Manual Trigger", "Sample"; "Modify" when the event needs reshaping; example "CallHippo: New Call Log" |

The examples' endpoints, keys and scopes come from viaSocket's published plugs, and field keys follow them: copy the
shape, not the app, and take values from the app's docs. Generators call reusable components (`input-fields.md`),
whose code is not shown. The Google Meet and RSS code reads one calendar or feed per call and returns newest first,
unlike the published triggers ("Scheduled Trigger"), so they need `canPaginate: true`.

## Instant Trigger

An instant trigger asks the app to send each event to the flow's webhook, registering it and removing it again at the
moments "Triggers" lists. The agent dry run never runs Subscribe or Unsubscribe (`dh-agent-api.md` "Dry run"), so
check them by reading: the URL, method and body against the docs, and that Unsubscribe reads exactly what Subscribe
returns. When the app takes only one webhook URL for the whole app: "viaSocket's Plug Service".

**Field order**: the resource the webhook watches, then the filters the subscribe endpoint takes, then filters the
trigger applies to each event.

- The fields are what the subscribe call needs to narrow the event: the repository, form or list it watches, and the
  event's documented filters. The event itself is fixed by the trigger, and the webhook URL is
  `context.inputData.hookUrl`: neither is a field.
- When the app's event is wider than the trigger (one webhook for several actions, named in the body), Modify keeps
  the events the trigger names and returns `[]` for the rest ("Modify").
- When subscribing needs a permission the user may lack (admin rights on the resource), a static `help` field says so
  above the resource dropdown: a prerequisite (`input-fields.md` "UX Field Ordering").
- Several filters that read as a sentence ("When a comment is posted on [media]") go in a `whereClause` group
  (`input-fields.md` "Input Groups").

Sketch (`key  type  required  note`; "dyn" marks a field whose options come from code):

```text
admin_help     help                      the prerequisite
repoFullName   dropdown dyn   required   pages
```

### Subscribe

`performsubscribe` receives:

- `context.inputData.hookUrl`: this flow's own URL (`https://<host>/func/<flow id>`). Send it as the webhook's target.
  The user never sees it.
- `context.inputData.<key>`: the trigger's fields, to narrow the events.
- No `context.req`: there is no request yet.

In its code:

- No `Authorization` header and no credential in the request, even when the app's webhook docs show one ("Always").
  Failures go through `errorComponent`.
- When the app asks for a unique name or reference for the webhook, use the last path segment of `hookUrl`, which is
  unique per flow. Never `_scriptId`: in Subscribe it is the same constant for every flow.
- Return only what Unsubscribe needs, as a small object of plain values (`{ id: response?.data?.id }`). The engine
  stores it as `context.inputData.performsubscribe` and reads it back like a form value, which drops a key that starts
  with `_` when the same key without it exists (`_id` next to `id`).
- A throw stops the publish: the user sees "Trigger Subscribe Failed" with the app's status (401 asks them to
  reconnect).

```javascript
try {
  const { project_id } = context?.inputData || {};
  if (!project_id) throw new Error('Project is required.');

  const hookUrl = context?.inputData?.hookUrl;
  const response = await axios.post('https://api.example.com/v1/webhooks', {
    url: hookUrl,
    event: 'contact.created',
    project_id,
    name: `viasocket-${hookUrl?.split('/')?.pop()}`
  });
  return { id: response?.data?.id };
} catch (error) {
  await errorComponent(error);
}
```

### Unsubscribe

`performunsubscribe` receives Subscribe's return in `context.inputData.performsubscribe`, plus the trigger's fields
and `hookUrl`. The engine ignores both its return value and its failure: a failed Unsubscribe leaves the webhook
registered at the app and nobody is told.

- Return a success message (`deleted: true`) only when the delete call itself succeeded. A 2xx body that says it
  failed is a failure (`code-runtime.md` "Code Rules").
- Nothing stored: return quietly with `deleted: false`. Already gone (404): return `deleted: false` with a message,
  without failing.

```javascript
try {
  const webhookId = context?.inputData?.performsubscribe?.id;
  if (!webhookId) return { deleted: false, message: 'No webhook was stored, so there was nothing to delete.' };

  await axios.delete(`https://api.example.com/v1/webhooks/${encodeURIComponent(webhookId)}`);
  return { deleted: true, message: 'Webhook deleted.' };
} catch (error) {
  if (error?.response?.status === 404) return { deleted: false, message: 'The webhook was already gone.' };
  await errorComponent(error);
}
```

### viaSocket's Plug Service

Some apps send every account's events to one webhook URL per app, set once in the app's developer settings, instead of
one webhook per subscription. viaSocket serves those apps with its own multi-service webhook receiver, the plug
service (`plugservice-api.viasocket.com` in the live plugs' allowed hosts).

An agent cannot build an instant trigger on it today. The service takes a viaSocket credential, and plug code never
holds one ("Always"); no documented call lets a plug block authenticate to it. So for such an app:

- Never list the service's host in a connection's `domains`: the connection would send the user's app credentials to
  it.

## Scheduled Trigger

A scheduled trigger polls a list endpoint every `scheduledTime` minutes and starts the flow once per new or updated
record in the poll's time window.

- **No loops**: no `for` or `while`, never nested. The engine calls `perform` again for the next page ("Paging within
  a poll"), so one call reads one page of one resource. Array methods over that one response (`filter`, `map`) are
  fine.
- **Fields only when required or needed**, even if the API docs list more: for a scheduled trigger this replaces
  "every documented parameter is a field" (`code-runtime.md` "Universal Rules"). Never a field for the page, cursor,
  interval or time.
- **No unnecessary code or checks.**

**Field order**: resource dropdowns (parents first), the filters the list endpoint takes, the trigger's own settings
(a lead time), then the timing help.

- No paging field and no interval field: the engine supplies both. Limit the intervals with `scheduleTimeOptions`
  only when the API's rate limit rules some out, never to fix the window: the window always follows `scheduledTime`.
- Values set once (feed URLs, statuses to watch) are `string` or `number` with `list: true`. Several resources the
  user picks (calendars, forms) are a dynamic multiselect; the code reads one per call ("Paging within a poll").
- Filters the list endpoint lacks (only events with a video call) are a field the code applies to each record, or
  fixed in code when the trigger's name promises them.

viaSocket's paths (use these, never your own):

| Value | Read | Notes |
| --- | --- | --- |
| poll start | `__executionStartTime__` | a `Date`, the same for every page of the poll; use `new Date(__executionStartTime__).getTime()`, never string methods |
| interval in minutes | `Number(context?.inputData?.scheduledTime) \|\| 15` | a string or a number; absent in a dry run, so always default it |
| page or cursor in a poll | `context?.paginationData`; set with `context.paginationData = …` | `0` at the start of every poll, undefined in a dry run: read a falsy value as "first page" and default the page; an assignment cannot use `?.` |

### How a poll runs

- `perform` runs every `scheduledTime` minutes: 5, 15, 60, 720 or 1440, limited by the trigger's `scheduleTimeOptions`.
- Return an array of the new items with the latest record at the top (newest first): ask the API to sort newest first
  rather than sorting in code. plug-review check 15 still says oldest first; this rule wins. The engine starts one flow
  run per item, about 3 s apart (item n starts about 3n seconds after the first), with no cap on the count. `[]`
  starts none.
- Always return an array, `[]` when nothing is new. A non-array value counts as one item, and returning nothing (a
  missing `return`) starts one run with an empty body on every poll.
- The engine keeps nothing between polls and removes no duplicates: an item that a later poll returns again runs
  again. Only the time window decides what is new.
- A throw fails the poll, and none of its items run.
- The agent dry run calls `perform` once, at the current time, with no `scheduledTime` and no `paginationData`. Code
  that defaults both gives a real test; code that does not returns nothing and still passes.

### Time window

- The window is `[start − interval, start)`. Keep the upper bound: an item created while the poll runs would otherwise
  come back in the next poll's window too. A few seconds of delay between polls can still repeat or skip an item on
  the window's edge.
- Filter with the API's own parameters (`created_after`, `updated_since`) when the docs have them. Otherwise read the
  newest page, sorted newest first, and filter on each item's timestamp in code (parse it to a `Date` first).
- No created time on the items (for an Updated trigger, no updated time), only a day or nothing at all: no window can
  tell what is new, so build no scheduled trigger for that event. Say so in the report.
- New and Updated are two separate triggers. New compares the created time. Updated compares the updated time and
  leaves out items whose updated time equals their created time, so new items are not reported as updates.
- The page size in the code is the largest the docs allow.

An Updated trigger whose API filters by time itself, paging by cursor:

```javascript
try {
  const scheduledTime = Number(context?.inputData?.scheduledTime) || 15;
  const windowEnd = new Date(__executionStartTime__).getTime();
  const windowStart = windowEnd - scheduledTime * 60 * 1000;

  const params = {
    updated_after: new Date(windowStart).toISOString(),
    updated_before: new Date(windowEnd).toISOString(),
    project_id: context?.inputData?.project_id,
    sort: '-updated_at',
    limit: 100
  };
  if (context?.paginationData) params.cursor = context?.paginationData;

  const response = await axios.get('https://api.example.com/v1/tasks', { params });
  const tasks = response?.data?.tasks ?? [];

  if (tasks.length && response?.data?.next_cursor) context.paginationData = response?.data?.next_cursor;

  return tasks.filter((task) => new Date(task?.updated_at).getTime() !== new Date(task?.created_at).getTime());
} catch (error) {
  await errorComponent(error);
}
```

### Paging within a poll

Set `canPaginate: true` on the trigger whenever `perform` pages; one poll can then read several pages:

- After each call of `perform`, the engine compares `context.paginationData` with its value before the call. Changed,
  it calls `perform` again in the same poll and adds that page's items to the poll's list. Unchanged, the poll ends
  and every collected item runs. Nothing carries over to the next poll.
- Set the next cursor or page number only when this page had items inside the window and the API says there is another
  page (a next token, or a full page). Otherwise leave it as it is: that ends the poll. Never set it back to `0` or
  `null` when done: that is a change, so the poll starts over from the first page and repeats items until its 5-minute
  limit stops it.
- A new object always counts as a change: assign an object value only when there is still another page to read.

Page numbers, filtered in code (the API has no time filter, so it sorts newest first and the code stops at the first
page with nothing new):

```javascript
try {
  const scheduledTime = Number(context?.inputData?.scheduledTime) || 15;
  const windowEnd = new Date(__executionStartTime__).getTime();
  const windowStart = windowEnd - scheduledTime * 60 * 1000;
  const page = Number(context?.paginationData) || 1;

  const response = await axios.get('https://api.example.com/v1/orders', {
    params: { page, per_page: 100, sort: 'created_at', direction: 'desc' }
  });
  const orders = response?.data?.orders ?? [];

  const fresh = orders.filter((order) => {
    const createdAt = new Date(order?.created_at).getTime();
    return createdAt >= windowStart && createdAt < windowEnd;
  });

  if (fresh.length && orders.length === 100) context.paginationData = page + 1;

  return fresh;
} catch (error) {
  await errorComponent(error);
}
```

Several selected items (a multiselect of forms, each with its own pages): one item per call, no loop.
`context.paginationData` holds `{ index, cursor }`: stay on the item while it has new records and another page, else
move to the next item; after the last item leave it unchanged. Items come back newest first within each item; the
order across items is OPEN (below).

<!-- OPEN: the team's rule 6 says set the next page only when this page had new records; moving to the next selected
item happens even when this one had none. The team doc's "Several selected items" row (rule 1, no loops) is cut off
after "No loops", so how it wants several items read is not settled. -->

```javascript
try {
  const formIds = context?.inputData?.form_ids ?? [];
  if (!formIds.length) throw new Error('Select at least one form.');

  const scheduledTime = Number(context?.inputData?.scheduledTime) || 15;
  const windowEnd = new Date(__executionStartTime__).getTime();
  const windowStart = windowEnd - scheduledTime * 60 * 1000;
  const index = context?.paginationData?.index ?? 0;
  const cursor = context?.paginationData?.cursor;
  const formId = formIds[index];

  const response = await axios.get(`https://api.example.com/v1/forms/${encodeURIComponent(formId)}/responses`, {
    params: {
      since: new Date(windowStart).toISOString(),
      until: new Date(windowEnd).toISOString(),
      sort: '-submitted_at',
      limit: 100,
      ...(cursor ? { after: cursor } : {})
    }
  });
  const responses = response?.data?.responses ?? [];

  if (responses.length && response?.data?.next_cursor) context.paginationData = { index, cursor: response?.data?.next_cursor };
  else if (index + 1 < formIds.length) context.paginationData = { index: index + 1 };

  return responses.map((item) => ({ ...item, form_id: formId }));
} catch (error) {
  await errorComponent(error);
}
```

### Upcoming events

A trigger such as "event starts in N minutes" looks forward: its window is `[start + lead, start + lead + interval)`,
with the lead time from a field. Each event must fall in exactly one poll's window, so round the start to the interval
grid first: consecutive windows then meet exactly even when a poll starts late. Ask the API for one extra minute on
each side (its bounds may be exclusive) and apply the exact bounds in code.

- The lead time is a `number` field, with a static `help` below it that explains the timing without naming a fixed
  interval: the flow runs on the last poll before the start time minus the lead, so up to one polling interval
  earlier than that.

```text
calendarId      multiselect dyn   required   reads every page of calendars
meetingBefore   number            optional   the lead time
timing_help     help                         below the lead time
```

```javascript
try {
  const intervalMs = (Number(context?.inputData?.scheduledTime) || 15) * 60 * 1000;
  const leadMs = (Number(context?.inputData?.minutes_before) || 0) * 60 * 1000;

  const snapped = Math.round(new Date(__executionStartTime__).getTime() / intervalMs) * intervalMs;
  const windowStart = snapped + leadMs;
  const windowEnd = windowStart + intervalMs;

  const response = await axios.get('https://api.example.com/v1/events', {
    params: {
      starts_after: new Date(windowStart - 60 * 1000).toISOString(),
      starts_before: new Date(windowEnd + 60 * 1000).toISOString(),
      calendar_id: context?.inputData?.calendar_id
    }
  });

  return (response?.data?.events ?? [])
    .filter((event) => {
      const startsAt = new Date(event?.start_time).getTime();
      return startsAt >= windowStart && startsAt < windowEnd;
    })
    .sort((a, b) => new Date(b?.start_time) - new Date(a?.start_time));
} catch (error) {
  await errorComponent(error);
}
```

## Manual Trigger

A manual trigger receives the webhook the user registers in the app's own settings. It has no connection, so its code
calls no API. Its blocks are Sample (`performlist`, "Sample") and, optionally, Modify, which only reshapes the body it
receives ("Modify").

**Field order**: one static `help` field, the setup guide, and nothing else. The trigger covers one event: the guide
names that one event to select in the app.

The guide is HTML with exactly two parts, each a bold heading followed by a list and no other text:

```html
<div style="font-family: Arial, sans-serif; line-height: 1.6;">
  <p><strong>🔗 Webhook Setup Guide</strong></p>
  <ol>
    <li>In Acme, open <strong>Settings</strong> and then <strong>Webhooks</strong>.</li>
    <li>Click <strong>Add Webhook</strong> and select the <strong>New Order</strong> event.</li>
    <li>Paste the copied <strong>Webhook URL</strong> and click <strong>Save</strong>.</li>
  </ol>
  <p><strong>📤 What happens next?</strong></p>
  <ul>
    <li>Acme sends every new order to this webhook URL, and the flow runs once per order.</li>
  </ul>
</div>
```

- Proper setup steps, from the app's docs: the menu path, the event to select, where to paste the Webhook URL (shown
  above the field), and how to save. UI names are in `<strong>`.
- "What happens next?" says which events arrive and that the flow runs once for each.

```text
help   help   the two-part guide
```

## Sample

`performlist` runs when the user clicks Test. Its return value is saved as the trigger's sample, and later steps map
their fields from it, so it must have exactly the shape a live run hands to the flow (`code-runtime.md` "Samples"):

| Trigger | Shape to return | Data from |
| --- | --- | --- |
| Scheduled | one object (not an array) exactly as `perform` returns an item, with the same changes `perform` makes (added or flattened keys), with all its fields | an API call: the latest record from the endpoint `perform` calls (`limit: 1`, newest first), with the trigger's own fields (the selected project or form) applied |
| Instant | the webhook body, every key a webhook hit carries; with Modify, still the raw body, because the sample is Modify's input on Test | no API call: a fixed object with placeholder values |
| Manual | the webhook body | no API call: a fixed object from an actual webhook hit from the app; there is no connection |

- **`viasocket_help`** is in every sample, saying where the data came from. A fixed sample's says its values are
  placeholders and how to get real data (instant: publish the flow, then make the event happen in the app; manual:
  subscribe to the event in the app first, as the setup guide says).
- **Values:** never `null` (`contact?.created_at ?? ''`) and never a real person's name, email or id. A scheduled
  fallback for "no record" has the same keys with neutral values (`''`, `0`, `false`, `[]`, `{}`). An instant sample's
  placeholders show each field's format and are clearly fake: plain text `''`, an id a zero UUID or the docs' id
  format, a date a fixed date in the API's format, a URL `https://example.com/…`, a number `0`, a boolean `false`, an
  array of objects one item with its keys.

<!-- OPEN: the team rule takes a manual trigger's sample from an actual webhook hit, but no documented call lets the
agent see one (no connection; the dry run sends an empty body). Until settled, ask the person for a test event's body;
without one, build it from the docs' payload example and report the sample as not from a real hit. -->

Scheduled:

```javascript
try {
  const response = await axios.get('https://api.example.com/v1/orders', {
    params: { per_page: 1, sort: 'created_at', direction: 'desc', store_id: context?.inputData?.store_id }
  });
  const latest = response?.data?.orders?.[0];

  if (latest) return { viasocket_help: 'This is your newest order. New orders arrive in this shape.', ...latest };

  return {
    viasocket_help: 'No order was found, so this sample shows the shape with empty values.',
    id: '', number: '', status: '', total: 0, customer: { id: '', email: '' }, line_items: [], created_at: ''
  };
} catch (error) {
  await errorComponent(error);
}
```

Instant (every key a webhook hit carries, placeholder values):

```javascript
return {
  viasocket_help: 'This sample shows the shape of a new animation event, with placeholder values. Publish the flow and create an animation to get real data.',
  id: '00000000-0000-0000-0000-000000000001',
  messageId: '00000000-0000-0000-0000-000000000002',
  projectId: '00000000-0000-0000-0000-000000000003',
  title: '',
  description: '',
  sandboxUrl: 'https://example.com/sandbox',
  animationUrl: 'https://example.com/animation.mp4',
  thumbnailUrl: 'https://example.com/thumbnail.png',
  vtpUrl: 'https://example.com/model.vtp',
  vtkManifestUrl: 'https://example.com/manifest.json',
  createdAt: '2026-01-15T10:30:00.000Z',
  updatedAt: '2026-01-15T10:30:00.000Z',
  messageCreatedAt: '2026-01-15T10:30:00.000Z',
  public: false
};
```

Manual (keys from a real hit, personal values cleared):

```javascript
return {
  viasocket_help: 'This sample shows the shape Acme sends. To get your actual data, first subscribe to the Form Submitted event in Acme as the setup guide says, then send a test event.',
  event: 'form.submitted',
  submitted_at: '',
  form: { id: '', name: '' },
  answers: []
};
```

## Modify

`modifytriggerdata` reshapes an instant or manual trigger's event before the flow runs. It never runs on a scheduled
trigger: leave it out there. Leave it empty too when the webhook body already holds what the flow needs: an empty
block passes the body through. Add it when the webhook carries no record data, only an id: Modify fetches the record
by that id.

- **Input**: `context.req.body`, the webhook body. A live event's `context.req` also has `headers`, `query`, `url` and
  `requestType`. On Test, `context.req.body` is the sample's output. `context.inputData` holds the trigger's fields
  (an instant trigger's also `hookUrl` and `performsubscribe`).
- **Return**:
  - an object: the event the flow runs with;
  - an array: one run per element (the first 1000; element n starts about 3n seconds after the first), as for a body
    that batches several records (`return (body?.records ?? []).map(…)`);
  - `[]`: no run. Use it to drop events the trigger does not cover;
  - a throw: the event is logged as failed and the flow does not run.
- A webhook body that is itself an array also runs once per element, with or without Modify.
- The block has about 15 s per event: fetching one record is fine, fetching one per element of a long array is not.

An instant trigger whose webhook carries only an id:

```javascript
try {
  const body = context?.req?.body || {};
  const projectId = context?.inputData?.project_id;

  if (projectId && body?.project_id !== projectId) return [];

  const contactId = body?.data?.id;
  if (!contactId) throw new Error('The event carries no contact id.');

  const response = await axios.get(`https://api.example.com/v1/contacts/${encodeURIComponent(contactId)}`);
  return { event: body?.event, ...response?.data };
} catch (error) {
  await errorComponent(error);
}
```

A manual trigger flattening its answers:

```javascript
try {
  const body = context?.req?.body || {};
  const answers = Object.fromEntries((body?.answers ?? []).map((answer) => [answer?.field, answer?.value]));
  return { submission_id: body?.id, submitted_at: body?.submitted_at, ...answers };
} catch (error) {
  await errorComponent(error);
}
```

## Transfer

`transferoption` lets the user send past records to a published flow: they pick records from the pages the block
returns, and each picked record runs the flow. New-record triggers only ("Triggers").

- **Input**: the trigger's fields in `context.inputData`, and the page in `context?.inputData?.transferOption?.offset`:
  `0` or empty for the first page, then the `offset` the block returned. Read it there, nowhere else.
- **Return** `{ data, offset, uniqueIdentifier }`:
  - `data`: always an array of records (`[]` when empty); guard with `Array.isArray`, as anything else fails the
    transfer. Only the first 200 are used and the rest are lost, so ask the API for at most 200 per page. When the API
    returns everything in one call (a spreadsheet's sheets), `offset` is the array index: return
    `items.slice(offset, offset + 200)` and `offset + 200` while items remain.
  - `offset`: the next page's cursor or number, `null` when there is none. Returning the offset received also ends.
  - `uniqueIdentifier`: the name of a top-level key whose value is unique per record (`'id'`, or `'sheetId'` for a
    sheet) in the records as returned. The engine matches the
    user's picks by `record[uniqueIdentifier]`.
- The engine reads page after page until the picked records are found, the offset ends, or 15,000 records were sent.
  Each page has about 15 s.
- Each record runs the flow as the event itself, and Modify does not run on it. So return each record in the shape the
  flow gets live: the webhook body, or Modify's output when the trigger has Modify; for a scheduled trigger, as
  `perform` returns it.

Page numbers:

```javascript
try {
  const page = Number(context?.inputData?.transferOption?.offset) || 1;

  const response = await axios.get('https://api.example.com/v1/orders', {
    params: { page, per_page: 100, sort: 'created_at', direction: 'desc', store_id: context?.inputData?.store_id }
  });
  const orders = Array.isArray(response?.data?.orders) ? response.data.orders : [];

  return {
    data: orders,
    offset: orders.length === 100 ? page + 1 : null,
    uniqueIdentifier: 'id'
  };
} catch (error) {
  await errorComponent(error);
}
```

A cursor API differs only in: `const offset = context?.inputData?.transferOption?.offset || null;`, the request sends
`...(offset ? { cursor: offset } : {})` with `limit: 200`, and returns `offset: response?.data?.next_cursor || null`, with `data` guarded the same way.

## GitHub: New Issue

Instant Trigger; `triggerType: "hook"`.
Endpoints: `POST https://api.github.com/repos/{owner}/{repo}/hooks` (body `name`, `active`, `events`, `config`) and
`DELETE https://api.github.com/repos/{owner}/{repo}/hooks/{hook_id}`, with the headers
`Accept: application/vnd.github+json` and `X-GitHub-Api-Version: 2022-11-28`.

- The one input is the repository the webhook watches. `GET https://api.github.com/user/repos` (`per_page`, `page`)
  lists repositories and pages by page number: `canPaginate`. Its value is `full_name` (`owner/name`).
- Adding a webhook needs admin access to the repository, a prerequisite the user may lack, so a static help field
  says so above the repository.
- Every webhook parameter is fixed by the trigger: `name: "web"`, `active: true`, `events: ["issues"]`, `config.url`
  from `hookUrl`, `config.content_type: "json"` and `config.insecure_ssl: "0"`.
- The `issues` webhook body names what happened in `action` (`opened` for a new issue, as the published sample shows).
  Modify returns `[]` for any other value, so the trigger runs only for new issues.
- Subscribe returns `{ id }`; Unsubscribe deletes that hook (204) and returns `deleted: true` only then; 404 returns
  `deleted: false` ("Unsubscribe").
- The sample is the webhook body (`action`, `issue`, `repository`), built as "Sample" (Instant) says.
- Scopes: as GitHub's docs give them for creating repository webhooks.

```json
[
  { "key": "admin_help", "type": "help", "help": "The connected GitHub account needs admin access to the repository to add a webhook." },
  {
    "key": "repoFullName",
    "type": "dropdown",
    "label": "Repository",
    "help": "Select the repository to watch.",
    "placeholder": "Select repository",
    "required": true,
    "canPaginate": true,
    "optionsGenerator": "try {\n  return await listRepositories(context?.paginateData?.repoFullName);\n} catch (error) {\n  await errorComponent(error);\n}",
    "customInputLabel": "Repository",
    "customHelp": "Enter the repository as owner/name (octo-org/website).",
    "customPlaceholder": "octo-org/website"
  }
]
```

Subscribe (`performsubscribe`):

```javascript
try {
  const repoFullName = context?.inputData?.repoFullName;
  if (!repoFullName) throw new Error('Repository is required.');

  const [owner, repo] = String(repoFullName).split('/');
  const response = await axios.post(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/hooks`, {
    name: 'web',
    active: true,
    events: ['issues'],
    config: { url: context?.inputData?.hookUrl, content_type: 'json', insecure_ssl: '0' }
  }, {
    headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }
  });
  return { id: response?.data?.id };
} catch (error) {
  await errorComponent(error);
}
```

Modify (`modifytriggerdata`):

```javascript
try {
  const body = context?.req?.body || {};
  if (body?.action !== 'opened') return [];
  return body;
} catch (error) {
  await errorComponent(error);
}
```

## Google Meet: New Upcoming Meeting

Scheduled Trigger, upcoming events; `triggerType: "polling"` and `canPaginate: true`; no `scheduleTimeOptions` (the published
trigger's `[5]` fixes timing, not a rate limit).
Endpoint: `GET https://www.googleapis.com/calendar/v3/calendars/{calendarId}/events` (`timeMin`, `timeMax`,
`orderBy: 'startTime'`, `singleEvents: true`, `maxResults: 1000`), one selected calendar per call.

- `calendarId` takes several calendars, so it is a dynamic multiselect; a multiselect cannot page, so its component
  reads every page of the calendar list. `context.paginationData` is the index of the calendar to read; the code tags
  each meeting with its calendar.
- `meetingBefore` is the lead time. The window is `[poll time + lead, poll time + lead + interval)`, with the
  interval from `scheduledTime` and the poll time rounded to the interval ("Upcoming events"), so each meeting lands
  in exactly one poll.
- The interval is the user's: the timing help below the lead time says the flow runs up to one polling interval
  before the lead time.
- The trigger is for meetings, and its name promises it, so the filter is fixed in code: a Google Meet link (`meet.google.com`) in a
  `conferenceData.entryPoints[].uri`, in `location` or in `description`.
- Google returns events by start time, earliest first, so the code reverses them to put the latest at the top.

```json
[
  {
    "key": "calendarId",
    "type": "multiselect",
    "label": "Calendars",
    "help": "Select the calendars to watch for meetings.",
    "placeholder": "Select calendars",
    "required": true,
    "optionsGenerator": "try {\n  return await listCalendars();\n} catch (error) {\n  await errorComponent(error);\n}",
    "customInputLabel": "Calendar IDs",
    "customHelp": "Enter an array of calendar IDs, or primary for your main calendar. You can get IDs from List Calendars.",
    "customPlaceholder": "[\"primary\"]"
  },
  { "key": "meetingBefore", "type": "number", "label": "Minutes Before Meeting", "placeholder": "15",
    "help": "Enter how many minutes before a meeting starts the flow should run (15). Defaults to 0, at the start time." },
  { "key": "timing_help", "type": "help",
    "help": "The flow runs once for each meeting, on the last check before its start time minus Minutes Before, so up to one polling interval earlier than that." }
]
```

```javascript
try {
  const { calendarId, meetingBefore } = context?.inputData || {};
  const calendarIds = Array.isArray(calendarId) ? calendarId : [calendarId].filter(Boolean);
  if (!calendarIds.length) throw new Error('Select at least one calendar.');

  const index = Number(context?.paginationData) || 0;
  const id = calendarIds[index];
  const intervalMs = (Number(context?.inputData?.scheduledTime) || 15) * 60 * 1000;
  const leadMs = (Number(meetingBefore) || 0) * 60 * 1000;
  const snapped = Math.round(new Date(__executionStartTime__).getTime() / intervalMs) * intervalMs;
  const windowStart = snapped + leadMs;
  const windowEnd = windowStart + intervalMs;

  const response = await axios.get(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(id)}/events`, {
    params: {
      timeMin: new Date(windowStart - 60 * 1000).toISOString(),
      timeMax: new Date(windowEnd + 60 * 1000).toISOString(),
      orderBy: 'startTime',
      singleEvents: true,
      maxResults: 1000
    }
  });

  if (index + 1 < calendarIds.length) context.paginationData = index + 1;

  return (response?.data?.items ?? [])
    .filter((event) => {
      const startsAt = new Date(event?.start?.dateTime || event?.start?.date).getTime();
      const links = `${(event?.conferenceData?.entryPoints ?? []).map((entry) => entry?.uri).join(' ')} ${event?.location ?? ''} ${event?.description ?? ''}`;
      return startsAt >= windowStart && startsAt < windowEnd && /meet\.google\.com/i.test(links);
    })
    .map((event) => ({ ...event, calendarId: id }))
    .reverse();
} catch (error) {
  await errorComponent(error);
}
```

## RSS Feed: New Feed Item

Scheduled Trigger, values set once; `triggerType: "polling"`, `canPaginate: true`.
Endpoint: each feed URL, `GET`, parsed with `new XMLParser()`; the items are under `rss.channel.item`.

- The feeds are set once when the flow is built, and there may be several, so `feed_url` is a `string` with
  `list: true`. The code checks it got a non-empty array, and reads one feed per call (`context.paginationData` is
  the feed's index).
- A feed has no "created after" filter, so the code reads the whole feed and keeps the items whose `pubDate` falls in
  the poll's window, `[poll time − interval, poll time)` ("Time window"). Nothing is kept between polls, and the
  window alone decides what is new.
- A feed with one item comes back from the parser as an object, not an array; the code handles both. Each item
  carries its channel's other properties as `channelData`, as the published trigger returns them.
- Items come back newest first, each with the feed it came from.

```json
[
  { "key": "feed_url", "type": "string", "label": "Feed URLs", "placeholder": "https://example.com/rss.xml", "required": true, "list": true,
    "help": "Enter one public RSS feed URL per entry (https://example.com/rss.xml)." }
]
```

```javascript
try {
  const feedUrls = context?.inputData?.feed_url ?? [];
  if (!Array.isArray(feedUrls) || !feedUrls.length) throw new Error('Enter at least one feed URL.');

  const intervalMs = (Number(context?.inputData?.scheduledTime) || 15) * 60 * 1000;
  const windowEnd = new Date(__executionStartTime__).getTime();
  const windowStart = windowEnd - intervalMs;
  const index = Number(context?.paginationData) || 0;
  const feedUrl = feedUrls[index];

  const response = await axios.get(feedUrl);
  const channel = new XMLParser().parse(String(response?.data ?? ''))?.rss?.channel ?? {};
  const { item, ...channelData } = channel;
  const entries = Array.isArray(item) ? item : item ? [item] : [];

  if (index + 1 < feedUrls.length) context.paginationData = index + 1;

  return entries
    .map((entry) => {
      const pubDateKey = Object.keys(entry ?? {}).find((key) => key.toLowerCase() === 'pubdate');
      return { ...entry, channelData, feed_url: feedUrl, published_at: new Date(entry?.[pubDateKey]).getTime() };
    })
    .filter((entry) => entry?.published_at >= windowStart && entry?.published_at < windowEnd)
    .sort((a, b) => b?.published_at - a?.published_at);
} catch (error) {
  await errorComponent(error);
}
```

## CallHippo: New Call Log

Manual Trigger; `triggerType: "manual_webhook"`.

- The webhook URL is set in CallHippo's dashboard, so the trigger is manual: no connection, no scopes, and one field,
  the setup guide.
- The guide follows CallHippo's own menus and names the one event to select, then says what arrives.
- The sample is a real call-log webhook from CallHippo with its keys (`callSid`, `from`, `to`, `callType`, `duration`,
  `status`, `startTime`, `endTime`, `recordingUrl`) and personal values cleared; its `viasocket_help` tells the user to
  set up the Calling Activity webhook first to get actual data ("Sample", Manual).

```json
[
  {
    "key": "help",
    "type": "help",
    "help": "<div style=\"font-family: Arial, sans-serif; line-height: 1.6;\">\n  <p><strong>🔗 Webhook Setup Guide</strong></p>\n  <ol>\n    <li>Log in to your <strong>CallHippo Dashboard</strong>.</li>\n    <li>From the left sidebar, open <strong>Integrations</strong>.</li>\n    <li>Scroll to the <strong>REST API</strong> section.</li>\n    <li>Under <strong>Webhook</strong>, click <strong>Connect</strong>.</li>\n    <li>Select the <strong>Calling Activity</strong> event.</li>\n    <li>Paste the copied <strong>Webhook URL</strong>.</li>\n    <li>Click <strong>Save</strong>.</li>\n  </ol>\n  <p><strong>📤 What happens next?</strong></p>\n  <ul>\n    <li>CallHippo sends every call log to this webhook URL, and the flow runs once for each call.</li>\n  </ul>\n</div>"
  }
]
```

END OF PAGE
