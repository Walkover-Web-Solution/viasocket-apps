/**
 * `agentTools` in `search` mode: four tools that reach every action of the apps, so the model's context holds the
 * few actions a task needs and not all of them. Search asks Jev, a decision model, which action fits (viaSocket's
 * built-in Decision Maker action), and matches by keyword when it does not answer.
 *
 * Nothing the model reads carries a script_id or an auth_id: both are credentials.
 */

import {
  LOOKUP_PROPERTIES,
  actionInputSchema,
  enabledFlow,
  failureText,
  keepSecrets,
  eventPath,
  loadApp,
  lookupHint,
  lookupValues,
  refusalOf,
  runText
} from './agent-tools.js'
import type { AgentTool, AgentToolsOptions, JsonSchema, LoadedApp, SearchCandidate } from './agent-tools.js'
import type { ViaSocket } from './client.js'
import { ViaSocketError } from './errors.js'
import { rankByKeyword } from './keyword.js'
import type { CatalogAction, Flow } from './types.js'

const SEARCH = 'viasocket_search_actions'
const CONNECT = 'viasocket_connect_app'
const LIST_OPTIONS = 'viasocket_list_options'
const RUN = 'viasocket_run_action'

/** The built-in action that runs Jev; its version is pinned because the input below is written for it. */
const DECISION = { app: 'decisionmaker', action: 'Decision_Maker', version: 'v6' }
/** Decision Maker is enabled once per user, for this id plus theirs: viaSocket limits the rate of each flow, and it stays out of the user's own flows. */
const SEARCH_USER = 'viasocket-tools-search'
/** Past this, keywords answer. */
const DECISION_TIMEOUT_MS = 15_000
/** Out of credits: how long searches go straight to keywords. */
const NO_CREDITS_PAUSE_MS = 5 * 60_000
/** The same after this many failed searches in a row, for a short while: one failure costs one search only. */
const FAILURES = 3
const FAILURES_PAUSE_MS = 30_000
/** Jev takes 255 options in one question, one of them "none"; more actions are more questions of the same call. */
const MAX_CHOICES = 254
/** Four full questions stay inside the 64,000 tokens of one call. */
const MAX_QUESTIONS = 4
const NONE = 'none'
const MAX_DESCRIPTION = 200
const MATCHES = 3
/** Exact ids one search call answers. */
const MAX_EXACT = 5
/** The best match always has its schema; the others while they fit, left out whole and never cut in the middle. */
const MAX_SEARCH_RESULT = 8_000
/** The ids of the other actions, when only keywords answered and every app may hold the right one. */
const MAX_OTHERS = 8_000

type Entry = SearchCandidate & { key: string; name: string; app: LoadedApp; action: CatalogAction }

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)

/** Every entry, best keyword match first. */
const byKeyword = (query: string, entries: Entry[]): Entry[] =>
  rankByKeyword(query, entries, ({ name, app, description }) => ({ name: `${name} ${app.slug}`, description })).map(({ item }) => item)

interface DecisionState {
  scriptId?: Promise<string>
  failures: number
  failedAt: number
  pausedUntil: number
}
/** Per client: the script_id Decision Maker runs on, and whether it is left alone for now. */
const decisions = new WeakMap<ViaSocket, Map<string, DecisionState>>()

type Answers = Record<string, { answer?: unknown; confidence?: unknown } | undefined>

/**
 * The actions Jev picks for the query, surest first: none when nothing fits, null when it did not answer.
 * Candidates come best keyword match first, so the last ones are those left out when there are too many.
 */
