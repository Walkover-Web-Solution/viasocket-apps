# The product's own MCP server

Back to the skill: ../SKILL.md

Contents: 1. Decide, then get a yes; 2. Build it; 3. A code tool for the rest of the API; Finished when; When it goes wrong

The developer wants their product usable from Claude, ChatGPT, Cursor or any other agent: a user asks their AI to
do something, and it happens inside the product. That takes an MCP server, one web address an AI client adds to get a
set of tools. viaSocket hosts the server, and the product keeps only the API it already has. This page says which
kind of server fits, what to decide with the developer, how to build and test it, how to add a code tool for the
rest of a large API, and what to do when something fails.

There are two kinds, and a product can have both:

| kind | what it is | who makes it | read |
| --- | --- | --- | --- |
| the product's own server | the product's API as tools: one URL for every user, each signed in with the product's login | you, once, with one command, in the developer's account | this page |
| users' MCP servers | servers a user makes for an agent or AI product they build inside the product, with the tools they pick; theirs alone | the product's code, for each user | mcp-users.md |

Which one:

- **"Give our product an MCP URL":** the product's own server.
- **"Let our users, or the agents they build, get MCP URLs":** users' MCP servers.
- **The request says neither:** the product's own server.
- **Connecting this agent itself to viaSocket** is not this page. That is the viaSocket MCP server of
  agent-access.md.

**What the product's own server has.** It carries the product's name and icon and a stable `/connector/<slug>`
address on `mcp.viasocket.com`. It can also have the product's own domain. Its tools are the product's API
endpoints, with the product's instructions, skills and prompts beside them. Users sign in with the product's own
login or a key the product issues. So each tool call reaches the product's API as that user, and nothing per user is
set up on viaSocket. For sign-in from Claude.ai or ChatGPT without OAuth, the product adds two small endpoints ("The
product has no OAuth yet").

**One command does all of it.** One file, `viasocket.mcp.json`, describes the server. One command creates or updates
the server from it, keeps the ids of what it made, and tests the URL:

```bash
npx -y viasocket-apps@0.21.3 mcp --no-open
```

- **With a terminal:** the command signs the developer in when `.env` has neither a working `VIASOCKET_MCP_TOKEN`
  nor a working `VIASOCKET_AGENT_TOKEN`. It prints a sign-in link, the same one click as the setup command. Give it
  to the developer as the one thing to do: "Sign in here: <link>, pick your workspace, click **Allow**". The command
  then mints `VIASOCKET_MCP_TOKEN` into `.env`. It never prints a secret.
- **Signed in only through the viaSocket MCP server:** mint the token with its `call_any_read_api_of_viasocket` tool
  (`GET https://flow-api.viasocket.com/mcp/agent-token`, `Authorization` empty). Write `data.token` to `.env` as
  `VIASOCKET_MCP_TOKEN` without echoing it, and run the command. The command uses that token while it works (24
  hours). The connector cannot call `mcp.viasocket.com` itself.
- **No terminal at all (a chat):** write `viasocket.mcp.json` into the product's repo. Give the developer
  `npx -y viasocket-apps@0.21.3 mcp --no-open` to run in it as the one thing to do, then the link it prints. When they say
  it ran, read `viasocket.mcp.ids.json` and what the command printed.

## 1. Decide, then get a yes

Plan first, as "2. Plan, then a yes" on working.md says. The plan says what the
product's users will be able to do from Claude or ChatGPT. The decisions below go into the plan file,
`viasocket-plan.md`. Run the command only after the yes.

### The tools

- **One tool per endpoint** the product's users should reach from an AI client. Start with the few that matter.
- **What each tool has:** a name (`snake_case`, at most 45 characters), one sentence on when the AI should use it,
  and its inputs as a JSON Schema with a description per field.
- **`annotations`** are MCP's hints to the client. The client may ask the user before a call that changes something.
  Set `readOnlyHint: true` for a read. Set `destructiveHint: false` for a write that only adds or marks, so nothing
  is lost. Set `idempotentHint: true` when the same call again changes nothing more. Set `openWorldHint: false` when
  the tool reaches only the product's API. A hint left out takes the MCP default (not read-only, destructive, not
  idempotent, open world), so an unannotated write is treated like a delete. viaSocket passes on only the hints a
  tool sets.
