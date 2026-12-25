/**
 * The actions of apps a user connected, as tools an AI agent can call — framework-neutral: a name,
 * a description, a JSON Schema for the input and an `invoke`. `viasocket-apps/langchain` wraps
 * these for LangChain; any other framework that takes a JSON Schema can wrap them the same way.
 */

import type { UserScope, ViaSocket } from './client.js'
import { ViaSocketError } from './errors.js'
import { searchTools } from './search-tools.js'
import type { AppAction, CatalogAction, Flow } from './types.js'

export interface AgentToolsOptions {
  /** The end user the tools act for: the same `uniqueIdentifier` their connections were made under. */
  user: string
  /** The apps, by slug (`slack`, `google-sheets`). With one tool per action, each must already be connected and enabled for the user; with the four tools, the agent can connect it. */
  apps: string[]
  /**
   * Which actions of an app, by key (`Send_Message`, as `user.listActions` lists them), by
   * `action_id` or by path (`send-message`). An app left out has every published action.
   * Passing it makes `mode` default to `direct`.
   */
  actions?: Record<string, string[]>
  /**
   * `search`: four tools whatever the number of apps (search the actions, connect an app, list a field's values,
   * run an action), so the model's context stays small. `direct`: one tool per action. Default: `direct`
   * when `actions` is given, `search` otherwise.
   */
  mode?: 'search' | 'direct'
  /**
   * `search` mode: how the actions matching a query are picked.
   * - `jev` (default): Jev, a decision model, picks through viaSocket's built-in Decision Maker action. It reads the
   *   query and uses viaSocket credits; when it does not answer, keywords decide.
   * - `keywords`: by the words in common, on your own server: no model, credits or wait. The best action is first less
   *   often, and the model finds it among the other ids of the answer.
   * - a function: your own ranking, answering action ids, best first (others are ignored).
   */
  searchStrategy?: SearchStrategy
  /**
   * Asked before every action runs, in both modes and whatever the framework: `true` runs it; `false`, or a sentence
   * for the model, does not. `action` is `slack/Send_Message`. A throw ends the call and nothing runs.
   */
  approve?: (call: { action: string; input: Record<string, unknown> }) => boolean | string | Promise<boolean | string>
}

export type SearchStrategy = 'jev' | 'keywords' | ((query: string, candidates: SearchCandidate[]) => string[] | Promise<string[]>)

export interface SearchCandidate {
  /** `slack/Send_Message`. */
  id: string
  description: string
}

export interface AgentTool {
  /** `slack_send-message`: unique, and inside the 64 characters model APIs allow. */
  name: string
  description: string
  /** JSON Schema of the action's input, built from its `input_schema`. */
  parameters: JsonSchema
  /**
   * Runs the action and answers what the model reads: the result as JSON, or the error as a
   * sentence it can act on (an app the user has not connected, a field it got wrong). Never throws
   * for those, so one bad call does not end the agent's run.
   */
  invoke(input: Record<string, unknown>): Promise<string>
}

export type JsonSchema = Record<string, unknown>

type Block = {
  key?: string
  type?: string
  label?: string
  help?: string
  customHelp?: string
  placeholder?: string
  required?: boolean
  options?: Array<{ label?: string; value?: unknown }>
  enableSearchApi?: boolean
  willDynamicFetchOptions?: boolean
  visibilityCondition?: string
  dateFormat?: string
  /** The field takes several values of its type. */
  list?: boolean
}

const MAX_RESULT = 20_000

/** `Send Message` → `send-message`, as the app's page names an event. */
export const eventPath = (name: string) =>
  `${name || ''}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

const toolName = (slug: string, action: string) => `${slug}_${eventPath(action)}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64)

/** The fixed values of a dropdown, or null for a picker whose values come from the user's account. */
function staticValues(block: Block): unknown[] | null {
  if (block.enableSearchApi || block.willDynamicFetchOptions) return null
  const values = (block.options ?? []).map((option) => option?.value).filter((value) => value !== undefined && value !== '')
  return values.length ? values : null
}

