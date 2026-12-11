# Plug connections

What to build for a plug's connection version: one `PUT …/connection` body holds the type, fields, code, the
credential sent on every request and the label. The steps (research, save, read back, connect, report) are in
`../skills/SKILL-CONNECTION.md` and `dh-workflow.md`; this file is what those steps
cite.

| For… | Read |
| --- | --- |
| rules every code block follows | `code-runtime.md` |
| body keys, the whole-body rule, `connection_in_use`; reads | `dh-agent-api.md` "Save connection"; "Other calls" |
| research, a test connection, the report | `dh-workflow.md` "Research the API", "Connect", "Report" |
| the review of a connection | `plug-review.md` check 21 |
| who may publish; wins over every file | `publish-policy.md` |

## Always

- Read the official API docs and the plug's existing connections first; never guess. Docs missing or unclear: ask,
  never fall back to No Auth.
- Never print, log or share keys, tokens or secrets (chat, files, metadata, logs, `console.log(context.authData)`;
  `dh-workflow.md` "Ground Rules").
- Change only our own plugs, never others' versions or secrets (`publish-policy.md` "Never, for Anyone",
  "viaSocket OAuth Version"). Never delete a connection version.
- Never publish a connection change without a person's yes, except the two cases `publish-policy.md` "Never, for
  Anyone" allows.

## Choosing the Auth Type

From the auth docs, note: grants; authorize, token, refresh and revoke endpoints; token lifetime; minimal scopes; a me
endpoint and its example response; every host. Then build the first matching row; never a weaker method because it is
easier.

- OAuth 2.0 whenever supported. Order: OAuth 2.0 → Basic → Password Credentials → OAuth 1.0 → Implicit (only when the
  app offers nothing else).
- With Basic too, compare the endpoints each reaches and their behaviour (lifetime, refresh, rate limits); equal:
  OAuth 2.0.
- Authorization Code, with PKCE if supported; Client Credentials only without user sign-in. No Auth only for a public
  API.

| When the docs offer… | Build (`type` · `grantType`) |
| --- | --- |
| OAuth 2.0 with user sign-in | `Auth2.0` · `Authorization Code` |
| OAuth 2.0, **no** user sign-in | `Auth2.0` · `Client Credentials` |
| static key, token, or username and password; or Basic fits our endpoints **better** | `Basic` |
| a credential that exists only **after** a QR scan, link, approval or device code | `Basic` + `customScreen: true` |
| only the password grant | `Auth2.0` · `Password Credentials` |
| only OAuth 1.0, token accepted **unsigned** | `Auth1` |
| only Implicit (say so in the report) | `Auth2.0` · `Implicit` |
| a **public** API | `NoAuth` |

How to build each: "Auth Types".

## Body per Auth Type

Every body has `type`, `label`, `requestParams`, `domains`, optionally `iconPath` and `preferred: true`, plus only its
row's keys: leave every other key out.

| Kind | Also send | Label from |
| --- | --- | --- |
| Basic | `fields`, `testCode` | me response; else key, masked |
| Custom screen | `customScreen: true`, `fields` (often `[]`), `testCode` | final object |
| Authorization Code | `authorizeUrl`, `redirectUrl`, `queryParams` (`response_type: "code"`, minimal `scope`, PKCE), `scopeSeparator`, `accessTokenCode`, `refreshTokenCode`, `revokeCode` if documented, `testCode`; `fields` only for sign-in values | me response |
| Implicit | as Authorization Code with `response_type: "token"`, **no** `accessTokenCode`, `refreshTokenCode` if documented | me response |
| Client Credentials | `fields` `clientid`, `clientsecret` (+ host), `accessTokenCode`, `refreshTokenCode`, `testCode`; scope goes in the token request | app, workspace or tenant, never a person; else subdomain or masked client id |
| Password Credentials | `fields` `username`, `password` (+ `clientid`/`clientsecret`), token codes, `testCode` | me response; else username |
| OAuth 1.0 | `redirectUrl`, `auth1Parameters`, `testCode` | me response |
| No Auth | `label: { "key": "Access", "path": "context.authData" }`, `requestParams: {}` | required, never shown |