- **A tool call has 30 seconds.** Work that can take longer (a job, a build, a question to another agent) is two
  tools: one that starts it and answers an id at once, and one that reads the result by that id. The product pushes
  the result to whoever waits for it. The AI polls, or is told.
- **The rest of a large API:** sometimes users need more endpoints than tools are worth writing, or jobs that chain
  several calls. Then add one code tool beside the few hand-made ones: section 3.

### Who signs in

- **The product's login:** the user signs in to the product from the AI client (the product's OAuth). Each tool call
  reaches the product's API as that user, with their token in the header the list below says.
- **A key the product issues:** an API key, or a token minted per job or per session. The user (or the product, for
  an agent it starts) puts it in the client's MCP headers. The product's `validationUrl` says whether it is still
  good. This is the mode for machine-to-machine use: another product's agent, a CI job, a Cursor cloud agent.
- **Nobody:** only for tools that read public data.

Claude.ai and ChatGPT use the product's login or no login, never a key, because they have no header setting. When
the product has no OAuth, "The product has no OAuth yet" below says what to add.

How the token travels, in every mode:

- **The AI client → viaSocket:** `Authorization: Bearer <token>` on every request. viaSocket takes what follows
  `Bearer `. Claude and ChatGPT send the token their sign-in got. Cursor, Claude Code, Windsurf, VS Code and any
  client with a `headers` setting send what the user put there (they can run the product's OAuth too). So that entry
  is `"Authorization": "Bearer <token>"`. Another header name, or the bare token, is refused.
- **viaSocket → the product's `validationUrl`,** on every request while the login is on: the token under
  `headerName`. That is `Bearer <token>` when the header is `Authorization`, and the bare token under any other name.
  A 200 means valid. Anything else becomes a 401 to the client, so an expired token stops working at once. With a
  key, that 401 carries no sign-in, and the client shows the server as failed until the user fixes the header.
- **viaSocket → each tool's API,** in every mode, whenever the client sent a token: the bare token under the tool's
  `tokenHeader` (default `Authorization`). When the tool sets `tokenPrefix`, that prefix and a space go in front. Set
  `"tokenPrefix": "Bearer"` on each tool whose API reads `Authorization: Bearer <token>`. A tool whose `headers`
  already sets that header keeps its own value and never gets the user's token. With a login on, the command refuses
  such a tool.

So for a tool with `"tokenPrefix": "Bearer"`, the product's API receives exactly what it receives from its own
frontend: `Authorization: Bearer <the user's token>`, plus the tool's arguments in the body or the query string.

### The product has no OAuth yet

Claude.ai and ChatGPT reach a login server only through the product's OAuth. Most products have a login form but no
OAuth. Such a product adds two small endpoints of its own, on top of the login it already has. viaSocket calls them,
and nothing else changes for its users:

| endpoint | receives | answers |
| --- | --- | --- |
| `loginUrl`, a page (`GET`) | `client_id`, `redirect_uri`, `response_type=code`, `state`, maybe `scope` | after the user signs in with the product's own login and clicks **Allow** on a line that says what is asking (an AI assistant, connecting through viaSocket): a redirect to `redirect_uri` with `code` and the same `state`, or with `error` |
| `tokenUrl` (`POST`, a JSON body, within 10 seconds) | `client_id`, `client_secret`, `grant_type: "authorization_code"`, `code`, `redirect_uri`; or `grant_type: "refresh_token"` with `refresh_token` | `{ "access_token", "expires_in", "refresh_token" }`; only `access_token` is required |

- **The `access_token` is the product's own token,** the one its API already takes. viaSocket forwards it to the
  tools as it is, and `validationUrl` must answer 200 for it. So `validationUrl` stays in the definition in this mode
  too.
- **Check every exchange.** A `code` is good for one use and a few minutes. Check `client_id`, `client_secret`, and
  that `redirect_uri` is exactly the registered one. Never accept a `code` or a refresh token where an access token
  is expected. The Allow click stops a link someone else started from signing the user into that person's client:
  the user sees what is asking.
- **`clientId` and `clientSecret`:** `clientId` is a name you choose (`<product>-mcp`), and `clientSecret` a long
  random value you make. Both go in the product's own environment. The secret reaches the command as `"${ENV_NAME}"`
  from `.env`, never from a committed file.
- **The order:**
  1. Write both endpoints and test them locally (a code exchange against the local server).
  2. Run the command. It creates the server and prints its redirect URI. Register that redirect URI with the
     endpoints.
  3. Test every tool with `--call` and a token from the product's own login (step 3 of "2. Build it"). This needs
     nothing new live.
  4. Put the endpoints live.
  5. Sign in from Claude once.

  The endpoints go live after their local test, because the sign-in from Claude is the only real test they have. The
  report lists that sign-in as UNTESTED until it ran.
- **When someone else puts the endpoints live,** write what they need in a file of its own, such as `DEPLOY.md`
  (working.md, "5. The report"): the files, the database change, the names of the
  values to set and how to check. Never a secret value. The secret reaches them the way the product's other server
  secrets do.
- **After viaSocket restarts its MCP service,** clients sign in again on their own. The user may see the sign-in
  once more.

### The address and the words

- **The address:** the slug of `https://mcp.viasocket.com/connector/<slug>`. Lowercase, 2 to 63 characters, the
  product's name.
- **Instructions:** one paragraph every client reads when it connects. Say what the product is and which tool to
  start with.
- **Skills:** a markdown guide per job the product's users do with the tools, naming the tools in order. The model
  loads one when it decides it needs it.
- **Prompts:** ready-made requests the user picks from the client's menu (a slash command in Claude Desktop, Claude
  Code and Cursor). They take arguments the client asks for, such as "Weekly report for {{project}}".

