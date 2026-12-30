#!/usr/bin/env node
/* global process, console, fetch, AbortSignal, URL, URLSearchParams, setTimeout, clearTimeout */
/**
 * viasocket-login.mjs — signs in to viaSocket from the command line and sets up .env.
 *
 *   npx -y viasocket-apps login [--env .env] [--no-open] [--timeout 300]
 *   npx -y viasocket-apps setup [--env .env] [--project <id> | --new] [--name <title>] [--no-open] [--timeout 300]
 *   npx -y viasocket-apps mcp [--file viasocket.mcp.json] [--ids viasocket.mcp.ids.json] [--call <tool> --args <json> --token <t>]
 *   npx -y viasocket-apps <login | setup> --remote, then the same command with --code <code>
 *   npx -y viasocket-apps connect <app> [--user <id>] [--actions <id,id>] [--env .env] [--no-open] [--timeout 300] [--check]
 *   npx -y viasocket-apps oauth-app <app> [--id-env <NAME> --secret-env <NAME>] [--remove] [--env .env]
 *   npx -y viasocket-apps check [folder or file ...]
 *
 * This file is `bin/viasocket.mjs` of the viasocket-apps package, which is how it is run: the published
 * package by name, never a script downloaded from a URL.
 *
 * `login` is the OAuth 2.0 sign-in the viaSocket MCP uses (authorization code with PKCE, a client
 * registered on the spot): the command listens on a random port of 127.0.0.1, opens viaSocket's
 * authorize page in your browser — sign in, pick the workspace, click Allow — and the page sends
 * the code back to that port. The command swaps the code for the token, writes it to .env as
 * VIASOCKET_AGENT_TOKEN with VIASOCKET_ORG_ID, and prints the workspace. Nothing here prints a secret.
 *
 * `login --remote` and `setup --remote` are the same sign-in where the browser is on another computer (a cloud
 * sandbox, a remote shell), which 127.0.0.1 cannot reach. The link ends on a viaSocket page that shows a one-time
 * code; the person gives it to whoever ran the command, and the same command with `--code <code>` finishes. The
 * code alone is worth nothing: the PKCE verifier it needs stays in a private file on this machine until then.
 *
 * `setup` is `login` (skipped when .env already holds a working token) plus what a product needs:
 * the workspace's one embed project — reused when there is one, created when there is none, asked
 * for when there are several: at a terminal you pick one from a numbered list, anywhere else (a coding
 * agent, CI, a pipe) it lists them and wants --project — and the workspace's embed signing secret, written as
 * VIASOCKET_PROJECT_ID and VIASOCKET_EMBED_SECRET. It never touches billing, limits or settings of
 * an existing project.
 *
 * `mcp` creates or updates the product's own MCP server on mcp.viasocket.com from one JSON file (the
 * server, its login, its tools, skills and prompts), keeps every id it made in an ids file so a rerun
 * updates instead of duplicating, and tests the URL with tools/list. It mints VIASOCKET_MCP_TOKEN
 * from the agent token (signing in first when .env has none) and keeps it in .env.
 *
 * `connect <app>` connects one app for one end user without a frontend: it prints a viaSocket connect link (one
 * use, for a limited time) that opens in any browser, on this machine or another, waits until that user's connections
 * show the sign-in, then enables the app, so the agent tools run on it at once. `--check` makes no link: it finishes
 * for a sign-in that landed after the command stopped waiting. It needs what `setup` writes.
 *
 * `oauth-app <app>` is for a product that has its own OAuth app with a provider: it saves that app's client ID and
 * client secret for the product's embed project, so the product's users sign in to <app> through it instead of
 * viaSocket's. The two values are read from the env file by the names given and sent straight to viaSocket; they are
 * never printed and never passed on the command line. Without the names it prints the redirect URL to register with
 * the provider and what is saved. It needs what `setup` writes.
 *
 * `check [folder or file ...]` runs viasocket-check.mjs, which sits beside this file: every viaSocket slug, key,
 * id and URL the code hard-codes, checked against the live catalog, and the embed secret never a literal in source.
 *
 * No dependencies, Node 18+. Exit code 0 when .env is written, 1 when sign-in or a call failed,
 * 2 on bad usage, 3 when `setup` needs --project because the workspace has several embeds and there is no terminal to ask at,
 * 130 when that question is left with Ctrl+C; `check` exits 1 on any FAIL.
 */
import { createServer } from 'node:http'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { askProject } from './pick-project.mjs'

const TOKEN_ENV = 'VIASOCKET_AGENT_TOKEN'
const ORG_ENV = 'VIASOCKET_ORG_ID'
const PROJECT_ENV = 'VIASOCKET_PROJECT_ID'
const SECRET_ENV = 'VIASOCKET_EMBED_SECRET'
/** The MCP server; its protected-resource metadata names the authorization server. */
const RESOURCE = process.env.VIASOCKET_OAUTH_RESOURCE || 'https://connect.viasocket.com/mcp'
/** Answers the org the token belongs to; the skill's agent-access page names the same call. */
const WHOAMI_URL = process.env.VIASOCKET_WHOAMI_URL || 'https://flow-api.viasocket.com/oauth/v1/me'
/** The dashboard's API: embed projects and the signing secret, with the token bare in Authorization. */
const API = (process.env.VIASOCKET_API_URL || 'https://flow-api.viasocket.com').replace(/\/+$/, '')
const DASHBOARD = 'https://flow.viasocket.com/agent-access'
/** The page that shows a product's three keys with one Copy button, for a sign-in that never arrived. */
const EMBED_KEYS = 'https://flow.viasocket.com/embed-keys'
/** Where a --remote sign-in ends: the page shows the one-time code to give back to the command. */
const REMOTE_REDIRECT = process.env.VIASOCKET_REMOTE_REDIRECT || 'https://flow.viasocket.com/sign-in-code'
/** The page where a product's own client ID and secret for one app are saved by hand. */
const EMBED_OAUTH_APP = 'https://flow.viasocket.com/embed-oauth-app'
/** The public catalog: one app by its slug or service id, no sign-in. */
const CATALOG_APP = 'https://plug-service.viasocket.com/api/v1/plugins'
const MCP_TOKEN_ENV = 'VIASOCKET_MCP_TOKEN'
/** The MCP server's management API; the servers it hosts are at the same host. */
const MCP_API = (process.env.VIASOCKET_MCP_API_URL || 'https://mcp.viasocket.com/api').replace(/\/+$/, '')
const MCP_HOST = MCP_API.replace(/\/api$/, '')

function usage(code) {
  console.log(
    [
      'usage: viasocket-apps <login | setup | mcp | connect <app> | oauth-app <app> | check [folder ...]> [options]',
      '',
      '  login             sign in; writes VIASOCKET_AGENT_TOKEN and VIASOCKET_ORG_ID',
      '  setup             login if needed, then the embed project and signing secret a product needs:',
      '                    writes VIASOCKET_PROJECT_ID and VIASOCKET_EMBED_SECRET too',
      "  mcp               create or update the product's MCP server from viasocket.mcp.json, then test it",
      '  connect <app>     connect one app (slack, gmail, google-sheets) for one end user and enable it, from a',
      '                    link this command prints (it opens in any browser); needs what setup writes',
      "  oauth-app <app>   use the product's own OAuth app for <app>: saves its client ID and secret, read from the env",
      '                    file by the names --id-env and --secret-env give; without them, shows the redirect URL to',
      '                    register and what is saved; needs what setup writes',
      '  check [folder]    check the code for invented slugs, keys and ids and hand-built URLs against the live',
      '                    catalog (default: the current folder); exits 1 on any FAIL',
      '',
      '  --id-env <NAME>   oauth-app: the env variable that holds the client ID (the value is never passed here)',
      '  --secret-env <NAME>  oauth-app: the env variable that holds the client secret',
      "  --remove          oauth-app: go back to viaSocket's OAuth app for <app>",
      '  --user <id>       connect: the end user it is for, as your agent tools name them (default me)',
      '  --actions <ids>   connect: the action_ids the product needs, with commas; the page then lists only these and',
      '                    asks the app for their access, not for every action of the app',
      '  --file <file>     mcp: the definition (default viasocket.mcp.json)',
      '  --ids <file>      mcp: where the ids of what it made are kept (default viasocket.mcp.ids.json)',
      '  --call <tool>     mcp: after the sync, call this tool on the URL with --args <json> and, on a login server, --token <t>',
      '  --dry-run         mcp: check the definition only; nothing is signed in, created or changed',
      '  --env <file>      the env file (default .env in the current folder)',
      '  --project <id>    setup: which embed project, when the workspace has several (at a terminal, setup asks;',
      '                    anywhere else it lists them and exits 3)',
      '  --new             setup: a new embed project for this product, even when the workspace has others',
      '  --name <title>    setup: the name for the embed project it creates when there is none (default: this folder)',
      '  --remote          login, setup: the browser is on another computer (a cloud sandbox): print a link that ends',
      '                    on a page with a one-time code, and stop',
      '  --code <code>     login, setup: finish the --remote sign-in with that code',
      '  --check           connect: make no link; finish for a sign-in that landed after an earlier run stopped waiting',
      '  --no-open         print the URL instead of opening a browser (a remote shell, a sandbox)',
      '  --timeout <s>     how long to wait for the browser (default 300)',
      '  -h, --help        this text'
    ].join('\n')
  )
  process.exit(code)
}