- Redirect URL `https://auth.viasocket.com/redirect/auth2.0` (OAuth 1.0: `…/redirect/auth1`); other environments use
  their `<AUTH_URL>` (`dh-workflow.md` "Tools").
- Do not add `client_id`, `redirect_uri` or `state` (the platform adds them). Add `response_type` and
  `scopeSeparator` (`space`/`comma`; default comma).
- Ask only the scopes sign-in and test need; put the rest on each action's `scopes` (`actions.md`).

## Code Blocks

Async bodies in one string (`\n`), top-level `return`, the actions' sandbox (`code-runtime.md` "Code Rules": no
`btoa`, `URL`, `require`, reserved names). One simple `try`/`catch`: the `try` calls the API and returns
`response?.data`; the `catch` throws the error as it is (no `errorComponent`, components or rebuilt message), which is
how a connection test fails. Optional chaining; no inner functions. They see real credentials and set their own
headers.

```js
try {
  const response = await axios.get('https://api.example.com/v1/me', {
    headers: { Authorization: `Bearer ${context?.authData?.accesstokencode?.access_token}` }
  });
  return response?.data;
} catch (error) {
  throw error;
}
```

| Block | Runs | `context.authData` | Returns |
| --- | --- | --- | --- |
| `testCode` | Hub Test; connect (Basic before save, OAuth after exchange) | fields; OAuth 2.0 + `accesstokencode`, `clientid`, `clientsecret`, `redirecturl`; Custom screen + `clientsecret`, `context.state` | kept as `testcode` |
| `accessTokenCode` | once at sign-in | Auth Code: `Authorization` (`code`, `state`, extras), `code_verifier`, `clientid`, `clientsecret`, `redirecturl`, fields; Client/Password: fields | `access_token`, `refresh_token`, `expires_in` (s); all saved |
| `refreshTokenCode` | before a request after the saved expiry | `accesstokencode.refresh_token`, fields, `clientid`, `clientsecret` | `access_token`, `expires_in`, `refresh_token` |
| `revokeCode` | OAuth 2.0, last user deletes | saved token, fields | anything; `null` if none |

- Always return `expires_in`, unless the token never expires (then no `refreshTokenCode`). Missing from the answer:
  `return { ...response?.data, expires_in: 7200 };` (the documented lifetime).
- Keep the old refresh token if none comes back. Add `revokeCode` if documented.
- Refresh runs only after the saved expiry, never on 401; a 401 marks the OAuth 2.0 connection expired. Requests read
  `context.authData.accesstokencode.<key>`.

**Test (Me)** (`testCode`): one `GET` to `/me` or `/user` (`/users/me`, `/userinfo`) that works for any valid
credential; else the best simple `GET` (`/workspaces`) and a masked-key label. Never `POST`, no second call (Custom
screen excepted). Use the actions' host, set the auth yourself (`requestParams` do not apply), return `response?.data`
unchanged. Only exception: on a 200 error body (`{ "ok": false }`) throw inside the `try`
(`throw new Error(response?.data?.error)`), so a bad credential is not saved.

## Request Params and Hosts

Put only credentials in `requestParams`, in the docs' format; never auth in action or trigger code (`code-runtime.md`
"Universal Rules"). Synchronous bodies run before each request to a `domains` host; `context` =
`{ authData, config: { url, method } }` (Basic fields or the OAuth token). Globals `Buffer`, `btoa`,
`encodeURIComponent`, `JSON`; no `axios`, `_`, HMAC, `await`. A throw drops every param. Headers replace the action's;
body params go only into JSON bodies. Build combined values here; static headers go in action code.

| When the docs say… | Entry |
| --- | --- |
| Bearer | `headers` `Authorization` → ``return `Bearer ${context?.authData?.accesstokencode?.access_token}`;`` |
| header key | `headers` `X-API-Key` → `return context?.authData?.api_key;` |
| custom scheme | ``return `Zoho-oauthtoken ${context?.authData?.accesstokencode?.access_token}`;`` |
| HTTP Basic | ``return 'Basic ' + Buffer.from(`${context?.authData?.username}:${context?.authData?.password}`).toString('base64');`` |
| query key | `queryParams` `access_token` → `return context?.authData?.accesstokencode?.access_token;` |