/**
 * Says where a field's values come from: `field` is its full key, as `listOptions` takes it. `keyed` is a group whose
 * own keys come from the account (Google Sheets' "Column Values"): `listOptions` answers its fields, not choices.
 */
export type PickerHint = (field: string, keyed?: boolean) => string

function describe(block: Block, picker: string | false): string {
  const parts = [block.label, block.help ?? block.customHelp]
  if (picker) parts.push(picker)
  if (block.dateFormat) parts.push(`Format: ${block.dateFormat}.`)
  // A choice field's placeholder is UI copy ("Select Channel"); only a typed value's is an example.
  const choice = block.type === 'dropdown' || block.type === 'multiselect' || block.type === 'boolean'
  if (block.placeholder && !choice) parts.push(`Example: ${block.placeholder}`)
  // The condition is JavaScript over the other fields, which a model reads well once the prefix is gone.
  if (block.visibilityCondition) parts.push(`Only when: ${block.visibilityCondition.replace(/context\??\.inputData\??\.?/g, '')}`)
  return parts.filter(Boolean).join(' — ')
}

/** One field of the form as JSON Schema, or null for what is not input (help text). */
function fieldSchema(
  block: Block,
  key: string,
  steps: Record<string, string[]>,
  blocks: Record<string, Block>,
  hint: PickerHint
): JsonSchema | null {
  const picker = () => hint(block.key || key)
  switch (block.type) {
    case 'string':
    case 'markdown':
    case 'html': // a rich-text body (Gmail's messageBody): sent as the string the field holds
    case 'aifield':
    case 'date':
      return { type: 'string', description: describe(block, false) }
    case 'number':
      return { type: 'number', description: describe(block, false) }
    case 'boolean':
      return { type: 'boolean', description: describe(block, false) }
    case 'dropdown': {
      const values = staticValues(block)
      return values ? { enum: values, description: describe(block, false) } : { type: 'string', description: describe(block, picker()) }
    }
    case 'multiselect': {
      const values = staticValues(block)
      return {
        type: 'array',
        items: values ? { enum: values } : { type: 'string' },
        description: describe(block, values ? false : picker())
      }
    }
    case 'dictionary':
      return { type: 'object', additionalProperties: { type: 'string' }, description: describe(block, false) }
    case 'input groups':
      if (!steps[key]?.length)
        return { type: 'object', additionalProperties: true, description: describe(block, hint(block.key || key, true)) }
      return { ...objectSchema(key, steps, blocks, hint), description: describe(block, false) }
    default:
      return null
  }
}

function objectSchema(parent: string, steps: Record<string, string[]>, blocks: Record<string, Block>, hint: PickerHint): JsonSchema {
  const properties: Record<string, JsonSchema> = {}
  const required: string[] = []
  for (const key of steps[parent] ?? []) {
    const block = blocks[key]
    if (!block) continue
    const one = fieldSchema(block, key, steps, blocks, hint)
    if (!one) continue
    const { description, ...items } = one
    const schema = block.list && one.type !== 'array' ? { type: 'array', items, description } : one
    // `destination.channel_id` is `channel_id` inside `destination`, as inputData nests it.
    const name = key.slice(key.lastIndexOf('.') + 1)
    properties[name] = schema
    // A field shown only under a condition cannot be required of every call.
    if (block.required && !block.visibilityCondition) required.push(name)
  }
  return { type: 'object', properties, ...(required.length ? { required } : {}) }
}

const DEFAULT_HINT: PickerHint = (_field, keyed) =>
  keyed ? "Its keys come from the user's account." : "An id from the user's account, not a display name."

/**
 * An action's `input_schema` — the form viaSocket renders — as the JSON Schema a model fills. `hint`
 * words the description of a field whose values come from the user's account (a channel, a sheet).
 */
