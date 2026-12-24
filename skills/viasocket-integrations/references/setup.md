# The product's keys

Back to the skill: https://viasocket.com/docs/skill.md

Everything the product does for its users through viaSocket (their app connections, actions, automations, AI and
agent tools) is a call from the product's server, signed for that user with three keys:

- `VIASOCKET_ORG_ID`: the developer's viaSocket workspace.
- `VIASOCKET_PROJECT_ID`: the product's embed project in that workspace, which holds the product's users, their
  connections and flows, and the signing secret. A workspace has none until one is made; each product has its own.
- `VIASOCKET_EMBED_SECRET`: the project's signing secret. Whoever has it can act as any of the product's users, so it
  stays on the server: never in browser code, a test file or a log.

They go in the project's `.env`, and in the deployed server's environment.

## 1. Get the keys

When the three are already in `.env`, go to step 2. Otherwise:

- **When you can run commands:** the setup command, on the developer's own computer or in a cloud sandbox.
- **When you cannot:** the developer copies them from the keys page.

### The setup command

It needs Node.js 20+. Run it in the project folder.

**On the developer's own computer**, in the background if your environment waits for commands to finish:

```bash
npx -y viasocket-apps setup --no-open
```

It prints a sign-in link. Send it to the developer, then wait (it lasts five minutes):

> Sign in here: <link>, pick your workspace and click **Allow**. That saves this product's keys and your own viaSocket
> access in the project's `.env` file, on this machine.

**In a cloud sandbox or a remote shell** (Replit, a cloud session), or when you cannot tell where you run, the sign-in
comes back as a code:

```bash
npx -y viasocket-apps@latest setup --remote
```

It prints a sign-in link and stops. Send the link, then wait for the code:

> Sign in here: <link>, pick your workspace and click **Allow**. The page then shows a code: copy it and paste it here.
> That saves this product's keys and your own viaSocket access in the project's `.env` file.

The code works once, for five minutes, so finish at once:

```bash
npx -y viasocket-apps@latest setup --code <code>
```

Either way it writes the three keys to `.env`, with the developer's own token `VIASOCKET_AGENT_TOKEN`
(agent-access.md), and prints one line naming the workspace and the project. When
the workspace has no embed project, it makes one named after the folder. It never prints a secret, and neither do
you: check `.env` by its key names, never its values. A job that needs only the developer's token, with no product
users, signs in with `login` instead and makes no project: agent-access.md (way 2).

When `.env` already has a working `VIASOCKET_AGENT_TOKEN`, it skips the sign-in and uses that token's workspace. To
switch workspace, run `npx -y viasocket-apps login --no-open` first.

When it stops without the keys, it says why:

- **It lists several embed projects** (exit code 3): `.env` names none of them, or setup would have taken that one.
  Ask one short question that names the listed projects, then run it again yourself with `--project <id>`, or with
  `--new` for a new one (and without `--code`: the sign-in is already saved). Never hand the rerun to the developer.
- **No sign-in arrived, or a call failed** (exit code 1): run it again and send the new link. If it fails again, use
  the keys page. With `--remote`, run `setup --remote` again for a new link and code.

### The keys page

Ask once, then wait:

> Open https://flow.viasocket.com/embed-keys?name=<the product's name>, sign in (or sign up), click **Copy**, and
> paste the three lines into <the exact place>. Tell me when done.

`<the exact place>` is the project's `.env` or the builder's secret settings, as the developer sees them. When the
workspace has no embed project, the page shows **Create keys** first; when it has several, it asks which product.

## 2. Use them on the server

Copy the module of https://viasocket.com/docs/apps-api.md into the server. It reads the three keys from the
environment and signs each call.
Each call is for one end user, named by **`userId`**: the product's own id for that user, as a string. Keep it the
same forever, never an email or a session id: everything viaSocket keeps for the user is stored under it (their
connections, flows and runs, AI threads and memory, MCP servers). Work done with no user present uses one fixed id,
such as the account id.

## Finished when

Before building any screen, prove the keys work with a call that needs all three. A new test user has no data yet, so
either of these only checks the keys:

- **Its connections** (`listConnections`).
- **Its flows** (`listFlows`), which also names the project in its URL.

```bash
node --env-file=.env --input-type=module -e "import { listConnections } from './viasocket.js'; console.log(await listConnections('apps-api-test-user'))"
node --env-file=.env --input-type=module -e "import { listFlows } from './viasocket.js'; console.log(await listFlows('apps-api-test-user'))"
```

Not using Node.js: make the same calls with the module in the server's own language.

An empty list from either means the keys work. A 401 means one of them is wrong.

- **`Cannot use import statement outside a module`:** `viasocket.js` must be an ES module. Set `"type": "module"` in the
  project, or name the file `viasocket.mjs` and import that. In a TypeScript project, make the same call from a script or
  a route the project already runs.
- **`host_not_allowed`:** your sandbox blocks the host. Ask the developer once to allow these, then carry on:
  `viasocket.com`, `flow.viasocket.com`, `flow-api.viasocket.com`, `flow.sokt.io`, `plug-service.viasocket.com`,
  `connect.viasocket.com`, `mcp.viasocket.com`, `memory-api.viasocket.com` and `registry.npmjs.org`; on a Python backend
  also `pypi.org` and `files.pythonhosted.org`.

## A leaked secret

When the secret ends up anywhere but the server's environment (a chat, a screenshot, a commit, a log, a shared file),
replace it:

1. In viaSocket, open the embed project's **Settings**, then **Signing secret**, and click **Replace**. From code:
   `POST https://flow-api.viasocket.com/projects/<project id>/secret` with the header
   `Authorization: $VIASOCKET_AGENT_TOKEN`; the new secret is in `data.secret`.
2. Put the new secret in every server's `VIASOCKET_EMBED_SECRET` right away: tokens signed with the old one stop
   working at the next sign-in.

The users' connections, flows and ids stay as they are. A product still signing with the workspace's own key clicks
**Create secret** there instead: that key cannot be replaced.

END OF PAGE