`domains`: one host for each registrable domain the code calls; matching is on the registrable domain (`api.acme.com`
also covers `acme.com` and `eu.acme.com`, not `acme.io`). Unlisted hosts get no credentials. Never `*`, uncalled, empty, or the plug service (`triggers.md` "Instant Trigger"). For a subdomain or
region, ask only for the part that changes: a bare field, host built in code
(`https://${context.authData.subdomain}.acme.com`); self-hosted: ask.

## Connection Labels

Email, name or workspace; otherwise a masked key. Label shows `<key> : <value>`. `label.path` is one bare path
(`context.authData.testcode.user.name`, `testcode["workspace-name"]`, a field): no `${}`, `||`, `return`; unmatched
shows the path text. Read `testcode` only from a me response or a Custom screen final object; pick a stable value,
keys from the docs' example. List or status test: `{ "key": "API Key", "path": "context.authData.api_key",
"masked": true }`, never `testcode[0]`. `masked` (first and last three characters) for secrets and personal ids.
`iconPath`: the avatar (`testcode.picture`), never a logo.

**Check on a real connection**, the first time (User connections, this version's row): `connection_label` must be the
account's value, not empty, `undefined`, `null`, the path text or another field. Wrong: get the shape (dry-run an
action on the endpoint with `?verbose=true`, or ask for the keys the Hub Test shows), fix, save, ask for a reconnect.

## Fields and Help Text

A field has `key`, `label`, `type`, `required`, `help`, `placeholder`; dropdown `children` (`[{ label, value, sample }]`)
or `source`; subdomain `scheme: "https"`, `tld` (users type the slug); `visibilityCondition` (JS over
`context.authData`). Use the API's field names; never rename or remove a `key`. Action form fields: `input-fields.md`.

| Key | Write |
| --- | --- |
| `type` | `password` for secrets; `string` public; `dropdown` small fixed set; `help` a note |
| `label` | the app's generic term, Title Case (`API Key`); no app name, protocol word or internal key |
| `help` | short: where in the app's UI to get the value (`In Acme, open Settings → API Keys and copy the key.`); say if it expires or shows once; never describe storage. Link only the in-app page showing the value, opened this session; never an API doc link, a 404, `#` or a guess |
| `placeholder` | the documented sample format (`sk_live_…`, `yourcompany`, `name@company.com`), never a real key; else omit |
| `required` | `true` for what the API needs; no default `value` on credentials; required first |

## Who Enters the Credentials

| Kind | Developer enters once | Each user enters |
| --- | --- | --- |
| Basic | none | `fields` |
| Custom screen | App secret, if used | completes the screen |
| Authorization Code, Implicit | client id and secret (Implicit: client id) | signs in at the app |
| Client Credentials, Password Credentials | none (client id and secret are `fields`) | `fields` |
| OAuth 1.0 | consumer key and secret, as client id and secret | signs in at the app |
| No Auth | none | nothing; no user connection |

- The developer enters app-level values in the Hub ("Enter Application Credentials") or sends them as
  `clientId`/`clientSecret` per `dh-workflow.md` "Connect". Users' values are never stored on the version.
- A developer key is the App secret (`clientsecret`); with one, users run only this version's test code;
  `return context?.authData?.clientsecret;` in `requestParams` hides it from actions. Per-user key or server: fields
  (`api_key` `password`, bare `host`); say which and why.
- Users' own OAuth app (on request): empty root client id and secret; required fields `clientid` (`string`),
  `clientsecret` (`password`), `{ "key": "redirectUrl", "value": "<the redirectUrl>" }` (else the URL carries the empty
  root id); the token code reads `context.authData.clientid`.
- Put in the report: the `redirectUrl` to add exactly in the app's OAuth settings; No Auth rate limits; Custom screen
  developer steps (App secret, Test on the first run only, a new session each, Connect, complete the screen).

## Editing and Versions

An edit hits every user connection of the version at once.

