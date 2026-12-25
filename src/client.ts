/**
 * The client. One `ViaSocket` per deployment, one `UserScope` per end user.
 *
 * The split mirrors the API's own model: every call except running an action is made *for* a
 * specific end user (the `unique_identifier` in the token), while running an action needs no
 * token at all — the `script_id` is the credential. Putting `runAction` on the root client and
 * everything else behind `user(id)` makes that distinction structural rather than something a
 * reader has to remember.
 */

import { stepBody, toFlow, toRun, toTriggerResult, triggerBody } from './automations.js'
import { ViaSocketError } from './errors.js'
import { request } from './http.js'
import { removeMcpServer, syncMcpServer } from './mcp.js'
import type { McpApi, McpServerDefinition, McpServerIds, McpServerSummary, McpSyncResult, McpToken } from './mcp.js'
import { signEmbedToken } from './token.js'
import { jwtOf, loginRequest, toLoginUser } from './login.js'
import type {
  AiAccepted,
  AiQueued,
  AiStreamEvent,
  AiAttachment,
  AiHistoryPage,
  AiReply,
  AiRtLayerToken,
  AiSend,
  AiSendParams,
  AiThread,
  AppAction,
  AppActions,
  ConnectLink,
  ConnectLinkOptions,
  Connection,
  BuiltInApp,
  CatalogAction,
  CatalogApp,
  CatalogService,
  CatalogTrigger,
  CatalogVersions,
  EnableResult,
  Envelope,
  Flow,
  MemoryToken,
  AutomationFlow,
  AutomationRun,
  AutomationStep,
  AutomationTrigger,
  AutomationTriggerResult,
  FlowStatus,
  ListActionsParams,
  ListOptionsParams,
  ListAppsParams,
  ListOptionsResult,
  LoginUser,
  Option,
  Pauses,
  RenameFlowParams,
  RunHistoryParams,
  RunActionOptions,
  RunCodeOptions,
  SubscribeParams,
  SubscribeResult,
  UpdateSubscriptionParams,
  UserOptions,
  ViaSocketOptions
} from './types.js'

const DEFAULT_API_BASE_URL = 'https://flow-api.viasocket.com'
/** The AI API's thread id: the product's own string. */
const AI_THREAD_ID = /^[A-Za-z0-9_-]{1,100}$/
// gtwy's model tags, sent as `model` in place of a model name.
const AI_MODEL_TAG = /^gtwy:/
const AI_MAX_TOOLS = 20
/** The API refuses more MCP servers than this in one send. */
const AI_MAX_MCP_SERVERS = 10
/** The API refuses more attached files than this in one send, and any address that is not https. */
const AI_MAX_ATTACHMENTS = 10
const AI_MAX_WEBHOOK_HEADERS = 20
const AI_DELIVERIES = ['sync', 'rtlayer', 'webhook', 'stream']

/** The `data:` lines of a server-sent-events body, each parsed as JSON. An event cut in half by a chunk waits for its other half. */
async function* readSseEvents(stream: ReadableStream<Uint8Array>): AsyncIterable<AiStreamEvent> {
  const decoder = new TextDecoder()
  let buffer = ''
  for await (const chunk of stream as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true })
    const frames = buffer.split('\n\n')
    buffer = frames.pop() ?? ''
    for (const frame of frames) {
      const event = parseSseFrame(frame)
      if (event) yield event
    }
  }
  const last = parseSseFrame(buffer + decoder.decode())
  if (last) yield last
}

/** One frame's `data:` lines joined, as JSON; `null` for a comment, a blank frame or a line that is not JSON. */
function parseSseFrame(frame: string): AiStreamEvent | null {
  const data = frame
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())
    .join('\n')
  if (!data) return null
  try {
    return JSON.parse(data) as AiStreamEvent
  } catch {
    return null
  }
}
const AI_ATTACHMENT_TYPES = ['image', 'video', 'audio', 'pdf', 'file']
const DEFAULT_RUN_BASE_URL = 'https://flow.sokt.io'
const DEFAULT_MCP_API_BASE_URL = 'https://mcp.viasocket.com/api'

/** The public catalog: no token, the same data in every environment. */
const CATALOG = {
  search: 'https://flow.sokt.io/func/scri12BSufQM',
  list: 'https://plug-service.viasocket.com/api/v1/plugins/all',
  /** `/<slug or service_id>` is the app, `/<slug or service_id>/actions` the app with its published actions and triggers. */
  plugins: 'https://plug-service.viasocket.com/api/v1/plugins'
}
const LIST_LIMIT_MAX = 200
/** The run-host function that fetches one real event of a trigger for one connection. */
const SAMPLE_EVENT_FUNCTION = 'scrijZpnr8zJ'
/** Plugs tagged with these categories in Developer Hub are the built-ins `catalog.listBuiltIn()` returns. */
export const BUILT_IN_PLUG_CATEGORIES = ['SDK'] as const
/** The list answers an empty page for a category with `limit=200`; stay under it. */
const BUILT_IN_PAGE = 100
/** How long `versionIdFor` trusts its copy of an app's catalog. */
const VERSIONS_TTL_MS = 10 * 60_000
/** How long `user.listActions` trusts its copy of an app's actions: keys and versions change rarely. */
const APPS_TTL_MS = 10 * 60_000

/** A `service_id`, an `action_version_id` or a `trigger_version_id`: a row id, as the id-based routes take them. */
const isRowId = (value: string) => /^row[a-z0-9]+$/i.test(value)