export function actionInputSchema(inputSchema: Record<string, unknown>, hint: PickerHint = DEFAULT_HINT): JsonSchema {
  const steps = (inputSchema?.steps ?? {}) as Record<string, string[]>
  const blocks = (inputSchema?.blocks ?? {}) as Record<string, Block>
  return objectSchema('root', steps, blocks, hint)
}

/** What a field's description says of the tool that lists its values. */
export const lookupHint = (appName: string, lookup: string, keyed?: boolean) =>
  keyed
    ? `Its keys come from the user's ${appName} account, never a guess: get them with ${lookup}, and name each value by a field's "key", verbatim.`
    : `An id from the user's ${appName} account, never a display name or a guess: get it with ${lookup}.`

export const clip = (text: string) => (text.length > MAX_RESULT ? `${text.slice(0, MAX_RESULT)}… (truncated)` : text)

export interface LoadedApp {
  slug: string
  serviceId: string
  name: string
  requiresAuth: boolean
  /** The chosen actions; every published one when none is named. */
  actions: CatalogAction[]
  /** The listing's entry of an action (its key, whether it waits), by `action_id`. */
  listed: Map<string, AppAction>
}

/** An app's listing (its keys) joined to the public catalog (its input schemas), narrowed to the `wanted` actions. */
export async function loadApp(viasocket: ViaSocket, user: UserScope, slug: string, wanted?: string[]): Promise<LoadedApp> {
  const listing = await user.listActions(slug, { type: 'action' })
  const app = await viasocket.cachedVersions(listing.serviceId)
  if (!app) throw new ViaSocketError(`agentTools: "${slug}" has nothing published`, { status: null })
  // The listing names each action by key; the catalog carries its schema. Joined by the action's id.
  const listed = new Map(listing.actions.map((action) => [action.actionId, action]))
  const named = (action: CatalogAction, event: string) =>
    action.action_id === event ||
    eventPath(action.name) === event ||
    (action.key ?? listed.get(action.action_id)?.key ?? '').toLowerCase() === event.toLowerCase()
  const actions = wanted
    ? wanted.map((event) => {
        const match = app.actions.find((action) => named(action, event))
        if (!match) throw new ViaSocketError(`agentTools: ${app.service.name} has no published action "${event}"`, { status: null })
        return match
      })
    : app.actions
  const authType = `${app.service.auth_type ?? ''}`.toLowerCase()
  // Some of viaSocket's built-ins (Decision Maker) are listed as needing auth but name no kind: they take NoAuth.
  const builtIn = (app.service.category ?? []).some((category) => /built-in plug/i.test(category))
  const requiresAuth = app.service.requires_auth !== false && authType !== 'noauth' && !(builtIn && !authType)
  return { slug, serviceId: listing.serviceId, name: app.service.name, requiresAuth, actions, listed }
}

/** The user's enabled flow for an app: its script_id runs actions, its auth_id reads their account. */
export const enabledFlow = (flows: Flow[], serviceId: string): Flow | null =>
  flows.find((entry) => entry.serviceId === serviceId && (entry.status === 'active' || entry.status === 'paused')) ?? null

/** The credentials seen so far, taken out of what the model reads: a message of the server or an app may repeat one. */
export function keepSecrets() {
  const known = new Map<string, string>()
  const learn = (id: string | undefined, shown: string) => {
    // Too short to be a credential, it would only garble the text.
    if (id && id.length >= 6 && id !== 'NoAuth') known.set(id, shown)
  }
  return {
    connection: (id?: string) => learn(id, '<auth_id>'),
    flow: (flow: { id: string; authId?: string }) => {
      learn(flow.id, '<script_id>')
      learn(flow.authId, '<auth_id>')
    },
    hide: (text: string) => [...known].reduce((shown, [id, name]) => shown.split(id).join(name), text)
  }
}
export type Secrets = ReturnType<typeof keepSecrets>