| When the change… | Do |
| --- | --- |
| can break connections (type, grant, field keys, token shape, which `requestParams` exist or read, scopes, token endpoint), adds a host (updates keep `whitelistdomains`), or a published action uses the version (Connection usage; else `connection_in_use`), even for help text | **new** version: no `connectionId`; `preferred: true` for default |
| is harmless on an unused version: label, help, placeholder, optional field, test, refresh or revoke fix | **in place**: send `connectionId` |

- Rebuild from "Stored Columns and Body Keys", apply the change, send it whole (omitted keys save empty), read it back.
  Actions keep their version until saved with the new one.
- Basic: a new `requestParams` value reading `testcode.<key>` is empty for older connections; they must reconnect.

## Stored Columns and Body Keys

Read with `fields=rowid,type,granttype,authfields,testcode,accesstokencode,refreshtokencode,revokeapicode,authrequrl,redirecturl,queryparams,scopeseperatedby,auth1parameters,connectionlabelkey,connectionlabelvalue,isconnectionlabelmasked,iconurlpath,authenticationpaths,whitelistdomains,clientid`
(else the secret returns in plain text). After every save, read back and compare code `source`, `queryparams`,
`authenticationpaths`, `whitelistdomains` and the label; fix and save again. As stored: `rowid`→`connectionId`,
`type`, `authrequrl`→`authorizeUrl`, `scopeseperatedby`→`scopeSeparator`, `auth1parameters`→`auth1Parameters`,
`connectionlabelkey`→`label.key`.

