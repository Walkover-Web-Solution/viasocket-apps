# The developer's token

Back to the skill: https://viasocket.com/docs/skill.md

Contents: 1. The viaSocket MCP server, already signed in; 2. The setup command, when you can run a command on the machine where their browser is; 3. A token they paste, for every other agent; Using the token (ways 2 and 3); Rules for the token; Which workspace

`VIASOCKET_AGENT_TOKEN` is the developer's own viaSocket token. It signs what belongs to the product itself rather
than to one of its end users: the product's own automations (my-automations.md),
its MCP server (mcp.md) and its plug (plugs.md).
One page revokes it.

The skill's "Sign in", the `setup` command, writes this token beside the product's keys, so after it nothing on
this page is needed. This page is for an agent that has only the viaSocket connector, a machine with no terminal,
or a check that the token works. Calls for the product's end users never carry it: the product's keys sign those.

The ways in, in order, are the skill's "Sign in": 1 the viaSocket MCP server already connected (or its own sign-in),
2 the setup command, 3 a token they paste. Take the first one you can do; when it fails,
say so in one line and take the next: the person sees that line and the next link or command. Below: how each way
works, how to check you are in, and what to do when one fails.

## 1. The viaSocket MCP server, already signed in

Connected when your tool list has `get_org_details_by_token` (a client may prefix the names, such as
`mcp__viasocket__get_org_details_by_token`). Its tools carry the sign-in: nothing to paste, nothing in `.env`. Load
its `quickstart-viasocket-developer-hub` skill first.

- The automation calls of my-automations.md go through its
  `call_any_api_of_viasocket` tool with an empty `Authorization`.
- The Developer Hub calls of plugs.md go through its dedicated tools or
  `call_any_read_api_of_viasocket` / `call_any_api_of_viasocket`.

Check you are in with `get_org_details_by_token`: it answers `data.org.id`. An error that says to sign in, or an empty
answer: say in one line that the sign-in needs doing again, without explaining connectors. Take way 2 when you can run a command on the machine where their browser is; with only the
connector, its own sign-in below. For a product's users, the keys come
from setup.md. Check again before every write: a sign-in can end in the middle of
a job, and the flow helpers then answer empty lists instead of an error.

**The connector's own sign-in.** If its tools answer that they need a sign-in, give the exact link to your own
client's connector settings in place of `<link>` (Claude.ai: https://claude.ai/settings/connectors) as the one
thing to do, then wait:

> Open <link>, click **Connect** (or **Reconnect**) next to viaSocket, sign in, and tell me when it's done.

If you have no viaSocket tools: add `https://connect.viasocket.com/mcp` as an MCP server when your client lets you
do that yourself. When only they can, ask once, then wait:

> Open <link>, add a custom connector with the address https://connect.viasocket.com/mcp, sign in when it asks, and
> tell me when it's done.

When they say it is done, call `get_org_details_by_token`; it, not the person, confirms the sign-in. If they do not
know what to do there, or it still fails, the next way at once: never explain connectors.

## 2. The setup command, when you can run a command on the machine where their browser is

Run it in the project folder (Node.js 20+; nothing to install):

```bash
npx -y viasocket-apps setup --no-open
```

It prints a sign-in link and waits up to five minutes. Give them the link as the one thing to do:

> Sign in here: <link>, pick your workspace, and click **Allow**. That saves your own viaSocket access in the
> project's `.env` file, on this machine.

On Allow it writes `VIASOCKET_AGENT_TOKEN`, `VIASOCKET_ORG_ID` and the product's keys to `.env`, checks them with viaSocket, prints one
line naming the workspace and the file, and exits 0: that line is the check. It never prints the token; never open
`.env` to read it, the calls read it from there. `.env` goes in `.gitignore` before any commit; the command warns
when it is not.

- Always `--no-open`: without it the command opens a tab in their browser by itself, and people lose the chat.
  Run it in the background when your environment runs commands to completion, and read its output once it exits.
- The link works only when their browser can reach `127.0.0.1` of the machine running the command (a local agent,
  not a cloud sandbox): if it can't, way 3.
- Exit 1 (nothing arrived, or the sign-in was refused): run it again and hand the link it prints (a link from an
  earlier run is dead: its port closed with that run), then the next way. Say in one line that the sign-in did not
  arrive, then give the link.
- It lands in the workspace they pick on the sign-in page, which may not be the one the work is in: the printed
  workspace and `VIASOCKET_ORG_ID` say which. When the work lives in a known workspace, name it in the one line.
- `--env <file>` picks another file. The package's `login` command is this same sign-in writing the token and org id
  alone; the skill names `setup` so one command covers every job. `mcp` signs in this way itself when `.env` has no
  token.

## 3. A token they paste, for every other agent

When you can neither run a command nor add or use an MCP server, whatever your client is called.
Ask once, then wait:

> Open https://flow.viasocket.com/agent-access, sign in (or sign up), click **Copy**, and paste it into
> <the exact place>. Tell me when done.

`<the exact place>` is where your calls read it as `VIASOCKET_AGENT_TOKEN`: the project's `.env` or the builder's
secret settings, named the way they see them. The page shows that one token and nothing else.

With no `.env` and no secret store (a chat), ask them to paste it to you. Keep it only where your calls read it,
never repeat it, and once the job is done tell them in one line that **Regenerate** on the same page replaces it.

## Using the token (ways 2 and 3)

It is the developer's own token for that workspace: it never expires, it acts as them, and it is revoked from the same
page (Regenerate). Send it on every viaSocket call as a header, exactly as it is:

```
Authorization: <VIASOCKET_AGENT_TOKEN>
```

Then check it once, which also gives the org id. A shell does not read `.env` by itself, so load it first:

```bash
set -a; . ./.env; set +a
curl -fsS https://flow-api.viasocket.com/oauth/v1/me -H "Authorization: $VIASOCKET_AGENT_TOKEN"
```

`200` with `data.user` (`id`, `name`, `email`) and `data.org` (`id`, the org id every Developer Hub URL needs, and
`name`) means you are in. `401` means the token did not arrive as it is (a secret store that wraps values in quotes, a
stray space), or it was pasted wrong or revoked: send the bare token, and if it still fails ask for it again, never
guess.

## Rules for the token

- It lives in `.env` or the agent's secret store, read at run time. Never in code, a committed file, a tool definition,
  a log or a report, and never in a chat message except the one paste of way 3 in a chat. Never print it, even
  masked.
- Never put it in a flow step, an action's `inputData` or a plug's code: those run on viaSocket and would carry it.
- It is for the agent, not the app: a product that never uses it at run time keeps it out of the environment it
  deploys.
- One token per person and workspace; a second copy from the page is the same token. If it may have leaked, they
  click **Regenerate** on the page and every agent holding the old one stops working.
- It is the person's token only: a product's keys (setup.md) are different things
  and do not work here.

## Which workspace

The token belongs to one workspace. If they have several, the sign-in page asked them to pick one; the check above
says which. Every Developer Hub URL and the run-history call carry that org id; the flow calls carry only the token.

END OF PAGE