function parseArgs(argv) {
  const options = {
    command: 'login',
    env: '.env',
    open: true,
    timeout: 300,
    project: '',
    newProject: false,
    dryRun: false,
    name: '',
    file: 'viasocket.mcp.json',
    ids: 'viasocket.mcp.ids.json',
    call: '',
    args: '{}',
    token: '',
    app: '',
    user: 'me',
    actions: [],
    idEnv: '',
    secretEnv: '',
    remove: false,
    remote: false,
    code: '',
    check: false
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const next = () => {
      const value = argv[++i]
      if (value === undefined) usage(2)
      return value
    }
    if (arg === 'login' || arg === 'setup' || arg === 'mcp') options.command = arg
    else if (arg === 'connect' || arg === 'oauth-app') options.command = arg
    else if ((options.command === 'connect' || options.command === 'oauth-app') && !options.app && !arg.startsWith('-')) options.app = arg
    else if (arg === '--id-env') options.idEnv = next()
    else if (arg === '--secret-env') options.secretEnv = next()
    else if (arg === '--remove') options.remove = true
    else if (arg === '--remote') options.remote = true
    else if (arg === '--code') options.code = next()
    else if (arg === '--check') options.check = true
    else if (arg === '--user') options.user = next()
    else if (arg === '--actions')
      options.actions = next()
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)
    else if (arg === '--env') options.env = next()
    else if (arg === '--file') options.file = next()
    else if (arg === '--ids') options.ids = next()
    else if (arg === '--call') options.call = next()
    else if (arg === '--args') options.args = next()
    else if (arg === '--token') options.token = next()
    else if (arg === '--project') options.project = next()
    else if (arg === '--new') options.newProject = true
    else if (arg === '--dry-run') options.dryRun = true
    else if (arg === '--name') options.name = next()
    else if (arg === '--no-open') options.open = false
    else if (arg === '--timeout') options.timeout = Number(next())
    else if (arg === '-h' || arg === '--help') usage(0)
    else {
      console.error(`unknown option: ${arg}`)
      usage(2)
    }
  }
  if (!Number.isFinite(options.timeout) || options.timeout <= 0) usage(2)
  if ((options.remote || options.code) && options.command !== 'login' && options.command !== 'setup') {
    console.error('--remote and --code are for login and setup')
    usage(2)
  }
  if (options.command === 'connect' && !options.app) {
    console.error('connect needs the app, by its slug: connect slack')
    usage(2)
  }
  if (options.command === 'oauth-app') {
    if (!options.app) {
      console.error('oauth-app needs the app, by its slug: oauth-app slack')
      usage(2)
    }
    if (Boolean(options.idEnv) !== Boolean(options.secretEnv)) {
      console.error('oauth-app needs both names: --id-env <NAME> --secret-env <NAME>')
      usage(2)
    }
  }
  return options
}

/** Opens `url` in the default browser; a failure is not an error, the URL is printed anyway. */
function openBrowser(url) {
  const [command, args] =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '', url.replace(/&/g, '^&')]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]]
  try {
    const child = spawn(command, args, { stdio: 'ignore', detached: true })
    child.on('error', () => {})
    child.unref()
  } catch {
    /* printed below */
  }
}

// ---- the env file ---------------------------------------------------------------------------------

const envLines = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/) : [])
const keyOf = (line) =>
  line
    .replace(/^export\s+/, '')
    .split('=')[0]
    .trim()

/** The value of `key` in the env file, unquoted, or '' when absent. */
function getEnv(file, key) {
  const line = envLines(file).find((entry) => keyOf(entry) === key)
  if (!line) return ''
  return line
    .slice(line.indexOf('=') + 1)
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
}

/**
 * Sets `key=value` in the env file: replaces the line if there is one, appends otherwise. A file it creates is
 * readable by its owner only (mode 600; Windows has no such mode), since it holds secrets.
 */
function setEnv(file, key, value) {
  const existed = existsSync(file)
  const existing = existed ? readFileSync(file, 'utf8') : ''
  const eol = existing.includes('\r\n') ? '\r\n' : '\n'
  const lines = existing.split(/\r?\n/)
  while (lines.length && lines[lines.length - 1] === '') lines.pop() // the trailing newline, re-added below
  const index = lines.findIndex((entry) => keyOf(entry) === key)
  if (index >= 0) lines[index] = `${key}=${value}`
  else lines.push(`${key}=${value}`)
  writeFileSync(file, `${lines.join(eol)}${eol}`, existed ? undefined : { mode: 0o600 })
}

/** Says so when the env file sits in a git repository and is not ignored: it holds secrets and would be committed. */
function warnIfNotIgnored(file) {
  const result = spawnSync('git', ['check-ignore', '-q', file], { cwd: dirname(file), stdio: 'ignore' })
  // 0 ignored, 1 not ignored, 128 not a repository (or no git): only 1 is a problem
  if (result.status === 1)
    console.error(`Warning: ${file} is not git-ignored. Add it to .gitignore before the next commit: it holds secrets.`)
}

// ---- the sign-in ----------------------------------------------------------------------------------

/** fetch, with a failure that names the host and why instead of "fetch failed", so a blocked host is seen as one. */
function request(url, init) {
  return fetch(url, init).catch((error) => {
    const why = error?.name === 'TimeoutError' ? 'no answer in time' : error?.cause?.code || error?.cause?.message || error?.message
    throw new Error(`${new URL(url).host} could not be reached (${why}): allow that host from this machine, or check the network`)
  })
}

const getJson = async (url) => {
  const response = await request(url, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response.json()
}

/**
 * The authorization server behind the MCP, found the way an MCP client finds it: the resource's
 * metadata names the server, the server's metadata (RFC 8414, path-aware) names its endpoints.
 */
async function discover(resource) {
  const resourceUrl = new URL(resource)
  const protectedResource = await getJson(`${resourceUrl.origin}/.well-known/oauth-protected-resource${resourceUrl.pathname}`)
  const issuer = protectedResource?.authorization_servers?.[0]
  if (!issuer) throw new Error(`no authorization server in ${resourceUrl.origin}'s metadata`)
  const issuerUrl = new URL(issuer)
  const path = issuerUrl.pathname.replace(/\/$/, '')
  const metadata = await getJson(`${issuerUrl.origin}/.well-known/oauth-authorization-server${path}`)
  for (const key of ['authorization_endpoint', 'token_endpoint', 'registration_endpoint'])
    if (!metadata?.[key]) throw new Error(`the authorization server has no ${key}`)
  return metadata
}

/** A client for this run only: the server registers it, so nothing is shipped in this file. */
async function registerClient(registrationEndpoint, redirectUri) {
  const response = await request(registrationEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      client_name: 'viasocket-apps login',
      redirect_uris: [redirectUri],
      grant_types: ['authorization_code'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none'
    }),
    signal: AbortSignal.timeout(15000)
  })
  const client = await response.json().catch(() => null)
  if (!response.ok || !client?.client_id) throw new Error(`client registration answered ${response.status}`)
  return client
}

const base64url = (buffer) => buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** Swaps the code for the token; the client secret goes along only when the server issued one. */
async function exchangeCode({ tokenEndpoint, client, code, redirectUri, verifier, resource }) {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: client.client_id,
    code_verifier: verifier,
    resource
  })
  if (client.client_secret) body.set('client_secret', client.client_secret)
  const response = await request(tokenEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(15000)
  })
  const token = await response.json().catch(() => null)
  if (!response.ok || typeof token?.access_token !== 'string')
    throw new Error(`the token endpoint answered ${response.status}${token?.error ? `: ${token.error}` : ''}`)
  return token
}

/**
 * The org the token belongs to, with the header the skill uses (the bare token), or null when refused. An unreachable
 * host throws (request names it): that says nothing about the token.
 */
