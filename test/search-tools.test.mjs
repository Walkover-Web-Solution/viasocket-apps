import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ViaSocket, agentTools } from '../dist/esm/index.js'
import * as aiSdk from '../dist/esm/ai-sdk.js'
import * as langchain from '../dist/esm/langchain.js'
import * as openaiAgents from '../dist/esm/openai-agents.js'

const form = (blocks, groups = {}) => ({
  steps: { root: Object.keys(blocks).filter((key) => !key.includes('.')), ...groups },
  blocks: Object.fromEntries(Object.entries(blocks).map(([key, block]) => [key, { key, ...block }]))
})
const text = (label, required = true) => ({ type: 'string', label, required })

const APPS = {
  slack: {
    id: 'rowslack',
    name: 'Slack',
    actions: [
      { key: 'Send_Message', name: 'Send Message', description: 'Sends a message to a channel.', form: form({ channel: { type: 'dropdown', label: 'Channel', required: true }, text: text('Message'), as: { type: 'dropdown', label: 'As', options: [{ value: 'bot' }, { value: 'user' }] } }) },
      { key: 'Send_Direct_Message', name: 'Send Direct Message', description: 'Sends a direct message to a user.', form: form({ user: text('User'), text: text('Message') }) },
      { key: 'Create_Channel', name: 'Create Channel', description: 'Creates a channel.', form: form({ name: text('Name') }) },
      { key: 'Set_Topic', name: 'Set Topic', description: 'Sets the topic of a channel.', form: form({ topic: text('Topic') }) },
      { key: 'Ask_Approval', name: 'Ask Approval', description: 'Sends a message and waits for the answer.', pauses: 'intervention', form: form({ text: text('Message') }) }
    ]
  },
  'google-sheets': {
    id: 'rowsheets',
    name: 'Google Sheets',
    actions: [
      { key: 'Add_New_Row', name: 'Add New Row to Sheet', description: 'Adds a row at the end of a sheet.', form: form({ sheet: { type: 'dropdown', label: 'Sheet', required: true }, values: { type: 'input groups', label: 'Column Values' } }) },
      { key: 'Huge', name: 'Huge Report', description: 'Builds a huge report.', form: form(Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`f${i}`, { type: 'string', label: 'x'.repeat(60) }]))) }
    ]
  }
}

function setup({ flows = [], connections = [], jev, enableStatus = 200, options, hook } = {}) {
  const calls = []
  const decide = async (body, reply) => {
    const picks = typeof jev === 'function' ? await jev(body.inputData, calls.filter((call) => call.url.endsWith('/func/scriDECIDE')).length) : [jev]
    if (typeof picks === 'number' || !picks[0]) return reply({ message: 'Plan credits are exhausted' }, picks[0] === undefined && typeof picks !== 'number' ? 402 : picks)
    const answers = picks.map((pick) => (Array.isArray(pick) ? pick : [pick, 0.9]))
    return reply({ answers: Object.fromEntries(Array.from({ length: Number(body.inputData.question_count) }, (_, i) => [`q${i + 1}`, { type: 'choice', answer: answers[i]?.[0] ?? 'none', confidence: answers[i]?.[1] ?? 1 }])) })
  }
  const state = { flows: [...flows], connections: [...connections] }
  const reply = (data, status = 200) =>
    new Response(JSON.stringify(status < 400 ? { success: true, data } : { success: false, ...data }), { status, headers: { 'Content-Type': 'application/json' } })
  const fetchImpl = async (address, init = {}) => {
    const url = String(address)
    const body = init.body ? JSON.parse(init.body) : undefined
    calls.push({ url, method: init.method, body, token: init.headers?.authorization })
    const special = await hook?.(url, body, reply)
    if (special) return special
    if (url.endsWith('/embed/services/decisionmaker/actions')) return reply({ service: 'decisionmaker', service_id: 'rowdecide', actions: [] })
    if (url.endsWith('/embed/services/decisionmaker/enable/NoAuth')) return reply({ script_id: 'scriDECIDE' })
    if (url.endsWith('/func/scriDECIDE')) return decide(body, reply)
    if (url.endsWith('/options')) return reply(options ?? { options: [{ label: '#general', value: 'C1' }], has_more: false })
    if (url.endsWith('/embed/connect-link')) return reply({ url: 'https://connect.example/once', expires_at: '2026-12-24T12:00:00Z' })
    if (url.endsWith('/embed/authentications')) return reply(state.connections)
    if (url.includes('/integrations')) return reply({ flows: state.flows })
    const enable = url.match(/\/embed\/services\/([^/]+)\/enable\/(.+)$/)
    if (enable) {
      if (enableStatus !== 200) return new Response('', { status: enableStatus })
      await new Promise((resolve) => setTimeout(resolve, 5))
      state.flows.push(flow(enable[2], 'scriNEW', APPS[enable[1]].id))
      return reply({ script_id: 'scriNEW', webhook_url: '', service_id: APPS[enable[1]].id, auth_id: enable[2] })
    }
    const listing = url.match(/\/embed\/services\/([^/]+)\/actions$/)
    if (listing) {
      const app = APPS[listing[1]]
      if (!app) return reply({ message: 'No such app' }, 404)
      return reply({ service: listing[1], service_id: app.id, actions: app.actions.map((a) => ({ key: a.key, name: a.name, type: 'action', action_id: `id-${a.key}`, action_version_id: `row${a.key.replace(/_/g, '')}`, pauses: a.pauses ?? null })) })
    }
    const catalog = Object.values(APPS).find((app) => url.endsWith(`/plugins/${app.id}/actions`))
    if (catalog)
      return new Response(JSON.stringify({ service: { name: catalog.name, auth_type: 'OAuth2', ...catalog.service }, actions: catalog.actions.map((a) => ({ name: a.name, description: a.description, action_id: `id-${a.key}`, action_version_id: `row${a.key.replace(/_/g, '')}`, input_schema: a.form })), triggers: [] }), { status: 200 })
    if (url.includes('/func/')) return reply({ sent: true })
    throw new Error(`unexpected ${url}`)
  }
  const viasocket = new ViaSocket({ orgId: 'o', projectId: 'p', secret: 's', fetch: fetchImpl })
  return { viasocket, calls, state, to: (part) => calls.filter((call) => call.url.includes(part)) }
}
const flow = (authId = 'authSECRET', id = 'scriSECRET', service_id = 'rowslack') => ({ id, status: 'active', service_id, auth_id: authId, title: '', webhook: '' })
const connection = (id = 'authSECRET', more = {}) => ({ id, service_id: 'rowslack', service_name: 'Slack', connection_label: 'Work', isExpired: false, ...more })
const connected = { flows: [flow()], connections: [connection()] }

