/**
 * Public types. Everything the API returns in snake_case is mapped to camelCase here, so the
 * shape a caller sees is the shape a JavaScript codebase expects — and so that if a field is
 * ever renamed upstream, it is renamed in one place.
 */

export interface ViaSocketOptions {
  /** Your organisation id, from the Install Code page. */
  orgId: string
  /** The Apps API project id, from the Install Code page. */
  projectId: string
  /**
   * Your org's signing secret. Server-side only: anyone holding it can act as any of your
   * users. Read it from an environment variable, never from a bundle.
   */
  secret: string
  /** Defaults to https://flow-api.viasocket.com. Override for a different environment. */
  apiBaseUrl?: string
  /** Where actions run. Defaults to https://flow.sokt.io. */
  runBaseUrl?: string
  /** The MCP management API, for `user.mcp`. Defaults to https://mcp.viasocket.com/api. */
  mcpApiBaseUrl?: string
  /** Swap the transport — for tests, retries, or a runtime without a global fetch. */
  fetch?: typeof fetch
}

/** One choice a field accepts. Show the label; put the value in inputData. */
export interface Option {
  label: string
  value: string
}

export interface ListOptionsResult {
  options: Option[]
  /**
   * What to send back as `paginate` to get the next page; null when there is no more. Opaque: a
   * page number for one app, a cursor for another.
   */
  paginate: unknown
  hasMore: boolean
  /** A note the field returned with its list, for the user to see: why it is empty, what to choose first. */
  message?: string
  /** @deprecated The same as `paginate`, as the id-based route named it. */
  offset: string | null
}

export interface ListOptionsParams {
  /** The field you want choices for, as its full dotted path in the action's inputData (`destination.channel_id`). */
  fieldKey: string
  /** The connection to read through; `'NoAuth'` for an app without sign-in. */
  authId: string
  /**
   * Everything the user has already chosen, nested as inputData is. Fields this one depends on
   * must be present, or the list comes back empty.
   */
  existingFields?: Record<string, unknown>
  /** Which version of the action: `'v55'`. The published one when left out. Only with an app and an action key. */
  version?: string
  /**
   * What the user typed in the box, debounced. A field that supports search filters by it, the
   * others ignore it; a new text starts a new list, without `paginate`.
   */
  search?: string
  /** The `paginate` value the previous page answered with, to get the next page; same `search` and `existingFields`. */
  paginate?: unknown
  /**
   * JavaScript that lists the options instead of the field's own code, for a list the field does
   * not offer. In scope: `__searchText` (the search text) and `context.paginateData[fieldKey]`.
   */
  customCode?: string
}

/** One action or trigger of an app, as `user.listActions` returns it: the names the calls take. */
export interface AppAction {
  /** What `runAction`, `listOptions` and `subscribe` name the action or trigger by: `Send_Email`. */
  key: string
  name: string
  type: 'action' | 'trigger'
  description: string
  /** The plain `action_id` / `trigger_id`: what `connect`'s `actions`, `sampleEvent`, automations and the prebuilt UI take. */
  actionId: string
  /** The published version's name (`V55`): what runs when a call names no version. Null when nothing is published. */
  version: string | null
  /** The published version's id, for the id-based routes. */
  actionVersionId: string | null
  /** Every version that can be named, newest first. */
  versions: Array<{ version: string; actionVersionId: string; status: string }>
  /**
   * Why a flow waits after a step with this action: a person's answer (`intervention`), a set time
   * (`delay`) or the app's callback (`async`); `null` for an action that answers at once. An action that
   * waits belongs in a flow step (`saveSteps`): through an enabled app's URL it answers at once, and the
   * wait has nowhere to come back to.
   */
  pauses: Pauses
}

/** See `AppAction.pauses`. */
export type Pauses = 'intervention' | 'delay' | 'async' | null

export interface AppActions {
  /** The app's slug. */
  app: string
  /** The `service_id` the connect popup and `findEnabled` take. */
  serviceId: string
  actions: AppAction[]
}

export interface ListActionsParams {
  /** Only actions, or only triggers. Both when left out. */
  type?: 'action' | 'trigger'
}

export interface RunActionOptions {
  /** Which version of the action: `'v55'`. The published one when left out. Pin it when your code fills the inputData. */
  version?: string
  /**
   * JavaScript to run instead of the action's own code, with the action's helper functions in
   * scope and the connection's credentials attached to `axios` and `fetch`. See `runCode`.
   */
  customCode?: string
}