/** What a failed request says, or null for an error that is not one (the product's own code): that is thrown on. */
export const failureText = (error: unknown): string | null =>
  error instanceof ViaSocketError || ['TimeoutError', 'AbortError'].includes((error as Error)?.name) ? (error as Error).message || 'it took too long' : null

/** Runs an action and answers what the model reads. With no answer to the request the action may have run all the same. */
export async function runText(viasocket: ViaSocket, what: string, scriptId: string, version: string, input: Record<string, unknown>, secrets: Secrets): Promise<string> {
  try {
    const result = await viasocket.runAction(scriptId, version, input)
    return clip(secrets.hide(typeof result === 'string' ? result : JSON.stringify(result ?? null)))
  } catch (error) {
    const why = failureText(error)
    if (why === null) throw error
    const unanswered = !(error instanceof ViaSocketError) || error.status === null || error.status === 502 || error.status === 504
    return `${what} failed: ${secrets.hide(why)}${unanswered ? ' No answer came back, so it may have run: check before running it again.' : ''}`
  }
}

/** Why an action may not run, by the product's own `approve`; null when it may. */
export async function refusalOf(options: AgentToolsOptions, action: string, input: Record<string, unknown>): Promise<string | null> {
  if (!options.approve) return null
  const answer = await options.approve({ action, input })
  if (answer === true) return null
  return typeof answer === 'string' && answer ? `Not run: ${answer}` : `Not run: ${action} was not approved.`
}

/** What a lookup tool takes beside the action it is for. */
export const LOOKUP_PROPERTIES: Record<string, JsonSchema> = {
  field: { type: 'string', description: 'The field, exactly as its description names it, such as "destination.channel_id".' },
  chosen: {
    type: 'object',
    description:
      'What is already chosen for that tool, in the same shape as its input. A field that depends on another (a sheet inside a spreadsheet) lists nothing until that one is here.'
  },
  search: { type: 'string', description: 'Words to narrow a long list, such as part of a channel name.' },
  paginate: { description: 'The "paginate" value the previous answer gave, to get its next page; same search and chosen.' }
}

/** A lookup tool's answer: a field's values, or a keyed group's fields, from the account behind `authId`. */
export async function lookupValues(
  user: UserScope,
  app: LoadedApp,
  action: CatalogAction,
  authId: string,
  input: Record<string, unknown>
): Promise<string> {
  const field = String(input?.field || '')
  if (!field) return '"field" is required: the field, exactly as its description names it.'
  const params = {
    fieldKey: field,
    authId,
    existingFields: input?.chosen && typeof input.chosen === 'object' ? (input.chosen as Record<string, unknown>) : {},
    search: input?.search ? String(input.search) : undefined,
    paginate: input?.paginate
  }
  // Named by key the field can search and page; an action the listing does not carry falls back to the id-based route.
  const listed = app.listed.get(action.action_id)
  const { options, hasMore, paginate } = listed
    ? await user.listOptions(app.slug, listed.key, params)
    : await user.listOptions(action.action_version_id, params)
  if (!options.length) return 'No values. If this field depends on another, put that one in "chosen" first, or try other search words.'
  const shown = (options as unknown as Array<Record<string, unknown>>).map(({ label, value, key, type, required }) =>
    key === undefined ? { label, value } : { key, label, type, required }
  )
  return clip(JSON.stringify({ options: shown, more: hasMore, ...(hasMore ? { paginate } : {}) }))
}

/**
 * The tools an agent acts with in the user's apps: the four of `search-tools.ts`, or one per chosen action
 * (`options.mode`). The user's connection is looked up when a tool first runs, so building tools never fails on
 * an app they have yet to connect.
 */