const tools = async (viasocket, options = {}) => {
  const list = await agentTools(viasocket, { user: 'user_123', apps: ['slack', 'google-sheets'], ...options })
  return Object.fromEntries(list.map((tool) => [tool.name.replace(/^viasocket_/, ''), tool.invoke]))
}
const search = async (invoke, input) => JSON.parse(await invoke.search_actions(input))
const ids = (answer) => answer.matches.map((match) => match.action)

test('four tools by default, made without a request; `actions` or `mode` gives the direct ones', async () => {
  const { viasocket, calls } = setup()
  const names = (await agentTools(viasocket, { user: 'u', apps: ['slack'] })).map((tool) => tool.name)
  assert.deepEqual(names, ['viasocket_search_actions', 'viasocket_connect_app', 'viasocket_list_options', 'viasocket_run_action'])
  assert.equal(calls.length, 0)
  const direct = await agentTools(viasocket, { user: 'u', apps: ['slack'], actions: { slack: ['Create_Channel'] } })
  assert.deepEqual(direct.map((tool) => tool.name), ['slack_create-channel'])
  assert.equal((await agentTools(viasocket, { user: 'u', apps: ['slack'], actions: { slack: ['Create_Channel'] }, mode: 'search' })).length, 4)
  assert.ok((await agentTools(viasocket, { user: 'u', apps: ['slack'], mode: 'direct' })).length > 4)
  await assert.rejects(agentTools(viasocket, { user: 'u', apps: ['slack'], mode: 'both' }), /mode is/)
})

test('search: Jev is asked through Decision Maker, enabled once under its own user, and its pick comes first', async () => {
  const { viasocket, to } = setup({ jev: 'slack/Set_Topic' })
  const invoke = await tools(viasocket)
  const answers = await Promise.all([search(invoke, { query: 'dm someone on slack' }), search(invoke, { query: 'dm someone on slack' })])
  for (const answer of answers) {
    assert.deepEqual(ids(answer).slice(0, 2), ['slack/Set_Topic', 'slack/Send_Direct_Message'])
    assert.deepEqual(answer.matches[0].input.required, ['topic'])
    assert.ok(answer.other_actions.includes('slack/Create_Channel') || ids(answer).includes('slack/Create_Channel'))
  }
  const [enable, ...again] = to('/decisionmaker/enable/')
  assert.equal(again.length, 0)
  assert.equal(enable.token, await viasocket.tokenFor('viasocket-tools-search-user_123'))
  const { action, version, inputData } = to('/func/scriDECIDE')[0].body
  assert.deepEqual([action, version, inputData.user_message, inputData.question_type], ['Decision_Maker', 'v6', 'dm someone on slack', 'choice'])
  assert.equal(inputData.questions.q1_criteria['slack/Send_Message'], 'Sends a message to a channel.')
  assert.ok(!('slack/Ask_Approval' in inputData.questions.q1_criteria))
})

