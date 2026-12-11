# Input fields

What to build for an action's or trigger's form: which fields, their order and wording, the exact JSON of every field
type sent as `inputFields`, and the code of dynamic fields. The steps (plan, save, dry run, review) are in the guides
and `dh-workflow.md`; this file is what those steps cite. Read up to the end of "Which Sections to Fetch", then fetch
only the sections its table names for your form; do not read the others.

| For… | Read |
| --- | --- |
| rules every block, generator and component follows | `code-runtime.md` "Universal Rules", "Code Rules", "Runtime Reference", "errorComponent" |
| the save and patch bodies, `facts.fields`, component saves, the dry run; reads | `dh-agent-api.md` "Save action or trigger", "Patch action or trigger", "Save component", "Dry run"; "Other calls" |
| the fields and code of each action pattern | `actions.md` "<pattern>" (Get … Delete) |
| the fields of each trigger type, a manual trigger's setup guide | `triggers.md` "Instant Trigger", "Scheduled Trigger", "Manual Trigger" |
| a connection's fields | `connections.md` "Fields and Help Text" |
| the parameter list, saving and editing | `dh-workflow.md` "Research the API", "Save and Edit" |
| the review of a form | `plug-review.md` checks 6–9, 11, 13, 19, 20 |

## Always

- Build every field from the app's current API docs: never a parameter, value, flag (paging, search) or default the
  docs do not show (`code-runtime.md` "Universal Rules").
- Never rename or remove a saved field `key`, and never move a saved field into or out of a group (that changes its
  path): live flows read it and lose the value. Change labels, help and visibility, or add optional fields.
- A full save replaces the whole form: send every field, every time ("Editing a Form").

## Field Design

**Which fields:**