## 2. Build it

1. **Write `viasocket.mcp.json`** in the product's repo, and commit it. A secret goes in as `"${ENV_NAME}"`: the
   command reads it from `.env` when it runs and never writes it to the file. `"${ENV_NAME}"` is filled in any string
   of `login` and of a tool's `api` (a host, a client id), and nowhere else:

   ```json
   {
     "name": "TaskPad",
     "slug": "taskpad",
     "instructions": "TaskPad is a task tracker. Start with list_tasks; use create_task and complete_task only when the user asks.",
     "branding": { "title": "TaskPad", "websiteUrl": "https://taskpad.example", "iconUrl": "https://taskpad.example/icon.png" },
     "login": { "mode": "api-key", "validationUrl": "https://api.taskpad.example/me", "headerName": "Authorization", "method": "GET" },
     "tools": [
       {
         "name": "list_tasks",
         "description": "Lists one user's tasks. Use it before suggesting or changing anything.",
         "api": { "url": "https://api.taskpad.example/todos", "method": "GET", "tokenPrefix": "Bearer" },
         "inputSchema": {
           "type": "object",
           "properties": { "completed": { "type": "boolean", "description": "true for done tasks only; leave out for all" } }
         },
         "annotations": { "readOnlyHint": true }
       },
       {
         "name": "complete_task",
         "description": "Marks one task as done. Only when the user says they finished it.",
         "api": { "url": "https://api.taskpad.example/todos/{{task_id}}", "method": "PATCH", "tokenPrefix": "Bearer" },
         "inputSchema": { "type": "object", "properties": { "task_id": { "type": "number" } }, "required": ["task_id"] },
         "annotations": { "destructiveHint": false, "idempotentHint": true, "openWorldHint": false }
       }
     ],
     "skills": [
       { "name": "daily_review", "description": "How to plan a user's day from their open tasks.", "file": "mcp/daily_review.md" }
     ],
     "prompts": [
       {
         "name": "plan_my_day",
         "title": "Plan my day",
         "description": "Suggests the three tasks to do first.",
         "arguments": [{ "name": "focus", "description": "What matters today", "required": false }],
         "content": "List my open tasks with list_tasks and suggest the three to do first, keeping {{focus}} in mind."
       }
     ]
   }
   ```

   - **`login`:** `login.mode` is `none`, `api-key` or `oauth`. Every mode but `none` needs `validationUrl`.
     `headerName` (default `Authorization`) and `method` (`GET` or `POST`, default `GET`) are optional. For `oauth`
     add `loginUrl` (the product's authorize endpoint), `tokenUrl` (must accept a JSON body), `clientId` and
     `"clientSecret": "${TASKPAD_OAUTH_SECRET}"`, from an OAuth app registered in the product. The command prints the
     redirect URI, `https://mcp.viasocket.com/oauth/<server id>/callback`, which the developer registers in that app.
     `"when": "needed"` makes an OAuth server open to connect, and asks for the sign-in only when a tool's API
     answers 401.
   - **A tool's `api`:** `url` and `headers` take `{{argument}}` placeholders. `method` defaults to `POST`. A GET
     sends the other arguments as the query string, and the other methods send them as the JSON body
     (`"queryParams": ["page"]` moves some to the query string). `tokenHeader` names another header for the user's
     token. Add `outputSchema` when the answer has a fixed shape.
   - **A skill's `content`** can be inline markdown, or a `file` next to the definition.

2. **Run the command.** First run `npx -y viasocket-apps@0.21.3 mcp --dry-run --no-open`. It checks the file, says what is
   wrong by key, and sends nothing. Then the command itself creates the server, its tools, skills and prompts. On a
   rerun it updates them in place and removes what the file no longer lists. The ids of everything it made go to
   `viasocket.mcp.ids.json`. Commit that file: it holds no secret, and it is what makes a rerun update instead of
   duplicate. Then the command calls `tools/list` and `prompts/list` on the URL as a client would, and prints what it
   found. On a login server it reports a 401 without a token, which is right.

3. **Test one tool as a client:**
   `npx -y viasocket-apps@0.21.3 mcp --no-open --call list_tasks --args '{"completed":false}'`. On a login server add
   `--token <a token the validationUrl accepts>`: a key, or a token the product issued for a test user. With a
   password login, sign in as a test user through the product's own login endpoint, such as `POST /auth/login`, and
   pass the token it answers. The answer is what the product's API returned. A tool that fails answers a text that
   starts with `Error:`, and the command prints `tools/call <name> FAILED` and exits 1. With `--token`, the token
   goes only to the server's URL on `mcp.viasocket.com`. For the product's OAuth, ask the developer to add the URL to
   Claude or Cursor once, sign in, and call each tool. A tool that was never called is UNTESTED.

4. **A custom domain**, when wanted: `PUT https://mcp.viasocket.com/api/mcp/<server id>/domain` with `{ "domain" }`
   and `Authorization: Bearer <VIASOCKET_MCP_TOKEN>`. It answers the DNS records the developer adds. The domain then
   goes `pending_dns` → `issuing_cert` → `active` on its own, usually within an hour of the records being in place.
   With an OAuth login, the product's OAuth app must also allow `https://<domain>/oauth/<server id>/callback` as a
   redirect URI. Everything else the management API can do is in `https://mcp.viasocket.com/api-reference.md`; the
   command covers what a product needs.

5. **Give it to the product's own AI, if the product has one.** The AI feature's send call
   (https://viasocket.com/docs/ai.md, "Ask") takes
   `mcp_servers`:
   `[{ "name": "<product>", "url": "<the MCP URL>", "headers": { "Authorization": "Bearer <the signed-in user's token>" } }]`,
   next to its `extra_tools`. The assistant then calls the same
   tools, as that user, with no second tool list to maintain. Any other MCP server goes in the same list.

6. **Hand it over:** the URL, a short paragraph the product can put on its own help page, and how a user adds it.
   - **With the product's login or none:** Claude: https://claude.ai/settings/connectors, add a custom connector with
     the URL. ChatGPT: a custom connector with the URL in its settings. Cursor:
     `{ "mcpServers": { "<product>": { "url": "<the URL>" } } }`. Claude Code: the same with `"type": "http"` beside
     `url` (or `claude mcp add --transport http <product> <the URL>`).
   - **With a key:** Cursor and Claude Code as above, plus `"headers": { "Authorization": "Bearer <key>" }`.
   - **For another product's agent:** the product mints a token for that job, hands it over with the URL, and expires
     it when the job ends.

## 3. A code tool for the rest of the API

A tool per endpoint suits the few jobs users do most. For the rest of a large API, one `run_code` tool lets the AI
write a short JavaScript that calls any endpoint as the signed-in user. A viaSocket flow in the developer's workspace
runs it. Each call is a flow run on the workspace's plan. The code can do whatever the user's token allows, and it is
not a hard sandbox, so offer it only on a server with a login. How to build it, its limits and what it answers:
mcp-code-tool.md.

## Finished when

The report says:

- the URL and the slug;
- each tool's name, endpoint and who may call it;
- which login mode and, for OAuth, that the redirect URI is registered;
- the instructions, each skill and each prompt;
- the test of step 3 for each tool, or UNTESTED with why;
- that `viasocket.mcp.json` and `viasocket.mcp.ids.json` are committed;
- with a code tool: where the flow's address and the key are kept (never the `script_id` itself), its skill, and
  its test.

## When it goes wrong

| symptom | cause |
| --- | --- |
| The command says `viasocket.mcp.json: …` | The definition is wrong at that key, and nothing was created. Fix the key and rerun. |
| `401 Unauthorized` from `/api/...` | `VIASOCKET_MCP_TOKEN` expired (24 hours). The command mints a new one itself; for a call by hand, get one from `GET https://flow-api.viasocket.com/mcp/agent-token`. |
| `409` on the slug | Another server has it. If the ids file was lost or never committed, that server is usually the product's own, and another slug would change the URL its users have. Then write `viasocket.mcp.ids.json` with its id as `"server"` (`GET /api/mcp` lists the servers) and each tool's id by name under `"tools"` (`GET /api/tools/<server id>`), rerun and commit the file. Otherwise pick another slug. |
| A second server, with a new URL, after a rerun | The ids file was lost or never committed, and the definition has no slug, so the rerun created a new server. Delete it with `DELETE /api/mcp/<_id>`. Write the first server's ids into `viasocket.mcp.ids.json` as the `409` row says, rerun, and commit the file. |
| Sign-in fails after the product's login | The redirect URI is not registered in the OAuth app, or `tokenUrl` does not accept JSON. |
| Every tool call answers `Error: Tool API responded with status 401` | The token went bare. Set `"tokenPrefix": "Bearer"` on the tool, or `tokenHeader` for another header. |
| Cursor never asks to sign in | `"when": "needed"` is set, and Cursor signs in only when connecting itself answers 401. Drop it. |
| A tool answers `Error:` after 30 seconds | The product's endpoint took longer than a tool call may. Split it into start and read, as "The tools" says. |
| The custom domain stays `pending_dns` | The records are not there yet. `POST /api/mcp/<id>/domain/check` runs the check now, and `lastError` says what is missing. |

END OF PAGE
