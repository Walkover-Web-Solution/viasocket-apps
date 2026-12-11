# Rendering a form for any action

Back to the skill: ../../SKILL.md

Contents: 1. The schema; 2. The rules; 3. Options for a picker; 4. The engine; 5. Binding it to the screen; 6. React adapter; Finished when; When it goes wrong

The functions named here (`listEvents`, `listActions`, `listOptions`) are in the module of apps-api.md

One schema shape describes every action and trigger, so one renderer, following the rules the viaSocket
builder uses, serves all of them.

## 1. The schema

`listEvents(slug)` returns each event with its `input_schema` (`listActions(userId, slug)` its key and versions).
The schema is the published version’s, named by the event’s `versionid`: send that as `version` with its option
calls and its run or subscription. An event’s page, `https://viasocket.com/docs/<app_slug>/<event>.md`, shows the same
schema as a typed `inputData`. `input_schema` is `{ steps, blocks }`:

- `steps.root`: ordered top-level keys; `steps[<group key>]`: that group’s ordered children. Every key is the
  **full dotted path**, which is where its value goes in `inputData`.
- `blocks[<key>]`: one field.

| property | meaning |
| --- | --- |
| `type` | `string`, `number`, `date`, `boolean`, `dropdown`, `multiselect`, `input groups`, `dictionary`, `aifield`, `html`, `markdown`, `help` |
| `label`, `help`, `placeholder` | what to show |
| `required` | must have a value when visible |
| `defaultValue` | initial value; a choice field’s may be a whole `{ label, value }` (use its `value`), a `number`’s a numeric string (send a number) |
| `options` | static choices `[{ label, value }]`; no call needed (a few choice blocks carry them under `children` instead: the same thing) |
| `dependsOn` | full keys this field needs first: hidden until they have values, cleared when they change |
| `visibilityCondition` | a JavaScript expression over `context.inputData`, written by the app’s author; hidden while false. Read it with `evalCondition` (rule 3), never run it |
| `dateFormat` | the value’s format in dayjs tokens (`YYYY-MM-DD HH:mm`); rare, and a `date` without it takes `YYYY-MM-DD` |
| `enableSearchApi` | the server searches the list (rule 7) |
| `willDynamicFetchOptions` | choices come from `listOptions` (§3) |
| `list` | the value is an array of this type |
| `isHidden` | never render |
| `template` | `dictionary` only: shape of each key/value pair |
| `canPaginate` | the list comes in pages, more while `hasMore` (rule 7) |

Slack "Send Message", trimmed to the blocks that show every rule:

```json
{
  "steps": {"root":["destination","schedule_type","post_at"],"destination":["destination.messageto","destination.channel_id","destination.thread_channel_id","destination.thread_ts"]},
  "blocks": {
    "destination": {"type":"input groups","label":"Destination"},
    "destination.messageto": {"type":"dropdown","label":"Send Message To","required":true,"options":[{"label":"channel","value":"channel"},{"label":"user","value":"user"},{"label":"thread as reply","value":"thread"}],"defaultValue":{"label":"channel","value":"channel"}},
    "destination.channel_id": {"type":"multiselect","label":"Channels","required":true,"visibilityCondition":"context?.inputData?.destination?.messageto === \"channel\""},
    "destination.thread_channel_id": {"type":"dropdown","label":"Channel","required":true,"visibilityCondition":"context?.inputData?.destination?.messageto === \"thread\""},
    "destination.thread_ts": {"type":"dropdown","label":"Thread","required":true,"dependsOn":["destination.thread_channel_id"],"visibilityCondition":"context?.inputData?.destination?.thread_channel_id"},
    "schedule_type": {"type":"dropdown","label":"Schedule With","options":[{"label":"Specific Date & Time","value":"datetime"},{"label":"Delay","value":"delay"}]},
    "post_at": {"type":"string","label":"At","required":true,"visibilityCondition":"context?.inputData?.schedule_type === 'datetime'"}
  }
}
```