export interface RunCodeOptions {
  /** An action whose helper functions the code may call. */
  action?: string
  version?: string
}

export interface EnableResult {
  /** Your run URL for this app and this connection. A credential — keep it server-side. */
  scriptId: string
  webhookUrl: string
  serviceId: string
  authId: string
  /** The app's slug, when it was enabled by it. */
  app?: string
}

export interface SubscribeParams {
  /** The connection to subscribe with; `'NoAuth'` for an app without sign-in. */
  authId: string
  /** Which version of the trigger: `'v11'`. The published one when left out. Only with an app and a trigger key. */
  version?: string
  /** Shown with the subscription in the user's flow list. */
  description?: string
  /**
   * The event's own configuration — which channel, which sheet. For polled triggers it may also
   * carry `scheduledTime`, the minutes between checks as a string: "5" or "15".
   */
  inputData: Record<string, unknown>
  /**
   * What to do when the event fires: a script we run on viaSocket's servers per event. The
   * default. It runs an action in another app the user connected, or calls your own API.
   *
   * It is a string of JavaScript executed away from your process, so it must stand alone — no
   * imports and no reference to anything in your codebase. In scope there: `axios`, `fetch` and
   * `context`; the event the app sent is `context.req.body`. Bake in any value of yours (a
   * script_id, a picked id, an API key) when you build the string. Exactly one of `code` or `webhook`.
   */
  code?: string
  /** Edge case: a public, unauthenticated URL of yours. We POST every raw event to it. */
  webhook?: string
  /** Anything of yours; handed back with every delivery. */
  meta?: Record<string, unknown>
}

export interface SubscribeResult {
  /** The subscription. Keep it — changing or ending the subscription needs it. */
  scriptId: string
  /** The hook we registered on the app's side. */
  hookUrl: string
  title: string
  authId: string
  inputData: Record<string, unknown>
  meta: Record<string, unknown>
}

export interface UpdateSubscriptionParams {
  /** A new script to run per event. Same rules as `SubscribeParams.code`. */
  code?: string
  meta?: Record<string, unknown>
}

/** One flow of an end user: an enabled app, or a trigger subscription. */
export interface Flow {
  /** The script_id. */
  id: string
  title: string
  status: string
  webhook: string
  description: string
  authId: string
  serviceId: string
}

/** What `setFlowStatus` sets: `2` pauses, `1` resumes or restores, `0` deletes. */
export type FlowStatus = 0 | 1 | 2

/**
 * What starts an automation (`setTrigger`), as the automations page names it:
 * - `webhook`: the product POSTs to the flow's URL. `runOncePerItem` runs it once per element of the posted
 *   array (`arrayKey` when the array sits under a key, `transformCode` when JavaScript over `context.req.body`
 *   builds it; either turns `runOncePerItem` on). `customResponse` answers the caller with that text instead
 *   of the last step's return; not with per-item runs.
 * - `cron`: a schedule, five-field cron or plain words ("Every day at 9am"); `timezone` an IANA zone, the
 *   workspace's own when left out.
 * - `plugin`: an event of a connected app, by its `triggerId` from `listActions`; `authId` the user's
 *   connection (left out for an app without sign-in); `inputData` the trigger's input.
 */
export type AutomationTrigger =
  | { triggerType: 'webhook'; runOncePerItem?: boolean; arrayKey?: string; transformCode?: string; customResponse?: string }
  | { triggerType: 'cron'; cronStatement: string; timezone?: string }
  | { triggerType: 'plugin'; triggerId: string; authId?: string; inputData?: Record<string, unknown> }

/** The saved trigger, as `setTrigger` and `readFlow` answer it. */
export interface AutomationTriggerResult {
  scriptId: string
  /** `draft` until the steps are saved, then `active`. */
  status: string
  triggerType: 'webhook' | 'cron' | 'plugin'
  /** The URL a `webhook` flow is POSTed to. */
  webhookUrl?: string
  runOncePerItem?: boolean
  arrayKey?: string
  transformCode?: string
  customResponse?: string
  cronStatement?: string
  /** The schedule in viaSocket's words ("At 09:00 AM every day"): compare the meaning, not the text. */
  schedule?: string
  timezone?: string
  triggerId?: string
  authId?: string
  inputData?: Record<string, unknown>
  /** A real event of a `plugin` trigger, for mapping the steps. */
  sampleData?: unknown
}

