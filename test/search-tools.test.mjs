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

function setup({ flows = [], connections = [], found = [], enableStatus = 200, options, hook } = {}) {
  const calls = []
  const state = { flows: [...flows], connections: [...connections] }
  const reply = (data, status = 200) =>
    new Response(JSON.stringify(status < 400 ? { success: true, data } : { success: false, ...data }), { status, headers: { 'Content-Type': 'application/json' } })
  const fetchImpl = async (address, init = {}) => {
    const url = String(address)
    const body = init.body ? JSON.parse(init.body) : undefined
    calls.push({ url, method: init.method, body, token: init.headers?.authorization })
    const special = await hook?.(url, body, reply)
    if (special) return special
    // Like the real one: every app's actions, in no envelope.
    if (url.includes('/plugins/actions/search?')) {
      if (typeof found === 'number') return new Response('{"error":"down"}', { status: found })
      const keys = typeof found === 'function' ? found(new URL(url).searchParams.get('query')) : found
      return new Response(JSON.stringify({ data: keys.map((key) => ({ type: 'action', action_id: `id-${key}`, key })) }), { status: 200 })
    }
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

test('search: the catalog is asked once, without a token, and what it finds in the allowed apps comes first', async () => {
  const { viasocket, to, calls } = setup({ found: ['Not_Ours', 'Set_Topic', 'Ask_Approval', 'Huge'] })
  const answer = await search(await tools(viasocket), { query: 'dm someone on slack' })
  assert.deepEqual(ids(answer), ['slack/Set_Topic', 'google-sheets/Huge', 'slack/Send_Direct_Message'])
  assert.deepEqual(answer.matches[0].input.required, ['topic'])
  assert.ok(answer.other_actions.includes('slack/Create_Channel'))
  assert.equal(answer.notes, undefined)
  const [asked, ...again] = to('/actions/search')
  assert.equal(again.length, 0)
  assert.equal(asked.token, undefined)
  assert.equal(asked.url, 'https://plug-service.viasocket.com/api/v1/plugins/actions/search?query=dm+someone+on+slack&type=action&limit=100')
  assert.ok(!calls.some((call) => /\/enable\/|\/func\//.test(call.url)))
})

test('search: keywords decide, and say so, when the catalog finds nothing of the allowed apps or fails', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {})
  const late = (url) => {
    if (url.includes('/actions/search')) throw new DOMException('The operation timed out', 'TimeoutError')
  }
  const garbled = (url) => (url.includes('/actions/search') ? new Response('{"data":"?"}', { status: 200 }) : undefined)
  for (const [given, warnings] of [[{ found: [] }, 0], [{ found: ['Not_Ours'] }, 0], [{ found: 500 }, 1], [{ hook: late }, 1], [{ hook: garbled }, 1]]) {
    warn.mock.resetCalls()
    const answer = await search(await tools(setup(given).viasocket), { query: 'dm someone on slack' })
    assert.equal(ids(answer)[0], 'slack/Send_Direct_Message')
    assert.match(answer.notes[0], /by keyword only/)
    assert.equal(warn.mock.callCount(), warnings)
  }
})

test('search: an app searched alone is asked for by name only when other apps filled the answer', async () => {
  const others = Array(100).fill('Not_Ours')
  const asked = async (found, options, input = {}) => {
    const { viasocket, to } = setup({ found })
    const answer = await search(await tools(viasocket, options), { query: 'set it', ...input })
    return [ids(answer)[0], ...to('/actions/search').map((call) => new URL(call.url).searchParams.get('query'))]
  }
  const named = (query) => (query.startsWith('Slack ') ? ['Set_Topic'] : others)
  assert.deepEqual(await asked(named, { apps: ['slack'] }), ['slack/Set_Topic', 'set it', 'Slack set it'])
  assert.deepEqual(await asked(named, {}, { app: 'slack' }), ['slack/Set_Topic', 'set it', 'Slack set it'])
  assert.deepEqual((await asked(named, {})).slice(1), ['set it'])
  assert.deepEqual((await asked([...others.slice(1), 'Create_Channel'], { apps: ['slack'] })), ['slack/Create_Channel', 'set it'])
  assert.deepEqual((await asked(['Not_Ours'], { apps: ['slack'] })).slice(1), ['set it'])
})

test('search: a long query is cut to what the catalog takes, never inside a character', async () => {
  const { viasocket, to } = setup({ found: ['Set_Topic'] })
  await search(await tools(viasocket), { query: '😀'.repeat(300) })
  assert.equal(new URL(to('/actions/search')[0].url).searchParams.get('query'), '😀'.repeat(200))
})

test('search: an app with few actions shows them all without asking the catalog', async () => {
  const { viasocket, to } = setup({ found: ['Huge'] })
  await search(await tools(viasocket, { apps: ['google-sheets'] }), { query: 'x' })
  assert.equal(to('/actions/search').length, 0)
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

test('search: searchStrategy is keywords alone or a function of your own, and nothing else', async () => {
  const { viasocket, to } = setup({ found: ['Set_Topic'] })
  const plain = await search(await tools(viasocket, { searchStrategy: 'keywords' }), { query: 'dm someone' })
  assert.equal(ids(plain)[0], 'slack/Send_Direct_Message')
  assert.match(plain.notes[0], /by keyword only/)
  for (const other of ['magic', 'jev']) await assert.rejects(tools(viasocket, { searchStrategy: other }), /searchStrategy is "catalog"/)
  const ranked = await search(await tools(viasocket, { searchStrategy: async (_query, all) => [all.find((one) => one.id.endsWith('Huge')).id] }), { query: 'send' })
  assert.equal(ids(ranked)[0], 'google-sheets/Huge')
  const nothing = await search(await tools(viasocket, { searchStrategy: () => [] }), { query: 'book a flight' })
  assert.match(nothing.notes[0], /Probably no action does this/)
  const madeUp = await search(await tools(viasocket, { searchStrategy: () => ['slack/Made_Up'] }), { query: 'dm someone' })
  assert.equal(ids(madeUp)[0], 'slack/Send_Direct_Message')
  assert.match(madeUp.notes[0], /by keyword only/)
  assert.equal(to('/actions/search').length, 0)
})

test('search: exact ids, one app, a schema left out whole, a waiting action never found, a bad app noted', async () => {
  const { viasocket } = setup({ found: ['Huge'] })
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
  const fine = setup({ ...connected, found: ['Send_Message'] })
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
    const { viasocket, to } = setup({ ...connected, found: ['Send_Message'] })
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
test('actions: an empty list allows nothing, in both modes', async () => {
  const { viasocket } = setup(connected)
  assert.deepEqual(await agentTools(viasocket, { user: 'u', apps: ['slack'], actions: { slack: [] } }), [])
  const invoke = await tools(viasocket, { apps: ['slack'], actions: { slack: [] }, mode: 'search' })
  assert.deepEqual(ids(await search(invoke, { query: 'send a message' })), [])
  assert.match(await invoke.run_action({ action: 'slack/Create_Channel', input: { name: 'x' } }), /Unknown action/)
})

test('search: whatever malformed answer the catalog gives, keywords answer', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const cut = () => new Response(new ReadableStream({ start: (c) => (c.enqueue(new TextEncoder().encode('{"a')), c.error(new TypeError('terminated'))) }), { status: 200 })
  const says = (body) => () => new Response(body, { status: 200 })
  for (const answerWith of [cut, ...['<html>oops</html>', '', 'null', '[]', '{}', '{"data":null}', '{"data":"text"}', '{"data":[null]}', '{"data":[{}]}'].map(says)]) {
    const answer = await search(await tools(setup({ hook: (url) => url.includes('/actions/search') && answerWith() }).viasocket), { query: 'dm someone' })
    assert.equal(ids(answer)[0], 'slack/Send_Direct_Message')
    assert.match(answer.notes[0], /by keyword only/)
  }
})

test('search: a catalog that hangs is given up on', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const limit = t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort(new DOMException('The operation timed out', 'TimeoutError')))
  const { viasocket } = setup({ found: ['Set_Topic'] })
  const answering = viasocket.transport
  viasocket.transport = async (url, init) => (init.signal?.throwIfAborted(), answering(url, init))
  assert.equal(ids(await search(await tools(viasocket), { query: 'dm someone' }))[0], 'slack/Send_Direct_Message')
  assert.deepEqual(limit.mock.calls.map((call) => call.arguments), [[5_000]])
})

test('search: when keywords decide, every app is listed, or named when the list is long', async () => {
  const { viasocket } = setup({ found: ['Set_Topic'] })
  const query = 'channel message topic'
  const plain = await search(await tools(viasocket, { searchStrategy: 'keywords' }), { query })
  assert.ok(ids(plain).every((id) => id.startsWith('slack/')))
  assert.ok(plain.other_actions.includes('google-sheets/Add_New_Row'))
  const none = await search(await tools(setup().viasocket), { query })
  assert.ok(none.other_actions.includes('google-sheets/Add_New_Row'))
  assert.match(none.notes[0], /by keyword only/)
  const picked = await search(await tools(viasocket), { query })
  assert.ok(!picked.other_actions.some((id) => id.startsWith('google-sheets/')))
  assert.deepEqual(picked.notes, ['Not listed here: the actions of google-sheets. When the task is for one of these, search again with its "app".'])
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
  const { viasocket } = setup({ found: ['Set_Topic'] })
  assert.equal(ids(await search(await tools(viasocket, { searchStrategy: null }), { query: 'dm someone' }))[0], 'slack/Set_Topic')
  await assert.rejects(agentTools(viasocket, { user: 'u', apps: ['slack'], mode: '' }), /mode is/)
})