async function byDecision(viasocket: ViaSocket, searcher: string, query: string, candidates: SearchCandidate[]): Promise<string[] | null> {
  const states = decisions.get(viasocket) ?? new Map<string, DecisionState>()
  decisions.set(viasocket, states)
  const state = states.get(searcher) ?? { failures: 0, failedAt: 0, pausedUntil: 0 }
  states.set(searcher, state)
  if (state.pausedUntil > Date.now()) return null

  const startedAt = Date.now()
  const questions: Array<[instructions: string, choices: SearchCandidate[]]> = []
  for (let from = 0; from < candidates.length && questions.length < MAX_QUESTIONS; from += MAX_CHOICES)
    questions.push(['Which action does what this search query asks for?', candidates.slice(from, from + MAX_CHOICES)])
  // Several groups give several picks; one group is asked for a second task by itself.
  if (questions.length === 1) questions.push(['If this search query asks for two different things, which action does the second thing?', questions[0][1]])
  const input = {
    user_message: query,
    question_type: 'choice',
    question_count: String(questions.length),
    questions: Object.fromEntries(
      questions.flatMap(([instructions, choices], index) => [
        [`q${index + 1}_key`, `q${index + 1}`],
        [`q${index + 1}_instructions`, instructions],
        [
          `q${index + 1}_criteria`,
          { ...Object.fromEntries(choices.map(({ id, description }) => [id, description])), [NONE]: 'None of these actions does it.' }
        ]
      ])
    )
  }

  let over = false
  let used: Promise<string> | undefined
  const run = async () => {
    const user = viasocket.user(`${SEARCH_USER}-${searcher}`)
    const scriptId = (state.scriptId ??= user
      .findEnabled(DECISION.app)
      .then(async (found) => found ?? (await user.enable(DECISION.app, 'NoAuth')).scriptId))
    used = scriptId
    try {
      const id = await scriptId
      // Keywords have answered: the run would only cost credits.
      if (over) throw new Error('it took too long')
      const result = await viasocket.runAction<{ answers?: Answers }>(id, DECISION.action, input, { version: DECISION.version })
      if (typeof result?.answers?.q1?.answer !== 'string') throw new ViaSocketError('it answered without a choice', { status: null })
      return result.answers
    } catch (error) {
      // The flow may be gone: the next run looks for it again.
      if (state.scriptId === scriptId) state.scriptId = undefined
      throw error
    }
  }
  const outOfCredits = (error: unknown) => error instanceof ViaSocketError && error.status === 402
  // Asked again at once, it would refuse again.
  const refused = (error: unknown) => outOfCredits(error) || (error instanceof ViaSocketError && error.status === 429)
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error('it took too long')), DECISION_TIMEOUT_MS)))
  try {
    const once = run().catch((error) => {
      if (over || refused(error)) throw error
      return run()
    })
    const answers = await Promise.race([once, late])
    state.failures = 0
    const picks = questions
      .map((_, index) => answers[`q${index + 1}`])
      .filter((one) => typeof one?.answer === 'string' && one.answer !== NONE)
      .map((one) => ({ id: String(one?.answer), confidence: Number(one?.confidence) || 0 }))
    // The second task of a query stays second, however sure Jev is of it.
    if (candidates.length > MAX_CHOICES) picks.sort((a, b) => b.confidence - a.confidence)
    return picks.map(({ id }) => id)
  } catch (error) {
    // Kept, a setup that hangs would hold up every later search too.
    if (state.scriptId === used) state.scriptId = undefined
    // Searches that ran at the same time and failed together are one failure.
    if (startedAt >= state.failedAt) {
      state.failures += 1
      state.failedAt = Date.now()
    }
    if (outOfCredits(error) || state.failures >= FAILURES) {
      const pause = outOfCredits(error) ? NO_CREDITS_PAUSE_MS : FAILURES_PAUSE_MS
      state.failures = 0
      state.pausedUntil = Date.now() + pause
      console.warn(`viaSocket: action search uses keywords only for ${pause / 1000} seconds: ${(error as Error)?.message}`)
    }
    return null
  } finally {
    over = true
    clearTimeout(timer)
  }
}

/** A number as text, in the forms JavaScript and Python both read. */
const NUMBER = /^\s*[+-]?([0-9]+\.?[0-9]*|\.[0-9]+)(e[+-]?[0-9]+)?\s*$/i