async function whoami(token) {
  const response = await request(WHOAMI_URL, { headers: { Authorization: token }, signal: AbortSignal.timeout(15000) })
  try {
    if (!response.ok) return null
    // Live shape: { data: { user, org: { id, name } } }; a 401 is a bad token. Older shapes are tolerated.
    const body = await response.json()
    const id = body?.data?.org?.id ?? body?.org?.id ?? body?.data?.id ?? body?.id
    const name = body?.data?.org?.name ?? body?.org?.name ?? body?.data?.name ?? body?.name
    return id || name ? { id: id ? String(id) : '', name: name ? String(name) : '' } : null
  } catch {
    return null
  }
}

const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const page = (title, text) =>
  `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:16px system-ui;margin:3em auto;max-width:34em;text-align:center"><h1>${title}</h1><p>${text}</p></body>`

/** Listens on 127.0.0.1 for the browser's redirect; resolves with `{ code }`, `{ error }` when viaSocket refused, or null on timeout. */
function waitForCode({ state, timeout, onReady }) {
  // onReady gets the port and a `fail` that closes the listener and resolves null (registration failed).
  return new Promise((resolveCode) => {
    let timer = null
    const done = (result) => {
      clearTimeout(timer)
      server.close()
      resolveCode(result)
    }
    const server = createServer((request, response) => {
      const url = new URL(request.url, 'http://127.0.0.1')
      if (url.pathname !== '/callback') {
        response.writeHead(404, { 'Content-Type': 'text/plain' })
        response.end('viasocket login is waiting for the browser.\n')
        return
      }
      const error = url.searchParams.get('error')
      const code = url.searchParams.get('code')
      const good = Boolean(code) && url.searchParams.get('state') === state
      response.writeHead(good ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8' })
      response.end(
        good
          ? page('Signed in', 'You can close this tab and go back to your terminal.')
          : page(
              'Sign-in failed',
              error ? `viaSocket answered: ${escapeHtml(error)}.` : 'The reply did not match this sign-in. Run the command again.'
            )
      )
      if (good) done({ code })
      else if (error) done({ error })
    })
    const fail = () => done(null)
    server.listen(0, '127.0.0.1', () => onReady(server.address().port, fail))
    timer = setTimeout(() => done(null), timeout * 1000)
    timer.unref()
  })
}

/** The authorize page's URL for one sign-in. */
function authorizeUrl({ metadata, client, redirectUri, verifier, state }) {
  const url = new URL(metadata.authorization_endpoint)
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: client.client_id,
    redirect_uri: redirectUri,
    code_challenge: base64url(createHash('sha256').update(verifier).digest()),
    code_challenge_method: 'S256',
    state,
    resource: RESOURCE
  }).toString()
  return url.toString()
}

/** Where a --remote sign-in for this env file waits for its code: outside the project, so it is never committed. */
const pendingFile = (envFile) => join(tmpdir(), `viasocket-sign-in-${createHash('sha256').update(envFile).digest('hex').slice(0, 16)}.json`)

/** `--remote`: prints the link and keeps what `--code` needs to finish. */
async function startRemoteSignIn(options, envFile) {
  const metadata = await discover(RESOURCE)
  const client = await registerClient(metadata.registration_endpoint, REMOTE_REDIRECT)
  const verifier = base64url(randomBytes(32))
  const url = authorizeUrl({ metadata, client, redirectUri: REMOTE_REDIRECT, verifier, state: randomBytes(16).toString('hex') })
  const file = pendingFile(envFile)
  // Never write through a file someone else left there: this one holds the verifier.
  if (existsSync(file)) unlinkSync(file)
  writeFileSync(file, JSON.stringify({ tokenEndpoint: metadata.token_endpoint, client, verifier }), { mode: 0o600, flag: 'wx' })
  console.log(`Sign in to viaSocket (or sign up), pick your company if it asks, and click Allow:\n\n  ${url}\n`)
  console.log(`The page then shows a one-time code. Within five minutes of it, run this same command with --code <code> in place of --remote.`)
}

/** `--code <code>`: the token of the --remote sign-in, or null after printing why. */
async function finishRemoteSignIn(options, envFile) {
  const file = pendingFile(envFile)
  if (!existsSync(file)) {
    console.error(`No sign-in is waiting for a code. Run \`${options.command} --remote\` first, on this machine and with the same --env.`)
    return null
  }
  const { tokenEndpoint, client, verifier } = JSON.parse(readFileSync(file, 'utf8'))
  try {
    const token = await exchangeCode({
      tokenEndpoint,
      client,
      code: options.code.trim(),
      redirectUri: REMOTE_REDIRECT,
      verifier,
      resource: RESOURCE
    })
    unlinkSync(file)
    return token.access_token
  } catch (error) {
    console.error(`${error.message}. A code works once, for five minutes. Run \`${options.command} --remote\` again for a new link.`)
    return null
  }
}

/** The whole sign-in: returns the access token, or null after printing why. */
async function signIn(options, envFile) {
  if (options.code) return finishRemoteSignIn(options, envFile)
  const metadata = await discover(RESOURCE)
  const state = randomBytes(16).toString('hex')
  const verifier = base64url(randomBytes(32))

  let redirectUri = ''
  let client = null
  let registrationFailed = false
  const reply = await waitForCode({
    state,
    timeout: options.timeout,
    onReady: async (port, fail) => {
      redirectUri = `http://127.0.0.1:${port}/callback`
      try {
        client = await registerClient(metadata.registration_endpoint, redirectUri)
      } catch (error) {
        console.error(error.message)
        registrationFailed = true
        fail()
        return
      }
      const url = authorizeUrl({ metadata, client, redirectUri, verifier, state })
      console.log(
        `Sign in to viaSocket (or sign up), pick your company if it asks, and click Allow (waiting ${options.timeout}s):\n\n  ${url}\n`
      )
      if (options.open) openBrowser(url)
    }
  })
  if (reply?.error) {
    console.error(`viaSocket refused the sign-in: ${reply.error}. Run the command again and click Allow.`)
    return null
  }
  const code = reply?.code
  if (!code) {
    if (registrationFailed) return null
    // setup needs the product's three keys, which the token page does not show; login and mcp need the token.
    const fallback =
      options.command === 'setup'
        ? `open ${EMBED_KEYS}, click Copy and paste the three lines it copies (${ORG_ENV}, ${PROJECT_ENV}, ${SECRET_ENV}) into ${options.env}`
        : `copy the token from ${DASHBOARD} into ${options.env} as ${TOKEN_ENV}`
    console.error(`No sign-in arrived in ${options.timeout}s. Run the command again, or ${fallback}.`)
    return null
  }
  const token = await exchangeCode({ tokenEndpoint: metadata.token_endpoint, client, code, redirectUri, verifier, resource: RESOURCE })
  return token.access_token
}

/** A working token and its org: the one in .env when it still works, else a fresh sign-in. */
async function ensureToken(options, envFile) {
  // A code in hand is a sign-in the person just did, perhaps to another workspace: it wins over the saved token.
  const saved = options.code ? '' : getEnv(envFile, TOKEN_ENV)
  if (saved) {
    const org = await whoami(saved)
    if (org) return { token: saved, org, fresh: false }
    console.log(`The ${TOKEN_ENV} in ${options.env} no longer works; signing in again.`)
  }
  if (options.remote) {
    await startRemoteSignIn(options, envFile)
    return null
  }
  const token = await signIn(options, envFile)
  if (!token) return null
  const org = await whoami(token).catch(() => null)
  setEnv(envFile, TOKEN_ENV, token)
  if (org?.id) setEnv(envFile, ORG_ENV, org.id)
  if (!org)
    console.error(
      `Warning: viaSocket's workspace check refused this token. Saved it anyway; report it to viaSocket if the agent's calls fail.`
    )
  return { token, org, fresh: true }
}

// ---- the product's embed project and secret --------------------------------------------------------

/** One dashboard API call with the token bare in Authorization; the envelope's `data`, or a thrown status. */
async function api(token, method, path, body) {
  const response = await request(`${API}${path}`, {
    method,
    headers: { Authorization: token, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000)
  })
  const json = await response.json().catch(() => null)
  if (!response.ok || json?.success === false)
    throw new Error(`${method} ${path} answered ${response.status}${json?.message ? `: ${json.message}` : ''}`)
  return json?.data
}

/**
 * The body every new embed is created with: the same defaults the dashboard's "Create embed" uses
 * (`universal`, `appsApi`, a webhook placeholder connector, the prebuilt UI's default config).
 * Nothing about billing or limits: those stay at the workspace's defaults.
 */
