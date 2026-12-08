# The product's keys

Back to the skill: https://viasocket.com/docs/skill.md

Contents: One command, one click; With only the viaSocket connector; With none of these; The module; Finished when

Three values let the product act for its users: connect their apps, run their automations, talk to an AI for them.
Put them in `.env` once per project, before any code:

| `.env` key | Value |
| --- | --- |
| `VIASOCKET_ORG_ID` | the workspace id |
| `VIASOCKET_PROJECT_ID` | the embed project id |
| `VIASOCKET_EMBED_SECRET` | the signing secret. Server only: never in client code, a fixture or a log |

The first three sections are three ways to get them: use the first that fits. When they are already in `.env` (the
prompt or the developer put them), skip to "The module".

## One command, one click

Run it in the project folder (Node.js 20+), on a machine their browser can reach. In a cloud sandbox its link leads
back to the sandbox's `127.0.0.1` and never completes: use the next section that fits.

```bash
npx -y viasocket-apps setup --no-open
```

It prints a sign-in link and waits five minutes. Send them only this, and never open their browser yourself. When a
sign-in fails, say so in one line, run it again and hand the new link:

> Sign in here: <link>, pick your workspace, and click **Allow**. That saves this product's keys and your own
> viaSocket access in the project's `.env` file, on this machine.

When they click Allow, it:
- writes the three keys and `VIASOCKET_AGENT_TOKEN` (the developer's own token, which acts as their whole viaSocket
  account; that is why the message above tells them it is saved) to `.env`, and warns if `.env` is not
  in `.gitignore`.
- picks the embed project and prints it: the one in `.env`, else the workspace's only one, else a new one named after
  the folder (or `--name <title>`). `--new` always makes a new one. Each product has one embed.
- uses that project's signing secret, and creates one if needed. You never see it.

It changes no billing, limits or settings of an existing project.

The deployed server needs the three keys. It needs the agent token only when it makes the token's own calls at run
time (the product's own automations: my-automations.md). The Apps API's calls for
users and a saved flow's URL need none. Work that needs only the token (a plug, the product's own automation, its MCP
server) runs this same command too, and the project it creates stays unused.

- **Always add `--no-open`:** without it the command opens a browser tab itself, and people lose the chat. Run it in the
  background if your environment waits for commands to finish. The line naming the workspace, the project and the file
  says it worked. It never prints a secret, and neither do you: to check what it wrote, list the key names in `.env`,
  never the values.
- **It lands in the workspace they pick,** and the output names it. If `.env` already has a `VIASOCKET_AGENT_TOKEN`
  that still works, there is no sign-in and no link: it lands in that token's workspace. To switch workspace, run
  `login` first, which always signs in. When the work is in a known workspace, name it in your one line.
- **Exit 3:** the workspace has several embeds, and it lists them. Ask which is this product's, then run it again
  with `--project <id>`, or with `--new` when none is. The token is already in `.env` by then.
- **Exit 1:** no sign-in arrived, or a call failed. Run it again and send the new link, saying the first did not go
  through (the old link is dead). If it fails again, use the next section that fits.
- **Other options:** `--env <file>` writes another file. `login` is the same sign-in, and writes only the token and
  the org id. `mcp` signs in this way itself when `.env` has no token.

**A secret that leaked** (in a chat, a screenshot, a commit) must be replaced. In viaSocket: the embed project's
**Settings**, **Signing secret**, **Replace**. From code: `POST https://flow-api.viasocket.com/projects/$VIASOCKET_PROJECT_ID/secret`
with the header `Authorization: $VIASOCKET_AGENT_TOKEN` answers `data.secret`, the new one (`DELETE` on the same path
removes it). The old secret is refused from the next sign-in, so every server's `.env` needs the new one at once.
Connections, flows and ids stay. The workspace's own key (on its Configuration page) cannot be replaced. Every embed
project of the workspace keeps accepting it, even one with its own secret. A product that signs with it can move to a
project secret (the setup command creates one), but a leaked workspace key still signs valid tokens.

## With only the viaSocket connector

The connector carries their sign-in, so it finds the two ids. Only the secret needs the developer.

1. `get_org_details_by_token` answers `data.org.id`: that is `VIASOCKET_ORG_ID`.
2. `call_any_read_api_of_viasocket` on `https://flow-api.viasocket.com/orgs/<orgId>/projects` with `type: "embed"` (the
   List Embed Projects endpoint) answers `data.projects[]`. Skip any with `status` `0` (deleted). If one is left, its
   `id` is `VIASOCKET_PROJECT_ID`. If several are, ask which is this product's. If none is, create one after their yes
   with the Create Embed Project endpoint (`call_any_api_of_viasocket`).
3. Never read the secret through the connector. Ask once, then wait:

> Open https://flow.viasocket.com/embed-keys?project=<project id>, sign in if it asks, click **Copy**, and paste it
> into <the exact place>. Tell me when done.

`<the exact place>` is the project's `.env` or the builder's secret settings, named as they see them. The page copies
all three lines: keep each key only once in `.env`.

## With none of these

With no command and no connector, ask once, then wait:

> Open https://flow.viasocket.com/embed-keys?name=<the product's name>, sign in (or sign up), click **Create keys**
> if it shows, then **Copy**, and paste it into <the exact place>. Tell me when done.

When the workspace has no keys, the page's **Create keys** button makes them (named by `?name=`). When there are
several products, it asks which. One button copies the three lines.

## The module

Copy the module of `https://viasocket.com/docs/apps-api.md` into the server once. It signs every call itself.

**`userId`** in every call is the product's own id for the end user, as a string. Use one per user, forever, never
an email or a session id. Every connection, flow and AI thread is kept under it, so a different id for the same
person loses all of them. A job with no user present uses one stable id for the owner of the data (the account or
workspace id).

## Finished when

Before any UI, list the connections of the test user `apps-api-test-user`:

```bash
node --env-file=.env --input-type=module -e "import { listConnections } from './viasocket.js'; console.log(await listConnections('apps-api-test-user'))"
```

Not on Node.js: make the same `listConnections('apps-api-test-user')` call from your port of the module.

`viasocket.js` must be an ES module: set `"type": "module"` in the project, or name it `viasocket.mjs` and import
that. Plain `node` cannot import a TypeScript file: make the same call from a script or route the project already
runs.

A list (empty until someone connects) means setup is right. A 401 means the secret or the ids are wrong.

A call failing with `host_not_allowed` means a blocked host. Ask once to allow these hosts, then carry on. Until they
are allowed, ask the developer to run each request and paste the response. The hosts: `viasocket.com`,
`registry.npmjs.org`, `flow.viasocket.com`, `flow-api.viasocket.com`, `flow.sokt.io`, `plug-service.viasocket.com`,
`connect.viasocket.com`, `36blocks.com` and `routes.msg91.com` (login and organisations), `mcp.viasocket.com`,
`memory-api.viasocket.com`, `app.docstar.io`, `github.com` (the package READMEs); on a Python backend `pypi.org` and
`files.pythonhosted.org`; for hosting `embarko.ai`.

Only `searchApps`, `listApps` and `listEvents` use `plug-service.viasocket.com`. While it is blocked, every app's
page gives its slug and its `service_id`, so the rest can be tested.

END OF PAGE