## 2. The rules

1. **Order and nesting come from `steps`.** Render `steps.root` in order. An `input groups` block is a card of
   `steps[<its key>]`; its value is an object: `destination.channel_id` → `{ destination: { channel_id } }`.
2. **Visible** = not `isHidden`, every `dependsOn` key has a value, and `visibilityCondition` is absent or true.
   Of the visible fields, show `help`, required and conditional ones (and every child of such a group), ones with a
   non-default value, and ones the user revealed; the rest go behind "More options".
3. **Never run a `visibilityCondition`** (`new Function`, `eval`): it is the app author’s JavaScript, and would run
   with your page’s or server’s rights. The engine’s `evalCondition` reads it as an expression over `context` only,
   on every change; one it cannot read, or that throws, is false.
4. **Only visible keys are sent.** A hidden branch’s value (Slack’s `delay_value` while `schedule_type` is
   `datetime`) can make the app reject the call.
5. **A picker** is a `dropdown` or `multiselect` without `options`, or any block with `enableSearchApi` /
   `willDynamicFetchOptions`. Fill it through `fetchOptions` (§3) when it opens, not on mount. A `boolean` without
   options is Yes / No → `true` / `false`. (Option code runs on viaSocket, never in the product; the catalog strips it.)
6. **A change clears its dependents**, transitively, values and cached options: a new spreadsheet clears the
   sheet, which clears the column.
7. **Search and pages.** With `enableSearchApi`, send typed text (debounced ~300 ms) as `search`; a new text starts
   a new list. Without it, filter the list client-side. With `canPaginate`, send the answered `paginate` back (same
   search and `existingFields`) when the user reaches the end, and append; never fetch every page up front.
8. **Keyed groups** (Google Sheets "Column Values", Airtable "Record Fields"): an `input groups` block with no
   children in `steps`, since its fields come from the connection. `fetchOptions({ fieldKey: <group key>,
   existingFields })` answers **field definitions, not choices** (`[{ key, label, type, required, … }]`): render each
   as a child at `<group key>.<key>`, and key the value by each `key` **verbatim** (`{ "name@longtext": "Royston" }`).
   Refetch when a `dependsOn` value changes. The engine’s `children(key)` does this.
9. **Types → widgets and values:**

| type | widget | value in inputData |
| --- | --- | --- |
| `string` | text input | string (in the block’s `dateFormat` when it has one) |
| `number` | number input | number, not a numeric string |
| `date` | date input; a text input, the format as placeholder, when `dateFormat` wants more than a day | a string in the block’s `dateFormat` (dayjs tokens: `MM` month, `mm` minutes, `Z` offset); `YYYY-MM-DD` without one |
| `boolean` | Yes / No | `true` / `false` |
| `dropdown` | single select | the option’s `value` |
| `multiselect` | multi select | array of `value`s |
| `input groups` | card of children, or one input per fetched field (rule 8) | object |
| `dictionary` | key / value rows | object |
| `aifield`, `html`, `markdown` | textarea | string |
| `help` | read-only text | nothing |
| `list: true` | repeatable rows | array of that type |

10. **Validate, then submit unchanged.** Block submit while a required, visible field is empty; the engine’s
    output is the `inputData` for run or subscribe.
11. **A select starts empty.** Give it a placeholder option and set the value only in its change event (or call
    `setValue` when you preselect). A first option that merely looks chosen holds no value: dependents stay hidden.

## 3. Options for a picker

The engine asks `fetchOptions({ fieldKey, existingFields, search, paginate })` for a picker’s choices.
They come from `listOptions` on the server; the page calls the product’s own endpoint:

```js
// server, behind the product's login. listOptions: the apps module.
app.post('/api/viasocket/options', requireLogin, async (req, res) => {
  const { app: slug, action, version, fieldKey, existingFields, search, paginate } = req.body
  const authId = await storedAuthId(req.user.id, slug) // the auth_id saved at Connect
  res.json(await listOptions(req.user.id, slug, action, { fieldKey, authId, existingFields, version, search, paginate })) // { options, paginate, hasMore, message }
})

// browser: what the engine calls for a picker. action is the event's key, version the one the form was rendered for.
const fetchOptions = ({ fieldKey, existingFields, search, paginate }) =>
  fetch('/api/viasocket/options', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ app: appSlug, action: actionKey, version, fieldKey, existingFields, search, paginate })
  }).then((r) => r.json()) // { options: [{ label, value }], hasMore, paginate, message }
```

- `fieldKey` is the full dotted path; `existingFields` is the current `inputData`, nested.
- `listOptions` throws when the connection cannot be read (revoked, another user’s): show that message by the field,
  not an empty list. An answer’s `message` is for the user too.
- Every call reaches the app, and apps rate-limit: fetch on open, and keep each answer per field, `existingFields`
  and search (the engine does).

## 4. The engine

Every rule above, with no dependencies: give it the schema and `fetchOptions`; it owns values, visibility, resets
and `inputData`. Use it under any UI, or as a server-side validator. Its code, `actionForm.js`, to copy whole:
form-renderer/engine.md

- `keys(parent)`: visible keys in order · `optionalKeys(parent)` + `reveal(key)`: "More options" · `field(key)`:
  the block + flags · `value` / `setValue` (clears dependents) · `await options(key, { search, paginate })` for a
  picker · `await children(key)` for a keyed group · `validate()`: missing keys · `toInputData()` ·
  `subscribe(fn)` · `evalCondition(expr, context)` reads a visibilityCondition; it never runs one.

## 5. Binding it to the screen

One loop over `form.keys()`, one widget per type. It gets right what a quick binding misses: the placeholder
(rule 11), a keyed group’s `children` (rule 8), and loading a picker when it opens.

```js
// render(form, root): plain DOM. form.subscribe(() => render(form, root)) redraws on every change.
function render(form, root, parent = 'root') {
  root.replaceChildren()
  for (const key of form.keys(parent)) {
    const b = form.field(key)
    const box = root.appendChild(document.createElement(b.isGroup || b.isKeyedGroup ? 'fieldset' : 'label'))
    box.append(Object.assign(document.createElement('span'), { textContent: (b.label || key) + (b.required ? ' *' : '') }))
    if (b.type === 'help') { box.append(b.help || ''); continue }
    if (b.isGroup) { render(form, box, key); continue }
    if (b.isKeyedGroup) { form.children(key).then(() => render(form, box, key), (e) => box.append(e.message)); continue }
    if (b.isPicker || (b.options && b.options.length) || b.type === 'boolean') {
      const select = box.appendChild(document.createElement('select'))
      select.multiple = b.type === 'multiselect'
      let page = null, search = ''
      const load = async (paginate) => {
        page = await form.options(key, { search, paginate })
        if (paginate == null) select.replaceChildren(new Option('— choose —', '')) // the placeholder: no value until chosen
        for (const o of page.options) select.add(new Option(o.label, JSON.stringify(o.value)))
        const v = form.value(key), chosen = select.multiple ? (v || []).map((x) => JSON.stringify(x)) : [JSON.stringify(v)]
        for (const o of select.options) if (o.value !== '') o.selected = chosen.includes(o.value)
        if (page.message) box.append(page.message)
      }
      const show = (e) => box.append(e.message)
      select.onfocus = () => { if (!page) load().catch(show) }
      if (form.value(key) !== undefined) load().catch(show) // a filled select shows its choice
      select.onchange = () => {
        const picked = [...select.selectedOptions].filter((o) => o.value !== '').map((o) => JSON.parse(o.value))
        form.setValue(key, select.multiple ? picked : picked[0])
      }
      if (b.enableSearchApi) {
        const input = box.appendChild(document.createElement('input')), timer = { id: 0 }
        input.placeholder = 'search'
        input.oninput = () => { search = input.value; clearTimeout(timer.id); timer.id = setTimeout(() => load().catch(show), 300) }
      }
      if (b.canPaginate) {
        const more = box.appendChild(document.createElement('button'))
        more.type = 'button'; more.textContent = 'More'
        more.onclick = () => { if (page && page.hasMore) load(page.paginate).catch(show) }
      }
      continue
    }
    const text = ['aifield', 'html', 'markdown', 'dictionary'].includes(b.type)
    const input = box.appendChild(document.createElement(text ? 'textarea' : 'input'))
    // a date input answers YYYY-MM-DD; a block whose dateFormat wants more (a time, an offset) gets a text input with the format as its placeholder
    if (!text) input.type = b.type === 'number' ? 'number' : b.type === 'date' && (!b.dateFormat || b.dateFormat === 'YYYY-MM-DD') ? 'date' : 'text'
    input.placeholder = b.placeholder || b.dateFormat || ''
    input.value = b.type === 'dictionary' ? JSON.stringify(form.value(key) || {}) : form.value(key) ?? ''
    input.onchange = () => form.setValue(key, b.type === 'number' ? Number(input.value) : b.type === 'dictionary' ? JSON.parse(input.value || '{}') : input.value)
  }
  if (parent === 'root') for (const key of form.optionalKeys()) {
    const more = root.appendChild(document.createElement('button'))
    more.type = 'button'; more.textContent = '+ ' + (form.field(key).label || key); more.onclick = () => form.reveal(key)
  }
}
// submit: const missing = form.validate(); if (missing.length) highlight(missing); else run(actionKey, form.toInputData(), { version })
```