/** One step of an automation: JavaScript that runs in viaSocket's VM, with the actions it may call. */
export interface AutomationStep {
  /** Lowercase letters, digits and `_`; starts with a letter; unique in the flow. Later steps read `context.res.<stepname>`. */
  stepname: string
  /** One JavaScript string; its `return` is the step's result. The trigger's payload is `context.req.body`. */
  code: string
  /**
   * The actions the code calls, each by the `name` the code uses (`sendMessage`), with the user's `authId`
   * (`'NoAuth'` for an app without sign-in) and the action's `actionId` from `listActions`. `[]` for a step
   * that only decides or transforms.
   */
  serviceActionFunctions?: Array<{ name: string; authId: string; actionId: string }>
  description?: string
}

/** The flow as `readFlow` (and `saveSteps`) answers it. */
export interface AutomationFlow {
  scriptId: string
  title: string
  /** `draft`, `active`, `paused` or `deleted`. */
  status: string
  trigger: AutomationTriggerResult
  steps: AutomationStep[]
  variables: unknown[]
  /** Moves on every save, changed or not. */
  version: string
  /** The URL a `webhook` flow is POSTed to. */
  webhookUrl?: string
}

/** One run of an automation, newest first in `runHistory`; the fields a product reads, the rest as sent. */
export interface AutomationRun {
  flowHitId: string
  /** `success` or `failed`. */
  status: string
  /** When the run started (ISO). */
  requestTimestamp: string
  /** The last step's result as a JSON string, or null. */
  output: string | null
  /** Each step's log lines, by step name. */
  console: Record<string, string>
  steps: Array<{ id: string; status: number; timeTaken: number }>
  [key: string]: unknown
}

export interface RunHistoryParams {
  /** 1-based. */
  page?: number
  /** Up to 40. */
  limit?: number
}

export interface RenameFlowParams {
  title: string
  description?: string
  /** Anything of yours; comes back as `metadata` in the prebuilt UI's flow events. */
  meta?: Record<string, unknown>
}

/** The envelope every viaSocket endpoint answers with. */
/** One app of the catalog, from a search or the full list. */
export interface CatalogApp {
  /** The `service_id` every other call takes. */
  serviceId: string
  name: string
  description: string
  iconUrl: string
  /**
   * The app's slug (`slack`, `google-sheets`): what code names a fixed app by, resolved with
   * `catalog.serviceIdFor`. Case-sensitive. Only the full list carries it, and `category` and `domain`.
   */
  slug?: string
  category?: string[]
  domain?: string
}

/** One built-in plug — `catalog.listBuiltIn()` — with its published actions. */
export interface BuiltInApp {
  serviceId: string
  slug: string
  name: string
  iconUrl: string
  /** `false`: no Connect button, and `'NoAuth'` wherever a call takes an `authId`. */
  requiresAuth: boolean
  actions: CatalogAction[]
}

export interface ListAppsParams {
  /** Up to 200, the API's cap. */
  limit?: number
  offset?: number
  /** One of the catalog's category names, e.g. "CRM". */
  category?: string
}

/** The app, once, at the top of `catalog.versions()`. */
export interface CatalogService {
  service_id: string
  /** The display name. The API sends `null` for an unknown id; `versions()` then returns `null` instead of a catalog. */
  name: string
  description: string | null
  icon_url: string | null
  /** `Auth2.0`, `apikey`, `NoAuth`, … Informational: connect handles it. */
  auth_type: string | null
  /** `false` for an app without sign-in: no connect button, and `'NoAuth'` wherever a call takes an `authId`. */
  requires_auth: boolean
  category?: string[]
}

interface CatalogEventBase {
  /** The key the readable routes name the event by (`Send_Email`), as `user.listActions` lists it. */
  key?: string
  name: string
  description: string
  /**
   * The field schema a form is rendered from; `inputData` follows it. A `dropdown` / `multiselect`
   * block with no `options` (or with `enableSearchApi` / `willDynamicFetchOptions`), and an
   * `input groups` block with no children in `steps`, is a picker: fill it with `listOptions`. The
   * schema carries no generator code.
   */
  input_schema: Record<string, unknown>
  /** The published version's name (`V107`): what `versionIdFor` checks the version in your code against. */
  versionid?: string
  /** The connector author's example of the response or event, from another account: map from a real one. */
  sample_output?: unknown
  updated_at?: string
  [key: string]: unknown
}