test('search: a query for two things has both actions first; one that fits nothing is noted', async () => {
  const two = setup({ jev: () => ['slack/Set_Topic', ['google-sheets/Huge', 1]] })
  assert.deepEqual(ids(await search(await tools(two.viasocket), { query: 'set the topic and build the report' })).slice(0, 2), ['slack/Set_Topic', 'google-sheets/Huge'])
  const nothing = setup({ jev: () => ['none', 'none'] })
  const answer = await search(await tools(nothing.viasocket), { query: 'book a flight' })
  assert.match(answer.notes[0], /Probably no action does this/)
  assert.equal(answer.matches.length, 3)
})

test('search: more actions than one question takes are asked in groups, the surest pick first', async () => {
  const many = { id: 'rowmany', name: 'Many', actions: Array.from({ length: 600 }, (_, i) => ({ key: `Do_${i}`, name: `Do ${i}`, description: `Does thing ${i}.`, form: form({ a: text('A') }) })) }
  APPS.many = many
  try {
    const { viasocket, to } = setup({ jev: ({ questions }) => [1, 2, 3].map((n) => [Object.keys(questions[`q${n}_criteria`])[0], n / 10]) })
    const answer = await search(await tools(viasocket, { apps: ['many'] }), { query: 'thing' })
    const { questions, question_count } = to('/func/scriDECIDE')[0].body.inputData
    assert.equal(question_count, '3')
    const groups = [1, 2, 3].map((n) => Object.keys(questions[`q${n}_criteria`]))
    assert.deepEqual(groups.map((group) => group.length), [255, 255, 93])
    assert.deepEqual(ids(answer), [groups[2][0], groups[1][0], groups[0][0]])
  } finally {
    delete APPS.many
  }
})

test('search: one failure is tried again and costs one search; three in a row, or no credits, pause Jev with a warning', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {})
  const flaky = setup({ jev: (_input, call) => (call === 1 ? 500 : ['slack/Set_Topic']) })
  assert.equal(ids(await search(await tools(flaky.viasocket), { query: 'dm someone' }))[0], 'slack/Set_Topic')
  const down = setup({ jev: () => 500 })
  const invoke = await tools(down.viasocket)
  for (let i = 0; i < 5; i++) assert.equal(ids(await search(invoke, { query: 'dm someone on slack' }))[0], 'slack/Send_Direct_Message')
  assert.equal(down.to('/func/scriDECIDE').length, 6)
  assert.equal(warn.mock.callCount(), 1)
})

test('search: searches that fail together are one failure', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {})
  const blip = setup({ jev: (_input, call) => new Promise((done) => setTimeout(done, 20, call <= 10 ? 500 : ['slack/Set_Topic'])) })
  const invoke = await tools(blip.viasocket)
  await Promise.all(Array.from({ length: 5 }, () => search(invoke, { query: 'dm someone' })))
  assert.equal(ids(await search(invoke, { query: 'dm someone' }))[0], 'slack/Set_Topic')
  assert.equal(warn.mock.callCount(), 0)
})

test('search: over the rate limit Jev is not asked again at once, and each user has a flow of their own', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const limited = setup({ jev: () => 429 })
  assert.equal(ids(await search(await tools(limited.viasocket), { query: 'dm someone' }))[0], 'slack/Send_Direct_Message')
  assert.equal(limited.to('/func/scriDECIDE').length, 1)
  const { viasocket, to } = setup({ jev: 'slack/Set_Topic' })
  for (const user of ['a', 'b', 'a']) await search(await tools(viasocket, { user }), { query: 'dm someone' })
  assert.equal(new Set(to('/decisionmaker/enable/').map((call) => call.token)).size, 2)
  assert.equal(to('/decisionmaker/enable/').length, 2)
})

test('search: an app with few actions shows them all without asking Jev', async () => {
  const { viasocket, calls } = setup({ jev: 'google-sheets/Huge' })
  await search(await tools(viasocket, { apps: ['google-sheets'] }), { query: 'x' })
  assert.ok(!calls.some((call) => call.url.includes('DECIDE')))
})

test('approve: nothing runs without a yes, in both modes', async () => {
  const asked = []
  const approve = async (call) => (asked.push(call), call.input.name === 'ok' ? true : call.input.name === 'why' ? 'ask the owner first' : false)
  const { viasocket, to } = setup(connected)
  const run = (await tools(viasocket, { approve })).run_action
  const [direct] = await agentTools(viasocket, { user: 'u', apps: ['slack'], actions: { slack: ['Create_Channel'] }, approve })
  for (const call of [(name) => run({ action: 'slack/Create_Channel', input: { name } }), (name) => direct.invoke({ name })]) {
    assert.equal(await call('no'), 'Not run: slack/Create_Channel was not approved.')
    assert.equal(await call('why'), 'Not run: ask the owner first')
    assert.equal(await call('ok'), '{"sent":true}')
  }
  assert.deepEqual(asked[0], { action: 'slack/Create_Channel', input: { name: 'no' } })
  assert.equal(to('/func/').length, 2)
})

