# A code tool for an MCP server

Back to the skill: https://viasocket.com/docs/skill.md

Contents: How it works; Limits; Build it; What the tool answers

One `run_code` tool lets the AI reach the rest of a large API. A tool per endpoint suits the few jobs users do most,
but a large API would need dozens, and every tool's description sits in the AI's context on every turn. With
`run_code`, the AI writes a short JavaScript that calls any endpoint, chains several calls and returns only what is
needed. A viaSocket flow runs that code, so the product hosts nothing new. Below: how it works, its limits, how to
build it and what it answers.

## How it works

- **A flow with one step:** it lives in the developer's viaSocket workspace and starts from a webhook. The step checks
  the caller, then runs the code it was sent. The code gets two things: `api()`, which calls the product's API as the
  signed-in user, and `input`.
- **The MCP server's `run_code` tool** posts to that webhook. The AI client's token reaches the flow the way it
  reaches any tool's API (mcp.md, "Who signs in"). The tool also adds a key that
  only it and the flow know.
- **What the code can reach:** the code is built with `new Function`, so it cannot name the step's own variables
  (`context`, `token`, `SANDBOX_KEY`). It does share the sandbox's globals with the step (`fetch`, `_`, `moment`,
  `crypto`, `Buffer` among them). `api()` hands the token to that shared `fetch`, so code that sets out to catch the
  token (by replacing `fetch`, for example) can do it. Treat the token as open to the code, like anything else the
  user may see. As a second guard, the step empties the request's headers before the code runs.
- **One flow for every server:** the product's own server and every user's server can share it, because the code
  always acts with the caller's token.

## Limits

- **25 seconds:** a tool call ends at 30, and the webhook answers only when the run ends. Longer code fails.
- **Each call is a flow run** in the developer's viaSocket workspace, and it counts on that workspace's plan.
- **The code acts as the user:** it can do whatever their token allows. Like any code an AI writes, it can also send
  what it reads anywhere with `fetch`. Offer it only on a server with a login. To keep some endpoints out (admin, key
  minting), refuse their paths in `api()`.
- **It is not a hard sandbox:** the code runs in the same JavaScript as the step, so the step holds nothing the user
  may not have. Each run gets a new JavaScript context, but runs share the worker process. The libraries in reach
  (`_`, `moment`, `crypto`, `Buffer`) are the same objects from run to run, so code that changes them can affect later
  runs on that worker.
- **The flow's history** keeps each run's input and result. The members of the developer's viaSocket workspace can
  open it.

## Build it

1. **The flow**, built as my-automations.md builds one: Create Empty Flow, then Save
   Trigger with `triggerType: "webhook"`, then Save Steps with this one step, named `run_code`. Its address is
   `https://flow.sokt.io/func/<script_id>`. Keep that address in the product's `.env` as `TASKPAD_RUN_CODE_URL`: a
   `script_id` is a credential and never goes in a committed file. Set the four values at the top:
   - `SANDBOX_KEY`: a long random string (48 hex characters from any generator). Keep it in the product's `.env` too,
     as `TASKPAD_SANDBOX_KEY`, which the tool of step 2 reads.
   - `API_BASE`: the product's API address, with no `/` at the end.
   - `ME_URL`: an endpoint that answers 200 for a valid token, such as the `validationUrl` of the server's login.
   - `TOKEN_HEADER`: the header the user's token arrives in, in lowercase: `authorization` unless the tool sets
     `tokenHeader`.

   ```js
   const SANDBOX_KEY = '<the key>'
   const API_BASE = 'https://api.taskpad.example'
   const ME_URL = 'https://api.taskpad.example/me'
   const TOKEN_HEADER = 'authorization'

   if (context?.req?.headers?.['x-sandbox-key'] !== SANDBOX_KEY) return { error: 'This flow runs only for its MCP tool.' }
   if (typeof context?.req?.body?.code !== 'string' || !context?.req?.body?.code?.trim())
     return { error: 'Send "code": the body of an async JavaScript function.' }

   const token = context?.req?.headers?.[TOKEN_HEADER]
   const signedIn = token ? await fetch(ME_URL, { headers: { [TOKEN_HEADER]: token } }) : null
   if (!signedIn?.ok) return { error: 'Not signed in: the token was missing or refused.' }

   const send = fetch
   context = { ...context, req: { ...context.req, headers: {} } } // a second guard: the code cannot name context, and the token and the key leave it anyway
   const api = async (method, path, body) => {
     // the path is a string that starts with /, so nothing in it can change the host
     if (typeof path !== 'string' || !path.startsWith('/')) throw new Error('api() takes a path that starts with /')
     const response = await send(API_BASE + path, {
       method,
       headers: { [TOKEN_HEADER]: token, 'content-type': 'application/json' },
       body: body === undefined ? undefined : JSON.stringify(body)
     })
     const text = await response.text()
     const data = await Promise.resolve()
       .then(() => JSON.parse(text))
       .catch(() => text)
     return { status: response.status, data }
   }

   const outcome = await Promise.resolve()
     .then(() =>
       new Function('api', 'input', '"use strict"; return (async () => {\n' + context.req.body.code + '\n})()')(
         api,
         context?.req?.body?.input ?? {}
       )
     )
     .then((result) => ({ result }))
     .catch((error) => ({ error: String(error?.message || error) }))
   console.log('### Code run: ' + (outcome.error ? 'failed: ' + outcome.error : 'ok'))
   return outcome
   ```

   The flow has this step only: no app actions, no connections and no other secret. Anything else in this flow is
   within the code's reach.