export async function agentTools(viasocket: ViaSocket, options: AgentToolsOptions): Promise<AgentTool[]> {
  const mode = options.mode ?? (options.actions ? 'direct' : 'search')
  if (mode !== 'direct' && mode !== 'search') throw new ViaSocketError('agentTools: mode is "search" or "direct"', { status: null })
  const strategy = options.searchStrategy ?? 'jev'
  if (typeof strategy !== 'function' && strategy !== 'jev' && strategy !== 'keywords')
    throw new ViaSocketError('agentTools: searchStrategy is "jev", "keywords" or a function', { status: null })
  return mode === 'search' ? searchTools(viasocket, options) : directTools(viasocket, options)
}

/** One tool per chosen action of each app, and a list-options tool for an app with fields that hold an id. */
async function directTools(viasocket: ViaSocket, options: AgentToolsOptions): Promise<AgentTool[]> {
  const user = viasocket.user(options.user)
  const apps = await Promise.all((options.apps ?? []).map((slug) => loadApp(viasocket, user, slug, options.actions?.[slug])))

  const taken = new Set<string>()
  const uniqueName = (slug: string, action: string) => {
    const base = toolName(slug, action)
    let name = base
    for (let n = 2; taken.has(name); n++) name = `${base.slice(0, 60)}_${n}`
    taken.add(name)
    return name
  }

  return apps.flatMap((app) => {
    const { slug, serviceId, name: appName } = app
    const notConnected = `${appName} is not connected for this user. Ask them to connect it, then try again.`

    // Only a found flow is kept, so an app the user connects mid-conversation works on the next call.
    let flow: Flow | null = null
    const secrets = keepSecrets()
    const findFlow = async () => {
      flow ??= enabledFlow(await user.listFlows(), serviceId)
      if (flow) secrets.flow(flow)
      return flow
    }

    const optionsTool = uniqueName(slug, 'list options')
    const withPickers = new Map<string, CatalogAction>()
    const tools: AgentTool[] = app.actions.map((action: CatalogAction) => {
      const name = uniqueName(slug, action.name)
      const parameters = actionInputSchema(action.input_schema, (field, keyed) => {
        withPickers.set(name, action)
        return lookupHint(appName, `${optionsTool} (tool "${name}", field "${field}")`, keyed)
      })
      return {
        name,
        description: `${appName}: ${action.description || action.name}`,
        parameters,
        invoke: async (input: Record<string, unknown>) => {
          try {
            const found = await findFlow()
            if (!found) return notConnected
            const id = `${slug}/${app.listed.get(action.action_id)?.key ?? action.key ?? eventPath(action.name)}`
            const refusal = await refusalOf(options, id, input ?? {})
            if (refusal) return refusal
            return await runText(viasocket, `${appName} ${action.name}`, found.id, action.action_version_id, input ?? {}, secrets)
          } catch (error) {
            const why = failureText(error)
            if (why === null) throw error
            return `${appName} ${action.name} failed: ${secrets.hide(why)}`
          }
        }
      }
    })
    if (!withPickers.size) {
      taken.delete(optionsTool)
      return tools
    }

    tools.push({
      name: optionsTool,
      description: `${appName}: lists the values a field of another ${appName} tool accepts (a channel, a sheet, a list), read from the user's own ${appName} account. Call it before filling a field whose description names this tool; send the value, show the label. A long list searches by "search" and pages by "paginate".`,
      parameters: {
        type: 'object',
        properties: { tool: { enum: [...withPickers.keys()], description: 'The tool whose field needs values.' }, ...LOOKUP_PROPERTIES },
        required: ['tool', 'field']
      },
      invoke: async (input: Record<string, unknown>) => {
        const named = String(input?.tool || '')
        const action = withPickers.get(named)
        if (!action) return `Unknown tool "${named}": use one of ${[...withPickers.keys()].join(', ')}.`
        try {
          const found = await findFlow()
          if (!found) return notConnected
          return secrets.hide(await lookupValues(user, app, action, found.authId, input))
        } catch (error) {
          const why = failureText(error)
          if (why === null) throw error
          return `${appName}: listing values failed: ${secrets.hide(why)}`
        }
      }
    })
    return tools
  })
}
