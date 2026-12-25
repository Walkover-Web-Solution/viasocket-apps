/**
 * The one place a request is made and a response judged.
 *
 * The embed endpoints answer with one envelope, `{ success, data }`, and can say "no" two ways:
 * a non-2xx status, or a 2xx whose body carries `success: false`. Callers should never have to
 * remember that, so both become a ViaSocketError here with the API's own message attached —
 * that message is almost always the explanation.
 *
 * The action runner is the exception: some actions answer in that envelope, many hand back their
 * own result at the top level — with no `success` or `data` key at all (Gmail's list-mails returns
 * `{ emails, nextPageToken }`), or with a `success` key of their own and no `data` (Slack's "Find
 * Public channel" returns `{ success, channels }`). So a body is the envelope only when it carries a
 * boolean `success` AND a `data` key, or is a refusal (`success: false`); anything else is the
 * result itself. Getting this wrong returned `undefined` for every such action.
 */

import { ViaSocketError } from './errors.js'
import type { Envelope } from './types.js'

export interface RequestOptions {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  url: string
  /** The embed token. Omitted for the action runner, where the script_id is the credential. */
  token?: string
  /** Already serialised. `''` sends an empty body, which is what /embed/enable expects. */
  body?: string
  fetchImpl: typeof fetch
  /** Aborts the request; an abort is thrown as is, so a caller can tell a timeout from a refusal. */
  signal?: AbortSignal
  /** More headers, as sent: the Automation API takes the user's own token as `proxy_auth_token`. */
  headers?: Record<string, string>
}

/**
 * The URL as an error may show it. A run URL's path is `/func/<script_id>`, and the script_id is the
 * credential that runs actions on a user's connection: errors reach agent tools, models and logs, so
 * it never appears in one.
 */
const shownUrl = (url: string) => url.replace(/\/func\/[^/?#]+/, '/func/<script_id>')

export async function request<T = unknown>(options: RequestOptions): Promise<Envelope<T>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(options.headers ?? {}) }
  if (options.token) headers.authorization = options.token

  let response: Response
  let text: string
  try {
    response = await options.fetchImpl(options.url, { method: options.method, headers, body: options.body, signal: options.signal })
    // Inside the try: a connection can also drop while the body is read.
    text = await response.text()
  } catch (error) {
    if ((error as Error)?.name === 'TimeoutError' || (error as Error)?.name === 'AbortError') throw error
    throw new ViaSocketError(`Request to ${shownUrl(options.url)} failed: ${(error as Error)?.message || 'network error'}`, { status: null })
  }

  let payload: unknown = null
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    payload = text
  }

  const shaped = payload !== null && typeof payload === 'object' ? (payload as { success?: unknown }) : null
  const isEnvelope = shaped !== null && typeof shaped.success === 'boolean' && ('data' in shaped || shaped.success === false)
  const envelope = isEnvelope ? (payload as Envelope<T> & { error?: { message?: string } }) : null
  if (!response.ok || envelope?.success === false) {
    const raw =
      payload && typeof payload === 'object'
        ? (payload as { message?: string; error?: { message?: string }; errorMsg?: { message?: string } | string })
        : null
    // A failed action answers `{ success: false, errorMsg: { status, message, data } }`: the app's own message.
    const errorMsg = typeof raw?.errorMsg === 'string' ? raw.errorMsg : raw?.errorMsg?.message
    const message =
      envelope?.message ||
      envelope?.error?.message ||
      errorMsg ||
      raw?.message ||
      raw?.error?.message ||
      `viaSocket responded ${response.status} for ${options.method} ${shownUrl(options.url)}`
    throw new ViaSocketError(message, { status: response.status, body: payload })
  }

  return (envelope ?? { success: true, data: payload as T }) as Envelope<T>
}