/** Why a value cannot be the field's, or null. A number or boolean as text is let through: viaSocket reads it. */
function mistyped(field: JsonSchema, value: unknown): string | null {
  if (field.type === 'array') {
    if (!Array.isArray(value)) return 'must be a list'
    return value.some((one) => mistyped((field.items ?? {}) as JsonSchema, one)) ? 'must be a list of plain values' : null
  }
  if (field.type === 'object') {
    if (!isObject(value)) return 'must be an object'
    const each = isObject(field.additionalProperties) ? field.additionalProperties : null
    return each && Object.values(value).some((one) => one !== null && mistyped(each, one)) ? 'must be an object of plain values' : null
  }
  if (Array.isArray(value) || (isObject(value) && !field.enum)) return 'must be one plain value, not a list or an object'
  if (field.type === 'number' && !(typeof value === 'string' ? NUMBER.test(value) : Number.isFinite(value))) return 'must be a number'
  if (field.type === 'boolean' && !/^(true|false)$/i.test(String(value))) return 'must be true or false'
  return null
}

/** What is wrong with an input, against the action's schema: the model API checked only that it is an object. */
function problems(schema: JsonSchema, input: Record<string, unknown>, at = ''): string[] {
  const properties = (schema.properties ?? {}) as Record<string, JsonSchema>
  const found: string[] = []
  for (const name of (schema.required ?? []) as string[])
    if (input[name] === undefined || input[name] === null || input[name] === '') found.push(`"${at}${name}" is required`)
  for (const [name, value] of Object.entries(input)) {
    // Own ones only: every object has a "constructor".
    const field = Object.hasOwn(properties, name) ? properties[name] : undefined
    if (!field) {
      found.push(`"${at}${name}" is not a field`)
      continue
    }
    if (value === undefined || value === null || value === '') continue
    const type = mistyped(field, value)
    if (type) {
      found.push(`"${at}${name}" ${type}`)
      continue
    }
    const allowed = (field.enum ?? (field.items as JsonSchema | undefined)?.enum) as unknown[] | undefined
    if (allowed)
      for (const one of Array.isArray(value) ? value : [value])
        if (!allowed.some((choice) => String(choice) === String(one)))
          found.push(`"${at}${name}" is one of ${allowed.map((choice) => JSON.stringify(choice)).join(', ')}`)
    if (field.properties && isObject(value)) found.push(...problems(field, value, `${at}${name}.`))
  }
  return found
}

/** Enabling twice leaves two flows for one app, so calls made at once share one. */
const enabling = new WeakMap<ViaSocket, Map<string, Promise<unknown>>>()