/** `Send Message` → `send-message`: an event's path on its documentation page. */
const eventPath = (name: string) =>
  `${name || ''}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

function required(name: string, value: string | undefined): string {
  if (typeof value !== 'string' || !value.trim()) throw new ViaSocketError(`${name} is required`, { status: null })
  return value
}

const trimSlash = (url: string) => url.replace(/\/+$/, '')

export class ViaSocket {
  readonly orgId: string
  readonly projectId: string
  readonly apiBaseUrl: string
  readonly runBaseUrl: string
  /** The MCP management API, for `user.mcp`. */
  readonly mcpApiBaseUrl: string
  private readonly secret: string
  /** @internal */
  readonly transport: typeof fetch
  /** slug → service_id. Slugs never change their app, so for the life of the process. */
  private readonly serviceIds = new Map<string, Promise<string>>()
  /** service_id → its catalog, for `versionIdFor`; a failed read is dropped, never kept. */
  private readonly versionsCache = new Map<string, { at: number; value: Promise<CatalogVersions | null> }>
  /** slug → the app's actions, for `user.listActions`; shared by every user scope. @internal */
  readonly appsCache = new Map<string, { at: number; value: Promise<AppActions> }>()

  constructor(options: ViaSocketOptions) {
    this.orgId = required('orgId', options?.orgId)
    this.projectId = required('projectId', options?.projectId)
    this.secret = required('secret', options?.secret)
    this.apiBaseUrl = trimSlash(options.apiBaseUrl || DEFAULT_API_BASE_URL)
    this.runBaseUrl = trimSlash(options.runBaseUrl || DEFAULT_RUN_BASE_URL)
    this.mcpApiBaseUrl = trimSlash(options.mcpApiBaseUrl || DEFAULT_MCP_API_BASE_URL)

    const transport = options.fetch ?? globalThis.fetch
    if (typeof transport !== 'function') {
      throw new ViaSocketError('No fetch available. Use Node 20+, or pass `fetch` in the options.', { status: null })
    }
    // Bound so a bare `fetch` reference still has the right `this` on runtimes that care.
    this.transport = options.fetch ? transport : transport.bind(globalThis)
  }

  /**
   * The catalog: which apps exist and what each can do. Public, no token, nothing per user — so
   * it lives on the root client and is safe to call from a browser too.
   */
  readonly catalog = {
    /** The best 30 apps for what the user typed. A type-ahead: an empty key returns nothing. */
    search: async (key: string): Promise<CatalogApp[]> => {
      const url = `${CATALOG.search}?key=${encodeURIComponent(required('key', key))}`
      const { data } = await request<Array<Record<string, string>>>({ method: 'GET', url, fetchImpl: this.transport })
      return (Array.isArray(data) ? data : []).map((row) => ({
        serviceId: row.service_id,
        name: row.name,
        description: row.description ?? '',
        iconUrl: row.iconurl ?? ''
      }))
    },
    /**
     * Every app, most used first, a page at a time (200 at most). An empty page ends it. The list
     * is the whole table — far down it holds apps with nothing published — so a grid drops every
     * app whose `versions()` comes back empty.
     */
    list: async (params: ListAppsParams = {}): Promise<CatalogApp[]> => {
      const query = new URLSearchParams({
        limit: String(Math.min(Math.max(1, params.limit ?? LIST_LIMIT_MAX), LIST_LIMIT_MAX)),
        offset: String(Math.max(0, params.offset ?? 0))
      })
      if (params.category) query.set('category', params.category)
      // The body is `{ message, data: [...] }` with no `success` key, so it is not the envelope and
      // arrives whole as `data`.
      const { data } = await request<{ data?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>({
        method: 'GET',
        url: `${CATALOG.list}?${query}`,
        fetchImpl: this.transport
      })
      const rows = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : []
      return rows.map((row) => ({
        serviceId: String(row.rowid ?? ''),
        name: String(row.name ?? ''),
        description: String(row.description ?? ''),
        iconUrl: String(row.iconurl ?? ''),
        ...(typeof row.appslugname === 'string' && row.appslugname ? { slug: row.appslugname } : {}),
        category: Array.isArray(row.category) ? (row.category as string[]) : [],
        domain: typeof row.domain === 'string' ? row.domain : undefined
      }))
    },
    /**
     * The `service_id` of the app with this slug (`slack`, `google-sheets`), from the public catalog.
     * Exact and case-sensitive; an unknown slug is a ViaSocketError, never a guess. Cached for the life
     * of the process. `user.serviceIdFor(slug)` answers the same from the app's listing.
     */
    serviceIdFor: (slug: string): Promise<string> => {
      const key = required('slug', slug)
      let found = this.serviceIds.get(key)
      if (!found) {
        found = this.resolveSlug(key)
        this.serviceIds.set(key, found)
        found.catch(() => this.serviceIds.delete(key))
      }
      return found
    },
    /**
     * @deprecated Name the action by its key instead: `user.listActions(slug)` lists the keys and
     * versions, and `runAction`, `listOptions` and `subscribe` take them. This stays for code
     * written against the id-based routes.
     *
     * The version id the id-based routes take, for one event of an app, read from the live
     * catalog. `event` is the event's `action_id` / `trigger_id` (it survives a rename) or its path
     * on the app's page (`send-message`). `version` is the one your code was written against
     * (`V107`): when the app has published another, this warns and returns the published one.
     * Cached 10 minutes per app.
     */
    versionIdFor: async (serviceId: string, event: string, version?: string): Promise<string> => {
      const wanted = required('event', event).trim()
      const app = await this.cachedVersions(required('serviceId', serviceId))
      if (!app) throw new ViaSocketError(`versionIdFor: no app has the service id "${serviceId}"`, { status: null })
      // Each event with the version id the calls take, whichever kind it is.
      const all = [
        ...app.actions.map((e) => ({ id: e.action_id, versionId: e.action_version_id, key: e.key, name: e.name, versionid: e.versionid })),
        ...app.triggers.map((e) => ({ id: e.trigger_id, versionId: e.trigger_version_id, key: e.key, name: e.name, versionid: e.versionid }))
      ]
      // Named by its key (`Send_Email`, as the readable routes take it), its id, or its page path.
      const byKey = all.filter((e) => e.key === wanted)
      const byId = byKey.length ? byKey : all.filter((e) => e.id === wanted)
      const found = byId.length ? byId : all.filter((e) => eventPath(e.name) === wanted)
      if (found.length !== 1) {
        throw new ViaSocketError(
          `versionIdFor: ${app.service.name} has ${found.length ? 'several events' : 'no published event'} "${wanted}" — use its key or action_id / trigger_id from the app's page`,
          { status: null }
        )
      }
      const [match] = found
      if (version && match.versionid && match.versionid !== version) {
        console.warn(`viaSocket: ${app.service.name} "${wanted}" is published as ${match.versionid}, not ${version}: reread its page and update the code`)
      }
      return match.versionId
    },
    /**
     * The built-in plugs — Run AI Model, Pause Workflow, Memory, scraping, GST and more: every plug
     * tagged `SDK` in Developer Hub, with its published actions. Live, so a newly tagged plug appears
     * without a release.
     */
    listBuiltIn: async (): Promise<BuiltInApp[]> => {
      const pages = await Promise.all(
        BUILT_IN_PLUG_CATEGORIES.map((category) => this.catalog.list({ category, limit: BUILT_IN_PAGE }))
      )
      const apps = [...new Map(pages.flat().map((app) => [app.serviceId, app])).values()].filter((app) => app.serviceId)
      const withActions = await Promise.all(
        apps.map(async (app) => {
          const versions = await this.catalog.versions(app.serviceId)
          if (!versions?.actions.length) return null
          return {
            serviceId: app.serviceId,
            slug: app.slug ?? '',
            name: versions.service.name || app.name,
            iconUrl: versions.service.icon_url || app.iconUrl,
            requiresAuth: versions.service.requires_auth !== false && `${versions.service.auth_type ?? ''}`.toLowerCase() !== 'noauth',
            actions: versions.actions
          }
        })
      )
      return withActions.filter((app): app is BuiltInApp => app !== null).sort((a, b) => a.name.localeCompare(b.name))
    },
    /**
     * One app and every published action and trigger of it, as `{ service, actions, triggers }`.
     * Each action carries `action_id` and `action_version_id`, each trigger `trigger_id` and
     * `trigger_version_id` — named as the calls take them: the version id for `runAction`,
     * `listOptions` and `subscribe`; the other for `connect`, automations and the prebuilt UI.
     * `input_schema` is the field schema a form is rendered from. `null` for an unknown service id
     * (the API answers 200 with an empty service); empty arrays for an app with nothing published.
     * Cache it per app; ids are stable and schemas change rarely.
     */
    versions: async (serviceId: string): Promise<CatalogVersions | null> => {
      let data: Record<string, unknown> | null
      try {
        ;({ data } = await request<Record<string, unknown>>({
          method: 'GET',
          url: `${CATALOG.plugins}/${encodeURIComponent(required('serviceId', serviceId))}/actions`,
          fetchImpl: this.transport
        }))
      } catch (error) {
        // An unknown app is a 404, not a failure: there is nothing to list.
        if (error instanceof ViaSocketError && error.status === 404) return null
        throw error
      }
      // No `success` key, so the body arrives whole as `data`; tolerate an envelope anyway.
      const body = (data && 'service' in data ? data : (data?.data as Record<string, unknown> | undefined)) ?? {}
      const service = body.service as CatalogService | undefined
      if (!service?.name) return null
      return {
        service,
        actions: Array.isArray(body.actions) ? (body.actions as CatalogAction[]) : [],
        triggers: Array.isArray(body.triggers) ? (body.triggers as CatalogTrigger[]) : []
      }
    }
  }

  /**
   * Login, users and organisations from 36Blocks, with a signed-in user's `proxy_auth_token` (from the
   * login callback; keep it in an HTTP-only cookie). Server side, like everything else here.
   */
  readonly login = {
    /** The signed-in user, their organisations, and the current one with their role and permissions. */
    details: async (proxyAuthToken: string): Promise<LoginUser> =>
      toLoginUser(await loginRequest(this.transport, 'GET', '/c/getDetails', proxyAuthToken)),

    /**
     * Moves the session to another of the user's organisations. Returns the JWT for that organisation's
     * session (use it as the session from now on) and the reply as 36Blocks sent it.
     */
    switchCompany: async (proxyAuthToken: string, companyId: number | string): Promise<{ jwt: string | null; reply: unknown }> => {
      if (companyId === undefined || companyId === null || `${companyId}`.trim() === '') {
        throw new ViaSocketError('login.switchCompany: companyId is required', { status: null })
      }
      const reply = await loginRequest(this.transport, 'POST', '/c/switchCompany', proxyAuthToken, { company_ref_id: companyId })
      return { jwt: jwtOf(reply), reply }
    },

    /** Ends the session: the token stops working. Clear the product's cookie after it. */
    logout: async (proxyAuthToken: string): Promise<void> => {
      await loginRequest(this.transport, 'DELETE', '/c/logout', proxyAuthToken)
    }
  }

  /** Everything that is done for one of your end users. */
  user(uniqueIdentifier: string, options: UserOptions = {}): UserScope {
    return new UserScope(this, required('uniqueIdentifier', uniqueIdentifier), options)
  }

  /**
   * A signed embed token for one end user — what the connect popup on your frontend needs.
   * Sign on demand per request; there is nothing to gain from caching it in the browser.
   */
  tokenFor(uniqueIdentifier: string, options: UserOptions = {}): Promise<string> {
    return signEmbedToken({
      orgId: this.orgId,
      projectId: this.projectId,
      uniqueIdentifier: required('uniqueIdentifier', uniqueIdentifier),
      secret: this.secret,
      memorySpaces: options.memorySpaces
    })
  }

  /**
   * Runs one action of the app a `scriptId` was enabled for: `action` is its key as
   * `user.listActions` lists it (`'Send_Email'`), `options.version` pins a version (`'v55'`, the
   * published one when left out). The result is the app's own response; a failure is a
   * `ViaSocketError` carrying the app's message, with the status the app answered in `body.errorMsg`.
   *
   * No token: the script_id from `user.enable()` is the credential, which is exactly why this call
   * belongs on your server. An `action_version_id` is still taken in place of the key, for code
   * written against the id-based routes and for apps enabled before 0.17 (their flows take only that).
   */
  async runAction<T = unknown>(scriptId: string, action: string, inputData: Record<string, unknown> = {}, options: RunActionOptions = {}): Promise<T> {
    const named = required('action', action)
    const body: Record<string, unknown> = isRowId(named) ? { action_version_id: named } : { action: named }
    if (options.version && !isRowId(named)) body.version = options.version
    if (options.customCode) body.custom_code = options.customCode
    body.inputData = inputData ?? {}
    return this.run<T>(scriptId, body)
  }

  /**
   * Runs your own JavaScript where an action of the app would run, with the user's connection: for
   * an API the app's actions do not cover. In the code, `context.inputData` is `inputData`,
   * `context.authData` the credentials, and `axios` and `fetch` attach them to calls to the app's
   * own domains; `return` what the caller should get. Name an `action` in `options` and its helper
   * functions are in scope too.
   */
  async runCode<T = unknown>(scriptId: string, code: string, inputData: Record<string, unknown> = {}, options: RunCodeOptions = {}): Promise<T> {
    const body: Record<string, unknown> = { custom_code: required('code', code), inputData: inputData ?? {} }
    if (options.action) body[isRowId(options.action) ? 'action_version_id' : 'action'] = options.action
    if (options.version && options.action && !isRowId(options.action)) body.version = options.version
    return this.run<T>(scriptId, body)
  }

  private async run<T>(scriptId: string, body: Record<string, unknown>): Promise<T> {
    const payload = await request<T>({
      method: 'POST',
      url: `${this.runBaseUrl}/func/${required('scriptId', scriptId)}`,
      body: JSON.stringify(body),
      fetchImpl: this.transport
    })
    return payload.data
  }

  /**
   * One real event of a trigger for one connection: exactly what a handler reads at
   * `context.req.body`, and what an automation's steps read there. Map from it, never from the
   * catalog's `sample_output`, which the connector's author recorded on another account. It takes
   * the `trigger_id` (a version id answers "No response"); `authType`, the app's
   * `service.auth_type` from `catalog.versions()`, is accepted but not needed (the trigger's version
   * carries its own), so it may be left out; `inputData` is the trigger's own settings, the same the
   * subscription will carry. No token, but the `auth_id` is a credential: server only.
   */
  async sampleEvent<T = Record<string, unknown>>(
    triggerId: string,
    authId: string,
    authType?: string,
    inputData: Record<string, unknown> = {}
  ): Promise<T> {
    const query = new URLSearchParams({
      action_id: required('triggerId', triggerId),
      auth_id: required('authId', authId),
      ...(authType ? { authType } : {})
    })
    const { data } = await request<Record<string, unknown>>({
      method: 'POST',
      url: `${this.runBaseUrl}/func/${SAMPLE_EVENT_FUNCTION}?${query}`,
      body: JSON.stringify({ context: { inputData: inputData ?? {} } }),
      fetchImpl: this.transport
    })
    // An unreadable connection (revoked, another user's, the wrong auth_id) answers 200 with the
    // failure nested inside, as list-options does.
    const nested = (data as { response?: { status?: number | string; data?: { message?: string } } } | null)?.response
    if (nested && Number(nested.status) >= 400) {
      throw new ViaSocketError(`sampleEvent: ${nested.data?.message || 'the connection could not be read'}`, {
        status: Number(nested.status),
        body: data
      })
    }
    if (!data || typeof data !== 'object' || Array.isArray(data) || (data as { message?: string }).message === 'No response') {
      throw new ViaSocketError(
        `sampleEvent: no event came back (${JSON.stringify(data)?.slice(0, 120)}) — pass the trigger_id, not its version id, and a live auth_id`,
        { status: null, body: data }
      )
    }
    // `viasocket_help` is a note for the developer, not a field of the event.
    const { viasocket_help: _help, ...event } = data
    return event as T
  }

  private async resolveSlug(slug: string): Promise<string> {
    let serviceId: string | undefined
    try {
      const { data } = await request<{ service?: { service_id?: string } }>({
        method: 'GET',
        url: `${CATALOG.plugins}/${encodeURIComponent(slug)}`,
        fetchImpl: this.transport
      })
      serviceId = data?.service?.service_id
    } catch (error) {
      if (!(error instanceof ViaSocketError && error.status === 404)) throw error
    }
    if (!serviceId) {
      throw new ViaSocketError(`No viaSocket app has the slug "${slug}" — slugs are exact and case-sensitive; find it with catalog.list()`, {
        status: null
      })
    }
    return serviceId
  }

  /** An app's catalog, read at most once in ten minutes. @internal */
  cachedVersions(serviceId: string): Promise<CatalogVersions | null> {
    const cached = this.versionsCache.get(serviceId)
    if (cached && Date.now() - cached.at < VERSIONS_TTL_MS) return cached.value
    const value = this.catalog.versions(serviceId)
    this.versionsCache.set(serviceId, { at: Date.now(), value })
    // Neither a failure nor an empty answer is kept: one bad read must not block runs for ten minutes.
    value.then(
      (app) => {
        if (!app) this.versionsCache.delete(serviceId)
      },
      () => this.versionsCache.delete(serviceId)
    )
    return value
  }
}