test('connect: a built-in listed without a kind of auth needs no sign-in', async () => {
  APPS.slack.service = { auth_type: null, requires_auth: true, category: ['AI (Built-In Plug)'] }
  try {
    const { viasocket, to } = setup()
    const invoke = await tools(viasocket)
    assert.match(await invoke.connect_app({ app: 'slack' }), /is connected/)
    assert.match(to('/slack/enable/')[0].url, /NoAuth$/)
  } finally {
    delete APPS.slack.service
  }
})

test('search: when Jev fails, keywords answer and the next searches do not wait for it; a made-up pick is dropped', async () => {
  const none = setup()
  const invoke = await tools(none.viasocket)
  assert.equal(ids(await search(invoke, { query: 'dm someone on slack' }))[0], 'slack/Send_Direct_Message')
  await search(invoke, { query: 'add a row to a spreadsheet' })
  assert.equal(none.to('/func/scriDECIDE').length, 1)
  const madeUp = setup({ jev: 'slack/Made_Up' })
  assert.equal(ids(await search(await tools(madeUp.viasocket), { query: 'dm someone on slack' }))[0], 'slack/Send_Direct_Message')
})

test('search: searchStrategy is keywords alone or a function of your own, and nothing else', async () => {
  const { viasocket, calls } = setup({ jev: 'slack/Set_Topic' })
  const plain = await search(await tools(viasocket, { searchStrategy: 'keywords' }), { query: 'dm someone' })
  assert.equal(ids(plain)[0], 'slack/Send_Direct_Message')
  assert.match(plain.notes[0], /by keyword only/)
  await assert.rejects(tools(viasocket, { searchStrategy: 'magic' }), /searchStrategy is/)
  const ranked = await search(await tools(viasocket, { searchStrategy: async (_query, all) => [all.find((one) => one.id.endsWith('Huge')).id] }), { query: 'send' })
  assert.equal(ids(ranked)[0], 'google-sheets/Huge')
  assert.ok(!calls.some((call) => /decisionmaker|DECIDE/.test(call.url)))
})

test('search: exact ids, one app, a schema left out whole, a waiting action never found, a bad app noted', async () => {
  const { viasocket } = setup({ jev: 'google-sheets/Huge' })
  const invoke = await tools(viasocket)
  assert.deepEqual(ids(await search(invoke, { actions: ['slack/set_topic'] })), ['slack/Set_Topic'])
  const both = JSON.parse(await invoke.search_actions({ actions: ['slack/Send_Message', 'google-sheets/Huge'] }))
  assert.match(both.matches[1].input_left_out, /google-sheets\/Huge/)
  assert.ok((await search(invoke, { actions: ['google-sheets/Huge'] })).matches[0].input.properties.f299)
  const one = await search(invoke, { query: 'message', app: 'slack' })
  assert.ok([...ids(one), ...one.other_actions].every((id) => id.startsWith('slack/') && id !== 'slack/Ask_Approval'))
  const bad = await search(await tools(viasocket, { apps: ['slack', 'nope'] }), { query: 'send a message' })
  assert.ok(bad.notes.some((note) => note.startsWith('nope:')))
  assert.ok(ids(bad).length)
})

test('run: the action runs on the enabled flow; an action or app outside the allowed ones never does', async () => {
  const { viasocket, to } = setup(connected)
  const invoke = await tools(viasocket, { apps: ['slack'], actions: { slack: ['Create_Channel'] }, mode: 'search' })
  assert.equal(await invoke.run_action({ action: 'slack/Create_Channel', input: '{"name":"ops"}' }), '{"sent":true}')
  assert.deepEqual(to('/func/')[0].body, { action_version_id: 'rowCreateChannel', inputData: { name: 'ops' } })
  assert.match(await invoke.run_action({ action: 'slack/Send_Message', input: {} }), /Unknown action/)
  assert.match(await invoke.run_action({ action: 'google-sheets/Add_New_Row', input: {} }), /Unknown action/)
  assert.match(await invoke.list_options({ action: 'slack/Send_Message', field: 'channel' }), /Unknown action/)
  assert.match(await invoke.connect_app({ app: 'google-sheets' }), /Unknown app/)
  assert.equal(to('/func/').length, 1)
})

test('run: a wrong input is answered with what is wrong and the schema, and nothing runs', async () => {
  const { viasocket, to } = setup(connected)
  const invoke = await tools(viasocket)
  const answer = await invoke.run_action({ action: 'slack/Send_Message', input: { channel: 'C1', as: 'ghost', txt: 'hi' } })
  assert.match(answer, /"text" is required; "as" is one of "bot", "user"; "txt" is not a field/)
  assert.match(answer, /"properties"/)
  assert.match(await invoke.run_action({ action: 'slack/Send_Message', input: 'hi' }), /is an object/)
  assert.equal(to('/func/').length, 0)
})

