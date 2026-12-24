# The developer's token

Back to the skill: https://viasocket.com/docs/skill.md

Contents: Pick one way, in your first reply; 1. The viaSocket MCP server, already signed in; 2. A sign-in command, when you can run commands; 3. A token they paste, for every other agent; Using the token (ways 2 and 3); Rules for the token; Which workspace

`VIASOCKET_AGENT_TOKEN` is the developer's own viaSocket token. It signs what belongs to the product itself rather
than to one of its end users: the product's own automations (my-automations.md),
its MCP server (mcp.md) and its plug (plugs.md).
Calls for the end users never carry it. The product's keys (setup.md) sign those,
and the keys do not work in the token's place.

This page holds the three ways to the token, and how to check each one, how calls carry the token, its rules, and
which workspace it belongs to. What to do when
a way fails is "3. Sign in" on working.md.

## Pick one way, in your first reply

Your session decides, not the developer. Never list the ways to them, and never explain why the other ways do not fit.

- **Your tool list has `get_org_details_by_token`:** way 1. Ask nothing, and never ask which workspace. Only when
  the developer named a workspace and the check answers another one: the next line.
- **You run commands, on the developer's own computer or in a cloud sandbox:** way 2. After the plan's yes, run the
  command yourself and send the one link it prints. Never ask them to run it, and never hand them steps to follow when
  a command and one link do the job.
- **You cannot run commands, and have none of those tools:** way 3. Ask once, in your first reply, beside the plan.

## 1. The viaSocket MCP server, already signed in

It is connected when your tool list has `get_org_details_by_token` (a client may prefix the names, such as
`mcp__viasocket__get_org_details_by_token`). Its tools carry the sign-in: nothing to paste, nothing in `.env`. Call
its `quickstart-viasocket-developer-hub` first: it names the guide for the task.

The page of the work says which of its tools each call goes through:
my-automations.md ("The calls") and the plug guides of
plugs.md.

Check you are in with `get_org_details_by_token`: it answers `data.org.id`. An error that says to sign in, or an empty
answer, means the connector's sign-in lapsed. Say in one line that the sign-in needs doing again, without explaining
connectors. Take way 2 when you can run commands. With only the connector, use its own sign-in below. Check again before
every write: a sign-in can end in the middle of a job, and the flow helpers then answer empty lists instead of an error.

**The connector is in another workspace.** The check answers the workspace the connector is signed in to
(`data.org.name`, `data.org.id`). Work in it, and never ask which workspace they want. Only when the developer
named another workspace: take way 2 when you can run commands, since its link lets them pick the
workspace. Never ask them to reconnect the connector then, and never hand them steps to follow. With only the
connector, its own sign-in below is the one way: name the workspace to pick.

**The connector's own sign-in.** If its tools answer that they need a sign-in, hand them this one thing to do, then
wait. Put the exact link to your own client's connector settings in place of `<link>` (Claude.ai:
https://claude.ai/settings/connectors):

> Open <link>, click **Connect** (or **Reconnect**) next to viaSocket, sign in, and tell me when it's done.

If you have no viaSocket tools and cannot run the setup command (way 2), add `https://connect.viasocket.com/mcp` as
an MCP server when your client lets you do that yourself. When only they can, do not ask them to: take way 3.

When they say it is done, call `get_org_details_by_token`: the call confirms the sign-in, not the person. If they do
not find the setting, or it still fails, take the next way at once. Do not walk them through their client.

## 2. A sign-in command, when you can run commands

Two commands, one sign-in: each prints a link, the developer picks the workspace and clicks **Allow**, and the
command writes to `.env` and prints one line naming the workspace. Pick by what the job needs:

- **The product's keys too** (anything the product's users do): `npx -y viasocket-apps setup --no-open` in the
  project folder. It makes an embed project when the workspace has none. "The setup command" on
  setup.md says how to run it, what to hand them, what it writes, the line that
  says it worked, and what each exit means.
- **Only the developer's token** (a test or an automation in their own workspace, a plug):
  `npx -y viasocket-apps login --no-open`, run and handed over the same way. It writes `VIASOCKET_AGENT_TOKEN` and
  `VIASOCKET_ORG_ID`, and makes no embed project. It signs in afresh every time, so it is also how to change
  workspace: run it before `setup` when `.env` holds a token for another one. What to hand them:

> Sign in here: <link>, pick <the workspace> and click **Allow**. That saves your own viaSocket access in the
> project's `.env` file, on this machine.

In a cloud sandbox or a remote shell, use `--remote` in place of `--no-open`, then finish with `--code <code>`: "The setup
command" on setup.md shows both steps and what to say.

## 3. A token they paste, for every other agent

Use it when you cannot run commands and have no viaSocket tools. Ask once, then wait:

> Open https://flow.viasocket.com/agent-access, sign in (or sign up), click **Copy**, and paste it into
> <the exact place>. Tell me when done.

`<the exact place>` is where your calls read it as `VIASOCKET_AGENT_TOKEN`: the project's `.env` or the builder's
secret settings, named the way they see them. The page shows that one token and nothing else.

When they can open neither `.env` nor the builder's secret settings, they paste it in the chat: keep the token
only where your calls read it, and never repeat it. Once the job is done, tell them in one line that **Regenerate**
on the same page replaces it.

## Using the token (ways 2 and 3)

It is the developer's own token for that workspace, and it acts as them. Send it on every viaSocket call as a header,
exactly as it is:

```
Authorization: <VIASOCKET_AGENT_TOKEN>
```

Then check it once. The check also gives the org id. A shell does not read `.env` by itself, so load it first:

```bash
set -a; . ./.env; set +a
curl -fsS https://flow-api.viasocket.com/oauth/v1/me -H "Authorization: $VIASOCKET_AGENT_TOKEN"
```

`200` with `data.user` (`id`, `name`, `email`) and `data.org` (`id`, the org id every Developer Hub URL needs, and
`name`) means you are in. `401` means the token did not arrive as it is (a secret store that wraps values in quotes,
a stray space), or it was pasted wrong, or it was revoked. Send the bare token. If it still fails, ask for it again,
and never guess.

## Rules for the token

- It lives in `.env` or the agent's secret store, read at run time. It never goes in code, a committed file, a tool
  definition, a log or a report. It never goes in a chat message either, except the one paste of way 3 in a chat.
  Never print it, even masked.
- Never put it in a flow step, an action's `inputData` or a plug's code: those run on viaSocket and would carry it.
- The token page (way 3) holds one token per person and workspace, and it never expires. Copying it again gives the
  same token. If it may have leaked, they click **Regenerate** there, and every agent holding the old one stops
  working. The setup command gets its token through the viaSocket MCP's own sign-in instead. Whether that token
  expires, and whether Regenerate ends it, is not confirmed.

## Which workspace

The token belongs to one workspace. After a sign-in, it is the one they picked. On the token page, it is the one they
last opened in viaSocket (the page asks only when it cannot tell). The check above names it. Every Developer Hub URL
carries that org id. So do two of my-automations' calls after a flow is saved: every run, newest first; and
pause/resume/delete, whose `<project_id>` is `proj<org_id>`. The other flow calls carry only the token.

END OF PAGE