export function searchTools(viasocket: ViaSocket, options: AgentToolsOptions): AgentTool[] {
  const slugs = [...new Set(options.apps ?? [])]
  if (!slugs.length) return []
  const user = viasocket.user(options.user)
  const secrets = keepSecrets()
  const listFlows = async () => {
    const all = await user.listFlows()
    all.forEach(secrets.flow)
    return all
  }

  /** The apps that could be read, and why the others could not. Read when a tool first needs them, then kept by the client. */
  const load = async (only: string[] = slugs) => {
    const read = await Promise.allSettled(only.map((slug) => loadApp(viasocket, user, slug, options.actions?.[slug])))
    const apps: LoadedApp[] = []
    const unread: string[] = []
    read.forEach((result, index) => {
      if (result.status === 'fulfilled') apps.push(result.value)
      else unread.push(`${only[index]}: ${(result.reason as Error)?.message ?? 'could not be read'}`)
    })
    return { apps, unread }
  }

  const entriesOf = (app: LoadedApp): Entry[] => {
    const taken = new Set<string>()
    return app.actions.flatMap((action) => {
      const listed = app.listed.get(action.action_id)
      // An action that waits answers only a placeholder here: offered when the product names it, never found by itself.
      if (listed?.pauses && !options.actions?.[app.slug]) return []
      let key = listed?.key ?? action.key ?? eventPath(action.name)
      if (taken.has(key)) key = action.action_id
      taken.add(key)
      const text = action.description || action.name
      const description = text.length > MAX_DESCRIPTION ? `${text.slice(0, MAX_DESCRIPTION)}…` : text
      return [{ id: `${app.slug}/${key}`, key, name: action.name, description, app, action }]
    })
  }

  const inputOf = ({ id, app, action }: Entry) =>
    actionInputSchema(action.input_schema, (field, keyed) =>
      lookupHint(app.name, `${LIST_OPTIONS} (action "${id}", field "${field}")`, keyed)
    )

  /** The action a model named, among the allowed ones only. */
  const findAction = async (named: unknown): Promise<Entry | string> => {
    const id = typeof named === 'string' ? named : ''
    const slug = slugs.find((one) => id.toLowerCase().startsWith(`${one.toLowerCase()}/`))
    const unknown = `Unknown action "${id}". Find its id with ${SEARCH}.`
    if (!slug) return unknown
    const { apps, unread } = await load([slug])
    if (!apps.length) return unread[0] ?? unknown
    return entriesOf(apps[0]).find((entry) => entry.id.toLowerCase() === id.toLowerCase()) ?? unknown
  }

  /** The app's flow, enabling it when the user has exactly one live connection; null when they must act first. */
  const flows = new Map<string, Flow | { id: string; authId: string }>()
  const enable = async (app: LoadedApp, authId: string) => {
    const running = enabling.get(viasocket) ?? new Map<string, Promise<unknown>>()
    enabling.set(viasocket, running)
    const name = JSON.stringify([options.user, app.slug])
    const started = (running.get(name) ??
      (async () => {
        const already = enabledFlow((await listFlows()).filter((one) => !app.requiresAuth || one.authId === authId), app.serviceId)
        if (already) return already
        const { scriptId } = await user.enable(app.slug, authId)
        return { id: scriptId, authId }
      })()) as Promise<{ id: string; authId: string }>
    running.set(name, started)
    try {
      const flow = await started
      secrets.flow(flow)
      flows.set(app.slug, flow)
      return flow
    } finally {
      if (running.get(name) === started) running.delete(name)
    }
  }
  const connectionsOf = async (app: LoadedApp) => {
    const all = await user.listConnections()
    all.forEach((one) => secrets.connection(one.id))
    return all.filter((one) => one.service_id === app.serviceId)
  }
  /** Whether the user can act in the app now, from their connections and flows as they are this moment. */
  const stateOf = async (app: LoadedApp) => {
    const [connections, all] = await Promise.all([connectionsOf(app), listFlows()])
    const live = connections.filter((one) => !one.isExpired)
    // A flow outlives its connection, so one on a live connection comes first.
    const flow = enabledFlow(all.filter((one) => live.some(({ id }) => id === one.authId)), app.serviceId)
    return { connections, live, flow, anyFlow: enabledFlow(all, app.serviceId) }
  }
  const flowFor = async (app: LoadedApp) => {
    const kept = flows.get(app.slug)
    if (kept) return kept
    if (!app.requiresAuth) return enable(app, 'NoAuth')
    const { connections, live, flow, anyFlow } = await stateOf(app)
    const found = flow ?? (connections.length ? null : anyFlow)
    if (found) {
      flows.set(app.slug, found)
      return found
    }
    return live.length === 1 ? enable(app, live[0].id) : null
  }
  const notConnected = (app: LoadedApp) => `${app.name} is not connected for this user. Call ${CONNECT} with app "${app.slug}", then try again.`

  /** A refusal is the tool's answer, not the end of the agent's run. */
  const answering =
    (what: string, run: (input: Record<string, unknown>) => Promise<string>) =>
    async (input: Record<string, unknown>): Promise<string> => {
      try {
        return await run(input ?? {})
      } catch (error) {
        const why = failureText(error)
        if (why === null) throw error
        return `${what} failed: ${secrets.hide(why)}`
      }
    }

  /** The ids the product's own ranking answers; null, so keywords decide, when it fails or answers something else. */
  const byOwn = async (strategy: Exclude<AgentToolsOptions['searchStrategy'], string | undefined>, query: string, candidates: SearchCandidate[]) => {
    try {
      const answer: unknown = await strategy(query, candidates)
      if (answer === null || answer === undefined) return null
      return typeof answer === 'string' ? [answer] : [...(answer as Iterable<unknown>)]
    } catch (error) {
      console.warn(`viaSocket: searchStrategy failed, so keywords decide: ${(error as Error)?.message ?? error}`)
      return null
    }
  }

  const rank = async (query: string, entries: Entry[]): Promise<{ matches: Entry[]; note?: string; everyApp?: boolean }> => {
    const keyword = byKeyword(query, entries)
    // So few are all shown: there is nothing to pick.
    if (keyword.length <= MATCHES) return { matches: keyword }
    const candidates = keyword.map(({ id, description }) => ({ id, description }))
    let ids: unknown[] | null = null
    if (typeof options.searchStrategy === 'function') ids = await byOwn(options.searchStrategy, query, candidates)
    else if (options.searchStrategy !== 'keywords') ids = await byDecision(viasocket, options.user, query, candidates)
    const byId = new Map<unknown, Entry>(entries.map((entry) => [entry.id, entry]))
    const picked = (ids ?? []).map((id) => byId.get(id)).filter((entry): entry is Entry => entry !== undefined)
    const matches = [...new Set([...picked, ...keyword])].slice(0, MATCHES)
    // Keywords alone also decided when every id picked was made up.
    if (!ids || (ids.length && !picked.length))
      return { matches, note: 'Matched by keyword only: when none of these fits, look for a better id in other_actions.', everyApp: true }
    return ids.length ? { matches } : { matches, note: 'Probably no action does this: these matches are only the closest by keyword.' }
  }

  const appField = { enum: slugs, description: 'The app.' }
  const actionField = { type: 'string', description: `The action's id from ${SEARCH}, such as "slack/Send_Message".` }

  return [
    {
      name: SEARCH,
      description: `Finds actions in the user's apps (${slugs.join(', ')}) by what they do. Answers the best matches, each with its id and the JSON Schema of its input, and the ids of the other actions of those apps. Call it before ${RUN}; when a better id is among the others, call it again with that id in "actions" to read its schema.`,
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'One task in plain words, with the app when known: "send a direct message on Slack". No personal data.' },
          app: { ...appField, description: 'Only this app.' },
          actions: { type: 'array', items: { type: 'string' }, description: `Exact action ids to read the schemas of, instead of a query. At most ${MAX_EXACT}.` }
        }
      },
      invoke: answering('Searching actions', async (input) => {
        const exact = Array.isArray(input.actions) ? input.actions.slice(0, MAX_EXACT) : []
        const query = String(input.query ?? '').trim()
        if (!exact.length && !query) return 'Give a "query", or action ids in "actions".'
        const matches: Entry[] = []
        const notes: string[] = []
        let entries: Entry[] = []
        let everyApp = false
        if (exact.length) {
          for (const found of await Promise.all(exact.map(findAction))) typeof found === 'string' ? notes.push(found) : matches.push(found)
        } else {
          const { apps, unread } = await load(slugs.includes(String(input.app)) ? [String(input.app)] : slugs)
          notes.push(...unread)
          entries = apps.flatMap(entriesOf)
          const ranked = await rank(query, entries)
          matches.push(...ranked.matches)
          if (ranked.note) notes.push(ranked.note)
          everyApp = ranked.everyApp ?? false
        }
        let size = 0
        const shown = matches.map((entry, index) => {
          const schema = inputOf(entry)
          const length = JSON.stringify(schema).length
          const fits = index === 0 || size + length <= MAX_SEARCH_RESULT
          if (fits) size += length
          return {
            action: entry.id,
            description: entry.action.description || entry.name,
            ...(fits ? { input: schema } : { input_left_out: `Too long to show here: call ${SEARCH} with actions ["${entry.id}"].` })
          }
        })
        const apps = new Set(matches.map((entry) => entry.app.slug))
        const idsOf = (slug: string) => entries.filter((entry) => entry.app.slug === slug && !matches.includes(entry)).map((entry) => entry.id)
        const others = [...apps].flatMap(idsOf)
        if (everyApp) {
          // Keywords can miss the right app altogether, so the other apps are listed too, or at least named.
          const left: string[] = []
          for (const slug of new Set(entries.map((entry) => entry.app.slug))) {
            if (apps.has(slug)) continue
            const more = idsOf(slug)
            if (JSON.stringify([...others, ...more]).length <= MAX_OTHERS) others.push(...more)
            else left.push(slug)
          }
          if (left.length) notes.push(`Not listed here: the actions of ${left.join(', ')}. When the task is for one of these, search again with its "app".`)
        }
        return JSON.stringify({ matches: shown, ...(others.length ? { other_actions: others } : {}), ...(notes.length ? { notes } : {}) })
      })
    },
    {
      name: CONNECT,
      description: `Tells whether the user has connected an app, and gives the link to connect it when they have not. Show the user the link; once they say it is done, carry on. Call it when a tool says an app is not connected.`,
      parameters: {
        type: 'object',
        properties: {
          app: appField,
          account: { type: 'string', description: 'With several accounts connected: the label of the one the user chose.' }
        },
        required: ['app']
      },
      invoke: answering('Connecting', async (input) => {
        const slug = String(input.app ?? '')
        if (!slugs.includes(slug)) return `Unknown app "${slug}": use one of ${slugs.join(', ')}.`
        const { apps, unread } = await load([slug])
        const app = apps[0]
        if (!app) return unread[0]
        const connected = `${app.name} is connected. Its actions can be run.`
        if (!app.requiresAuth) {
          await flowFor(app)
          return connected
        }
        const link = async (why: string, authId?: string) => {
          const { url, expiresAt } = await user.connectLink(slug, authId ? { authId } : {})
          return JSON.stringify({ connected: false, message: `${why} Ask the user to open this link; it works once.`, url, expires_at: expiresAt })
        }
        flows.delete(app.slug)
        const { connections, live, flow } = await stateOf(app)
        if (flow) return connected
        if (!live.length)
          return connections.length
            ? link(`The user's ${app.name} connection has expired.`, connections[0].id)
            : link(`${app.name} is not connected for this user.`)
        // Two accounts can carry one label; numbered, each can be named.
        const labels = live.map((one, index) => {
          const label = one.connection_label || app.name
          return live.some((other, at) => at !== index && (other.connection_label || app.name) === label) ? `${label} (${index + 1})` : label
        })
        const chosen = live.length === 1 ? live[0] : live[labels.indexOf(String(input.account ?? ''))]
        if (!chosen)
          return JSON.stringify({ connected: false, message: `Ask the user which ${app.name} account to use, then call this again with "account".`, accounts: labels })
        await enable(app, chosen.id)
        return connected
      })
    },
    {
      name: LIST_OPTIONS,
      description: `Lists the values a field of an action accepts (a channel, a sheet, a list), or the fields inside it, read from the user's own account. Call it before filling a field whose description names this tool; send the value, show the label.`,
      parameters: { type: 'object', properties: { action: actionField, ...LOOKUP_PROPERTIES }, required: ['action', 'field'] },
      invoke: answering('Listing values', async (input) => {
        const found = await findAction(input.action)
        if (typeof found === 'string') return found
        const flow = await flowFor(found.app)
        return flow ? secrets.hide(await lookupValues(user, found.app, found.action, flow.authId, input)) : notConnected(found.app)
      })
    },
    {
      name: RUN,
      description: `Runs one action in the user's own account and answers its result. Read the action's input schema with ${SEARCH} first.`,
      parameters: {
        type: 'object',
        properties: { action: actionField, input: { type: 'object', description: "The action's input, following its schema." } },
        required: ['action', 'input']
      },
      invoke: answering('Running the action', async (input) => {
        const found = await findAction(input.action)
        if (typeof found === 'string') return found
        let fields: unknown = input.input ?? {}
        // Some models send an open object as JSON text.
        if (typeof fields === 'string') {
          try {
            fields = JSON.parse(fields)
          } catch {
            // Not JSON: refused below.
          }
        }
        if (!isObject(fields)) return '"input" is an object: the fields of the action, by name.'
        const schema = inputOf(found)
        const wrong = problems(schema, fields)
        if (wrong.length) return `Not run: ${wrong.join('; ')}. The input's schema: ${JSON.stringify(schema)}`
        const flow = await flowFor(found.app)
        if (!flow) return notConnected(found.app)
        const refusal = await refusalOf(options, found.id, fields)
        if (refusal) return refusal
        return runText(viasocket, 'Running the action', flow.id, found.action.action_version_id, fields, secrets)
      })
    }
  ]
}