const NEW_EMBED_SETTINGS = {
  serviceType: 'trigger',
  serviceName: 'webhook',
  serviceId: 'webhook',
  permittedEvents: 'all',
  unpermittedEvents: [],
  response: { status: 'notdefined', type: 'custom' },
  config: {
    buttonName: 'Integrations',
    buttonType: 'custom',
    height: '100',
    heightUnit: '%',
    widthUnit: '%',
    width: '100',
    type: 'all_space',
    showEnabled: true,
    filterTrigger: false,
    filterAction: false,
    showServices: true,
    directFlow: false,
    featuredCombinations: {},
    featuredCombinationType: 'default',
    chatbot: false,
    filteredServices: {},
    categories: [],
    universal: true,
    appsApi: true
  }
}

/** The embed project to use: --project, the one already in .env, the workspace's only one, or a new one. */
async function chooseProject({ token, orgId, options, envFile }) {
  const list = await api(token, 'GET', `/orgs/${orgId}/projects?type=embed`)
  const projects = (list?.projects || []).filter((project) => project.status !== 0 && project.status !== '0')
  const byId = (id) => projects.find((project) => String(project.id) === String(id))
  if (options.project) {
    const chosen = byId(options.project)
    if (!chosen) throw new Error(`no embed project ${options.project} in workspace ${orgId}`)
    return { project: chosen, how: 'chosen with --project' }
  }
  const saved = getEnv(envFile, PROJECT_ENV)
  if (!options.newProject && saved && byId(saved)) return { project: byId(saved), how: `already in ${options.env}` }
  if (!options.newProject && projects.length === 1) return { project: projects[0], how: "the workspace's only embed" }
  const title = (options.name || basename(process.cwd()) || 'Integrations').slice(0, 50)
  const create = async () => {
    const created = await api(token, 'POST', `/orgs/${orgId}/projects`, {
      title,
      org_id: orgId,
      type: 'embed',
      settings: NEW_EMBED_SETTINGS
    })
    const id = created?.id || created?.payload?.id
    if (!id) throw new Error('the project was created but its id was not in the reply')
    return { project: { id, title }, how: 'created' }
  }
  if (options.newProject || projects.length === 0) return create()
  // A person at a terminal picks from the list; an agent, CI or a pipe gets the list and exit code 3.
  if (process.stdin.isTTY && process.stdout.isTTY) {
    const choice = await askProject({
      projects,
      newTitle: title,
      heading: `Workspace ${orgId} has ${projects.length} embed projects. Type the number of the one this product uses:`
    })
    if (!choice) {
      console.error('Nothing chosen. Run again, or pass --project <id> or --new.')
      process.exitCode = 130
      return null
    }
    if (choice.create) return create()
    return { project: choice.project, how: 'picked from the list' }
  }
  console.error(
    `Workspace ${orgId} has ${projects.length} embed projects. Run again with --project <id>, one of these, or --new for a new one:`
  )
  for (const project of projects) console.error(`  ${project.id}  ${project.title || ''}`)
  process.exitCode = 3
  return null
}

/**
 * The embed signing secret: the project's own (created when the project has none), or, on a backend
 * without the per-project route, the workspace's (a bare string). The API's middleware turns
 * `data: null` into `{}`, so "no secret yet" arrives as an empty object.
 */
async function embedSecret(token, orgId, projectId) {
  try {
    const existing = await api(token, 'GET', `/projects/${projectId}/secret`)
    const secret = existing?.secret || (await api(token, 'POST', `/projects/${projectId}/secret`))?.secret
    if (typeof secret !== 'string' || !secret) throw new Error(`the project's secret endpoint answered without a secret`)
    return { secret, scope: 'project' }
  } catch (error) {
    if (!/answered 404/.test(error?.message || '')) throw error
  }
  const data = await api(token, 'GET', `/orgs/${orgId}/token`)
  const secret = typeof data === 'string' ? data : data?.secret || data?.token
  if (typeof secret !== 'string' || !secret)
    throw new Error('the workspace has no embed signing secret; create one on the embed’s Install Code page')
  return { secret, scope: 'workspace' }
}

// ---- the product's MCP server ----------------------------------------------------------------------

/** One management API call with the MCP token; the envelope's `data`, or a thrown status. */
async function mcpApi(token, method, path, body) {
  const response = await request(`${MCP_API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000)
  })
  const json = await response.json().catch(() => null)
  if (!response.ok || json?.success === false) {
    const reason = json?.message || json?.error
    const error = new Error(`${method} ${path} answered ${response.status}${reason ? `: ${reason}` : ''}`)
    error.status = response.status
    throw error
  }
  return json?.data
}

/** The MCP token: the one in .env while it works, else a new one minted with the agent token (signing in first if needed). */
async function ensureMcpToken(options, envFile) {
  const saved = getEnv(envFile, MCP_TOKEN_ENV)
  if (saved) {
    const works = await mcpApi(saved, 'GET', '/mcp').then(
      () => true,
      (error) => error.status !== 401
    )
    if (works) return saved
    console.log(`The ${MCP_TOKEN_ENV} in ${options.env} has expired; getting a new one.`)
  }
  const ensured = await ensureToken(options, envFile)
  if (!ensured) return null
  const minted = await api(ensured.token, 'GET', '/mcp/agent-token')
  if (typeof minted?.token !== 'string' || !minted.token) throw new Error('viaSocket answered without an MCP token')
  setEnv(envFile, MCP_TOKEN_ENV, minted.token)
  return minted.token
}

/**
 * `${NAME}` in any string of the definition is read from the env file, and only from it: the definition is sent to
 * mcp.viasocket.com, so a name in it must never pull a value out of the shell's environment (a cloud key, a CI
 * secret) that nobody put in the file for this. viaSocket's own keys are refused: a tool's headers never carry
 * them. A missing one is an error.
 */
function fillEnv(value, envFile, path = '') {
  if (typeof value === 'string')
    return value.replace(/\$\{([A-Z0-9_]+)\}/g, (_match, name) => {
      if ([TOKEN_ENV, SECRET_ENV, MCP_TOKEN_ENV].includes(name))
        throw new Error(`${path || 'the definition'} names ${name}: a viaSocket key never goes into an MCP server's definition`)
      const found = getEnv(envFile, name)
      if (!found) throw new Error(`${path || 'the definition'} needs ${name}, which is not in ${envFile}`)
      return found
    })
  if (Array.isArray(value)) return value.map((item, index) => fillEnv(item, envFile, `${path}[${index}]`))
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fillEnv(item, envFile, path ? `${path}.${key}` : key)]))
  return value
}

const MCP_NAME = /^[a-z0-9_]{1,45}$/
const MCP_SLUG = /^[a-z0-9](?:[a-z0-9_-]{0,61}[a-z0-9])$/
const MCP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

/**
 * The skill's MCP page before 2026-10-29.2 told products to keep the ids of a server made by hand in
 * viasocket.mcp.json: `{ "server" (or "mcpServerId"): "<_id>", "slug", "url", "tools": { "<name>": "<_id>" } }`.
 * Such a file is the ids file under the old name: its ids, in the ids file's shape, or null for a definition.
 */
function legacyIds(raw) {
  const server = raw?.server ?? raw?.mcpServerId
  const tools = raw?.tools
  // A definition lists its tools as objects; an ids file maps their names to ids. A definition that also carries the
  // old layout's server id is still a definition: keepServerId moves that id to the ids file.
  if (Array.isArray(tools)) return null
  const toolIds = Boolean(tools) && typeof tools === 'object'
  const namedIds = toolIds && Object.keys(tools).length > 0 && Object.values(tools).every((id) => typeof id === 'string')
  if (typeof server !== 'string' && !namedIds) return null
  const ids = { ...raw, tools: toolIds ? tools : {} }
  delete ids.mcpServerId
  if (typeof server === 'string') ids.server = server
  return ids
}

