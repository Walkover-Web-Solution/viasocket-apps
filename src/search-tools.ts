/**
 * `agentTools` in `search` mode: four tools that reach every action of the apps, so the model's context holds the
 * few actions a task needs and not all of them. Search asks viaSocket's catalog which actions fit, and matches by
 * keyword for what the catalog does not find.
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
import { request } from './http.js'
import { rankByKeyword } from './keyword.js'
import type { CatalogAction, Flow } from './types.js'

const SEARCH = 'viasocket_search_actions'
const CONNECT = 'viasocket_connect_app'
const LIST_OPTIONS = 'viasocket_list_options'
const RUN = 'viasocket_run_action'

/** Public, no token: the actions of every app matching a query, best first. It cannot be narrowed to some apps, so the most it gives is asked for. */
const CATALOG_SEARCH = 'https://plug-service.viasocket.com/api/v1/plugins/actions/search'
const CATALOG_LIMIT = 100
/** Longer queries are refused. */
const CATALOG_MAX_QUERY = 200
/** Past this, keywords answer. */
const CATALOG_TIMEOUT_MS = 5_000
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

/**
 * The ids of the entries the catalog finds for the query, best first. Null, so keywords decide, when it fails or finds
 * none of them: it looks for the query's own words, so finding nothing does not mean that no action fits.
 */
async function byCatalog(viasocket: ViaSocket, query: string, entries: Entry[]): Promise<string[] | null> {
  const byActionId = new Map(entries.map((entry) => [entry.action.action_id, entry.id]))
  const signal = AbortSignal.timeout(CATALOG_TIMEOUT_MS)
  const ask = async (words: string) => {
    const params = new URLSearchParams({ query: [...words].slice(0, CATALOG_MAX_QUERY).join(''), type: 'action', limit: String(CATALOG_LIMIT) })
    const { data } = await request<{ data?: Array<{ action_id?: string }> }>({ method: 'GET', url: `${CATALOG_SEARCH}?${params}`, fetchImpl: viasocket.transport, signal })
    const rows = data?.data ?? []
    return { ids: rows.flatMap((row) => byActionId.get(row.action_id ?? '') ?? []), full: rows.length >= CATALOG_LIMIT }
  }
  try {
    let { ids, full } = await ask(query)
    // Other apps filled the answer: an app searched alone is asked for by name. Not at first, as its name can worsen the order.
    const names = new Set(entries.map((entry) => entry.app.name))
    if (!ids.length && full && names.size === 1) ({ ids } = await ask(`${[...names][0]} ${query}`))
    return ids.length ? ids : null
  } catch (error) {
    console.warn(`viaSocket: the catalog search failed, so keywords decide: ${(error as Error)?.message ?? error}`)
    return null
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
    else if (options.searchStrategy !== 'keywords') ids = await byCatalog(viasocket, query, entries)
    const byId = new Map<unknown, Entry>(entries.map((entry) => [entry.id, entry]))
    const picked = (ids ?? []).map((id) => byId.get(id)).filter((entry): entry is Entry => entry !== undefined)
    const matches = [...new Set([...picked, ...keyword])].slice(0, MATCHES)
    // Keywords alone also decided when every id picked was made up.
    if (!ids || (ids.length && !picked.length))
      return { matches, note: 'Matched by keyword only: when none of these fits, look for a better id in other_actions. When none is there either, perhaps no action does this.', everyApp: true }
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
          query: { type: 'string', description: 'One task in a few words, without its details: what to do, and the app when known: "send a direct message on Slack". No personal data.' },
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
        // The right app can be missed altogether, so no allowed app goes unmentioned: listed when keywords decided, else named.
        const left: string[] = []
        for (const slug of new Set(entries.map((entry) => entry.app.slug))) {
          if (apps.has(slug)) continue
          const more = idsOf(slug)
          if (everyApp && JSON.stringify([...others, ...more]).length <= MAX_OTHERS) others.push(...more)
          else left.push(slug)
        }
        if (left.length) notes.push(`Not listed here: the actions of ${left.join(', ')}. When the task is for one of these, search again with its "app".`)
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
