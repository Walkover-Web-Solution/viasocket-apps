# Your own AI agent's tools

Back to the skill: https://viasocket.com/docs/skill.md

Already running your own agent (LangChain, Vercel AI SDK, OpenAI Agents SDK, or any framework that takes JSON Schema
tools)? viaSocket gives it tools: each action in your users' connected apps, like "send a Slack message" as that user.
The model picks the action while it runs, so each tool runs through the user's enabled app (read "Flow or enabled app"
on actions-and-events.md). The package builds these tools for you, or you
build them by hand.

**When each user picks the agent's tools on a screen** (an app for the agent, or one action with the fields they
leave open), use the prebuilt UI instead: https://viasocket.com/docs/embed.md, "b. The flows are tools for the
product’s AI agent (`chatbot: true`)".

**The package** is the least code. Beside the action tools it adds a lookup tool for ids. Each tool offers every
field of its action, on the action's current version. One exception: a group whose fields come from the user's
account (Google Sheets' "Column Values"). The tool shows that group as an object with no keys, and nothing tells the
model what they are.

- **Node.js:** `viasocket-apps`, for LangChain, the Vercel AI SDK, Mastra and the OpenAI Agents SDK:
  https://github.com/Walkover-Web-Solution/viasocket-apps#agent-tools
- **Python:** `viasocket` on PyPI, for LangChain, CrewAI, LlamaIndex, Google ADK, the OpenAI Agents SDK, Haystack and
  Pydantic AI: https://github.com/Walkover-Web-Solution/viasocket-apps/blob/main/python/README.md

**Actions that wait never work as tools.** An action whose `pauses` is set (in the app's action listing) gives its
result later, so the call answers only a placeholder. For an app you leave out of `actions`, the package makes a tool
of every published action, waiting ones included. So name that app's actions.

**By hand**, as below: for any other language, to choose which fields the model fills, to fix a value the user chose
once (a pipeline, a channel), or to pin a version. The functions named here (`listActions`, `findEnabledApp`,
`runAction`, …) are in the module of https://viasocket.com/docs/apps-api.md.

1. **Pick the actions** the job needs. A big app has dozens, and every tool costs the model tokens. Leave out every
   action whose `pauses` is set.
2. **Get each action's key and form.** `listActions(userId, slug, { type: 'action' })` gives the key and version;
   `listEvents(slug)` gives the `input_schema`. Match the two by `action_id`.
3. **Turn the form into a tool.** `input_schema` is a form, not JSON Schema. `toJsonSchema` below converts it (the
   form itself: https://viasocket.com/docs/form-renderer.md, "1. The schema"). Name the tool
   `<app_slug>_<action path>`, such as `slack_send-message` (letters, digits, `_` and `-`, 64 at most). Describe it
   with the action's `description`.
4. **Let the model look up ids.** The model cannot guess a field that needs an id from the user's account (a Slack
   channel, a sheet). Add one lookup tool per app that calls `listOptions`. In the field's description, say to call it
   first and send the `value`.
5. **Run it on the server.** Enable the app once, at Connect (`enableApp`). The tool finds that enabled app from the
   connection your server saved for the signed-in user, never from an id the model sends, and calls `runAction`. When
   the app is not connected, the tool says so and the agent asks the user to connect. Errors go back to the model as
   the tool's answer. Shorten long results.

```js
// one action's input_schema (a form) → the JSON Schema of its tool
function toJsonSchema(form, parent = 'root') {
  const properties = {}
  const required = []
  for (const key of form.steps?.[parent] ?? []) {
    const b = form.blocks?.[key]
    if (!b || b.isHidden) continue // never shown, never sent
    const keyed = b.type === 'input groups' && !form.steps?.[key]?.length // its fields come from the user's account
    const fixed = (b.options ?? b.children ?? []).map((o) => o?.value).filter((v) => v !== undefined && v !== '')
    const fromAccount = b.willDynamicFetchOptions || b.enableSearchApi || !fixed.length // an id from the user's account
    let schema
    if (['string', 'date', 'markdown', 'html', 'aifield'].includes(b.type)) schema = { type: 'string' } // html: a rich-text body, such as Gmail's messageBody
    else if (b.type === 'number' || b.type === 'boolean') schema = { type: b.type }
    else if (b.type === 'dropdown') schema = fromAccount ? { type: 'string' } : { enum: fixed }
    else if (b.type === 'multiselect') schema = { type: 'array', items: fromAccount ? { type: 'string' } : { enum: fixed } }
    else if (b.type === 'dictionary') schema = { type: 'object', additionalProperties: { type: 'string' } }
    else if (keyed) schema = { type: 'object', additionalProperties: true }
    else if (b.type === 'input groups') schema = toJsonSchema(form, key)
    else continue // help: not input
    if (b.list && schema.type !== 'array') schema = { type: 'array', items: schema } // list: an array of that type
    const lookup = fromAccount && ['dropdown', 'multiselect'].includes(b.type)
    schema.description = [b.label, b.help, b.dateFormat && `Format: ${b.dateFormat}`,
      keyed && `Its keys come from the lookup tool (field "${key}"), which answers field definitions: key each value by each one's "key", verbatim.`,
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
    if (/Auth data not found|token already expired/.test(error.message)) return `The user's ${slug} connection is gone or expired. Ask them to connect ${slug} again.`
    return `${actionKey} failed: ${error.message}`
  }
}

// the lookup tool's handler: authId is the connection the product saved after Connect; version the one the tool runs
const lookup = (userId, slug, actionKey, version, fieldKey, authId, existingFields, search, paginate) =>
  listOptions(userId, slug, actionKey, { fieldKey, authId, existingFields, version, search, paginate }) // send the value, show the label; while hasMore, send paginate back
```

**Built-in actions** can be tools the same way (https://viasocket.com/docs/skill/built-in-actions.md). Most take
`NoAuth` as the `auth_id`. A row noted "needs a connection" is connected like any other app. They are not tested as
tools yet, so run one once before you offer it.

END OF PAGE