test('list options: a picker answers choices, a keyed group its fields, as the schema says', async () => {
  const picker = setup(connected)
  let invoke = await tools(picker.viasocket)
  const [message] = (await search(invoke, { actions: ['slack/Send_Message'] })).matches
  assert.match(message.input.properties.channel.description, /viasocket_list_options \(action "slack\/Send_Message", field "channel"\)/)
  assert.deepEqual(JSON.parse(await invoke.list_options({ action: 'slack/Send_Message', field: 'channel', search: 'gen' })).options, [{ label: '#general', value: 'C1' }])
  assert.equal(picker.to('/options')[0].body.auth_id, 'authSECRET')

  const keyed = setup({ flows: [flow('a', 's', 'rowsheets')], connections: [connection('a', { service_id: 'rowsheets' })], options: { options: [{ key: 'Name', label: 'Name', type: 'string', required: false }] } })
  invoke = await tools(keyed.viasocket)
  const [row] = (await search(invoke, { actions: ['google-sheets/Add_New_Row'] })).matches
  assert.equal(row.input.properties.values.additionalProperties, true)
  assert.match(row.input.properties.values.description, /field "values"/)
  assert.deepEqual(JSON.parse(await invoke.list_options({ action: 'google-sheets/Add_New_Row', field: 'values', chosen: { sheet: 'S' } })).options, [{ key: 'Name', label: 'Name', type: 'string', required: false }])
  assert.equal(await invoke.run_action({ action: 'google-sheets/Add_New_Row', input: { sheet: 'S', values: { Name: 'Priya' } } }), '{"sent":true}')
})

test('connect: a link when nothing is connected, then the same tools run once the user has connected', async () => {
  const { viasocket, state, to } = setup()
  const invoke = await tools(viasocket)
  const input = { action: 'slack/Create_Channel', input: { name: 'ops' } }
  assert.match(await invoke.run_action(input), /not connected.*viasocket_connect_app/)
  assert.equal(JSON.parse(await invoke.connect_app({ app: 'slack' })).url, 'https://connect.example/once')
  state.connections.push(connection())
  // Calls made at once enable the app once.
  assert.deepEqual(await Promise.all([invoke.run_action(input), invoke.run_action(input), invoke.connect_app({ app: 'slack' })]), ['{"sent":true}', '{"sent":true}', 'Slack is connected. Its actions can be run.'])
  assert.equal(to('/enable/').length, 1)
})

test('connect: an expired connection is signed in to again in place; a flow of a removed one is passed over', async () => {
  const expired = setup({ flows: [flow()], connections: [connection('authSECRET', { isExpired: true })] })
  let invoke = await tools(expired.viasocket)
  assert.match(await invoke.connect_app({ app: 'slack' }), /has expired/)
  assert.equal(expired.to('/connect-link')[0].body.auth_id, 'authSECRET')

  const removed = setup({ flows: [flow('gone', 'scriOLD')], connections: [connection()] })
  invoke = await tools(removed.viasocket)
  await invoke.run_action({ action: 'slack/Create_Channel', input: { name: 'ops' } })
  assert.match(removed.to('/func/')[0].url, /scriNEW$/)
})

test('connect: with several accounts the user chooses, by a label that names one', async () => {
  const { viasocket, to } = setup({ connections: [connection('authA'), connection('authB'), connection('authC', { connection_label: 'Home' })] })
  const invoke = await tools(viasocket)
  assert.match(await invoke.run_action({ action: 'slack/Create_Channel', input: { name: 'ops' } }), /not connected/)
  assert.deepEqual(JSON.parse(await invoke.connect_app({ app: 'slack' })).accounts, ['Work (1)', 'Work (2)', 'Home'])
  assert.match(await invoke.connect_app({ app: 'slack', account: 'Work (2)' }), /is connected/)
  assert.match(to('/enable/')[0].url, /authB$/)
})

test('no answer carries a script_id or an auth_id, a failed enable included', async () => {
  const fine = setup({ ...connected, jev: 'slack/Send_Message' })
  const failing = setup({ connections: [connection()], enableStatus: 500 })
  const answers = []
  for (const { viasocket } of [fine, failing]) {
    const invoke = await tools(viasocket)
    answers.push(
      await invoke.search_actions({ query: 'send' }),
      await invoke.connect_app({ app: 'slack' }),
      await invoke.list_options({ action: 'slack/Send_Message', field: 'channel' }),
      await invoke.run_action({ action: 'slack/Create_Channel', input: { name: 'ops' } })
    )
  }
  assert.match(answers.at(-1), /failed/)
  assert.doesNotMatch(answers.join('\n'), /SECRET/)
})