/** One published action, its two ids named as the calls take them. */
export interface CatalogAction extends CatalogEventBase {
  /**
   * The action’s own id: what `connect`’s `actions`, an automation step’s `action_id` and the
   * prebuilt UI’s `open: { actionId }` take. Looks like the version id and is not interchangeable with it.
   */
  action_id: string
  /** What `runAction` and `listOptions` take — and only those. */
  action_version_id: string
}

/** One published trigger, its two ids named as the calls take them. */
export interface CatalogTrigger extends CatalogEventBase {
  /**
   * The trigger’s own id: what `connect`’s `actions`, an automation’s `trigger_id` and the prebuilt
   * UI’s `open: { triggerId }` take. Looks like the version id and is not interchangeable with it.
   */
  trigger_id: string
  /** What `subscribe` and `listOptions` take — and only those. */
  trigger_version_id: string
  /** Not reliable yet: the API answers `true` for every trigger. */
  polled?: boolean | null
}

/** @deprecated The catalog no longer returns rows of one shape; use `CatalogAction` and `CatalogTrigger`. */
export type CatalogVersion = CatalogAction | CatalogTrigger

/** What `catalog.versions()` returns for a known app. */
export interface CatalogVersions {
  service: CatalogService
  actions: CatalogAction[]
  triggers: CatalogTrigger[]
}

export interface Envelope<T = unknown> {
  success: boolean
  message?: string
  data: T
  isCached?: boolean
}

/**
 * The AI API — `user.ai`: a chat assistant viaSocket runs for one end user, with threads and
 * history kept per `unique_identifier` and your own HTTP endpoints as the tools it may call.
 */

/** One HTTP endpoint of yours the assistant may call while answering. */
export interface AiTool {
  /** The name the model calls it by, and the name you use in the prompt: letters, digits, underscores. */
  name: string
  /** When to use it, in a sentence or two. The model decides from this. */
  description: string
  /** The endpoint to call: your own backend, with its own auth in `headers`. Never a run URL — its script_id is a credential. */
  url: string
  /** Default POST. */
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** Headers for that call — your own API key. They stay server-side. */
  headers?: Record<string, string>
  /** The parameters the model may fill, each with a `type` and a `description` it fills from. */
  fields?: Record<string, { type: string; description?: string; [key: string]: unknown }>
  /** Which of `fields` the model must fill before calling. */
  requiredParams?: string[]
  /** Maps prompt variables to tool parameters. Advanced; omit for an ordinary tool. */
  toolAndVariablePath?: Record<string, unknown>
}

/** One MCP server the assistant may use the tools of: the product's own, or any other. */
export interface AiMcpServer {
  /** Shown to the model as the server's name. */
  name: string
  /** The server's URL, such as `https://mcp.viasocket.com/connector/acme`. */
  url: string
  /** Sent on every call to it: the user's token for a server with a login (`{ Authorization: 'Bearer …' }`). */
  headers?: Record<string, string>
}

/**
 * One file the user attached to their message, by a public https URL viaSocket's AI can download (a public link, or
 * a pre-signed one that is still valid). Images, PDFs and documents go to the models that take them; video needs a
 * Gemini model (`service: 'gemini'`); audio a Gemini model or Deepgram.
 */
export interface AiAttachment {
  /** `https` only, up to 2000 characters, answering without a login. */
  url: string
  /** Leave it out and viaSocket works it out from the file. `file` is any other document (Word, Excel, CSV, text). */
  type?: 'image' | 'video' | 'audio' | 'pdf' | 'file'
}