| Column | Body key | Rebuild |
| --- | --- | --- |
| `granttype` | `grantType` | omit when `null` |
| `authfields.authentication.fields` | `fields` | `null` → `[]` |
| `authfields.authentication.customScreen` | `customScreen` | `true` only if stored `true` |
| `testcode`, `accesstokencode`, `refreshtokencode`, `revokeapicode` | `testCode`, `accessTokenCode`, `refreshTokenCode`, `revokeCode` | `source` of `{"source": …}` (parse strings first); omit empty; never the wrapper (rewrapped, it fails) |
| `redirecturl` | `redirectUrl` | empty → per "Body per Auth Type" |
| `queryparams` | `queryParams` | `JSON.parse`; empty → `{}` |
| `connectionlabelvalue` | `label.path` | without `${…}` |
| `isconnectionlabelmasked` | `label.masked` | `true` if `true` or `"true"` |
| `iconurlpath` | `iconPath` | omit empty |
| `authenticationpaths` | `requestParams` | `{ headers, body, queryParams }` |
| `whitelistdomains` | `domains` | never empty (add the plug's `domain`) |
| `clientid`, `clientsecret` | `clientId`, `clientSecret` | omit (kept); `clientid` shows if entered |

The server builds `_connectionlabelvalue` and every other column: leave them out.

## Auth Types

Examples pass the schema; recheck endpoints, scopes and keys in current docs.

| When you build… | Do |
| --- | --- |
| Basic | two-part credentials: two fields. Key as username: ``return 'Basic ' + Buffer.from(`${context?.authData?.api_key}:X`).toString('base64');``. A test value actions need: save it via a `requestParams` value (an ignored `X-Account-Id` → `return context?.authData?.testcode?.account?.id;`) |
| Auth Code sign-in URL | the platform appends `client_id`, `redirect_uri`, `queryParams` (but `scope`, `state`, `nonce`), `scope`, random `state` and `nonce`. `${context.authData.<field>}` in `authorizeUrl` is replaced (paths only). Add documented extras (`access_type`, `prompt`, `audience`). Scopes asked = connection's + action's (+ old connection's on reconnect) |
| Auth Code PKCE | `code_challenge_method: "S256"`; send `context.authData.code_verifier` in the exchange; never a `code_challenge` or fixed verifier |
| Auth Code exchange | `Authorization.code` as documented; swap a Meta-style short-lived token for the long-lived one here; return an instance host bare (`instance_host`), via string methods |
| Auth Code regions | a dropdown used in `authorizeUrl`, token code and actions; each option must make a valid host (`.ae` in `accounts.zoho.${…}` → `accounts.zoho..ae`); multi-segment: option = whole host |
| Client Credentials | account-owned data only; `grant_type: 'client_credentials'` (+ minimal `scope`); refresh repeats it |
| Password Credentials | `grant_type: 'password'`, refresh `'refresh_token'`; client id/secret are fields (no app-level slot); return only the token |
| OAuth 1.0 | no token code (the platform exchanges); `auth1Parameters` `requestTokenUrl`, `authorizeUrl`, `accessTokenUrl`, `signatureMethod` (`HMAC-SHA1`, `RSA-SHA1`, `PLAINTEXT`). Requests are never signed: only **unsigned** token values (Trello's `key`, `token` query), else another method or stop. Stored names unsure: test with `accesstokencode.oauthAccessToken`/`oauthTokenSecret`, connect, check the label; only on pass reuse them in `requestParams`, else report |
| Implicit | `response_type: "token"`; token at `accesstokencode.access_token`; no refresh: users reconnect at the first 401 |
| No Auth | docs-declared public only (keyless success is no proof), never user data; no fields or test code; static headers in action code; no user connection |

**Custom screen**: `testCode` is the screen. Build it all; never hand the developer fields to fill.

1. On the first run (`context.state` undefined) create the session, only then. This `POST` is the sign-in, not
   Test (Me), so it is allowed.
2. Each run checks the status, refreshes the view and returns `{ pending }`: `message` (one line), `image` (`https://`
   or `data:image/…`, else dropped), `url` (`https://`), `state` (encrypted, user-bound, never in the browser),
   `retryAfter` (default 10, 3-60). Nothing is saved; the code reruns with `context.state` = `pending.state`.
3. Return the final object (no `pending`): the session id or token, and the label value. `requestParams` read it
   from `testcode` (`X-Session-Id` → `return context?.authData?.testcode?.sessionId;`, or a Bearer from
   `testcode.token`); actions use `${context.authData.testcode.sessionId}` in host or
   path, replaced on whitelisted hosts (`code-runtime.md` "Universal Rules").
4. Throw only on real failure (failed, expired, revoked), never while waiting. Timeout 10 minutes.

Basic, key as username on each user's subdomain:

```json
{
  "type": "Basic",
  "fields": [
    { "key": "subdomain", "label": "Account Subdomain", "type": "string", "required": true, "scheme": "https", "tld": "example.com", "placeholder": "yourcompany", "help": "Enter the first part of your account address: for https://yourcompany.example.com, enter yourcompany." },
    { "key": "api_key", "label": "API Key", "type": "password", "required": true, "placeholder": "xxxxxxxxxxxxxxxxxxxx", "help": "In your account, open Settings → API and copy the API key." }
  ],
  "testCode": "const token = Buffer.from(`${context?.authData?.api_key}:`).toString('base64');\nconst response = await axios.get(`https://${context?.authData?.subdomain}.example.com/api/v1/me`, {\n  headers: { Authorization: `Basic ${token}` }\n});\nreturn response?.data;",
  "label": { "key": "Email", "path": "context.authData.testcode.email" },
  "requestParams": { "headers": [{ "name": "Authorization", "value": "return 'Basic ' + Buffer.from(`${context?.authData?.api_key}:`).toString('base64');" }] },
  "domains": ["example.com"],
  "preferred": true
}
```

Custom screen `testCode`, QR session (`fields: []`, label `Phone` → `context.authData.testcode.phone`, headers
`X-API-Key` → App secret and `X-Session-Id`, `domains: ["openwa.example.com"]`):

```js
const base = 'https://openwa.example.com';
const headers = { 'X-API-Key': context?.authData?.clientsecret };
let sessionId = context?.state?.sessionId;
if (!sessionId) {
  const created = await axios.post(`${base}/api/sessions`, { name: `viasocket-${Date.now()}` }, { headers });
  sessionId = created?.data?.id;
  await axios.post(`${base}/api/sessions/${sessionId}/start`, {}, { headers });
}
const session = (await axios.get(`${base}/api/sessions/${sessionId}`, { headers }))?.data;
if (session?.status === 'ready') return { sessionId, phone: session?.phone, pushName: session?.pushName };
if (['failed', 'disconnected'].includes(session?.status)) {
  throw new Error(`WhatsApp session ${session?.status}: ${session?.lastError || 'start the connection again'}`);
}
let image;
try {
  image = (await axios.get(`${base}/api/sessions/${sessionId}/qr`, { headers }))?.data?.qrCode;
} catch (qrError) {
  image = undefined;
}
return { pending: {
  message: image ? 'Scan this QR code in WhatsApp → Linked Devices' : 'Starting your WhatsApp session…',
  image, state: { sessionId }, retryAfter: image ? 10 : 5
} };
```

Authorization Code, like viaSocket's live Google Sheets (People API test scopes; spreadsheet scope on actions;
`access_type`/`prompt` yield a refresh token; no PKCE, as Google's web-server docs do not list it):

```json
{
  "type": "Auth2.0",
  "grantType": "Authorization Code",
  "fields": [],
  "authorizeUrl": "https://accounts.google.com/o/oauth2/v2/auth",
  "redirectUrl": "https://auth.viasocket.com/redirect/auth2.0",
  "queryParams": { "response_type": "code", "scope": "email openid profile", "access_type": "offline", "prompt": "consent" },
  "scopeSeparator": "space",
  "accessTokenCode": "const response = await axios.post('https://oauth2.googleapis.com/token', new URLSearchParams({\n  grant_type: 'authorization_code',\n  code: context?.authData?.Authorization?.code,\n  redirect_uri: context?.authData?.redirecturl,\n  client_id: context?.authData?.clientid,\n  client_secret: context?.authData?.clientsecret\n}).toString(), { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });\nreturn response?.data;",
  "refreshTokenCode": "const response = await axios.post('https://oauth2.googleapis.com/token', new URLSearchParams({\n  grant_type: 'refresh_token',\n  refresh_token: context?.authData?.accesstokencode?.refresh_token,\n  client_id: context?.authData?.clientid,\n  client_secret: context?.authData?.clientsecret\n}).toString(), { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });\nreturn { ...response?.data, refresh_token: response?.data?.refresh_token ?? context?.authData?.accesstokencode?.refresh_token };",
  "testCode": "const response = await axios.get('https://people.googleapis.com/v1/people/me', {\n  params: { personFields: 'emailAddresses,names' },\n  headers: { Authorization: `Bearer ${context?.authData?.accesstokencode?.access_token}` }\n});\nreturn response?.data;",
  "label": { "key": "Email", "path": "context.authData.testcode.emailAddresses[0].value" },
  "requestParams": { "headers": [{ "name": "Authorization", "value": "return `Bearer ${context?.authData?.accesstokencode?.access_token}`;" }] },
  "domains": ["googleapis.com"]
}
```

Client Credentials (Commerce Layer), keys that differ from Google's: `refreshTokenCode` = `accessTokenCode`; test `GET
https://<subdomain>.commercelayer.io/api/markets` (`Accept: application/vnd.api+json`) is not a me endpoint, so the
label is the typed slug (unmasked). <!-- UNTESTED -->

```json
{
  "grantType": "Client Credentials",
  "fields": [
    { "key": "subdomain", "label": "Organization Slug", "type": "string", "required": true, "scheme": "https", "tld": "commercelayer.io", "placeholder": "yourorganization" },
    { "key": "clientid", "label": "Client ID", "type": "string", "required": true, "placeholder": "d_Y8CKDxxxxxxxxxxxxxxxxx" },
    { "key": "clientsecret", "label": "Client Secret", "type": "password", "required": true, "help": "In Commerce Layer, copy the Client Secret from the same integration.", "placeholder": "_GwaPGgfwxxxxxxxxxxxxxxxxxxxxxxx" }
  ],
  "accessTokenCode": "const response = await axios.post('https://auth.commercelayer.io/oauth/token', {\n  grant_type: 'client_credentials',\n  client_id: context?.authData?.clientid,\n  client_secret: context?.authData?.clientsecret\n}, { headers: { 'Content-Type': 'application/json', Accept: 'application/json' } });\nreturn response?.data;",
  "label": { "key": "Organization", "path": "context.authData.subdomain" },
  "domains": ["commercelayer.io"]
}
```

No Auth:

```json
{ "type": "NoAuth", "label": { "key": "Access", "path": "context.authData" }, "requestParams": {}, "domains": ["api.example.com"] }
```

END OF PAGE