/**
 * Calls made on behalf of one end user. Obtained from `viasocket.user(id)`.
 *
 * The token is signed once per scope and reused: it carries no expiry, so there is nothing to
 * refresh, and re-signing per call would only add work.
 */
export class UserScope {
  private tokenPromise: Promise<string> | undefined
  /** The memory token `memory.call` reuses, until a minute before it runs out. */
  private memoryCache: { token: Promise<MemoryToken>; expiresAt: number } | undefined
  /** The MCP management token `mcp.*` reuses, until a minute before it runs out. */
  private mcpCache: { token: Promise<McpToken>; expiresAt: number } | undefined
  /** The user's own token the Automation API takes, derived once per scope. */
  private automationTokenPromise: Promise<string> | undefined

  constructor(
    private readonly client: ViaSocket,
    readonly uniqueIdentifier: string,
    private readonly options: UserOptions = {}
  ) {}

  /** The signed embed token for this user. */
  token(): Promise<string> {
    this.tokenPromise ??= this.client.tokenFor(this.uniqueIdentifier, this.options)
    return this.tokenPromise
  }

  /**
   * `POST /embed/ai/message` with `delivery: 'stream'`: the reply is server-sent events, one `data: <json>` line per
   * event with a blank line after it, so it never goes through `request` (which reads a body whole and expects JSON).
   * A refused request answers JSON with its HTTP status, and is thrown as any other refusal.
   */
  private async streamAi(body: Record<string, unknown>): Promise<AsyncIterable<AiStreamEvent>> {
    const url = `${this.client.apiBaseUrl}/embed/ai/message`
    let response: Response
    try {
      response = await this.client.transport(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: await this.token() },
        body: JSON.stringify(body)
      })
    } catch (error) {
      throw new ViaSocketError(`Request to ${url} failed: ${(error as Error)?.message || 'network error'}`, { status: null })
    }
    if (!response.ok || !response.body) {
      const text = await response.text()
      let payload: unknown = text
      try {
        payload = text ? JSON.parse(text) : null
      } catch {
        // not JSON: the text is the body
      }
      const raw = payload && typeof payload === 'object' ? (payload as { message?: string; error?: { message?: string } }) : null
      throw new ViaSocketError(raw?.message || raw?.error?.message || `viaSocket responded ${response.status} for POST ${url}`, {
        status: response.status,
        body: payload
      })
    }
    return readSseEvents(response.body)
  }

  private async call<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<Envelope<T>> {
    return request<T>({
      method,
      url: `${this.client.apiBaseUrl}${path}`,
      token: await this.token(),
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      fetchImpl: this.client.transport
    })
  }

  /**
   * The actions and triggers of an app, by its slug (`'gmail'`), with the names the other calls
   * take: each one's `key`, its published `version` and every version that can be named. Read it
   * at run time, never copy keys from a page into code without it. Cached 10 minutes per app,
   * for every user. An unknown slug is a `ViaSocketError` with status 404.
   */
  async listActions(app: string, params: ListActionsParams = {}): Promise<AppActions> {
    const slug = required('app', app)
    const all = await this.cachedActions(slug)
    return params.type ? { ...all, actions: all.actions.filter((action) => action.type === params.type) } : all
  }

  /**
   * The `service_id` of an app, by its slug: what the connect popup takes. Read from viaSocket
   * itself (the app's listing), so it knows every app; cached for the life of the process.
   */
  async serviceIdFor(app: string): Promise<string> {
    return (await this.cachedActions(required('app', app))).serviceId
  }

  /**
   * A link this user connects an app by, without the popup: send their browser to `url` (a redirect, or a
   * link on the page), they sign in on viaSocket's pages, and they come back to `returnTo` with the
   * connection's `auth_id` in the query. Nothing runs in your page: no script, no popup, no token in the
   * browser, so it works in a webview and from an email too. The link is for this user, lasts 15 minutes
   * and works once: make a fresh one on every click. Find the `auth_id` in `listConnections()` before you
   * save it. `app` is the app's slug. An unknown slug is a `ViaSocketError` with status 404.
   *
   * Without `returnTo` (a chat bot, a command line: no page to come back to) the user ends on viaSocket's own
   * "connected" page, and the new connection is in `listConnections()`.
   */
  async connectLink(app: string, options: ConnectLinkOptions = {}): Promise<ConnectLink> {
    const slug = required('app', app)
    const body: Record<string, unknown> = { app: slug }
    if (options.returnTo !== undefined) body.return_to = required('returnTo', options.returnTo)
    if (options.state !== undefined) body.state = options.state
    if (options.actions?.length) body.actions = options.actions
    if (options.skipActionSelection !== undefined) body.skip_action_selection = options.skipActionSelection
    if (options.limitToActions !== undefined) body.limit_to_actions = options.limitToActions
    if (options.fixedFields?.length) body.fixed_fields = options.fixedFields
    if (options.fixedFieldsTitle !== undefined) body.fixed_fields_title = options.fixedFieldsTitle
    if (options.fixedFieldsText !== undefined) body.fixed_fields_text = options.fixedFieldsText
    if (options.authId !== undefined) body.auth_id = options.authId
    const { data } = await this.call<{ url: string; expires_at: string }>('POST', '/embed/connect-link', body)
    return { url: data.url, expiresAt: data.expires_at }
  }

  private cachedActions(slug: string): Promise<AppActions> {
    const cached = this.client.appsCache.get(slug)
    if (cached && Date.now() - cached.at < APPS_TTL_MS) return cached.value
    const value = this.readActions(slug)
    this.client.appsCache.set(slug, { at: Date.now(), value })
    value.catch(() => this.client.appsCache.delete(slug))
    return value
  }

  private async readActions(slug: string): Promise<AppActions> {
    const { data } = await this.call<{
      service: string
      service_id: string
      actions?: Array<{
        key: string
        name: string
        type: 'action' | 'trigger'
        description?: string
        action_id: string
        version?: string | null
        action_version_id?: string | null
        versions?: Array<{ version: string; action_version_id: string; status: string }>
        pauses?: Pauses
      }>
    }>('GET', `/embed/services/${encodeURIComponent(slug)}/actions`)
    const actions: AppAction[] = (data.actions ?? []).map((action) => ({
      key: action.key,
      name: action.name,
      type: action.type,
      description: action.description ?? '',
      actionId: action.action_id,
      version: action.version ?? null,
      actionVersionId: action.action_version_id ?? null,
      versions: (action.versions ?? []).map((row) => ({ version: row.version, actionVersionId: row.action_version_id, status: row.status })),
      pauses: action.pauses ?? null
    }))
    return { app: data.service || slug, serviceId: data.service_id, actions }
  }

  /**
   * Turns a connection into a script_id you can run actions with: `app` is the app's slug
   * (`'gmail'`), `authId` one of the user's connections to it (`'NoAuth'` for an app without
   * sign-in). Needed only for actions — subscribing to a trigger takes the auth_id alone. Do it
   * once per connection; see `findEnabled()` before calling it again.
   *
   * A `service_id` is still taken in place of the slug; the flow it makes then takes only
   * `action_version_id`s, not keys.
   */
  async enable(app: string, authId: string): Promise<EnableResult> {
    const named = required('app', app)
    const path = isRowId(named)
      ? `/embed/enable/${named}/${required('authId', authId)}`
      : `/embed/services/${encodeURIComponent(named)}/enable/${required('authId', authId)}`
    const { data } = await this.call<{ script_id: string; webhook_url: string; service?: string; service_id: string; auth_id: string }>('POST', path, '')
    return {
      scriptId: data.script_id,
      webhookUrl: data.webhook_url,
      serviceId: data.service_id,
      authId: data.auth_id,
      ...(data.service ? { app: data.service } : {})
    }
  }

  /**
   * The values one field accepts, read from the user's own account: `app` by its slug, `action` by
   * its key, and in `params` the `fieldKey`, the `authId`, what is chosen so far, and `search` and
   * `paginate` for a field that searches or pages. Call it when the field is rendered and again
   * whenever a field it depends on changes.
   *
   * The id-based form, `listOptions(actionVersionId, params)`, still works for code written
   * against it; it cannot search or page.
   */
  listOptions(app: string, action: string, params: ListOptionsParams): Promise<ListOptionsResult>
  /** @deprecated Name the app and the action: `listOptions(app, actionKey, params)`. */
  listOptions(actionVersionId: string, params: ListOptionsParams): Promise<ListOptionsResult>
  async listOptions(first: string, second: string | ListOptionsParams, third?: ListOptionsParams): Promise<ListOptionsResult> {
    if (typeof second !== 'string') return this.listOptionsById(first, second)
    const params = third ?? ({} as ListOptionsParams)
    const body: Record<string, unknown> = {
      auth_id: required('authId', params.authId),
      fieldKey: required('fieldKey', params.fieldKey),
      existingFields: params.existingFields ?? {}
    }
    if (params.version) body.version = params.version
    if (params.search) body.search = params.search
    if (params.paginate !== undefined && params.paginate !== null) body.paginate = params.paginate
    if (params.customCode) body.custom_code = params.customCode
    const { data } = await this.call<{ options?: Option[]; paginate?: unknown; has_more?: boolean; message?: string }>(
      'POST',
      `/embed/services/${encodeURIComponent(required('app', first))}/actions/${encodeURIComponent(required('action', second))}/options`,
      body
    )
    const paginate = data?.paginate ?? null
    return {
      options: Array.isArray(data?.options) ? data.options : [],
      paginate,
      hasMore: Boolean(data?.has_more),
      ...(data?.message ? { message: data.message } : {}),
      offset: paginate === null ? null : String(paginate)
    }
  }

  /** The id-based route: a plain array, or `{ data, offset }` on fields that paginate; the search text travels inside `existingFields`. */
  private async listOptionsById(actionVersionId: string, params: ListOptionsParams): Promise<ListOptionsResult> {
    const existingFields = { ...(params?.existingFields ?? {}) }
    if (params?.search) existingFields._searchText = params.search
    const { data } = await this.call<
      Option[] | { data?: Option[]; offset?: string | null; response?: { status?: number | string; data?: { message?: string } } }
    >('POST', `/embed/list-options/${required('actionVersionId', actionVersionId)}`, {
      fieldKey: required('fieldKey', params?.fieldKey),
      auth_id: required('authId', params?.authId),
      existingFields
    })
    if (Array.isArray(data)) return { options: data, paginate: null, hasMore: false, offset: null }
    // A connection that cannot be read (revoked, or another user's auth_id) is answered with 200 and
    // success: true, the failure nested in data. It is an error, and the message is the explanation.
    if (data?.response && Number(data.response.status) >= 400) {
      throw new ViaSocketError(data.response.data?.message || 'list-options failed', { status: Number(data.response.status), body: data })
    }
    const offset = data?.offset ?? null
    return { options: Array.isArray(data?.data) ? data.data : [], paginate: offset, hasMore: Boolean(offset), offset }
  }

  /**
   * Subscribes to an app event with a handler: `app` by its slug, `trigger` by its key, and in
   * `params` the `authId`, the trigger's `inputData` and `code`, a self-contained script we run on
   * our servers each time the event fires, with the event at `context.req.body`. It runs an action
   * in another app the user connected, or calls your own API. `webhook` (a public URL we POST raw
   * events to) is the edge case. Exactly one of the two.
   *
   * The id-based form, `subscribe(triggerVersionId, params)`, still works for code written against it.
   */
  subscribe(app: string, trigger: string, params: SubscribeParams): Promise<SubscribeResult>
  /** @deprecated Name the app and the trigger: `subscribe(app, triggerKey, params)`. */
  subscribe(triggerVersionId: string, params: SubscribeParams): Promise<SubscribeResult>
  async subscribe(first: string, second: string | SubscribeParams, third?: SubscribeParams): Promise<SubscribeResult> {
    const byKey = typeof second === 'string'
    const params = (byKey ? third : second) ?? ({} as SubscribeParams)
    if (!params?.webhook === !params?.code) {
      throw new ViaSocketError('subscribe: pass exactly one of `code` (a handler we run per event) or `webhook`', { status: null })
    }
    const body: Record<string, unknown> = {
      auth_id: required('authId', params.authId),
      inputData: params.inputData ?? {},
      meta: params.meta ?? {}
    }
    if (params.webhook) body.webhook = params.webhook
    if (params.code) body.code = params.code
    if (byKey && params.version) body.version = params.version
    if (params.description) body.description = params.description

    const path = byKey
      ? `/embed/services/${encodeURIComponent(required('app', first))}/triggers/${encodeURIComponent(required('trigger', second))}/subscribe`
      : `/embed/subscribe-event/${required('triggerVersionId', first)}`
    const { data } = await this.call<{
      script_id: string
      title: string
      auth_id: string
      inputData: Record<string, unknown> & { hookUrl?: string }
      meta: Record<string, unknown>
    }>('POST', path, body)

    return {
      scriptId: data.script_id,
      hookUrl: data.inputData?.hookUrl ?? '',
      title: data.title,
      authId: data.auth_id,
      inputData: data.inputData ?? {},
      meta: data.meta ?? {}
    }
  }

  /** Changes a live subscription in place. The script_id does not change. */
  async updateSubscription(subscriptionScriptId: string, params: UpdateSubscriptionParams): Promise<SubscribeResult> {
    const { data } = await this.call<{
      script_id: string
      title: string
      auth_id: string
      inputData: Record<string, unknown> & { hookUrl?: string }
      meta: Record<string, unknown>
    }>('PUT', `/embed/update-subscribed-event/${required('subscriptionScriptId', subscriptionScriptId)}`, params ?? {})
    return {
      scriptId: data.script_id,
      hookUrl: data.inputData?.hookUrl ?? '',
      title: data.title,
      authId: data.auth_id,
      inputData: data.inputData ?? {},
      meta: data.meta ?? {}
    }
  }

  /** Every flow this user has: one per enabled app, one per trigger subscription. */
  async listFlows(): Promise<Flow[]> {
    const { data } = await this.call<{
      flows?: Array<{ id: string; title: string; status: string; webhook: string; description?: string; auth_id: string; service_id: string }>
    }>('GET', `/projects/${this.client.projectId}/integrations`)
    return (data?.flows ?? []).map((flow) => ({
      id: flow.id,
      title: flow.title,
      status: flow.status,
      webhook: flow.webhook,
      description: flow.description ?? '',
      authId: flow.auth_id,
      serviceId: flow.service_id
    }))
  }

  /**
   * The script_id of an app this user already enabled — active or paused — or null; `app` is the
   * app's slug (or its `service_id`). Call it before `enable()`: enabling twice leaves you with two
   * script_ids for one app. A paused one is resumed with `enableFlow()`, never enabled again.
   */
  async findEnabled(app: string): Promise<string | null> {
    const named = required('app', app)
    const wanted = isRowId(named) ? named : await this.serviceIdFor(named)
    const flows = await this.listFlows()
    return flows.find((flow) => flow.serviceId === wanted && (flow.status === 'active' || flow.status === 'paused'))?.id ?? null
  }

  /**
   * Pauses (2), resumes or restores (1), or deletes (0) one flow: an enabled app, a trigger
   * subscription or an automation. A deleted flow is listed as `deleted` and can be restored with 1.
   */
  async setFlowStatus(scriptId: string, status: FlowStatus): Promise<{ id: string; status: string }> {
    const id = required('scriptId', scriptId)
    try {
      const { data } = await this.call<{ id: string; status: string }>('PUT', `/embed/updatestatus/${id}?status=${status}`)
      // The response is the whole flow record; nothing else in it is anything a caller acts on.
      return { id: data.id, status: String(data.status) }
    } catch (error) {
      // Already in that state: what the caller asked for is true, so it is not a failure.
      if (error instanceof ViaSocketError && /already set/i.test(error.message)) return { id, status: String(status) }
      throw error
    }
  }

  /** Pauses a flow (status 2). Before 0.7.0 this sent 0, which deletes. */
  disableFlow(scriptId: string) {
    return this.setFlowStatus(scriptId, 2)
  }

  /** Resumes a paused flow, or restores a deleted one (status 1). */
  enableFlow(scriptId: string) {
    return this.setFlowStatus(scriptId, 1)
  }

  /** Deletes a flow (status 0). It stays listed as `deleted`; `enableFlow` restores it. */
  deleteFlow(scriptId: string) {
    return this.setFlowStatus(scriptId, 0)
  }

  /** Renames a flow; `meta` comes back as `metadata` in the prebuilt UI's flow events. */
  async renameFlow(scriptId: string, params: RenameFlowParams): Promise<{ id: string; title: string; description: string }> {
    const body: Record<string, unknown> = { title: required('title', params?.title) }
    if (params.description !== undefined) body.description = params.description
    if (params.meta !== undefined) body.meta = params.meta
    const { data } = await this.call<{ id: string; title: string; description?: string }>(
      'PUT',
      `/projects/updateflowembed/${required('scriptId', scriptId)}`,
      body
    )
    // The response is the whole script, code included; only these are anything a caller acts on.
    return { id: data.id, title: data.title, description: data.description ?? '' }
  }

  /**
   * The AI API: a chat assistant viaSocket runs for this user — threads and history kept per
   * `unique_identifier`, your prompt per call, your own endpoints as its tools. Backend only, like
   * everything else here: the prompt and the tools' headers are yours to keep off the browser.
   * The whole contract is https://viasocket.com/docs/ai.md.
   */
  readonly ai = {
    /**
     * Sends one message and returns the answer — or, with `delivery: 'rtlayer'`, the 202's
     * `channel` the answer will be published on (subscribe to it in the browser before sending); with
     * `delivery: 'webhook'`, the 202's `messageId` the POST to `webhook.url` will carry; with `delivery: 'stream'`,
     * the answer's events as they arrive (`for await`), `done` last.
     * Refuses, before any request, what the API would refuse: a threadId with other characters,
     * `rtlayer` without a threadId, `webhook` without an https `webhook.url`, a model name without its service,
     * a jsonSchema without its responseType, more than 10 attachments or one that is not https.
     */
    send: (async (params: AiSendParams): Promise<AiReply | AiAccepted | AiQueued | AsyncIterable<AiStreamEvent>> => {
      const body: Record<string, unknown> = { message: required('message', params?.message) }
      if (params.delivery !== undefined && !AI_DELIVERIES.includes(params.delivery)) {
        throw new ViaSocketError(`ai.send: delivery is one of ${AI_DELIVERIES.join(', ')}`, { status: null })
      }
      if (params.threadId !== undefined) {
        if (!AI_THREAD_ID.test(params.threadId)) {
          throw new ViaSocketError('ai.send: threadId is letters, digits, - and _, up to 100 characters', { status: null })
        }
        body.thread_id = params.threadId
      }
      if (params.delivery === 'rtlayer' && !params.threadId) {
        throw new ViaSocketError('ai.send: threadId is required with delivery "rtlayer" — subscribe to its channel, then send', { status: null })
      }
      if (params.prompt !== undefined) body.prompt = params.prompt
      if (params.responseType) body.response_type = params.responseType
      if (params.jsonSchema) {
        if (params.responseType !== 'json_schema') {
          throw new ViaSocketError('ai.send: jsonSchema is only allowed with responseType "json_schema"', { status: null })
        }
        body.json_schema = params.jsonSchema
      }
      // A job tag (`gtwy:<task>[:fast|:best]`) may come alone: viaSocket picks the provider. A model name needs it.
      if (params.service && !params.model) throw new ViaSocketError('ai.send: service goes with model', { status: null })
      if (params.model && !params.service && !AI_MODEL_TAG.test(params.model)) {
        throw new ViaSocketError('ai.send: a model name needs its service (a gtwy:<task> tag may come alone)', { status: null })
      }
      if (params.model) body.model = params.model
      if (params.service) body.service = params.service
      if (params.apikey) body.apikey = params.apikey
      if (params.tools?.length) {
        if (params.tools.length > AI_MAX_TOOLS) throw new ViaSocketError(`ai.send: at most ${AI_MAX_TOOLS} tools in one call`, { status: null })
        body.extra_tools = params.tools.map((tool) => ({
          name: required('tool.name', tool?.name),
          description: required('tool.description', tool?.description),
          url: required('tool.url', tool?.url),
          method: tool.method ?? 'POST',
          headers: tool.headers ?? {},
          fields: tool.fields ?? {},
          required_params: tool.requiredParams ?? [],
          tool_and_variable_path: tool.toolAndVariablePath ?? {}
        }))
      }
      if (params.mcpServers?.length) {
        if (params.mcpServers.length > AI_MAX_MCP_SERVERS) throw new ViaSocketError(`ai.send: at most ${AI_MAX_MCP_SERVERS} MCP servers in one call`, { status: null })
        body.mcp_servers = params.mcpServers.map((server) => ({
          name: required('mcpServer.name', server?.name),
          url: required('mcpServer.url', server?.url),
          ...(server.headers ? { headers: server.headers } : {})
        }))
      }
      if (params.attachments?.length) {
        if (params.attachments.length > AI_MAX_ATTACHMENTS)
          throw new ViaSocketError(`ai.send: at most ${AI_MAX_ATTACHMENTS} attachments in one message`, { status: null })
        body.attachments = params.attachments.map((attachment) => {
          const url = required('attachment.url', attachment?.url)
          if (!/^https:\/\//i.test(url)) throw new ViaSocketError('ai.send: an attachment url is https only', { status: null })
          if (attachment.type !== undefined && !AI_ATTACHMENT_TYPES.includes(attachment.type)) {
            throw new ViaSocketError(`ai.send: an attachment type is one of ${AI_ATTACHMENT_TYPES.join(', ')}`, { status: null })
          }
          return { url, ...(attachment.type ? { type: attachment.type } : {}) }
        })
      }
      if (params.delivery) body.delivery = params.delivery
      if (params.delivery === 'webhook') {
        const url = required('webhook.url', params.webhook?.url)
        if (!/^https:\/\//i.test(url)) throw new ViaSocketError('ai.send: webhook.url is https only', { status: null })
        const headers = params.webhook?.headers ?? {}
        if (Object.keys(headers).length > AI_MAX_WEBHOOK_HEADERS) {
          throw new ViaSocketError(`ai.send: at most ${AI_MAX_WEBHOOK_HEADERS} webhook headers`, { status: null })
        }
        body.webhook = { url, headers }
      } else if (params.webhook) {
        throw new ViaSocketError('ai.send: webhook goes with delivery "webhook"', { status: null })
      }

      if (params.delivery === 'stream') return this.streamAi(body)

      const { data } = await this.call<{
        thread_id: string
        message_id: string
        content?: string | Record<string, unknown>
        finish_reason?: string
        channel?: string
      }>('POST', '/embed/ai/message', body)
      if (params.delivery === 'rtlayer') return { threadId: data.thread_id, messageId: data.message_id, channel: data.channel ?? '' }
      if (params.delivery === 'webhook') return { threadId: data.thread_id, messageId: data.message_id }
      return { threadId: data.thread_id, messageId: data.message_id, content: data.content ?? '', finishReason: data.finish_reason ?? '' }
    }) as unknown as AiSend,

    /** This user's threads in this project, most recently active first. */
    threads: async (): Promise<AiThread[]> => {
      const { data } = await this.call<{ threads?: Array<{ thread_id: string; title: string | null; updated_at: string }> }>(
        'GET',
        '/embed/ai/threads'
      )
      return (data?.threads ?? []).map((thread) => ({ threadId: thread.thread_id, title: thread.title ?? null, updatedAt: thread.updated_at }))
    },

    /** One thread's messages, 40 exchanges a page; page 1 holds the latest, oldest of those first. */
    history: async (threadId: string, params: { page?: number } = {}): Promise<AiHistoryPage> => {
      const page = Math.max(1, Math.floor(params.page ?? 1))
      const { data } = await this.call<{
        thread_id: string
        messages?: Array<{ role: string; content: string; attachments?: AiAttachment[]; message_id: string; created_at: string }>
        page?: number
        has_more?: boolean
      }>('GET', `/embed/ai/threads/${encodeURIComponent(required('threadId', threadId))}/history?page=${page}`)
      return {
        threadId: data.thread_id ?? threadId,
        messages: (data.messages ?? []).map((message) => ({
          role: message.role,
          content: message.content,
          ...(message.attachments?.length ? { attachments: message.attachments } : {}),
          messageId: message.message_id,
          createdAt: message.created_at
        })),
        page: data.page ?? page,
        hasMore: Boolean(data.has_more)
      }
    },

    /** A 48-hour subscribe token for the browser, and the prefix every thread's channel starts with. */
    rtlayerToken: async (): Promise<AiRtLayerToken> => {
      const { data } = await this.call<{ token: string; org_id: string; service_id: string; channel_prefix: string; expires_in: string }>(
        'GET',
        '/embed/ai/rtlayer-token'
      )
      return { token: data.token, orgId: data.org_id, serviceId: data.service_id, channelPrefix: data.channel_prefix, expiresIn: data.expires_in }
    }
  }

  /**
   * AI memory for this user: what the product's AI remembers about them, and the shared spaces
   * granted with `viasocket.user(id, { memorySpaces })`. Recall with `POST /search` before an answer,
   * `POST /learn` after it. Every path and body is https://memory-api.viasocket.com/guide.md.
   */
  readonly memory = {
    /**
     * A fresh memory token, lasting `expiresIn` seconds (60 to 86400, default 3600). Take a
     * separate short one for an AI's tool headers or an agent; `call` keeps its own.
     */
    token: async (params: { expiresIn?: number } = {}): Promise<MemoryToken> => {
      const expiresIn = params.expiresIn ?? 3600
      if (!Number.isInteger(expiresIn) || expiresIn < 60 || expiresIn > 86400) {
        throw new ViaSocketError('memory.token: expiresIn is whole seconds, 60 to 86400', { status: null })
      }
      const { data } = await this.call<{
        token: string
        url: string
        mcp_url: string
        expires_in: number
        me: string
        spaces: MemoryToken['spaces']
      }>('GET', `/embed/ai/memory-token?expires_in=${expiresIn}`)
      return { token: data.token, url: trimSlash(data.url), mcpUrl: data.mcp_url, expiresIn: data.expires_in, me: data.me, spaces: data.spaces ?? {} }
    },

    /**
     * One call to the memory service as this user: `memory.call('POST', '/search', { query })`.
     * Returns the service's reply. The token is reused until a minute before it runs out, and taken
     * again once if the service refuses it.
     */
    call: async <T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> => {
      if (!required('path', path).startsWith('/')) throw new ViaSocketError('memory.call: path starts with /', { status: null })
      for (let attempt = 0; ; attempt++) {
        const { token, url } = await this.memoryToken()
        try {
          const { data } = await request<T>({
            method,
            url: `${url}${path}`,
            token: `Bearer ${token}`,
            body: body === undefined ? undefined : JSON.stringify(body),
            fetchImpl: this.client.transport
          })
          return data
        } catch (error) {
          if (attempt || (error as ViaSocketError)?.status !== 401) throw error
          this.memoryCache = undefined
        }
      }
    }
  }

  /**
   * MCP servers this user makes, for an agent or an AI product they build in your product: each gets its own MCP URL
   * they add to Claude, ChatGPT, Cursor or another agent. Everything here is this user's alone: they see no other
   * user's servers, nor yours. Your product's own single MCP server is made with `npx viasocket-apps mcp` instead.
   */
  readonly mcp = {
    /**
     * Creates the server, or updates the one `saved` names, to match `definition` (the `viasocket.mcp.json` shape,
     * without a slug); what it no longer lists is removed. Save the returned `ids` with the server and pass them next
     * time. If it throws, `error.ids` holds what was made so far: save those too.
     */
    sync: (definition: McpServerDefinition, saved?: Partial<McpServerIds> | null): Promise<McpSyncResult> =>
      syncMcpServer(this.mcpApi, this.mcpHost(), definition, saved),

    /** This user's servers, with their MCP URLs. */
    list: async (): Promise<McpServerSummary[]> => {
      const servers = await this.mcpApi<Array<{ _id: string; name?: string; url?: string }>>('GET', '/mcp')
      return (servers ?? []).map((server) => ({
        id: String(server._id),
        name: server.name ?? '',
        url: server.url ?? '' // the host answers each server's URL; a user's servers are on their own account, not your org
      }))
    },

    /** Deletes a server `sync` made, with its tools, skills and prompts. */
    remove: (ids: Partial<McpServerIds>): Promise<void> => removeMcpServer(this.mcpApi, ids),

    /** Any other call of https://mcp.viasocket.com/api-reference.md, as this user: `mcp.call('GET', '/tools/<serverId>')`. */
    call: <T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> => this.mcpApi<T>(method, path, body),

    /** A fresh management token for this user, one hour. `sync`, `list`, `remove` and `call` keep their own. */
    token: async (): Promise<McpToken> => {
      const { data } = await this.call<{ token: string; expires_in: number; api: string }>('GET', '/embed/mcp/token')
      return { token: data.token, expiresIn: data.expires_in, api: trimSlash(data.api || this.client.mcpApiBaseUrl) }
    }
  }

  private mcpHost(): string {
    return this.client.mcpApiBaseUrl.replace(/\/api$/, '')
  }

  private readonly mcpApi: McpApi = async <T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> => {
    if (!required('path', path).startsWith('/')) throw new ViaSocketError('mcp.call: path starts with /', { status: null })
    for (let attempt = 0; ; attempt++) {
      const { token } = await this.mcpToken()
      try {
        const { data } = await request<T>({
          method,
          url: `${this.client.mcpApiBaseUrl}${path}`,
          token: `Bearer ${token}`,
          body: body === undefined ? undefined : JSON.stringify(body),
          fetchImpl: this.client.transport
        })
        return data
      } catch (error) {
        if (attempt || (error as ViaSocketError)?.status !== 401) throw error
        this.mcpCache = undefined
      }
    }
  }

  private async mcpToken(): Promise<McpToken> {
    const cached = this.mcpCache
    if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token
    const entry = { token: this.mcp.token(), expiresAt: Infinity }
    this.mcpCache = entry
    try {
      const value = await entry.token
      entry.expiresAt = Date.now() + value.expiresIn * 1000
      return value
    } catch (error) {
      if (this.mcpCache === entry) this.mcpCache = undefined
      throw error
    }
  }

  private async memoryToken(): Promise<MemoryToken> {
    const cached = this.memoryCache
    if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token
    const entry = { token: this.memory.token(), expiresAt: Infinity }
    this.memoryCache = entry
    try {
      const value = await entry.token
      entry.expiresAt = Date.now() + value.expiresIn * 1000
      return value
    } catch (error) {
      if (this.memoryCache === entry) this.memoryCache = undefined
      throw error
    }
  }

  /**
   * Every app this user has connected, as the API sends each entry: `id` is the `auth_id`
   * (there is no `identifier` key), with the app's `service_id` and `service_name`, the `connection_label`
   * and `isExpired`. Nothing is mapped or dropped.
   */
  async listConnections(): Promise<Connection[]> {
    const { data } = await this.call<unknown>('GET', '/embed/authentications')
    return Array.isArray(data) ? (data as Connection[]) : []
  }

  /** Disconnects an app. Disable the flows built on it first, or they stop working. */
  async revokeConnection(authId: string): Promise<void> {
    await this.call('DELETE', `/embed/authentications/revoke/${required('authId', authId)}`)
  }

  // Automations built from code: https://viasocket.com/docs/automations.md. One flow per automation; create it
  // once, keep its scriptId, send every change to it. Saving the trigger and the steps publishes it.

  /** The user's own token the Automation API takes (`GET /users/register`), derived once per scope. */
  private automationToken(): Promise<string> {
    this.automationTokenPromise ??= (async () => {
      const { data } = await this.call<{ token?: string }>('GET', '/users/register')
      if (!data?.token) throw new ViaSocketError('viaSocket answered /users/register without a token', { status: null, body: data })
      return data.token
    })()
    return this.automationTokenPromise
  }

  private async automationCall<T = unknown>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const { data } = await request<T>({
      method,
      url: `${this.client.apiBaseUrl}${path}`,
      headers: { proxy_auth_token: await this.automationToken() },
      body: body === undefined ? undefined : JSON.stringify(body),
      fetchImpl: this.client.transport
    })
    return data
  }

  /** An empty flow for this user; `title` and `description` are what they see. Answers its scriptId. */
  async createFlow(params: { title: string; description?: string }): Promise<{ scriptId: string; title: string; status: string }> {
    const body: Record<string, unknown> = { title: required('title', params?.title) }
    if (params.description !== undefined) body.description = params.description
    const data = await this.automationCall<{ script_id: string; title: string; status: string }>('POST', '/automations', body)
    return { scriptId: data.script_id, title: data.title, status: String(data.status) }
  }

  /**
   * Saves, or replaces, what starts the flow. Another user's flow is a 403; a field the trigger type does not take, a 400 naming it.
   * A `plugin` trigger also subscribes with the app and fetches one live sample event from it, so this call can take
   * some seconds: do not abort it with a short timeout of your own (an abort is not a refusal; the save may have landed).
   */
  async setTrigger(scriptId: string, trigger: AutomationTrigger): Promise<AutomationTriggerResult> {
    const data = await this.automationCall<Record<string, unknown>>('POST', `/automations/${required('scriptId', scriptId)}/trigger`, triggerBody(trigger))
    return toTriggerResult(data)
  }

  /** Replaces every step, then publishes the flow. A step left out is deleted: `readFlow` first when editing. */
  async saveSteps(scriptId: string, steps: AutomationStep[]): Promise<AutomationFlow> {
    if (!Array.isArray(steps) || !steps.length) throw new Error('steps must be a non-empty array')
    const data = await this.automationCall<Record<string, unknown>>('POST', `/automations/${required('scriptId', scriptId)}/steps`, { steps: steps.map(stepBody) })
    return toFlow(data)
  }

  /** The flow as saved: its trigger, every step with its code, the variables, the version. */
  async readFlow(scriptId: string): Promise<AutomationFlow> {
    const data = await this.automationCall<Record<string, unknown>>('GET', `/automations/${required('scriptId', scriptId)}`)
    return toFlow(data)
  }

  /** The flow's runs of the last 30 days, newest first; they appear about a minute after a run. Another user's flow is a 403. */
  async runHistory(scriptId: string, params: RunHistoryParams = {}): Promise<AutomationRun[]> {
    const id = required('scriptId', scriptId)
    const page = params.page ?? 1
    const limit = params.limit ?? 40
    const data = await this.automationCall<{ finalResponse?: Record<string, unknown>[] }>(
      'GET',
      `/logs/orgId/${this.client.orgId}?projectId=${this.client.projectId}&scriptId=${encodeURIComponent(id)}&page=${page}&limit=${limit}`
    )
    return (data?.finalResponse ?? []).map(toRun)
  }
}