export interface AiSendParams {
  /** What the user said. */
  message: string
  /** Up to 10 files the user attached to this message: images, video, audio, PDFs, documents. */
  attachments?: AiAttachment[]
  /**
   * Your own string per conversation: letters, digits, `-` and `_`, up to 100 characters. Omit to
   * start a thread and read the id from the reply. Required with `delivery: 'rtlayer'`, so the
   * browser can subscribe to the thread's channel before the send.
   */
  threadId?: string
  /**
   * The system prompt for this call. It is not stored, so send it every time. May use
   * `{{orgId}}`, `{{projectId}}` and `{{userId}}`. Name the tools in it and say when to use each.
   */
  prompt?: string
  /** `text` (default); `json_object`; or `json_schema`, which needs `jsonSchema`. */
  responseType?: 'text' | 'json_object' | 'json_schema'
  jsonSchema?: { name: string; schema: Record<string, unknown>; strict?: boolean }
  /**
   * A job tag (`model: 'gtwy:classification:fast'`; `gtwy:<task>`, `:fast` or `:best`): viaSocket runs the best model for
   * it, on `service` when given. A model name needs its `service`: `model: 'gpt-6-luna', service: 'openai'`. Omit both
   * for the default. https://viasocket.com/docs/ai.md, "Models: send a tag".
   */
  model?: string
  service?: string
  /** Up to 20. Only the ones this conversation can need. */
  tools?: AiTool[]
  /** Up to 10 MCP servers whose tools the assistant may call, the product's own MCP server among them. */
  mcpServers?: AiMcpServer[]
  /**
   * Your product's own key for the provider that runs (`service`'s; OpenAI's when `model` and `service` are left
   * out): the run is made on it instead of on viaSocket's. On every call, like the model. A key the provider refuses
   * fails the message with the provider's reason. https://viasocket.com/docs/ai.md, "Ask".
   */
  apikey?: string
  /**
   * `sync` (default): the answer in the response. `rtlayer`: a 202 and the answer on the thread's websocket channel.
   * `webhook`: a 202 and the answer POSTed to `webhook.url`. `stream`: the answer as it is written, as events.
   */
  delivery?: 'sync' | 'rtlayer' | 'webhook' | 'stream'
  /** With `delivery: 'webhook'`: where the answer is POSTed. `url` is https; `headers` are sent on that POST as given, up to 20. */
  webhook?: AiWebhook
}

export interface AiWebhook {
  /** `https` only, up to 2000 characters, reachable from the internet. Put your own reference in its path or query. */
  url: string
  /** Up to 20, sent on the POST exactly as given: put a secret of your own here and check it on every POST. */
  headers?: Record<string, string>
}

/** Tokens and cost of one message, as the AI service reports them in a stream's `done` event. */
export interface AiUsage {
  total_tokens?: number
  input_tokens?: number
  output_tokens?: number
  cached_tokens?: number
  reasoning_tokens?: number
  cost?: number
  [key: string]: number | undefined
}

/** The answer, from a synchronous send. */
export interface AiReply {
  threadId: string
  messageId: string
  /** A string, or the parsed object for a JSON `responseType`. */
  content: string | Record<string, unknown>
  /** `completed`, `truncated` (out of output tokens), or `tool_call` (stopped to call a tool). */
  finishReason: 'completed' | 'truncated' | 'tool_call' | string
}

/** The acknowledgement of a send with `delivery: 'rtlayer'`; the answer follows on `channel`. */
export interface AiAccepted {
  threadId: string
  messageId: string
  /** `channelPrefix + threadId`, from `rtlayerToken()`. */
  channel: string
}

/** The acknowledgement of a send with `delivery: 'webhook'`; the answer is POSTed to the webhook under this `messageId`. */
export interface AiQueued {
  threadId: string
  messageId: string
}

/**
 * One event of a streamed answer (`delivery: 'stream'`), as the AI service sends it: `thread` first, then `start`
 * (`model`, `service`, `requested_model`, `message_id`), `delta` (`content` to append), `tool_call`, `tool_result`,
 * and `done` last (`response.data.content` the whole answer, `usage`, `finish_reason`), or `error`. Keys not named
 * here can be ignored. https://viasocket.com/docs/ai/stream.md
 */
export interface AiStreamEvent {
  event?: 'thread' | 'start' | 'delta' | 'tool_call' | 'tool_result' | 'done' | 'error' | string
  thread_id?: string
  message_id?: string
  content?: string
  model?: string
  service?: string
  requested_model?: string
  name?: string
  args?: Record<string, unknown>
  call_id?: string
  finish_reason?: string
  usage?: AiUsage
  response?: { data?: { content?: string; model?: string; message_id?: string; finish_reason?: string; tools_data?: Record<string, unknown> } }
  error?: string
  [key: string]: unknown
}

export interface AiSend {
  (params: AiSendParams & { delivery: 'rtlayer' }): Promise<AiAccepted>
  (params: AiSendParams & { delivery: 'webhook' }): Promise<AiQueued>
  (params: AiSendParams & { delivery: 'stream' }): Promise<AsyncIterable<AiStreamEvent>>
  (params: AiSendParams & { delivery?: 'sync' }): Promise<AiReply>
}

export interface AiThread {
  threadId: string
  /** Written by the AI from the thread's first message; `null` until then. */
  title: string | null
  updatedAt: string
}

export interface AiMessage {
  role: 'user' | 'assistant' | string
  content: string
  /** The files a user message was sent with, when it had any. */
  attachments?: AiAttachment[]
  /** A user message and its reply share one id. */
  messageId: string
  createdAt: string
}