## 6. React adapter

```jsx
function useActionForm(schema, fetchOptions) {
  const form = useMemo(() => createActionForm({ schema, fetchOptions }), [schema, fetchOptions])
  const [, rerender] = useReducer((n) => n + 1, 0)
  useEffect(() => form.subscribe(rerender), [form])
  return form
}
// Render form.keys('root') as the DOM binding above does (groups, keyed groups, selects with a placeholder).
// On submit: if (!form.validate().length) run(action.key, form.toInputData(), { version })
```

## Finished when

1. Slack "Send Message": `destination.messageto` shows `channel`; `channel_id` shows, `thread_ts` does not.
2. Choose `thread`: `channel_id` goes, `thread_channel_id` appears; `thread_ts` appears once a
   channel is chosen and fetches with it in `existingFields`.
3. Change the channel: `thread_ts` clears.
4. Submit: `inputData` nests under `destination`, has no `channel_id`, and the action runs.
5. Google Sheets "Add New Row to Sheet": pick a spreadsheet (search, pages) → Sheet appears; pick it → "Does your
   first row contain column name?"; Yes → Columns; pick them → "Column Values" shows one input per column; submit
   sends `column_name: { Date: …, Headline: … }` with the header names as keys.

## When it goes wrong

| symptom | cause |
| --- | --- |
| Empty option list | a `dependsOn` value missing from `existingFields`, or flattened keys |
| `'<key>' has no options to list. Fields with options: …` | `fieldKey` is not the full dotted path, or that field has no options; the message names the fields that do |
| Search returns the same list | no `enableSearchApi` on the block: filter it client-side; or `paginate` sent with a new search |
| The list stops short | `hasMore` was true and `paginate` was never sent back |
| App rejects the call | a hidden field sent, a number as a string, a dictionary as text |
| Record created empty | object keys from labels or trimmed instead of the field `key` verbatim |
| A choice shows in the select but nothing follows | no placeholder option: the browser displays the first choice, no change event fires, the form holds no value (rule 11) |
| Keyed group drawn as a multiselect, or its keys are `undefined` | its answer is field definitions (`key`, `type`, `required`), not `{ label, value }` choices (rule 8) |
| A field never appears | `visibilityCondition` threw, or `evalCondition` could not read it: log it with the `inputData` |
| Stale options | dependents not cleared, or cache key ignores `existingFields` |

END OF PAGE