const wrappers = {
  'AI SDK': [aiSdk, (all) => Object.entries(all).map(([name, tool]) => [name, (input) => tool.execute(input, { toolCallId: '1', messages: [] })])],
  LangChain: [langchain, (all) => all.map((tool) => [tool.name, (input) => tool.invoke(input)])],
  'OpenAI Agents': [openaiAgents, (all) => all.map((tool) => [tool.name, (input) => tool.invoke({}, JSON.stringify(input))])]
}
for (const [framework, [module, unwrap]] of Object.entries(wrappers))
  test(`${framework}: the four tools, from search to run`, async () => {
    const { viasocket, to } = setup({ ...connected, jev: 'slack/Send_Message' })
    const entries = unwrap(await module.viasocketTools(viasocket, { user: 'user_123', apps: ['slack'] }))
    assert.deepEqual(entries.map(([name]) => name), ['viasocket_search_actions', 'viasocket_connect_app', 'viasocket_list_options', 'viasocket_run_action'])
    const invoke = Object.fromEntries(entries)
    const [match] = JSON.parse(await invoke.viasocket_search_actions({ query: 'post in general' })).matches
    const { options } = JSON.parse(await invoke.viasocket_list_options({ action: match.action, field: 'channel' }))
    assert.equal(await invoke.viasocket_run_action({ action: match.action, input: { channel: options[0].value, text: 'hi' } }), '{"sent":true}')
    assert.deepEqual(to('/func/scriSECRET')[0].body.inputData, { channel: 'C1', text: 'hi' })
  })

const TYPED = {
  key: 'Typed', name: 'Typed', description: 'Typed fields.',
  form: { steps: { root: ['n', 'flag', 'text', 'tags', 'group', 'pairs', 'pick', 'several'], group: ['group.inner'] }, blocks: {
    n: { type: 'number', label: 'N' }, flag: { type: 'boolean', label: 'Flag' }, text: { type: 'string', label: 'Text' },
    tags: { type: 'multiselect', label: 'Tags' }, group: { type: 'input groups', label: 'Group' }, 'group.inner': text('Inner'),
    pairs: { type: 'dictionary', label: 'Pairs' }, pick: { type: 'dropdown', label: 'Pick', options: [{ value: 'a' }] }, several: { type: 'string', label: 'Several', list: true }
  } }
}
const withAction = async (action, run) => {
  APPS.slack.actions.push(action)
  try {
    await run()
  } finally {
    APPS.slack.actions.pop()
  }
}
const turns = async (until) => {
  for (let i = 0; i < 1000 && !until(); i++) await new Promise((resolve) => setImmediate(resolve))
  assert.ok(until())
}

test('actions: an empty list allows nothing, in both modes', async () => {
  const { viasocket } = setup(connected)
  assert.deepEqual(await agentTools(viasocket, { user: 'u', apps: ['slack'], actions: { slack: [] } }), [])
  const invoke = await tools(viasocket, { apps: ['slack'], actions: { slack: [] }, mode: 'search' })
  assert.deepEqual(ids(await search(invoke, { query: 'send a message' })), [])
  assert.match(await invoke.run_action({ action: 'slack/Create_Channel', input: { name: 'x' } }), /Unknown action/)
})

test('search: whatever malformed answer Jev or its setup gives, keywords answer', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const html = () => new Response('<html>oops</html>', { status: 200 })
  const cut = () => new Response(new ReadableStream({ start: (c) => (c.enqueue(new TextEncoder().encode('{"a')), c.error(new TypeError('terminated'))) }), { status: 200 })
  const answers = (value) => (url, _body, reply) => url.endsWith('/func/scriDECIDE') && reply({ answers: value })
  const hooks = [
    (url) => url.endsWith('/decisionmaker/actions') && html(),
    (url) => url.endsWith('/func/scriDECIDE') && html(),
    (url) => url.endsWith('/func/scriDECIDE') && cut(),
    answers(null), answers('text'), answers({ q1: { answer: null } }), answers({ q1: 'text' })
  ]
  for (const hook of hooks) {
    const answer = await search(await tools(setup({ hook }).viasocket), { query: 'dm someone' })
    assert.equal(ids(answer)[0], 'slack/Send_Direct_Message')
    assert.match(answer.notes[0], /by keyword only/)
  }
  for (const q2 of ['text', ['x'], 5, { answer: 5 }]) {
    const answer = await search(await tools(setup({ hook: answers({ q1: { answer: 'slack/Set_Topic' }, q2 }) }).viasocket), { query: 'dm someone' })
    assert.equal(ids(answer)[0], 'slack/Set_Topic')
  }
})

test('search: a Jev setup that hangs costs one search its 15 seconds, not the later ones', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let hangs = true
  const { viasocket, to } = setup({ jev: 'slack/Set_Topic', hook: (url) => (hangs && url.includes('/decisionmaker/enable/') ? new Promise(() => {}) : null) })
  const invoke = await tools(viasocket)
  const first = search(invoke, { query: 'dm someone' })
  await turns(() => to('/decisionmaker/enable/').length === 1)
  t.mock.timers.tick(15_000)
  assert.equal(ids(await first)[0], 'slack/Send_Direct_Message')
  hangs = false
  assert.equal(ids(await search(invoke, { query: 'dm someone' }))[0], 'slack/Set_Topic')
})