/** 40 exchanges a page; page 1 holds the latest, in chronological order. */
export interface AiHistoryPage {
  threadId: string
  messages: AiMessage[]
  page: number
  hasMore: boolean
}

/** What the browser needs to listen for replies: valid 48 hours, this user's threads only. */
export interface AiRtLayerToken {
  token: string
  orgId: string
  serviceId: string
  /** A thread's channel is this followed by the threadId. */
  channelPrefix: string
  expiresIn: string
}

/** One organisation a signed-in user belongs to, from 36Blocks. */
export interface LoginCompany {
  id: number
  name: string
  roleId: number | null
  roleName: string | null
}

/** The signed-in user, from 36Blocks' `/c/getDetails`. */
export interface LoginUser {
  /** 36Blocks' id for the user: a stable `unique_identifier` for a per-person viaSocket token. */
  id: number
  name: string
  email: string
  /** Every organisation the user is in, with their role in it. */
  companies: LoginCompany[]
  /** The organisation the session is in now, with the user's role and permissions there; null when none. */
  currentCompany: { id: number; role: { id: number; name: string; isDefault: boolean } | null; permissions: string[] } | null
}

/** What a token may do in one AI-memory space: search it, also add to it, or also change and delete in it. */
export type MemoryAccess = 'read' | 'append' | 'write'

/** Per-user options for `viasocket.user(id, options)`. */
export interface UserOptions {
  /**
   * Shared AI-memory spaces this user's memory token reaches, beside their own: `{ 'teams/acme':
   * 'append', 'product-truth': 'read', 'customers/*': 'read' }`. Up to 20. Signed into the embed token
   * as `memory_spaces`; give a user the same grants on every call.
   */
  memorySpaces?: Record<string, MemoryAccess>
}

/** A token for the AI memory service, for this user. Bearer auth on every call to `url`. */
export interface MemoryToken {
  token: string
  /** The memory service, `https://memory-api.viasocket.com`. */
  url: string
  /** Its MCP endpoint, for an agent that uses memory as tools. */
  mcpUrl: string
  /** Seconds it lasts. */
  expiresIn: number
  /** The user's own space. viaSocket names it, so it is not `users/<your id>`: read it from here. */
  me: string
  /** Every space the token reaches and its access, the user's own included. */
  spaces: Record<string, MemoryAccess>
}

/** One connected app of a user, as `GET /embed/authentications` answers it (`user.listConnections()`). */
export interface Connection {
  /** The `auth_id`: what `enable`, `subscribe`, `listOptions` and `connect({ authId })` take. There is no `identifier` key. */
  id: string
  service_id: string
  service_name: string
  connection_label: string
  /** `true` once the app's token can no longer be refreshed: reconnect in place with `connect({ authId })`. */
  isExpired: boolean
  [key: string]: unknown
}

/** What `user.connectLink(app, options)` takes: where the user comes back, and the connect popup's options by their names. */
export interface ConnectLinkOptions {
  /**
   * Your own https page the browser is sent back to when the attempt ends (`http://localhost` while you
   * build). It arrives with `?app=<slug>` and your `state`, plus `auth_id=<id>` on success, `error=<message>`
   * when the app refused, or `status=cancelled` when the user clicked Cancel.
   *
   * Leave it out when you have no page to come back to (a chat bot, a command line): the user then ends on
   * viaSocket's own "connected" page, and you find the new connection in `user.listConnections()`.
   */
  returnTo?: string
  /** Up to 500 characters of your own; comes back unchanged on the return page. */
  state?: string
  /** The `action_id`s and `trigger_id`s this product uses: the sign-in asks only for their scopes. */
  actions?: string[]
  /** With `actions`: skip the action list and open the app's sign-in directly. */
  skipActionSelection?: boolean
  /** Limit the connection to a list of actions, as `connect({ limitToActions })` does. */
  limitToActions?: boolean
  /** Input keys the user fixes once, right after the sign-in, as `connect({ fixedFields })` does. */
  fixedFields?: string[]
  fixedFieldsTitle?: string
  fixedFieldsText?: string
  /** An existing connection's `authId`, to sign in to it again in place (`isExpired` in `user.listConnections()`). */
  authId?: string
}

/** The link `user.connectLink()` made: send the user's browser to `url`. It is for that user, lasts 15 minutes and works once. */
export interface ConnectLink {
  url: string
  /** When the link stops working, ISO 8601. */
  expiresAt: string
}