2. **The tool**, in `viasocket.mcp.json`'s `tools`:

   ```json
   {
     "name": "run_code",
     "description": "Runs JavaScript against the TaskPad API as the signed-in user. Use it for jobs the other tools do not cover or that need several calls; read the taskpad_api skill first.",
     "api": {
       "url": "${TASKPAD_RUN_CODE_URL}",
       "method": "POST",
       "tokenPrefix": "Bearer",
       "headers": { "X-Sandbox-Key": "${TASKPAD_SANDBOX_KEY}" }
     },
     "inputSchema": {
       "type": "object",
       "properties": {
         "code": {
           "type": "string",
           "description": "The body of an async JavaScript function. `await api(method, path, body)` calls the TaskPad API as the signed-in user and answers { status, data }; `input` holds the input argument; `fetch` is available, `import`, `require` and `axios` are not. Return a small JSON value. Finish within 25 seconds."
         },
         "input": { "type": "object", "description": "Values the code reads as input." }
       },
       "required": ["code"]
     },
     "annotations": { "destructiveHint": true }
   }
   ```

   `destructiveHint` is set because the code can write. Most clients ask the user before such a tool runs.

3. **A skill that says what to call**, in `skills`. Name it in the instructions ("For anything the other tools do
   not do, read taskpad_api, then use run_code"). Without it the AI guesses paths. Write one line per endpoint, then
   an example:

   ```markdown
   # TaskPad API, for run_code

   Call it with `await api(method, path, body)`; it answers `{ status, data }`.

   - `GET /todos?completed=false`: open tasks, `[{ "id", "title", "due", "completed" }]`.
   - `PATCH /todos/{id}` with `{ "completed": true }`: closes a task; answers the task.

   Close every overdue task:

   const { data } = await api('GET', '/todos?completed=false')
   const late = data.filter((task) => task.due < new Date().toISOString())
   for (const task of late) await api('PATCH', `/todos/${task.id}`, { completed: true })
   return { closed: late.map((task) => task.title) }
   ```

4. **Test:** `npx -y viasocket-apps mcp --no-open --call run_code --args '{"code":"return (await api(\"GET\", \"/me\")).status"}'`
   with `--token <a test user's token>` answers `{"result":200}`. Then post to the webhook without the key, and check
   that it refuses.

## What the tool answers

| answer | meaning |
| --- | --- |
| `{ "result": … }` | what the code returned |
| `{ "error": "<message>" }` | the code threw or did not compile; the message says why |
| `{ "error": "Not signed in: …" }` | the client sent no token, or `ME_URL` refused it |
| `{ "error": "This flow runs only for its MCP tool." }` | the key is missing or wrong: the call did not come from the tool |

END OF PAGE
