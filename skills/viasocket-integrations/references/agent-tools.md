# Your own AI agent's tools

Back to the skill: https://viasocket.com/docs/skill.md

Use this when the product runs its own AI agent (LangChain, Vercel AI SDK, OpenAI Agents SDK, or any framework that
takes JSON Schema tools). Each action of an app the user connected becomes one tool. The model picks the action while
it runs, so every tool runs through the user's enabled app. How the enabled app works, and why its `script_id` stays
on the server: "Flow or enabled app" on actions-and-events.md.

A package builds these tools for you, with a lookup tool for ids. It is the least code; each tool offers the model
every field of its action, on the action's current version:

- **Node.js:** `viasocket-apps`, for LangChain, the Vercel AI SDK, Mastra and the OpenAI Agents SDK:
  https://github.com/Walkover-Web-Solution/viasocket-apps#agent-tools
- **Python:** `viasocket` on PyPI, for LangChain, CrewAI, LlamaIndex, Google ADK, the OpenAI Agents SDK, Haystack and
  Pydantic AI: https://github.com/Walkover-Web-Solution/viasocket-apps/blob/main/python/README.md

Build the tools by hand, as below, in any other language, or to choose which fields the model fills, fix a value the
user chose once (a pipeline, a channel), or pin a version. Every function named here (`listActions`, `findEnabledApp`,
`runAction`, …) is defined in https://viasocket.com/docs/apps-api.md: copy its module once.

1. **Pick the actions.** Offer only the actions the job needs. A big app has dozens, and every tool costs the model
   tokens.
2. **Get each action's key and form.** `listActions(userId, slug, { type: 'action' })` gives the key and version;
   `listEvents(userId, slug)` gives the `input_schema`. Match the two by `action_id`.
3. **Turn the form into a tool.** `input_schema` is a form, not JSON Schema; `toJsonSchema` below converts it (the
   form itself: https://viasocket.com/docs/form-renderer.md, "1. The schema"). Name the tool
   `<app_slug>_<action path>`, such as `slack_send-message` (letters, digits, `_` and `-`, 64 at most), and describe it
   with the action's `description`.
4. **Let the model look up ids.** Some fields need an id from the user's account, such as a Slack channel or a
   sheet, and the model cannot guess them. Add one lookup tool per app that calls `listOptions` for a tool's field,
   and say in that field's description to call it first and send the `value`.
5. **Run it on the server.** Enable the app once, when the user connects it (`enableApp`); a tool only finds that
   enabled app, from the connection the product saved for the signed-in user (never an id from the model), and calls
   `runAction`. If the user has not connected the app, the tool says so, and the agent can ask them to connect it.
   Send errors back to the model as the tool's answer, and shorten long results.

```js
// one action's input_schema (a form) → the JSON Schema of its tool
function toJsonSchema(form, parent = 'root') {
  const properties = {}
  const required = []
  for (const key of form.steps?.[parent] ?? []) {
    const b = form.blocks?.[key]
    if (!b) continue
    const fixed = (b.options ?? b.children ?? []).map((o) => o?.value).filter((v) => v !== undefined && v !== '')
    const fromAccount = b.willDynamicFetchOptions || b.enableSearchApi || !fixed.length // an id from the user's account
    let schema
    if (['string', 'date', 'markdown', 'html', 'aifield'].includes(b.type)) schema = { type: 'string' } // html: a rich-text body, such as Gmail's messageBody
    else if (b.type === 'number' || b.type === 'boolean') schema = { type: b.type }
    else if (b.type === 'dropdown') schema = fromAccount ? { type: 'string' } : { enum: fixed }
    else if (b.type === 'multiselect') schema = { type: 'array', items: fromAccount ? { type: 'string' } : { enum: fixed } }
    else if (b.type === 'dictionary') schema = { type: 'object', additionalProperties: { type: 'string' } }
    else if (b.type === 'input groups') schema = toJsonSchema(form, key)
    else continue // help: not input
    const lookup = fromAccount && ['dropdown', 'multiselect'].includes(b.type)
    schema.description = [b.label, b.help, b.dateFormat && `Format: ${b.dateFormat}`,
      lookup && `An id from the user's account: get it with the lookup tool (field "${key}").`,
      b.visibilityCondition && `Only when: ${b.visibilityCondition.replace(/context\??\.inputData\??\.?/g, '')}`].filter(Boolean).join(' — ')
    const name = key.slice(key.lastIndexOf('.') + 1) // inputData nests by group, as the dotted key does
    properties[name] = schema
    if (b.required && !b.visibilityCondition) required.push(name) // a field shown only sometimes cannot be required
  }
  return { type: 'object', properties, ...(required.length ? { required } : {}) }
}

// the tool's handler: userId is the signed-in user, from the product's session; authId the connection the
// product saved and checked for that user (null when they have not connected the app); enableApp ran at Connect
async function runTool(userId, slug, authId, actionKey, version, input) {
  const scriptId = authId && (await findEnabledApp(userId, slug, authId))
  if (!scriptId) return `${slug} is not connected for this user. Ask them to connect it, then try again.`
  try {
    const result = await runAction(scriptId, actionKey, input ?? {}, { version })
    return JSON.stringify(result, (key, value) => (key === 'script_id' ? undefined : value)).slice(0, 20000) // no script_id, even to the model
  } catch (error) {
    if (/Auth data not found/.test(error.message)) return `The user's ${slug} connection is gone. Ask them to connect ${slug} again.`
    return `${actionKey} failed: ${error.message}`
  }
}

// the lookup tool's handler: authId is the connection the product saved after Connect
const lookup = (userId, slug, actionKey, fieldKey, authId, existingFields, search) =>
  listOptions(userId, slug, actionKey, { fieldKey, authId, existingFields, search }) // send the value, show the label
```

**Built-in actions** can be tools the same way, with `NoAuth` as the `auth_id`
(https://viasocket.com/docs/skill/built-in-actions.md). This is not tested yet: run one once before you offer it.
One with `pauses` is never a tool, because its answer comes later.

END OF PAGE