test('search: when keywords decide, every app is listed, or named when the list is long', async () => {
  const { viasocket } = setup({ jev: 'slack/Set_Topic' })
  const query = 'channel message topic'
  const plain = await search(await tools(viasocket, { searchStrategy: 'keywords' }), { query })
  assert.ok(ids(plain).every((id) => id.startsWith('slack/')))
  assert.ok(plain.other_actions.includes('google-sheets/Add_New_Row'))
  const madeUp = await search(await tools(setup({ jev: 'slack/Made_Up' }).viasocket), { query })
  assert.ok(madeUp.other_actions.includes('google-sheets/Add_New_Row'))
  assert.match(madeUp.notes[0], /by keyword only/)
  const picked = await search(await tools(viasocket), { query })
  assert.ok(!picked.other_actions.some((id) => id.startsWith('google-sheets/')))
  APPS.big = { id: 'rowbig', name: 'Big', actions: Array.from({ length: 400 }, (_, i) => ({ key: `Some_Long_Name_Of_It_${i}`, name: `Zed ${i}`, description: 'Zed.', form: form({}) })) }
  try {
    const long = await search(await tools(viasocket, { searchStrategy: 'keywords', apps: ['slack', 'big', 'google-sheets'] }), { query })
    assert.ok(!long.other_actions.some((id) => id.startsWith('big/')))
    assert.ok(long.other_actions.includes('google-sheets/Add_New_Row'))
    assert.match(long.notes[1], /the actions of big\./)
  } finally {
    delete APPS.big
  }
})

test('run: a request that gets no answer is told as text, and that the action may have run, in both modes', async () => {
  const failures = [
    () => { throw new TypeError('fetch failed') },
    () => { throw new DOMException('The operation timed out', 'TimeoutError') },
    () => new Response(new ReadableStream({ start: (c) => c.error(new TypeError('terminated')) }), { status: 200 }),
    () => new Response('', { status: 504 })
  ]
  for (const fail of failures) {
    const { viasocket } = setup({ ...connected, hook: (url) => url.includes('/func/') && fail() })
    const [direct] = await agentTools(viasocket, { user: 'u', apps: ['slack'], actions: { slack: ['Create_Channel'] } })
    for (const answer of [await (await tools(viasocket)).run_action({ action: 'slack/Create_Channel', input: { name: 'x' } }), await direct.invoke({ name: 'x' })])
      assert.match(answer, /failed: .*may have run: check before/)
  }
  const refused = setup({ ...connected, hook: (url, _body, reply) => url.includes('/func/') && reply({ message: 'channel_not_found' }, 400) })
  assert.equal(await (await tools(refused.viasocket)).run_action({ action: 'slack/Create_Channel', input: { name: 'x' } }), 'Running the action failed: channel_not_found')
})

test('search: a searchStrategy may be synchronous; one that fails or answers something else leaves keywords', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {})
  const { viasocket } = setup()
  const first = async (searchStrategy) => ids(await search(await tools(viasocket, { searchStrategy }), { query: 'dm someone' }))[0]
  for (const answer of [['slack/Set_Topic'], new Set(['slack/Set_Topic']), 'slack/Set_Topic', [5, null, {}, 'slack/Set_Topic']]) {
    assert.equal(await first(() => answer), 'slack/Set_Topic')
    assert.equal(await first(async () => answer), 'slack/Set_Topic')
  }
  for (const answer of [null, undefined, ['nope'], [{}]]) assert.equal(await first(() => answer), 'slack/Send_Direct_Message')
  assert.equal(warn.mock.callCount(), 0)
  for (const bad of [() => 5, () => ({}), () => { throw new Error('x') }, async () => { throw new Error('x') }]) assert.equal(await first(bad), 'slack/Send_Direct_Message')
  assert.equal(warn.mock.callCount(), 4)
})

test('run: a value of the wrong type is refused before anything runs; numbers and booleans as text are not', () =>
  withAction(TYPED, async () => {
    const { viasocket, to } = setup(connected)
    const { run_action } = await tools(viasocket)
    const run = (input) => run_action({ action: 'slack/Typed', input })
    const wrong = {
      n: ['notnum', true, ' ', [1], {}], flag: ['maybe', 1, []], text: [{ a: 1 }, ['a']], tags: ['a', { a: 1 }, [['a']]],
      group: ['str', ['a'], {}], pairs: ['str', { a: { b: 1 } }], pick: [['a'], { a: 1 }, 'b'], several: ['a', [{ a: 1 }]]
    }
    for (const [name, values] of Object.entries(wrong)) for (const value of values) assert.match(await run({ [name]: value }), new RegExp(`^Not run: "${name}`), JSON.stringify({ [name]: value }))
    for (const name of ['constructor', 'toString']) assert.match(await run({ [name]: 'x' }), /is not a field/)
    assert.match(await run([]), /is an object/)
    assert.equal(to('/func/').length, 0)
    for (const input of [{ n: 0, flag: false, text: 'a', tags: ['a'], group: { inner: 'x' }, pairs: { a: 'b', c: 1 }, pick: 'a' }, { n: '5', flag: 'true', text: 5 }, { n: null, tags: [] }, { several: ['a.com', 'b.com'] }])
      assert.equal(await run(input), '{"sent":true}')
  }))