/** An ids-only definition file: moved to the ids file when there is none, so the next run updates that server instead of making a second. */
function moveLegacyIds(file, ids, options) {
  const idsFile = resolve(process.cwd(), options.ids)
  const what = `${options.file} holds the ids of a server made before the mcp command (the MCP page's earlier layout), not a definition`
  if (existsSync(idsFile)) {
    const other = JSON.parse(readFileSync(idsFile, 'utf8'))
    throw new Error(
      `${what}, and ${options.ids} exists too (server ${other.server || 'none'}; ${options.file} names ${ids.server || 'none'}). ` +
        `Keep the ids of the server the product's users have in ${options.ids}, then replace ${options.file} with the definition the MCP page shows, and rerun.`
    )
  }
  const slug = ids.slug || /\/connector\/([^/?#]+)/.exec(String(ids.url || ''))?.[1]
  if (!ids.server)
    throw new Error(
      `${what}, without the server's id. Move it to ${options.ids} with "server": "<the server's _id>", then write the definition the MCP page shows in ${options.file}, and rerun.`
    )
  writeFileSync(idsFile, `${JSON.stringify(ids, null, 2)}\n`)
  unlinkSync(file)
  throw new Error(
    [
      `${what}. Moved it to ${options.ids}, so the next run updates server ${ids.server} instead of creating a second one.`,
      `Now write the definition in ${options.file} as the MCP page shows${slug ? `, with "slug": "${slug}" to keep the URL` : ''}, and rerun.`,
      `A tool of ${options.ids} that the definition does not name is removed on that run; use the same tool names to keep them.`,
      `Skills and prompts the server already has are kept when the definition uses their names.`
    ].join('\n')
  )
}

/**
 * A definition that still carries the old layout's server id (`server` or `mcpServerId` beside its tools): the id goes
 * to the ids file when that file has none, so the run updates that server instead of creating a second one. A different
 * id already there is the server the product's users have, and stays.
 */
function keepServerId(raw, options) {
  const server = raw?.server ?? raw?.mcpServerId
  if (typeof server !== 'string' || !server) return
  const idsFile = resolve(process.cwd(), options.ids)
  const ids = existsSync(idsFile) ? JSON.parse(readFileSync(idsFile, 'utf8')) : {}
  if (ids.server && ids.server !== server)
    throw new Error(
      `${options.file} names server ${server}, but ${options.ids} names ${ids.server}, the server the product's users have. Remove "server" from ${options.file} (or put the right id in ${options.ids}) and rerun.`
    )
  if (ids.server) return
  for (const key of ['slug', 'url']) if (typeof raw[key] === 'string' && !ids[key]) ids[key] = raw[key]
  writeFileSync(idsFile, `${JSON.stringify({ ...ids, server }, null, 2)}\n`)
  console.log(
    `${options.file} names server ${server}: kept in ${options.ids}, where the ids live, so this run updates it. "server" can go from ${options.file}.`
  )
}

/** The definition file, checked: what is wrong is said by its key, before anything is created. */
function readDefinition(options, envFile) {
  const file = resolve(process.cwd(), options.file)
  if (!existsSync(file)) throw new Error(`no definition at ${file}; write one as the skill's MCP page shows, or pass --file`)
  let raw
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(`${options.file} is not valid JSON: ${error.message}`)
  }
  const legacy = legacyIds(raw)
  if (legacy) moveLegacyIds(file, legacy, options)
  keepServerId(raw, options)
  // `${NAME}` is filled only where a value goes, the login and each tool's api: the words every client reads
  // (instructions, descriptions, skills, prompts) are sent as written, so a value from .env never reaches them.
  const definition = {
    ...raw,
    ...(raw?.login ? { login: fillEnv(raw.login, envFile, 'login') } : {}),
    ...(Array.isArray(raw?.tools)
      ? { tools: raw.tools.map((tool, index) => (tool?.api ? { ...tool, api: fillEnv(tool.api, envFile, `tools[${index}].api`) } : tool)) }
      : {})
  }
  const fail = (what) => {
    throw new Error(`${options.file}: ${what}`)
  }
  const entry = (item, at) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) fail(`${at} must be an object`)
  }
  if (!definition.name || typeof definition.name !== 'string') fail('"name" (the product, shown to users) is required')
  if (definition.slug !== undefined && !MCP_SLUG.test(String(definition.slug)))
    fail('"slug" must be 2 to 63 lowercase letters, digits, _ or -, starting and ending with a letter or digit')
  const login = definition.login || { mode: 'none' }
  if (!['none', 'api-key', 'oauth'].includes(login.mode)) fail('"login.mode" must be "none", "api-key" or "oauth"')
  if (login.mode !== 'none' && !login.validationUrl)
    fail('"login.validationUrl" (an endpoint that answers 200 for a valid token) is required')
  if (login.mode === 'oauth')
    for (const key of ['loginUrl', 'tokenUrl', 'clientId', 'clientSecret'])
      if (!login[key]) fail(`"login.${key}" is required for an OAuth login (use "\${ENV_NAME}" for the secret)`)
  if (login.method && !['GET', 'POST'].includes(login.method)) fail('"login.method" must be GET or POST')
  const tools = definition.tools || []
  if (!Array.isArray(tools) || !tools.length) fail('"tools" needs at least one tool')
  const names = new Set()
  tools.forEach((tool, index) => {
    const at = `tools[${index}]`
    entry(tool, at)
    if (!MCP_NAME.test(String(tool.name || ''))) fail(`${at}.name must be snake_case, at most 45 characters`)
    if (names.has(tool.name)) fail(`${at}.name "${tool.name}" is used twice`)
    names.add(tool.name)
    if (!tool.description) fail(`${at}.description (one sentence on when the AI should use it) is required`)
    if (!tool.api?.url || !/^https:\/\//.test(tool.api.url)) fail(`${at}.api.url must be an https URL of the product's API`)
    if (tool.api.method && !MCP_METHODS.includes(String(tool.api.method).toUpperCase()))
      fail(`${at}.api.method must be one of ${MCP_METHODS.join(', ')}`)
    if (tool.inputSchema && (typeof tool.inputSchema !== 'object' || tool.inputSchema.type !== 'object'))
      fail(`${at}.inputSchema must be a JSON Schema object with "type": "object"`)
    const headerNames = Object.keys(tool.api.headers || {}).map((name) => name.toLowerCase())
    if (login.mode !== 'none' && headerNames.includes((tool.api.tokenHeader || 'Authorization').toLowerCase()))
      fail(`${at}.api.headers sets the token header itself, so the user's token would never reach it; drop that header or set tokenHeader`)
  })
  ;(definition.skills || []).forEach((skill, index) => {
    const at = `skills[${index}]`
    entry(skill, at)
    if (!MCP_NAME.test(String(skill.name || ''))) fail(`${at}.name must be snake_case, at most 45 characters`)
    if (!skill.description) fail(`${at}.description (one sentence on when to load it) is required`)
    if (!skill.content && !skill.file) fail(`${at} needs "content" (markdown) or "file" (a markdown file next to the definition)`)
    if (skill.file) {
      const skillFile = resolve(file, '..', skill.file)
      if (!existsSync(skillFile)) fail(`${at}.file ${skill.file} does not exist`)
      // Its text goes to every client that connects: a markdown file of its own in the definition's folder, never
      // .env or a link to another file.
      const inFolder = relative(dirname(file), skillFile)
      const info = lstatSync(skillFile)
      if (!/\.(md|markdown)$/i.test(skillFile) || inFolder.startsWith('..') || isAbsolute(inFolder) || !info.isFile() || info.nlink > 1)
        fail(`${at}.file must be a markdown file in the definition's folder, not a link to another file`)
      skill.content = readFileSync(skillFile, 'utf8')
    }
  })
  ;(definition.prompts || []).forEach((prompt, index) => {
    const at = `prompts[${index}]`
    entry(prompt, at)
    if (!MCP_NAME.test(String(prompt.name || ''))) fail(`${at}.name must be snake_case, at most 45 characters`)
    if (!prompt.content) fail(`${at}.content (the request, with {{argument}} placeholders) is required`)
    for (const argument of prompt.arguments || [])
      if (!argument?.name || !prompt.content.includes(`{{${argument.name}}}`))
        fail(`${at}: argument "${argument?.name}" is not used as {{${argument?.name}}} in content`)
  })
  return { ...definition, login, tools, skills: definition.skills || [], prompts: definition.prompts || [] }
}

/** What the management API gets for the server: its login and branding, from the definition's plain words. */
function serverBody(definition) {
  const { login } = definition
  const externalAuth =
    login.mode === 'none'
      ? null
      : {
          validationUrl: login.validationUrl,
          headerName: login.headerName || 'Authorization',
          method: login.method || 'GET',
          ...(login.mode === 'oauth'
            ? { loginUrl: login.loginUrl, tokenUrl: login.tokenUrl, clientId: login.clientId, clientSecret: login.clientSecret }
            : {})
        }
  const branding = {
    name: definition.slug || definition.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    title: definition.branding?.title || definition.name,
    ...(definition.branding?.websiteUrl ? { websiteUrl: definition.branding.websiteUrl } : {}),
    ...(definition.branding?.iconUrl ? { iconUrl: definition.branding.iconUrl } : {}),
    ...(definition.instructions ? { instructions: definition.instructions } : {})
  }
  return {
    name: definition.name,
    ...(definition.slug ? { slug: definition.slug } : {}),
    // "always": every request needs the token. "needed" (OAuth only): open to connect; sign-in when a tool's API answers 401.
    isAuthenticationEnabled: login.mode !== 'none' && login.when !== 'needed',
    externalAuth,
    branding
  }
}