- One field for each parameter the docs give for every endpoint the action calls: path, query and body, nested and
  optional ones included, exactly once (never two fields for one parameter). Auth is never a field. Left to code only:
  values the engine supplies (`hookUrl`, a scheduled trigger's time window and paging) and a value the action's name
  fixes to its one documented value (an "Archive Task" action sends `archived: true`); never a limit, page size, sort
  or filter the user could choose. After the save, check that the saved fields cover that list
  ("Editing a Form").
- No field the docs do not give, even if it works. The one exception: the `response_fields` multiselect of a List, and
  of a Search without its own fields parameter ("Multiselect").
- A scheduled trigger is the exception the other way: a field only when it is required or needed, even if the docs
  list more, and never a field for page, cursor, interval or time (`triggers.md` "Scheduled Trigger").
- Each field mirrors its parameter: the docs' required flag, the docs' type and its allowed values.

**Type from the docs:**

| When the parameter is… | Field |
| --- | --- |
| a fixed set of values | `dropdown` (one) or `multiselect` (several), with the API's real values |
| an id or a reference that an endpoint can list | dynamic `dropdown`, or dynamic `multiselect` when it accepts several (an array, or a comma-separated list), with its parent dropdowns in place. When the API can list a resource, the plug also has a List action for it |
| the id of the record an Update or Delete acts on; an id nothing lists | required `string` (`actions.md` "Update", "Delete") |
| several free values (emails, tags) | `string` that takes them comma-separated (help says so), split in code; never `list: true` on a `string` <!-- OPEN: team rule (Get group) says "do not use list: true on a string field"; the live text gives exactly this case `string` + `list: true`. Unsettled: whether the rule covers every form or only Get, and which field replaces it (the comma-separated string here is an interim). --> |
| true or false | `boolean` |
| a count, amount or price | `number` |
| a date, time or date-time the user enters, a filter included | Relative or Exact ("Dates") |
| a number or boolean whose "not set" must differ from `0` or `false` (a cleared one arrives as `0` or `false`) | `dropdown` or `string` |
| an object | `input groups` holding its properties ("Input Groups"); an object with one property stays a plain field |
| an array of objects | "Arrays of Objects" |
| key-value pairs the user names (headers, metadata) | `dictionary` |
| an SQL query, or a structured value the form cannot show (a filter expression, content blocks) | `aifield` ("AI Field") |
| rich text | `html` or `markdown` |
| anything else | `string` |

Never a JSON text field for a structure the form can show (except an array of objects: "Arrays of Objects"), and never a single-value field for a parameter that takes
several.

**Required as the docs say:**

- `required: true` only when the docs mark the parameter required; optional in the docs is not required, ids
  included. A path parameter is always required. The code checks each required field before the call.
- A parameter required only when another has a value is shown by `visibilityCondition` on that value and is required
  there; the code throws when the condition holds and it is empty.

<!-- OPEN: the live text (and plug-review check 7) make an optional parameter that decides what a dropdown lists
required, as that dropdown's parent, with the docs' default named in help; the team says required only as the docs
say. Left optional, the parent keeps the dropdown disabled until it is filled ("Dependencies"). -->

**Options carry samples:** every option of a dynamic dropdown or multiselect is `{ label, value, sample }`, with
`sample` = the value as a string, so the user sees the id. A static option has `sample` when its value differs from its
label; boolean options need none.

## UX Field Ordering

Order by importance, never by the docs' order: parent dropdowns, required fields, common optional fields, rarely used
fields, paging fields last. A parent comes before every field that depends on it (a path's parent id above the record
id). A help field sits right below the field it explains. Per pattern: `actions.md` "<pattern>"; per trigger type:
`triggers.md`.

- **Input groups by category**: one group for each category of fields (Contact Details, Address, Billing); an object
  parameter is always its own group ("Input Groups").
- **Additional fields threshold**: a form of 10 to 15 fields or fewer (by use case: a focused action like Send
  Message leans to 10, a data-heavy one like Create Contact to 15) shows every field. A larger one shows the required
  and important fields and puts the rest behind one optional multiselect, "Additional Fields" (`additional_fields`),
  whose choices reveal them with `visibilityCondition` (JSON: "Multiselect"). Each option's `value` is the field's
  key; required and important fields are never in it; a revealed field is required only if the docs say so. An Update
  form always splits this way (`actions.md` "Update").
- **Paging fields**: only the paging parameters the docs give (limit, cursor, page or offset), optional and last. The
  limit's help states the API's default and maximum; the cursor's help says where the value comes from. No hardcoded
  maximum. How the code sends them: `actions.md` "List".
- **Standalone help fields** (`type: "help"`) only for: an irreversible-action warning (below the record id, saying
  what is lost), a prerequisite (plan, permission, webhook registration), a manual trigger's setup guide, a scheduled
  trigger's timing (JSON: "Help").

## Naming Conventions

| Item | Format | Example |
| --- | --- | --- |
| Action name | Verb + object, Title Case | `Create Customer`, `List Invoices`, `Get Order` |
| Trigger name | New / Updated / Deleted + object, Title Case; completes "When …" | `New Page Created`, `Updated Comment` |
| Description | What it does and how it behaves (matching, defaults, one record or a list), in one or two sentences ending with `.`; a trigger's starts with "Runs when" | `Sends a message to the chosen channel and returns the posted message.` |
| Field label | the field's name only, Title Case, generic (`Page`, not `Facebook Page`) | `Channel` |
| Field help | sentence case, 25 words or fewer; text inputs start with "Enter", choices with "Select"; says what to enter, the format, an example in brackets, and what happens when left empty (name the API's default here) | `Enter the customer's email (jane@example.com).` |
| Placeholder | a string: the bare example value with nothing around it, or `Select <label>` for a dropdown, multiselect or boolean | `"25"`, `"Select channel"` |

- Keep a name the person gave exactly.
- Plain words, never raw event or endpoint names (`page.created`). Leave out the app's name unless it is ambiguous.
- A label is only the name, a placeholder only the value: no notes or lead-in words in either.
- A link in help only when it helps the user enter the exact value; open it before adding it.
- An action that help names ("You can get it from List Projects.") must exist in the plug.

## Field Basics

`inputFields` is an array of field objects in the order the form shows them (`[]` only for an action or trigger that
takes no input). Every type takes these properties:

| Property | Value | Notes |
| --- | --- | --- |
| `key` | string, required | Where the value is stored; flows and code read it, so it never changes once saved (Keys, below). |
| `type` | string, required | One of the type names below, exactly as written. |
| `label` | string | Every type; on `help`, only a dynamic help's optional title. Wording: "Naming Conventions". |
| `help` | string | Shown with the label; Markdown links and HTML work. Wording: "Naming Conventions". |
| `placeholder` | string | Always a string, even for a number (`"25"`). Wording: "Naming Conventions". |
| `required` | boolean | "Field Design" (Required as the docs say). |
| `visibilityCondition` | string | JavaScript that decides whether the field shows: "Visibility and Dependencies". |

Type names, lowercase, `input groups` with its space: `string`, `number`, `date`, `html`, `markdown`, `boolean`,
`dropdown`, `multiselect`, `dictionary`, `aifield`, `help`, `input groups`. The API only checks that `type` is a
string of 50 characters or fewer, so a misspelt type is saved and the form shows nothing for that field.

**Keys** you write: letters, digits and `_`, unique in the form, group children included (a `fieldsGenerator`'s
per-item groups may repeat their children's keys: nothing patches generated fields). The same key for the same thing
across the plug (a record id has the same key in its Get, List, Update and Delete). A child of an input group is keyed
without the group's prefix (`city`, not `address.city`): the platform adds it, and the code reads
`context?.inputData?.address?.city`. What these rules prevent:

- The API accepts any key without a dot, bracket or space (up to 100 characters). A key with other characters
  (`first-name`) cannot be read as `context?.inputData?.<key>`, so no generator can depend on it.
- The API does not refuse a duplicate key. A duplicate shows twice and both copies share one value, and PATCH finds
  fields by key at any depth, so it changes every field with that key, group children included.
- A group child sent as `address.city` is refused (dot); sent as `city`, the platform stores it as `address.city`.

Never author:

- `steps`, `blocks` or `dependsOn`: the server builds them from `inputFields` on every save.
- `children`: options go in `options`, a group's fields in `fields`. The form also reads `children`, but PATCH, the
  dry run and component linking look only inside `fields`.
- `source`, except on a dynamic `help` field: the server copies every generator into it.
- `defaultValue`, or the API's default as any value: name the default in `help`; the code applies it
  (`code-runtime.md` "Universal Rules").
- `isHidden` or `isDisable`: they hide or lock the field for every user.

Booleans left out (`required`, `list`, `canPaginate`, `enableSearchApi`, `whereClause`) mean `false`.

What the code receives (`context?.inputData?.<key>`; an empty or cleared optional field: `code-runtime.md` "Code
Rules", Inputs). Use each value as it arrives:

| Type | Value |
| --- | --- |
| `string`, `html`, `markdown` | a string |
| `number` | a number |
| `string` or `number` with `list` | an array of strings or numbers |
| `date` | a JavaScript `Date`, or with `dateFormat` the string in that format |
| `boolean` | `true` or `false` |
| `dropdown` | the chosen option's `value`, or the typed or mapped value |
| `multiselect` | an array of the chosen values |
| `dictionary` | one object, `{ "<key>": "<value>", … }` |
| `input groups` | one object: `context?.inputData?.<group>?.<child>` |
| `aifield` | the AI's output ("AI Field") |

## Which Sections to Fetch

Fetch every row that matches your form, and "Custom Mapping" whenever it has a `dropdown`, `multiselect` or `boolean`.

| Your form has… | Fetch |
| --- | --- |
| a text, number, date, HTML or Markdown field | "String, Number, Date, HTML and Markdown" |
| a true or false field | "Boolean", "Custom Mapping" |
| one choice from a list | "Dropdown", "Custom Mapping" |
| several choices, or a list action's response fields | "Multiselect", "Custom Mapping" |
| key-value pairs the user names | "Dictionary" |
| an SQL query or a structure the form cannot show | "AI Field" |
| a note with no input | "Help" |
| an object | "Input Groups" |
| an array of objects | "Input Groups" ("Arrays of Objects") |
| a field shown only when another has a value, or required only then | "Visibility and Dependencies" |
| choices, fields or content loaded from the API (dynamic dropdown, multiselect or input group) | "Dynamic Fields", "Reusable Components", "Dynamic Field Code" |
| a form that is already saved, to change | "Editing a Form" |

## Custom Mapping

Every `dropdown`, `multiselect` and `boolean` also lets the user type or map a value instead of choosing one. The
field then becomes a text input that shows the custom triplet in place of the label, help and placeholder. Give all
three on every one of these fields: without them the text input repeats the selector's copy, which asks the user to
select.

| Key | Replaces | Write |
| --- | --- | --- |
| `customInputLabel` | `label` | Short, never starting with "Enter". For an id, `<Entity> ID` (`Channel` → `Channel ID`); otherwise the label itself. |
| `customHelp` | `help` | Starts with "Enter" and says what to type: for an id, where to get it ("You can get it from List Channels."); for a few fixed values, the values (and what each does when it is not obvious); for a boolean, what `true` and `false` do; for a multiselect, that it is an array. |
| `customPlaceholder` | `placeholder` | A real-looking value: an id-shaped string, `"true"`, or for a multiselect a JSON array (`"[\"bug\",\"urgent\"]"`). |

What the code receives from a typed or mapped value:

- `dropdown`: the value as typed or mapped.
- `multiselect`: an array. Typed text is read as a JavaScript array literal; anything else becomes `[]`.
- `boolean`: `true` for `true` or `1`, `false` for `false` or `0`.

## Visibility and Dependencies

A field that applies only to some choices of another field has a `visibilityCondition`: a JavaScript expression, in a
string, over `context?.inputData`, with string literals in single quotes (`context?.inputData?.mode === 'email'`).
The form evaluates it in the browser whenever a value changes and shows the field when it is truthy. The code reads
the field under the same condition. What the form does:

- A hidden field is not required-checked, and its value is cleared when it hides. Hiding a group hides its fields.
- When the user maps the parent from an earlier step, the form cannot know its value and shows the field. Nothing
  evaluates `visibilityCondition` at run time, so the code checks the condition itself.

The value each parent type stores, and the condition that reads it:

| Parent | Condition |
| --- | --- |
| Any field, filled | `context?.inputData?.sheet_id` |
| String or dropdown, equals | `context?.inputData?.send_as === 'email'` (a dropdown stores the option's `value`, never `.value`) |
| One of several values | `['image', 'video'].includes(context?.inputData?.media_type)` |
| Number | `context?.inputData?.priority > 2` |
| Boolean | `context?.inputData?.notify` or `!context?.inputData?.notify` |
| Multiselect, contains | `context?.inputData?.additional_fields?.includes('notes')` |
| Multiselect, not empty | `context?.inputData?.labels?.length > 0` |
| Field inside a group | `context?.inputData?.filter?.operator === 'between'` |
| A dropdown option's `extraValue` | `context?.inputData?.table_extraValue?.has_files === true` |

Dependencies come from generator code and visibility from `visibilityCondition`; neither creates the other:

|  | Dependency (`dependsOn`) | `visibilityCondition` |
| --- | --- | --- |
| Comes from | `context.inputData` paths in a generator, on save ("Dependencies") | you write it |
| Effect | field disabled until the parent has a value; reloads when it changes | field shown or hidden; value cleared when hidden |
| Use for | a generator that needs a parent's value | a field that applies only to some choices |

A dynamic field that applies only to some choices has both. Example: the message fields follow `send_as`, and
`template_id` both depends on `channel_id` (its generator reads it) and shows only for templates.

```json
[
  {
    "key": "channel_id",
    "type": "dropdown",
    "label": "Channel",
    "help": "Select the channel to send to.",
    "placeholder": "Select channel",
    "required": true,
    "optionsGenerator": "try {\n  return await listChannels();\n} catch (error) {\n  await errorComponent(error);\n}",
    "customInputLabel": "Channel ID",
    "customHelp": "Enter the channel ID. You can get it from List Channels.",
    "customPlaceholder": "chn_4k2m9q"
  },
  {
    "key": "send_as",
    "type": "dropdown",
    "label": "Send As",
    "help": "Select what to send. Defaults to Text.",
    "placeholder": "Select send as",
    "options": [
      { "label": "Text", "value": "text", "sample": "text" },
      { "label": "Template", "value": "template", "sample": "template" }
    ],
    "customInputLabel": "Send As",
    "customHelp": "Enter text or template.",
    "customPlaceholder": "text"
  },
  {
    "key": "text",
    "type": "string",
    "label": "Text",
    "help": "Enter the message text (Your order has shipped).",
    "placeholder": "Your order has shipped",
    "required": true,
    "visibilityCondition": "context?.inputData?.send_as !== 'template'"
  },
  {
    "key": "template_id",
    "type": "dropdown",
    "label": "Template",
    "help": "Select the approved template.",
    "placeholder": "Select template",
    "required": true,
    "visibilityCondition": "context?.inputData?.send_as === 'template'",
    "optionsGenerator": "try {\n  return await listTemplates(context?.inputData?.channel_id);\n} catch (error) {\n  await errorComponent(error);\n}",
    "customInputLabel": "Template ID",
    "customHelp": "Enter the template ID. You can get it from List Templates.",
    "customPlaceholder": "tpl_83jd2"
  }
]
```

## String, Number, Date, HTML and Markdown

Which one: "Field Design" (Type from the docs). What the code receives: "Field Basics".

| Property | Types | Value |
| --- | --- | --- |
| `placeholder` | all | A concrete example as a string: `"jane@example.com"`, `"25"`, `"2026-03-01"`, `"<p>Hello</p>"`. |
| `list` | `number` (never `string`: "Field Design") | `true`: the user adds one value per entry and the code receives an array. |
| `limit` | with `list` | The most entries the user can add. |
| `dateFormat` | `date` | One of the formats below. |

`dateFormat` turns the parsed date into one of these strings before the code runs:

| `dateFormat` | The code receives |
| --- | --- |
| `YYYY-MM-DDTHH:mm:ssZ` | `2026-03-01T14:30:00+05:30` |
| `YYYY-MM-DD HH:mm:ss Z` | `2026-03-01 14:30:00 +05:30` |
| `MM-DD-YYYY HH:mm:ss Z` | `03-01-2026 14:30:00 +05:30` |
| `MM-DD-YYYY HH:mm:ss` | `03-01-2026 14:30:00` |
| `dd-mm-yyyy` | `01-03-2026` |

- The user types any date the runtime can parse (`2026-03-01`, `2026-03-01T14:30:00Z`); the help says which shape to
  type.
- A `number` the user cleared arrives as `0`, not empty: send an optional one as `x || undefined` unless `0` is a
  value the user means (`code-runtime.md` "Code Rules", Inputs).
- Set `dateFormat` only when the API takes exactly one of these shapes. The string is built in the run server's time
  zone, so for UTC, a Unix timestamp or any other shape leave it out and format the `Date` in code (`moment`).

```json
[
  {
    "key": "email",
    "type": "string",
    "label": "Email",
    "help": "Enter the contact's email (jane@example.com).",
    "placeholder": "jane@example.com",
    "required": true
  },
  {
    "key": "order_numbers",
    "type": "number",
    "label": "Order Numbers",
    "help": "Enter one order number per entry, up to 10 (10452). Leave empty for all orders.",
    "placeholder": "10452",
    "list": true,
    "limit": 10
  },
  {
    "key": "amount",
    "type": "number",
    "label": "Amount",
    "help": "Enter the amount in cents (2500).",
    "placeholder": "2500",
    "required": true
  },
  {
    "key": "due_date",
    "type": "date",
    "label": "Due Date",
    "help": "Enter the due date (2026-03-01).",
    "placeholder": "2026-03-01",
    "required": true,
    "dateFormat": "dd-mm-yyyy"
  },
  {
    "key": "body",
    "type": "html",
    "label": "Body",
    "help": "Enter the email body in HTML (<p>Hello</p>).",
    "placeholder": "<p>Hello</p>",
    "required": true
  },
  {
    "key": "notes",
    "type": "markdown",
    "label": "Notes",
    "help": "Enter notes in Markdown (**Call back** on Monday). Leave empty for none.",
    "placeholder": "Call back on Monday"
  }
]
```

### Dates

Every date the user enters (a value to write, a List or Search filter, a trigger's start) is three fields, required
only if the docs require the date:

| Field | Type | Shows when |
| --- | --- | --- |
| `<key>_date_type` | `dropdown`: Relative (`relative`), Exact Date (`exact`) | the date is shown or picked |
| `<key>_days` | `number` | `relative` |
| `<key>` (the API's key) | `string`: `YYYY-MM-DD` or ISO 8601 | `exact` |

- Relative: whole days from today, 00:00 UTC. Signed (`-5` past, `5` future) when the date can be either; else 0 or
  more, the label saying which ("days from today", "days ago").
- Exact: `YYYY-MM-DD` (00:00 UTC) or ISO 8601 (converted to UTC); anything else throws.
- No type or no value sends no date. Send the API's shape.
- After a write, read the saved record: an API may ignore a documented date or use another key.

```javascript
const { due_date_type, due_date_days, due_date } = context?.inputData || {};
let dueDate;
if (due_date_type === 'relative' && ![undefined, null, ''].includes(due_date_days)) {
  dueDate = moment.utc().startOf('day').add(Number(due_date_days), 'days'); // days ago: .subtract
} else if (due_date_type === 'exact' && due_date) {
  dueDate = /^\d{4}-\d{2}-\d{2}$/.test(due_date) ? moment.utc(due_date, 'YYYY-MM-DD', true) : moment.utc(due_date, moment.ISO_8601, true);
  if (!dueDate.isValid()) throw new Error('Due Date must be YYYY-MM-DD or ISO 8601 (2026-03-01T09:30:00Z).');
}
// send dueDate?.toISOString(), dueDate?.format('YYYY-MM-DD') or dueDate?.unix(), as the API takes
```

## Boolean

For a parameter that is true or false.

| Property | Value |
| --- | --- |
| `options` | Required on every boolean, static or from a `fieldsGenerator` (without it no choices show). Exactly two, true first: `{ "label": "Yes", "value": true }`, `{ "label": "No", "value": false }`. The labels may name the two outcomes (`Basic` / `Advanced`). |
| `customInputLabel`, `customHelp`, `customPlaceholder` | "Custom Mapping". |

- `value` is the JSON `true` or `false`, never the string `"true"`.
- An empty optional boolean arrives as `code-runtime.md` "Code Rules" (Inputs) says, so its default is stated in
  `help` and applied in code.

```json
[
  {
    "key": "notify_customer",
    "type": "boolean",
    "label": "Notify Customer",
    "help": "Select Yes to email the customer about this change. Defaults to No.",
    "placeholder": "Select notify customer",
    "options": [
      { "label": "Yes", "value": true },
      { "label": "No", "value": false }
    ],
    "customInputLabel": "Notify Customer",
    "customHelp": "Enter true to email the customer, or false to skip the email.",
    "customPlaceholder": "true"
  },
  {
    "key": "basic_search",
    "type": "boolean",
    "label": "Search Type",
    "help": "Select Basic to match one column exactly, or Advanced to combine conditions. Defaults to Basic.",
    "placeholder": "Select search type",
    "required": true,
    "options": [
      { "label": "Basic", "value": true },
      { "label": "Advanced", "value": false }
    ],
    "customInputLabel": "Search Type",
    "customHelp": "Enter true for a basic search, or false for an advanced one.",
    "customPlaceholder": "true"
  }
]
```

## Dropdown

One value: from a fixed set (static `options`), or an id the API can list (dynamic `optionsGenerator`). For several
values use a multiselect: a dropdown keeps only one.

| Property | Variant | Value |
| --- | --- | --- |
| `options` | static | `[{ label, value, sample, extraValue? }]` |
| `optionsGenerator` | dynamic | Code: "Dynamic Fields". |
| `canPaginate` | dynamic | `true` when the list API pages: "Paging and Search". |
| `enableSearchApi` | dynamic | `true` when the list API takes a search term: "Paging and Search". |
| `customInputLabel`, `customHelp`, `customPlaceholder` | both | "Custom Mapping". |

- `value` is the string or number the API takes. In an option, `sample` is the value as a string (`"value": 2` →
  `"sample": "2"`).
- `extraValue`: any JSON on an option, hidden from the user. When the user picks the option, the form also saves its
  `extraValue` as `<key>_extraValue` (`context?.inputData?.table_extraValue`; inside a group
  `context?.inputData?.<group>?.<key>_extraValue`). Use it for what a later field or the code needs to know about the
  choice without another request.

Static:

```json
[
  {
    "key": "priority",
    "type": "dropdown",
    "label": "Priority",
    "help": "Select the ticket's priority. Defaults to Normal.",
    "placeholder": "Select priority",
    "options": [
      { "label": "Low", "value": 1, "sample": "1" },
      { "label": "Normal", "value": 2, "sample": "2" },
      { "label": "High", "value": 3, "sample": "3" },
      { "label": "Urgent", "value": 4, "sample": "4" }
    ],
    "customInputLabel": "Priority",
    "customHelp": "Enter 1 (Low), 2 (Normal), 3 (High) or 4 (Urgent).",
    "customPlaceholder": "2"
  }
]
```

Dynamic, a parent and a child that pages and searches (the components: "Dynamic Field Code"):

```json
[
  {
    "key": "workspace_id",
    "type": "dropdown",
    "label": "Workspace",
    "help": "Select the workspace.",
    "placeholder": "Select workspace",
    "required": true,
    "optionsGenerator": "try {\n  return await listWorkspaces();\n} catch (error) {\n  await errorComponent(error);\n}",
    "customInputLabel": "Workspace ID",
    "customHelp": "Enter the workspace ID. You can get it from List Workspaces.",
    "customPlaceholder": "ws_8f2k1"
  },
  {
    "key": "project_id",
    "type": "dropdown",
    "label": "Project",
    "help": "Select the project.",
    "placeholder": "Select project",
    "required": true,
    "canPaginate": true,
    "enableSearchApi": true,
    "optionsGenerator": "try {\n  return await listProjects(context?.inputData?.workspace_id, context?.paginateData?.project_id, __searchText);\n} catch (error) {\n  await errorComponent(error);\n}",
    "customInputLabel": "Project ID",
    "customHelp": "Enter the project ID. You can get it from List Projects.",
    "customPlaceholder": "prj_71c9d"
  }
]
```

Flags and returns:

| The list API has | `canPaginate` | `enableSearchApi` | Return |
| --- | --- | --- | --- |
| neither | left out | left out | every option: `[{ label, value, sample }]` |
| search only | left out | `true` | the matches for `__searchText` (all options when it is `''`) |
| paging only | `true` | left out | one page: `{ data, offset }` |
| both | `true` | `true` | one page; while searching, `offset` is the cursor you were given |

With no records, return `{ data: [], offset: null, message: 'No <records> found.' }`: the user sees why the list is
empty.

## Multiselect

Several values: from a fixed set (static `options`), or ids the API can list (dynamic `optionsGenerator`).

| Property | Variant | Value |
| --- | --- | --- |
| `options` | static | `[{ label, value, sample }]` |
| `optionsGenerator` | dynamic | Code that returns every option in one array. |
| `customInputLabel`, `customHelp`, `customPlaceholder` | both | "Custom Mapping"; `customPlaceholder` is a JSON array. |

- The code receives an array of the chosen values. Join it when the API takes a comma-separated string.
- A multiselect neither pages nor searches: with `canPaginate` its options never show. A component for a paged list
  API reads every page and returns all options, respecting rate limits (`code-runtime.md` "Code Rules", Loops).
  <!-- OPEN: the team's "do not use loops; one request per run" is written for perform code and the poll; a
  multiselect cannot page, so its component must read every page. Confirm components are exempt. -->
- No `extraValue`: only a dropdown saves it.
- In the dry run a multiselect's first option becomes a single value for the fields after it: put an array for it in
  the dry run's `inputs` (`dh-agent-api.md` "Dry run").

Static, the "Additional Fields" pattern of "UX Field Ordering", with a field it reveals (each further field repeats
`notes` with its own key):

```json
[
  {
    "key": "additional_fields",
    "type": "multiselect",
    "label": "Additional Fields",
    "help": "Select the optional fields to fill. Leave empty to fill none.",
    "placeholder": "Select additional fields",
    "options": [
      { "label": "Notes", "value": "notes", "sample": "notes" },
      { "label": "Website", "value": "website", "sample": "website" }
    ],
    "customInputLabel": "Additional Fields",
    "customHelp": "Enter an array of notes and website.",
    "customPlaceholder": "[\"notes\",\"website\"]"
  },
  {
    "key": "notes",
    "type": "string",
    "label": "Notes",
    "help": "Enter notes about the contact (Met at the 2026 expo). Leave empty for none.",
    "placeholder": "Met at the 2026 expo",
    "visibilityCondition": "context?.inputData?.additional_fields?.includes('notes')"
  }
]
```

Response fields, the one field not in the docs: in a List, and in a Search without its own fields parameter, a static
multiselect `response_fields` whose option values are the field names of a real response. Nothing selected returns
every field; a selection returns only those (code: `actions.md` "List").

```json
[
  {
    "key": "response_fields",
    "type": "multiselect",
    "label": "Response Fields",
    "help": "Select the fields to return for each task. Leave empty to return all fields.",
    "placeholder": "Select response fields",
    "options": [
      { "label": "ID", "value": "id", "sample": "id" },
      { "label": "Title", "value": "title", "sample": "title" },
      { "label": "Status", "value": "status", "sample": "status" }
    ],
    "customInputLabel": "Response Fields",
    "customHelp": "Enter an array of field names (id, title, status).",
    "customPlaceholder": "[\"id\",\"title\"]"
  }
]
```

Dynamic:

```json
[
  {
    "key": "label_ids",
    "type": "multiselect",
    "label": "Labels",
    "help": "Select the labels to add. Leave empty for none.",
    "placeholder": "Select labels",
    "optionsGenerator": "try {\n  return await listLabels();\n} catch (error) {\n  await errorComponent(error);\n}",
    "customInputLabel": "Label IDs",
    "customHelp": "Enter an array of label IDs. You can get them from List Labels.",
    "customPlaceholder": "[\"lbl_12\",\"lbl_40\"]"
  }
]
```

The `listLabels` component:

```javascript
try {
  const labels = [];
  let cursor;
  do {
    const response = await axios.get('https://api.example.com/v1/labels', { params: { limit: 100, cursor } });
    labels.push(...(response?.data?.labels ?? []));
    cursor = response?.data?.next_cursor;
  } while (cursor);
  return labels.map((label) => ({ label: label?.name, value: label?.id, sample: String(label?.id) }));
} catch (error) {
  throw error;
}
```

## Dictionary

Key-value pairs the user names, such as custom headers or metadata.

| Property | Value |
| --- | --- |
| `template` | `{ "key": { "type": "string", "placeholder": "<example key>" }, "value": { "type": "string", "placeholder": "<example value>" } }`. Required: without it the server cannot build the form, and the whole form is lost. |

- The user adds rows of key and value; the code receives one object (a value left empty is `''`).
- Both template parts are `type: "string"`; only the placeholders change.

```json
[
  {
    "key": "metadata",
    "type": "dictionary",
    "label": "Metadata",
    "help": "Enter key-value pairs to store on the order (source: web). Leave empty for none.",
    "template": {
      "key": { "type": "string", "placeholder": "source" },
      "value": { "type": "string", "placeholder": "web" }
    }
  }
]
```

## AI Field

In actions only (triggers have none: their filters are fields or fixed in code), for a structured value the API takes
that the form cannot show as fields, such as a filter expression or a list of content blocks. An API parameter that
takes an SQL query always gets an AI field, written directly in the input JSON. The user writes a request in words; the
AI turns it into that value while the user builds the flow.

| Property | Value |
| --- | --- |
| `prompt` | The AI's instructions: the task, and the exact output format (raw JSON or raw SQL only, the API's own keys and syntax). |
| `suggestionGenerator` | Code whose result is sent to the AI with the request (a schema, column names): a non-empty array, or `""` for none. |
| `placeholder` | An example request (`"Status is Done and Owner is me"`). |

- Generating runs `suggestionGenerator`, sends its result, the `prompt` and the request to the AI, and saves the AI's
  output as the value. The code receives that output: parse it when it arrives as JSON text.
- The dry run runs `suggestionGenerator` and needs a non-empty array, or `""`.

```json
[
  {
    "key": "database_id",
    "type": "dropdown",
    "label": "Database",
    "help": "Select the database to query.",
    "placeholder": "Select database",
    "required": true,
    "optionsGenerator": "try {\n  return await listDatabases();\n} catch (error) {\n  await errorComponent(error);\n}",
    "customInputLabel": "Database ID",
    "customHelp": "Enter the database ID. You can get it from List Databases.",
    "customPlaceholder": "db_5h2k8"
  },
  {
    "key": "filter",
    "type": "aifield",
    "label": "Filter",
    "help": "Enter the records to return in words (Status is Done and Owner is me). Leave empty for all records.",
    "placeholder": "Status is Done and Owner is me",
    "prompt": "Write the API's filter object for the user's request, using only the given properties and their types. Output the raw JSON object only, with no Markdown and no explanation.",
    "suggestionGenerator": "try {\n  const response = await axios.get(`https://api.example.com/v1/databases/${encodeURIComponent(context?.inputData?.database_id)}/properties`);\n  return (response?.data?.properties ?? []).map((property) => ({ name: property?.name, type: property?.type }));\n} catch (error) {\n  await errorComponent(error);\n}"
  }
]
```

## Help

A block of text in the form, with no input. Only where "UX Field Ordering" (Standalone help fields) allows it; a
manual trigger's setup guide is `triggers.md` "Manual Trigger".

| Property | Variant | Value |
| --- | --- | --- |
| `help` | static | The content: Markdown or HTML (`<b>`, `<ul>`, `<li>`, `<br>`). |
| `source` | dynamic | Code that returns `{ message: "<Markdown or HTML>" }`, shown as a notice. |
| `label` | dynamic | Optional title. |
| `visibilityCondition` | both | Shows the block only for some choices. |

- No `label` on static help, and never `required` or `placeholder`.
- A dynamic help field always fails the dry run (`empty_result`), so a plug meant to be published uses static help.

Static, below a Delete action's record id:

```json
[
  {
    "key": "delete_warning",
    "type": "help",
    "help": "<b>This permanently deletes the record.</b> It cannot be restored."
  }
]
```

Dynamic (never in a plug that is dry-run and published):

```json
[
  {
    "key": "page_access",
    "type": "help",
    "label": "Page Access",
    "source": "try {\n  const response = await axios.get('https://api.example.com/v1/me/permissions');\n  const canPost = response?.data?.permissions?.includes('post');\n  return { message: canPost ? 'Your account can post to this page.' : 'Ask a page admin to give you the post permission.' };\n} catch (error) {\n  await errorComponent(error);\n}"
  }
]
```

## Input Groups

Fields shown together under one title: an object parameter's properties, or one category of fields (Contact Details,
Billing), with fixed `fields`; or fields built from the account's data by a `fieldsGenerator` (a table's columns).

| Property | Variant | Value |
| --- | --- | --- |
| `fields` | static | The child fields, each a complete field of any type, nested groups included. |
| `fieldsGenerator` | dynamic | Code that returns an array of complete fields. |
| `label` | both | The group's title. |
| `help` | both | Optional; starts with "Enter". |
| `required` | both | `true` when the object parameter is required. |
| `whereClause` | static | `true` shows the children inline as one sentence. |
| `visibilityCondition` | both | Hides the whole group. |

- The code receives one object: `context?.inputData?.<group>?.<child>`. In the dry run's `inputs`, a child's value is
  `{ "<group>": { "<child>": <value> } }`.
- Children are keyed without the group's prefix, under `fields`, never `children` ("Field Basics").
- `whereClause`: the children read as one sentence, so only `dropdown` and `multiselect` children (the Developer Hub
  offers only those there). The group's `label` and `help` are optional; the first child's label starts with a
  capital and the rest continue the sentence in lowercase (`When commented on` … `media`).
- A `fieldsGenerator` returns fields in the JSON of this file (`options`, `optionsGenerator` and nested `fields`
  work). A generated key may hold spaces or dots, such as a column's name: the form stores it under the group, and the
  code reads it as `context?.inputData?.<group>?.[name]`. Nothing can depend on a generated field.
- When the parent's data has nothing to build, return `{ message }`: the form shows it, though the dry run fails it
  (`empty_result`).

Static, with an object parameter and a sentence group:

```json
[
  {
    "key": "address",
    "type": "input groups",
    "label": "Address",
    "help": "Enter the shipping address.",
    "required": true,
    "fields": [
      { "key": "street", "type": "string", "label": "Street", "help": "Enter the street and number (12 Main St).", "placeholder": "12 Main St", "required": true },
      { "key": "city", "type": "string", "label": "City", "help": "Enter the city (Austin).", "placeholder": "Austin", "required": true },
      { "key": "country", "type": "string", "label": "Country", "help": "Enter the two-letter country code (US).", "placeholder": "US", "required": true }
    ]
  },
  {
    "key": "settings",
    "type": "input groups",
    "label": "Comment Settings",
    "whereClause": true,
    "fields": [
      {
        "key": "scope",
        "type": "dropdown",
        "label": "When commented on",
        "help": "Select which posts to watch.",
        "placeholder": "Select when commented on",
        "required": true,
        "options": [
          { "label": "any media", "value": "any", "sample": "any" },
          { "label": "a specific media", "value": "specific", "sample": "specific" }
        ],
        "customInputLabel": "When commented on",
        "customHelp": "Enter any or specific.",
        "customPlaceholder": "any"
      },
      {
        "key": "media_id",
        "type": "dropdown",
        "label": "media",
        "help": "Select the media to watch.",
        "placeholder": "Select media",
        "required": true,
        "canPaginate": true,
        "visibilityCondition": "context?.inputData?.settings?.scope === 'specific'",
        "optionsGenerator": "try {\n  return await listMedia(context?.paginateData?.['settings.media_id']);\n} catch (error) {\n  await errorComponent(error);\n}",
        "customInputLabel": "Media ID",
        "customHelp": "Enter the media ID. You can get it from List Media.",
        "customPlaceholder": "med_9x3k2"
      }
    ]
  }
]
```

Dynamic, one field per column of the chosen table (the `listColumns` component returns
`[{ key, type: 'string', label, help, placeholder }]` for each column; a component of this kind: "Dynamic input
group"):

```json
[
  {
    "key": "table_id",
    "type": "dropdown",
    "label": "Table",
    "help": "Select the table to add the row to.",
    "placeholder": "Select table",
    "required": true,
    "optionsGenerator": "try {\n  return await listTables();\n} catch (error) {\n  await errorComponent(error);\n}",
    "customInputLabel": "Table ID",
    "customHelp": "Enter the table ID. You can get it from List Tables.",
    "customPlaceholder": "tbl_2m8x4"
  },
  {
    "key": "row",
    "type": "input groups",
    "label": "Row",
    "help": "Enter the value of each column.",
    "required": true,
    "fieldsGenerator": "try {\n  return await listColumns(context?.inputData?.table_id);\n} catch (error) {\n  await errorComponent(error);\n}"
  }
]
```

### Arrays of Objects

No field type repeats a group of fields for each item of an array. Pick by the parameter:

- **An array of single values** (emails, ids): a multiselect when the values come from a list; otherwise a `number`
  with `list: true`, or a `string` as "Field Design" says for several free values.
- **An array of name and value pairs**: a `dictionary`; the code turns the object into the array the API takes.
- **An array of objects** (line items, highlights): one `string` field that takes a JSON array, never a group per
  item. Its count changes per run, so only a whole array can be mapped from an earlier step. `help` names each key,
  which are required and their defaults, with a one-item example. A `string` field always reaches the code as a
  string (a value that is not text arrives as `''`), so the code parses it: a required one is checked first, an
  optional one is parsed only when filled, and anything but the expected shape throws a clear error.

```json
{
  "key": "items",
  "type": "string",
  "label": "Line Items",
  "help": "Enter the line items as a JSON array; name and quantity are required. Example: [{\"name\":\"Widget\",\"quantity\":1}]",
  "placeholder": "[{\"name\":\"Widget\",\"quantity\":1}]",
  "required": true
}
```

```javascript
const { items, discounts } = context?.inputData || {};
if (!items) throw new Error('Line Items is required.');
const lineItems = JSON.parse(items);
if (!Array.isArray(lineItems)) throw new Error('Line Items must be a JSON array.');
const discountList = discounts ? JSON.parse(discounts) : undefined;
if (discountList !== undefined && !Array.isArray(discountList)) throw new Error('Discounts must be a JSON array.');
```

Never `required ? JSON.parse(x) : undefined` on a required field: the empty value has to fail at the check, not reach
the API. The same applies to a `string` field that takes one JSON object.

## Dynamic Fields

A field is dynamic when code builds its choices, its fields or its content:

| Type | Property | Returns |
| --- | --- | --- |
| `dropdown` | `optionsGenerator` | options, one page at a time when it pages |
| `multiselect` | `optionsGenerator` | every option in one array |
| `input groups` | `fieldsGenerator` | the group's fields |
| `aifield` | `suggestionGenerator` | context for the AI, or `""` for none |
| `help` | `source` | `{ message }` |

How the code runs:

- The property holds the body of an async function: `return` the result. The server copies it into the block's
  `source`. It runs in the same wrapper as a block (`code-runtime.md` "Runtime Reference") and follows
  `code-runtime.md` "Code Rules".
- In scope: `context.inputData` (the values filled so far; a group's children under the group's key),
  `context.authData` (only to build a host or path: `code-runtime.md` "Universal Rules"), `context.paginateData` and
  `__searchText` (dropdowns only, below), the globals of `code-runtime.md` "Code Rules", and every component linked to
  the version.
- Shape: one `try` that calls a component and one `catch` that calls `errorComponent` ("Reusable Components"). An
  `aifield`'s `suggestionGenerator` and a help `source` call `axios` themselves, in the same `try`/`catch`, since
  components are only for options and fields.
- When it runs: in the flow builder once every field it depends on has a value, and again when one of those changes
  (an `aifield`'s only when the user generates). In the dry run: every generator, in form order; each must return a
  non-empty result (`dh-agent-api.md` "Dry run").

### Return Shapes

An option is `{ label, value, sample }`: `label` is shown, `value` (a string or number) is stored, `sample` (the value
as a string) is shown beside the label ("Field Design", Options carry samples). A dropdown option may add `extraValue`
("Dropdown").

| `optionsGenerator` returns | The form shows | Dry run |
| --- | --- | --- |
| `[{ label, value, sample }, …]` | the options | passes when not empty |
| `{ data: [ … ], offset }` | the options; `offset` is the next page's cursor, `null` at the end | passes when `data` is not empty |
| `{ data: [], offset: null, message }` | no options; the message under the field | fails (`empty_result`) |
| `{ data: [ … ] }` with no `offset` key | nothing: the form needs the `offset` key | passes, yet the user sees no options |
| `{ message }`, `{ options: [ … ] }`, a string, `null` | no options | fails |

So return an array, or an object that always carries `offset` (`null` when there is no next page). A
`fieldsGenerator` returns an array of complete fields ("Input Groups"); a help `source` returns `{ message }`
("Help"); a `suggestionGenerator` returns a non-empty array or is `""` ("AI Field").

### Paging and Search

Only a dynamic `dropdown` pages and searches. Set each flag only when the docs show the API supports it.

- `canPaginate: true`: the first call has no cursor (`context?.paginateData?.<key>` is `undefined`). Return
  `{ data, offset }`. "Load more" calls again with `context.paginateData[<key>]` set to the `offset` you returned,
  until it is `null`. Inside a group the cursor is under the full path:
  `context?.paginateData?.['<group>.<child>']`.
- `enableSearchApi: true`: what the user types arrives as `__searchText` (`''` when nothing is typed). Read
  `__searchText` only on a field with this flag: without it the flow builder runs the code with no such variable and
  the field fails, though the dry run (which always defines it) passes.
- Both: while `__searchText` has a value, do not send the stored cursor, and return `offset` equal to the cursor you
  were given. The form keeps that cursor, so clearing the search resumes paging where it was.

### Dependencies

A generator (`optionsGenerator`, `fieldsGenerator`, `suggestionGenerator`) reads other fields only as
`context?.inputData?.<key>` (inside a group: `context?.inputData?.<group>?.<child>`), never with brackets. On every
save, each `context.inputData.<path>` written in a generator (with or without `?.`) becomes a dependency
(`dependsOn`). The field stays disabled until every dependency has a value, and reloads when one changes. So name only
real keys, and read an optional parent only when the field can wait for it. The cases that break a field:

- A path that names no field locks the field for good: a typo, another case (`spreadsheet_Id` for
  `spreadsheet_id`), or a property chain (`context?.inputData?.tags?.length` depends on a field `tags.length`). Read
  the field into a variable first: `const tags = context?.inputData?.tags; tags?.length`.
- The path counts wherever it appears: in a comment or a string too.
- An optional parent left empty keeps the field disabled.
- Bracket access (`context?.inputData?.['project_id']`) makes no dependency: the field loads before its parent is
  chosen and does not reload when the parent changes.
- A reusable component's own code never makes a dependency: pass parent values to it as arguments in the generator.
- Paths in a `visibilityCondition` never make a dependency.

## Reusable Components

- **Only for dynamic fields**: an `optionsGenerator` (dynamic dropdown or multiselect) or a `fieldsGenerator`
  (dynamic input group). Never for an API call, perform code or a utility: blocks call `axios` directly.
- **Shape**: a name (camelCase, unique in the plug), params, and the code: a `try { … } catch (error) { throw error; }`
  body that takes every input as a param (never reads `context`, `__searchText` or `paginateData` itself) and returns
  the options or fields. A missing parent throws `{ message: 'Select a <parent> first.' }`. The field's generator is
  the caller ("Dynamic Field Code").
- No component calls another. A child dropdown's component takes the parent's id as a param and fetches itself.
- Components are not versioned: one that versions link never changes (the agent API refuses it,
  `component_in_use`); save the new behaviour under a new name. Reuse an existing component when it does exactly what
  is needed.
- **`errorComponent`**: every plug has one, which each action save creates and links; adapt it only as
  `code-runtime.md` "errorComponent" says.
- Link every component the version calls with the action save's `components` (`usedIn`: the block names and field
  keys that call it). <!-- OPEN: the team says a link's `metadata.componentdependson` is `{ perform: true }` for a
  block and `{ <field_key>: true }` for a field; `dh-agent-api.md` "Save action or trigger" documents `usedIn:
  [<block name or field key>]`. Not in the team doc; confirm which shape the server stores and reads. -->

## Dynamic Field Code

The examples put the pieces together: the field's generator passes the inputs, the component fetches.

### Dropdown with a parent

The field `project_id` reads its parent `workspace_id`. Its `optionsGenerator`:

```javascript
try {
  return await listProjects(context?.inputData?.workspace_id);
} catch (error) {
  await errorComponent(error);
}
```

The component `listProjects`, param `workspaceId`:

```javascript
try {
  if (!workspaceId) throw { message: 'Select a workspace first.' };

  const response = await axios.get(`https://api.example.com/v1/workspaces/${encodeURIComponent(workspaceId)}/projects`);
  return (response?.data?.projects ?? []).map((project) => ({ label: project?.name, value: project?.id, sample: String(project?.id) }));
} catch (error) {
  throw error;
}
```

With paging and search too (the `project_id` of "Dropdown"), the component takes `(workspaceId, cursor, search)`,
keeps the same parent check, and pages and searches as below. When the list endpoint itself takes the search term
(`params.query = search`), send it instead of the cursor.

### Paged and searchable dropdown

The field `contact_id` has `canPaginate: true` and `enableSearchApi: true`. Its `optionsGenerator`:

```javascript
try {
  return await listContacts(__searchText, context?.paginateData?.contact_id);
} catch (error) {
  await errorComponent(error);
}
```

The component `listContacts`, params `search` and `cursor`. While the user searches it returns the cursor it received,
so leaving the search resumes paging where it stopped:

```javascript
try {
  if (search) {
    const response = await axios.get('https://api.example.com/v1/contacts/search', { params: { query: search, limit: 50 } });
    const data = (response?.data?.contacts ?? []).map((contact) => ({ label: contact?.name || contact?.email, value: contact?.id, sample: String(contact?.id) }));
    return { data, offset: cursor ?? null, ...(data.length ? {} : { message: 'No contacts match.' }) };
  }

  const response = await axios.get('https://api.example.com/v1/contacts', { params: { limit: 100, ...(cursor ? { cursor } : {}) } });
  const data = (response?.data?.contacts ?? []).map((contact) => ({ label: contact?.name || contact?.email, value: contact?.id, sample: String(contact?.id) }));
  if (!data.length) return { data: [], offset: null, message: cursor ? 'All contacts are loaded.' : 'No contacts found.' };

  return { data, offset: response?.data?.next_cursor ?? null };
} catch (error) {
  throw error;
}
```

### Dynamic input group

The field `custom_fields` (`type: "input groups"`) reads `list_id`. Its `fieldsGenerator`:

```javascript
try {
  return await listCustomFields(context?.inputData?.list_id);
} catch (error) {
  await errorComponent(error);
}
```

The component `listCustomFields`, param `listId`, maps the app's field types to field types ("Field Design"):

```javascript
try {
  if (!listId) throw { message: 'Select a list first.' };

  const response = await axios.get(`https://api.example.com/v1/lists/${encodeURIComponent(listId)}/fields`);
  const types = { number: 'number', checkbox: 'boolean', date: 'date' };
  return (response?.data?.fields ?? []).map((field) => {
    const type = types[field?.type] || 'string';
    return {
      key: field?.id,
      label: field?.name,
      type,
      help: `Enter the ${field?.name}.`,
      placeholder: type === 'boolean' ? `Select ${field?.name}` : field?.example || '',
      required: Boolean(field?.required),
      ...(type === 'boolean' ? {
        options: [{ label: 'Yes', value: true }, { label: 'No', value: false }],
        customInputLabel: field?.name,
        customHelp: `Enter true or false for ${field?.name}.`,
        customPlaceholder: 'true'
      } : {})
    };
  });
} catch (error) {
  throw error;
}
```

## Editing a Form

A save replaces what it sends (`dh-agent-api.md` "Save action or trigger" and "Patch action or trigger"). Forms are
lost in three ways: a full save sent with a partial or empty `inputFields`, a key renamed or left out, and a saved
field moved into or out of a group (its path changes).

- **Full save** (PUT): the `inputFields` you send become the whole form. To change a saved form this way, start from
  its current form: read the action's versions (`dh-agent-api.md` "Other calls", Versions of an action, with
  `fields=rowid,versionid,status,inputjson`), take the newest one's `inputjson.inputFields`, change it, and send the
  whole array. A field left out is deleted, and flows lose its value.
- **`inputFields: []`** saves an empty form: only for an action or trigger that takes no input at all.
- **Small changes** (PATCH): `fields` sets properties on existing fields, `addFields` adds new ones. A field's `key`
  is its own key at any depth (`city`, never `address.city`). `set` replaces each property it names (a new `options`
  replaces the whole list; `null` removes the property). `addFields` puts the field after `after`, inside the group
  `group` when given, at the end when `after` is left out; a new first field needs a full save. `{ key, remove: true }`
  deletes a field: never one that flows use.
- **Check the answer**: `facts.fields` is the number of fields saved, group children included. It must equal the
  number you sent, and the fields must cover the parameter list ("Field Design"). `0`, or fewer than the version had,
  means fields were dropped: send the full form again, rebuilt from the last version that had them.

A PATCH that makes a field required, rewords another and adds one field at the top level and one inside the
`address` group:

```json
{
  "fields": [
    { "key": "status", "set": { "required": true } },
    { "key": "notes", "set": { "help": "Enter internal notes (Call back Monday); customers never see them." } }
  ],
  "addFields": [
    {
      "after": "status",
      "field": {
        "key": "due_date",
        "type": "string",
        "label": "Due Date",
        "help": "Enter the due date as YYYY-MM-DD (2026-03-01). Leave empty for no due date.",
        "placeholder": "2026-03-01"
      }
    },
    {
      "group": "address",
      "after": "city",
      "field": {
        "key": "postal_code",
        "type": "string",
        "label": "Postal Code",
        "help": "Enter the postal code (94107). Leave empty for none.",
        "placeholder": "94107"
      }
    }
  ]
}
```

END OF PAGE