test('no credential in what the model reads, whatever the server or an app repeats', async () => {
  const echo = 'flow scriSECRET, auth authSECRET'
  const at = (part, answer) => setup({ ...connected, hook: (url, _body, reply) => url.includes(part) && answer(reply) }).viasocket
  const refusal = (reply) => reply({ message: echo }, 400)
  const create = { action: 'slack/Create_Channel', input: { name: 'x' } }
  const list = { action: 'slack/Send_Message', field: 'channel' }
  const direct = async (viasocket) => (await agentTools(viasocket, { user: 'u', apps: ['slack'], actions: { slack: ['Send_Message'] } })).map((tool) => tool.invoke)
  const [run] = await direct(at('/func/', (reply) => reply({ echo })))
  const [failing] = await direct(at('/func/', refusal))
  const [, options] = await direct(at('/options', refusal))
  const answers = [
    await (await tools(at('/func/', refusal))).run_action(create),
    await (await tools(at('/func/', (reply) => reply({ echo })))).run_action(create),
    await (await tools(at('/options', refusal))).list_options(list),
    await (await tools(at('/options', (reply) => reply({ options: [{ label: echo, value: 'C1' }], has_more: false })))).list_options(list),
    await run({ text: 'x' }), await failing({ text: 'x' }), await options({ tool: 'slack_send-message', field: 'channel' })
  ]
  for (const answer of answers) {
    assert.doesNotMatch(answer, /SECRET/)
    assert.match(answer, /flow <script_id>, auth <auth_id>/)
  }
  const expired = setup({ connections: [connection('authSECRET', { isExpired: true })], hook: (url, _body, reply) => url.endsWith('/embed/connect-link') && refusal(reply) })
  assert.doesNotMatch(await (await tools(expired.viasocket)).connect_app({ app: 'slack' }), /authSECRET/)
})

// What follows is answered the same by the Python package: python/tests/test_search_tools.py has the same cases.

test('run: results are compact JSON with text in any language as itself', async () => {
  const { viasocket } = setup({ ...connected, hook: (url, _body, reply) => url.includes('/func/') && reply({ text: 'é नमस्ते 🎉', n: 1 }) })
  assert.equal(await (await tools(viasocket)).run_action({ action: 'slack/Create_Channel', input: { name: 'x' } }), '{"text":"é नमस्ते 🎉","n":1}')
})

test('run: what a failed app says is told, however it says it', async () => {
  const told = async (answer) => {
    const { viasocket } = setup({ ...connected, hook: (url) => url.includes('/func/') && new Response(JSON.stringify(answer), { status: 400 }) })
    return (await (await tools(viasocket)).run_action({ action: 'slack/Create_Channel', input: { name: 'x' } })).replace('Running the action failed: ', '')
  }
  assert.equal(await told({ success: false, errorMsg: 'channel_not_found' }), 'channel_not_found')
  assert.equal(await told({ success: false, errorMsg: { message: 'nested' } }), 'nested')
  assert.equal(await told({ success: false, error: { message: 'first' }, errorMsg: { message: 'second' } }), 'first')
  assert.equal(await told({ message: 'second', errorMsg: 'first' }), 'first')
  assert.match(await told({ error: 'text' }), /^viaSocket responded 400/)
})

test('input that is not an object, and numbers as text', () =>
  withAction(TYPED, async () => {
    const { viasocket } = setup(connected)
    const four = await tools(viasocket, { apps: ['slack'] })
    const [, options] = await agentTools(viasocket, { user: 'u', apps: ['slack'], actions: { slack: ['Send_Message'] } })
    for (const bad of ['abc', 5, true, null, []]) {
      assert.match(await four.search_actions(bad), /^Give a "query"/)
      assert.equal(await four.connect_app(bad), 'Unknown app "": use one of slack.')
      assert.match(await four.run_action(bad), /^Unknown action ""/)
      assert.match(await four.list_options(bad), /^Unknown action ""/)
      assert.equal(await options.invoke(bad), 'Unknown tool "": use one of slack_send-message.')
    }
    assert.match(await four.list_options({ action: 'slack/Send_Message' }), /^"field" is required/)
    const numbers = { 5: true, ' 5 ': true, '+5': true, '.5': true, '5.': true, '-1.5e-3': true, '0x10': false, '1_000': false, '1e': false, nan: false, Infinity: false, '٥': false }
    for (const [n, fine] of Object.entries(numbers)) assert.equal(!(await four.run_action({ action: 'slack/Typed', input: { n } })).startsWith('Not run'), fine, n)
  }))

test('searchStrategy: null is the default', async () => {
  const { viasocket } = setup({ jev: 'slack/Set_Topic' })
  assert.equal(ids(await search(await tools(viasocket, { searchStrategy: null }), { query: 'dm someone' }))[0], 'slack/Set_Topic')
  await assert.rejects(agentTools(viasocket, { user: 'u', apps: ['slack'], mode: '' }), /mode is/)
})