/**
 * One JSON-RPC request to the MCP URL, as a client sends it; the result, or a thrown status. A token goes only to the
 * MCP host: never to another host that an edited ids file names as the url.
 */
async function mcpRequest(url, method, params, token) {
  if (token && new URL(url).origin !== new URL(MCP_HOST).origin)
    throw new Error(
      `${url} is not on ${MCP_HOST}, so the token is not sent there. Put the server's URL on ${MCP_HOST} back in the ids file and rerun.`
    )
  const response = await request(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(40000)
  })
  if (response.status === 401) {
    const error = new Error('401')
    error.status = 401
    throw error
  }
  const text = await response.text()
  const line = text.split(/\r?\n/).find((entry) => entry.startsWith('data:'))
  const message = JSON.parse(line ? line.slice(5).trim() : text)
  if (message.error) throw new Error(`${method} answered an error: ${message.error.message || JSON.stringify(message.error)}`)
  return message.result
}

const ignore404 = (error) => {
  if (error.status !== 404) throw error
}

/** Creates or updates the product's MCP server from the definition; every id goes to the ids file. */
async function syncMcpServer({ token, definition, idsFile, options }) {
  const ids = existsSync(idsFile) ? JSON.parse(readFileSync(idsFile, 'utf8')) : {}
  // Maps with no prototype, so a tool, skill or prompt named like an Object property (constructor) is read as a name.
  for (const kind of ['tools', 'skills', 'prompts']) ids[kind] = Object.assign(Object.create(null), ids[kind])
  const save = () => writeFileSync(idsFile, `${JSON.stringify(ids, null, 2)}\n`)
  const body = serverBody(definition)
  const changes = []

  if (!ids.server) {
    const created = await mcpApi(token, 'POST', '/mcp', {
      name: body.name,
      ...(body.slug ? { slug: body.slug } : {}),
      isAuthenticationEnabled: body.isAuthenticationEnabled,
      ...(body.externalAuth ? { externalAuth: body.externalAuth } : {})
    })
    if (!created?._id) throw new Error('the server was created but its id was not in the reply')
    ids.server = String(created._id)
    ids.url = created.url || `${MCP_HOST}/mcp/${created._id}`
    save()
    changes.push('server created')
  } else changes.push('server updated')
  await mcpApi(token, 'PUT', `/mcp/${ids.server}`, body)
  if (body.slug) ids.url = `${MCP_HOST}/connector/${body.slug}`
  save()

  for (const tool of definition.tools) {
    const known = ids.tools[tool.name]
    const saved = await mcpApi(token, 'POST', '/tool', {
      type: 'custom',
      mcpServerId: ids.server,
      ...(known ? { toolId: known } : {}),
      title: tool.name,
      desc: tool.description,
      apiConfig: { ...tool.api, method: String(tool.api.method || 'POST').toUpperCase() },
      payload: {
        inputSchema: tool.inputSchema || { type: 'object', properties: {} },
        ...(tool.outputSchema ? { outputSchema: tool.outputSchema } : {})
      },
      ...(tool.annotations ? { annotations: tool.annotations } : {})
    })
    if (!saved?._id) throw new Error(`tool ${tool.name} was saved but its id was not in the reply`)
    ids.tools[tool.name] = String(saved._id)
    save()
    changes.push(`tool ${tool.name} ${known ? 'updated' : 'created'}`)
  }
  for (const [name, id] of Object.entries(ids.tools)) {
    if (definition.tools.some((tool) => tool.name === name)) continue
    await mcpApi(token, 'DELETE', `/tool/id/${id}`).catch(ignore404)
    delete ids.tools[name]
    save()
    changes.push(`tool ${name} removed (no longer in ${options.file})`)
  }

  const syncWords = async (kind, items, toBody) => {
    const known = ids[`${kind}s`]
    // A skill or prompt this server already has but the ids file lacks (a lost ids file, or one from the page's earlier
    // layout) is reused by name, so it is updated instead of made twice. Only this server's: another product's skill of
    // the same name is never taken over (skill names are unique in the workspace, so creating one then fails, and says so).
    const onServer = items.some((item) => !known[item.name]) ? await mcpApi(token, 'GET', `/${kind}s/${ids.server}`).catch(() => []) : []
    for (const item of items) {
      if (!known[item.name]) {
        const same = (Array.isArray(onServer) ? onServer : []).find((entry) => entry?.name === item.name && entry?._id)
        if (same) {
          known[item.name] = String(same._id)
          save()
        }
      }
      const payload = toBody(item)
      const existed = Boolean(known[item.name])
      if (existed) await mcpApi(token, 'PUT', `/${kind}/${known[item.name]}`, payload)
      else {
        const created = await mcpApi(token, 'POST', `/${kind}`, payload).catch((error) => {
          if (kind === 'skill' && (error.status === 409 || /exist|unique|duplicate/i.test(error.message)))
            throw new Error(
              `a skill named ${item.name} already exists in this workspace for another server; give this one another name (${error.message})`
            )
          throw error
        })
        if (!created?._id) throw new Error(`${kind} ${item.name} was created but its id was not in the reply`)
        known[item.name] = String(created._id)
        save()
      }
      await mcpApi(token, 'POST', `/mcp/${ids.server}/${kind}/${known[item.name]}`)
      changes.push(`${kind} ${item.name} ${existed ? 'updated' : 'created'}`)
    }
    for (const [name, id] of Object.entries(known)) {
      if (items.some((item) => item.name === name)) continue
      await mcpApi(token, 'DELETE', `/mcp/${ids.server}/${kind}/${id}`).catch(ignore404)
      await mcpApi(token, 'DELETE', `/${kind}/${id}`).catch(ignore404)
      delete known[name]
      save()
      changes.push(`${kind} ${name} removed (no longer in ${options.file})`)
    }
  }
  await syncWords('skill', definition.skills, (skill) => ({ name: skill.name, description: skill.description, content: skill.content }))
  await syncWords('prompt', definition.prompts, (prompt) => ({
    name: prompt.name,
    title: prompt.title || prompt.name.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()),
    description: prompt.description || '',
    arguments: prompt.arguments || [],
    content: prompt.content
  }))
  return { ids, changes }
}

/** The command: sync, then the test every client would do first. */
async function mcpCommand(options, envFile) {
  const definition = readDefinition(options, envFile)
  if (options.dryRun) {
    // Checked as the real run checks it, and nothing sent: no sign-in, no server, no tool.
    const count = (list, word) => `${list.length} ${word}${list.length === 1 ? '' : 's'}`
    console.log(
      `${options.file} is valid: ${count(definition.tools, 'tool')}, ${count(definition.skills, 'skill')}, ${count(definition.prompts, 'prompt')}; login ${definition.login.mode}. Nothing was created (--dry-run).`
    )
    process.exitCode = 0
    return
  }
  const token = await ensureMcpToken(options, envFile)
  if (!token) {
    process.exitCode = 1
    return
  }
  const idsFile = resolve(process.cwd(), options.ids)
  const { ids, changes } = await syncMcpServer({ token, definition, idsFile, options })
  console.log(`${changes.join('; ')}.`)
  console.log(`Ids kept in ${idsFile} (commit it; it holds no secret).`)
  warnIfNotIgnored(envFile)

  const loginOn = definition.login.mode !== 'none' && definition.login.when !== 'needed'
  const clientToken = options.token
  let listed = null
  try {
    listed = await mcpRequest(ids.url, 'tools/list', {}, clientToken)
  } catch (error) {
    if (error.status === 401 && loginOn && !clientToken) {
      console.log(
        'tools/list without a token answered 401: right, the login is on. Pass --token <a token your validationUrl accepts> to test the tools.'
      )
    } else {
      console.error(`tools/list on ${ids.url} failed: ${error.message}`)
      process.exitCode = 1
    }
  }
  if (listed) {
    const names = (listed.tools || []).map((tool) => tool.name)
    const missing = definition.tools.map((tool) => tool.name).filter((name) => !names.includes(name))
    console.log(`tools/list: ${names.length} tools (${names.join(', ')})${missing.length ? `; MISSING: ${missing.join(', ')}` : ''}.`)
    if (missing.length) process.exitCode = 1
    if (definition.prompts.length) {
      const prompts = await mcpRequest(ids.url, 'prompts/list', {}, clientToken).catch(() => null)
      console.log(`prompts/list: ${(prompts?.prompts || []).map((prompt) => prompt.name).join(', ') || 'none'}.`)
    }
  }
  if (options.call) {
    let args
    try {
      args = JSON.parse(options.args)
    } catch {
      throw new Error('--args must be JSON, such as {"userId":1}')
    }
    const result = await mcpRequest(ids.url, 'tools/call', { name: options.call, arguments: args }, clientToken)
    const text = (result?.content || []).map((part) => part.text ?? JSON.stringify(part)).join('\n')
    // A tool that failed answers a text that starts with `Error:`; the MCP host does not set isError (its API reference, section 9.3).
    const failed = Boolean(result?.isError) || /^Error:/.test(text.trim())
    console.log(`tools/call ${options.call}${failed ? ' FAILED' : ''}:\n${text.slice(0, 2000)}`)
    if (failed) process.exitCode = 1
  }
  console.log(`\nMCP URL: ${ids.url}`)
  console.log(
    loginOn && definition.login.mode === 'api-key'
      ? 'Users add it with the header Authorization: Bearer <their key>. Claude.ai and ChatGPT connectors have no header setting: they need an OAuth login.'
      : loginOn
        ? "Users add it to Claude, ChatGPT, Cursor or Claude Code and sign in with the product's login."
        : 'Users add it to Claude, ChatGPT, Cursor or Claude Code; no sign-in.'
  )
  if (definition.login.mode === 'oauth')
    console.log(
      `Redirect URI to register in the product's OAuth app (its loginUrl and tokenUrl must accept it): ${MCP_HOST}/oauth/${ids.server}/callback`
    )
  if (process.exitCode === undefined) process.exitCode = 0
}

// ---- connect: one app for one end user, from the terminal --------------------------------------------

/** How often the command looks for the new connection while the user signs in. */
const CONNECT_POLL_MS = Number(process.env.VIASOCKET_CONNECT_POLL_MS) || 3000

const base64Url = (buffer) => Buffer.from(buffer).toString('base64url')

/** The embed token, exactly as `signEmbedToken` in the package signs it. */
function embedToken(orgId, projectId, uniqueIdentifier, secret) {
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload = base64Url(JSON.stringify({ org_id: orgId, project_id: projectId, unique_identifier: uniqueIdentifier }))
  const signature = createHmac('sha256', secret).update(`${header}.${payload}`).digest()
  return `${header}.${payload}.${base64Url(signature)}`
}

/** One call to the embed API as the end user; returns `data`, or throws with viaSocket's message. */
async function embedApi(token, method, path, body) {
  const response = await request(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', authorization: token },
    body,
    signal: AbortSignal.timeout(30_000)
  })
  const reply = await response.json().catch(() => null)
  if (!response.ok || reply?.success === false) {
    throw new Error(`viaSocket refused ${method} ${path}: ${reply?.message || response.status}`)
  }
  return reply?.data
}

/**
 * The app by its slug, as viaSocket lists it for this user: its service_id (the popup takes it), '' for an unknown
 * slug, or a thrown error when viaSocket refused the keys themselves (401, 498), so a bad secret is never reported
 * as a bad slug.
 */
async function serviceIdFor(token, slug) {
  const response = await request(`${API}/embed/services/${encodeURIComponent(slug)}/actions?type=action`, {
    headers: { authorization: token },
    signal: AbortSignal.timeout(30_000)
  })
  const reply = await response.json().catch(() => null)
  if (response.status === 401 || response.status === 498)
    throw new Error(
      `viaSocket refused the keys in .env (${response.status}): ${PROJECT_ENV} or ${SECRET_ENV} is wrong, or they belong to another workspace. Run \`npx -y viasocket-apps setup\` again.`
    )
  if (!response.ok || reply?.success === false) return ''
  return reply?.data?.service_id || ''
}

/**
 * This user's connections of one app: auth_id → when it was last signed in to (`updated_at`). A sign-in that lands
 * shows as a new auth_id, or, for an account that was already connected, as the same one with a later time.
 */
async function connectionsOf(token, serviceId) {
  const list = await embedApi(token, 'GET', '/embed/authentications')
  const byId = new Map()
  for (const entry of Array.isArray(list) ? list : []) {
    if (entry?.service_id === serviceId && entry.id) byId.set(String(entry.id), String(entry.updated_at ?? ''))
  }
  return byId
}

/**
 * Waits for the sign-in to land: resolves with the auth_id that is new or newly signed in to since `before`, or
 * null on timeout. A read that fails is tried again on the next round.
 */
async function waitForConnection({ token, serviceId, before, timeout }) {
  const deadline = Date.now() + timeout * 1000
  while (Date.now() < deadline) {
    await new Promise((resolveWait) => setTimeout(resolveWait, CONNECT_POLL_MS))
    const now = await connectionsOf(token, serviceId).catch(() => null)
    if (!now) continue
    for (const [authId, updatedAt] of now) if (before.get(authId) !== updatedAt) return authId
  }
  return null
}

/**
 * `connect <app>`: connects one app for one end user (`--user`, default "me") without a frontend. It makes a
 * connect link with no return page (viaSocket ends on its own "connected" page), prints it, and watches that
 * user's connections for the sign-in; then it enables the app, so the agent tools (`viasocket-apps/langchain`,
 * `/ai-sdk`, the Python package) run on it right away. The link opens in any browser, so this works in a remote
 * shell or a cloud sandbox too. The command hears of a success only: a refusal or a cancel is shown on the page.
 */
async function connectCommand(options, envFile) {
  const [orgId, projectId, secret] = [ORG_ENV, PROJECT_ENV, SECRET_ENV].map((key) => getEnv(envFile, key) || process.env[key] || '')
  if (!orgId || !projectId || !secret) {
    console.error(`${envFile} needs ${ORG_ENV}, ${PROJECT_ENV} and ${SECRET_ENV}. Run \`npx viasocket-apps setup\` first.`)
    process.exitCode = 1
    return
  }
  const token = embedToken(orgId, projectId, options.user, secret)
  const serviceId = await serviceIdFor(token, options.app).catch((error) => {
    console.error(error.message)
    return null
  })
  if (serviceId === null) {
    process.exitCode = 1
    return
  }
  if (!serviceId) {
    console.error(
      `No viaSocket app has the slug "${options.app}". Slugs are exact and case-sensitive, such as slack, gmail or google-sheets.`
    )
    process.exitCode = 1
    return
  }

  // What is connected now, so the sign-in this link leads to is told apart from an older one.
  let before, link
  try {
    before = await connectionsOf(token, serviceId)
    const wanted = { app: options.app, ...(options.actions.length ? { actions: options.actions } : {}) }
    if (!options.check) link = await embedApi(token, 'POST', '/embed/connect-link', JSON.stringify(wanted))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
    return
  }

  let authId
  if (options.check) {
    // The latest sign-in: an earlier run printed the link and stopped waiting before it was used.
    authId = [...before].sort(([, a], [, b]) => b.localeCompare(a))[0]?.[0]
    if (!authId) {
      console.error(`User "${options.user}" has not connected ${options.app} yet.`)
      process.exitCode = 1
      return
    }
  } else {
    console.log(`Connect ${options.app} for user "${options.user}": open ${link.url} and sign in.`)
    console.log(`The link works once, until ${link.expires_at}. Waiting ${options.timeout}s for the sign-in.`)
    if (options.open) openBrowser(link.url)
    authId = await waitForConnection({ token, serviceId, before, timeout: options.timeout })
    if (!authId) {
      console.error(
        `No sign-in arrived in ${options.timeout}s. The link still works until ${link.expires_at}: once it has been used, run \`connect ${options.app} --check\` with the same --user. If the page showed an error or you cancelled, run the command again for a new link.`
      )
      process.exitCode = 1
      return
    }
  }

  // Enable once, so actions can run; an app this user already enabled is reused, never enabled twice.
  const flows = (await embedApi(token, 'GET', `/projects/${projectId}/integrations`))?.flows ?? []
  const existing = flows.find((flow) => flow.service_id === serviceId && (flow.status === 'active' || flow.status === 'paused'))
  if (!existing) await embedApi(token, 'POST', `/embed/services/${encodeURIComponent(options.app)}/enable/${authId}`, '')
  console.log(`${options.app} is connected for user "${options.user}"${existing ? ' (it was already enabled)' : ' and enabled'}.`)
  console.log(
    `Your agent's tools for it work now, for example: viasocketTools(viasocket, { user: '${options.user}', apps: ['${options.app}'] })`
  )
  process.exitCode = 0
}

// ---- the product's own OAuth app for one app -----------------------------------------------------

/**
 * `oauth-app <app>`: saves, shows or removes the product's own client ID and secret for one app. The keys are read
 * from the env file by name and go only to viaSocket's API; no line this prints carries either value in full.
 */
async function oauthAppCommand(options, envFile) {
  const [token, projectId] = [TOKEN_ENV, PROJECT_ENV].map((key) => getEnv(envFile, key) || process.env[key] || '')
  if (!token || !projectId) {
    console.error(`${envFile} needs ${TOKEN_ENV} and ${PROJECT_ENV}. Run \`npx -y viasocket-apps setup --no-open\` first.`)
    process.exitCode = 1
    return
  }
  const catalog = await request(`${CATALOG_APP}/${encodeURIComponent(options.app)}`, { signal: AbortSignal.timeout(20000) })
  const service = catalog.ok ? (await catalog.json().catch(() => null))?.service : null
  if (!service?.service_id) {
    console.error(
      `No viaSocket app has the slug "${options.app}". Slugs are exact and case-sensitive, such as slack, gmail or google-sheets.`
    )
    process.exitCode = 1
    return
  }
  const name = service.name || options.app
  const path = `/projects/${projectId}/oauth-apps/${service.service_id}`
  const page = `${EMBED_OAUTH_APP}?project=${projectId}&app=${service.service_id}`
  const describe = (app) =>
    app?.client_id ? `client ID ${app.client_id}, secret ${app.secret_last4 ? `ending in ${app.secret_last4}` : 'saved'}` : 'saved'

  // A backend without this route (404) is the feature's "not available yet"; a refused token needs a new sign-in.
  let info
  try {
    info = await api(token, 'GET', path)
  } catch (error) {
    const status = Number(/answered (\d+)/.exec(String(error?.message))?.[1])
    if (status === 401 || status === 498) {
      console.error(
        `viaSocket refused ${TOKEN_ENV} (${status}): it expired or belongs to another workspace. Run \`npx -y viasocket-apps login\` again.`
      )
      process.exitCode = 1
      return
    }
    if (status !== 404) throw error
    info = { available: false }
  }
  if (!info?.available) {
    console.error(`Not available yet: viaSocket cannot take your own client ID and secret yet. ${name} keeps using viaSocket's OAuth app.`)
    process.exitCode = 1
    return
  }
  if (!info.supported) {
    console.error(`${name} does not sign in with OAuth, so it has no client ID and secret to replace.`)
    process.exitCode = 1
    return
  }

  const refused = (error) => {
    console.error(String(error?.message || error))
    process.exitCode = 1
  }

  if (options.remove) {
    if (!info.app) {
      console.log(`${name} already uses viaSocket's OAuth app in project ${projectId}.`)
      return
    }
    try {
      await api(token, 'DELETE', path)
      console.log(`Removed. New ${name} sign-ins in project ${projectId} go through viaSocket's OAuth app again.`)
    } catch (error) {
      refused(error)
    }
    return
  }

  if (!options.idEnv) {
    console.log(`${name} in project ${projectId}:`)
    for (const url of info.redirect_urls || [])
      console.log(`  redirect URL to add to your OAuth app in ${name}'s developer console: ${url}`)
    console.log(info.app ? `  saved: ${describe(info.app)}` : `  nothing saved: it uses viaSocket's OAuth app`)
    // Names only, so nobody has to open the env file to find them; a value never leaves this function.
    const names = envLines(envFile)
      .map(keyOf)
      .filter((key) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(key) && /client.?(id|secret)|consumer.?(key|secret)|app.?secret/i.test(key))
    console.log(`  variables in ${options.env} that look like a client ID or secret: ${names.length ? names.join(', ') : 'none'}`)
    console.log(`  to save from ${options.env}: npx -y viasocket-apps oauth-app ${options.app} --id-env <NAME> --secret-env <NAME>`)
    console.log(`  or by hand: ${page}`)
    return
  }

  const [clientId, clientSecret] = [options.idEnv, options.secretEnv].map((key) => (getEnv(envFile, key) || process.env[key] || '').trim())
  const missing = [!clientId && options.idEnv, !clientSecret && options.secretEnv].filter(Boolean)
  if (missing.length) {
    console.error(`${envFile} has no value for ${missing.join(' and ')}. Put them there, or save the keys by hand: ${page}`)
    process.exitCode = 1
    return
  }
  try {
    const saved = await api(token, 'PUT', path, {
      client_id: clientId,
      client_secret: clientSecret
    })
    console.log(`Saved. ${name} sign-ins in project ${projectId} now go through your OAuth app (${describe(saved?.app)}).`)
    for (const url of saved?.redirect_urls || []) console.log(`Your OAuth app must allow this redirect URL: ${url}`)
    console.log(`Connections made before this keep working on viaSocket's OAuth app until the user reconnects.`)
    warnIfNotIgnored(envFile)
  } catch (error) {
    refused(error)
  }
}

// ---- the checker ------------------------------------------------------------------------------------

/**
 * `check [folder or file ...]`: viasocket-check.mjs, which ships beside this file in the package, run with the
 * rest of the arguments. It sets the exit code itself: 1 on any FAIL.
 */
async function checkCommand(args) {
  const checker = new URL('./viasocket-check.mjs', import.meta.url)
  if (!existsSync(checker)) {
    console.error('check needs viasocket-check.mjs beside this file: run it from the package (npx -y viasocket-apps check).')
    process.exitCode = 2
    return
  }
  process.argv = [process.argv[0], process.argv[1], ...args]
  await import(checker.href)
}

async function main() {
  if (process.argv[2] === 'check') return checkCommand(process.argv.slice(3))
  const options = parseArgs(process.argv.slice(2))
  const envFile = resolve(process.cwd(), options.env)

  if (options.command === 'mcp') return mcpCommand(options, envFile)
  if (options.command === 'connect') return connectCommand(options, envFile)
  if (options.command === 'oauth-app') return oauthAppCommand(options, envFile)

  if (options.command === 'login') {
    // An explicit login always signs in: that is how a developer switches workspace.
    if (options.remote) return startRemoteSignIn(options, envFile)
    const token = await signIn(options, envFile)
    if (!token) {
      process.exitCode = 1
      return
    }
    const org = await whoami(token).catch(() => null)
    setEnv(envFile, TOKEN_ENV, token)
    if (org?.id) setEnv(envFile, ORG_ENV, org.id)
    if (!org)
      console.error(
        `Warning: viaSocket's workspace check refused this token. Saved it anyway; report it to viaSocket if the agent's calls fail.`
      )
    const who = org ? ` for workspace ${org.name || org.id}${org.name && org.id ? ` (${org.id})` : ''}` : ''
    console.log(`Saved ${TOKEN_ENV}${org?.id ? ` and ${ORG_ENV}=${org.id}` : ''} to ${envFile}${who}.`)
    console.log(`Never commit that file. Revoke the token any time at ${DASHBOARD}.`)
    warnIfNotIgnored(envFile)
    process.exitCode = 0
    return
  }

  const ensured = await ensureToken(options, envFile)
  if (!ensured) {
    // --remote stopped on purpose: the link is printed and --code finishes.
    process.exitCode = options.remote ? 0 : 1
    return
  }
  const { token, org } = ensured
  const orgId = org?.id || getEnv(envFile, ORG_ENV)
  if (!orgId) {
    console.error(`No workspace id: the token was refused. Run \`login\` again.`)
    process.exitCode = 1
    return
  }
  setEnv(envFile, ORG_ENV, orgId)
  const chosen = await chooseProject({ token, orgId, options, envFile })
  if (!chosen) return
  const { project, how } = chosen
  const { secret, scope } = await embedSecret(token, orgId, project.id)
  setEnv(envFile, PROJECT_ENV, String(project.id))
  setEnv(envFile, SECRET_ENV, secret)
  console.log(`Workspace ${orgId}; embed project ${project.id}${project.title ? ` "${project.title}"` : ''} (${how}); ${scope} secret.`)
  console.log(`Saved ${TOKEN_ENV}, ${ORG_ENV}, ${PROJECT_ENV} and ${SECRET_ENV} to ${envFile}. Never commit that file.`)
  warnIfNotIgnored(envFile)
  process.exitCode = 0
  return
}

main().catch((error) => {
  console.error(error?.message || error)
  process.exitCode = 1
})
