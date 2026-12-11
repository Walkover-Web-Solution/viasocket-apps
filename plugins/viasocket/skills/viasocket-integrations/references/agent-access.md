# The developer's sign-in

Back to the skill: ../SKILL.md

Contents: The viaSocket MCP server; Calls made as the developer; The MCP token; Which workspace

Some work belongs to the product itself rather than to one of its end users: the product's own automations
(my-automations.md), its MCP server (docs/mcp-api-reference.md) and its settings in viaSocket. That work is done as
the developer. In this plugin the developer's sign-in is the viaSocket MCP server's own: its tools carry it. There is
no token to copy, nothing to paste and nothing in `.env`. Never ask the developer for a viaSocket token or password.

Calls for the end users never use this sign-in. The product's keys (setup.md) sign those.

## The viaSocket MCP server

It is connected when your tool list has `get_org_details_by_token` (a client may prefix the names, such as
`mcp__viasocket__get_org_details_by_token`).

Check you are in with `get_org_details_by_token`: it answers `data.org.id`. An error that says to sign in, or an empty
answer, means the sign-in lapsed. Say so in one line, without explaining connectors, and hand the developer this one
thing to do, then wait. Put the exact link to your own client's connector settings in place of `<link>` (Claude.ai:
https://claude.ai/settings/connectors):

> Open <link>, click **Connect** (or **Reconnect**) next to viaSocket, sign in, and tell me when it's done.

When they say it is done, call `get_org_details_by_token` again: the call confirms the sign-in, not the person. If it
still fails, say so and stop the part of the work that needs it. Do not walk them through their client. Check again
before every write: a sign-in can end in the middle of a job, and the flow helpers then answer empty lists instead of
an error.

## Calls made as the developer

When a page says a call is made as the developer, make it through the MCP server: `call_any_read_api_of_viasocket`
for a GET, `call_any_api_of_viasocket` for anything else, with `Authorization` left empty. The server adds the
sign-in. Where the server has a tool of its own for the call, and the page names it, use that tool.

## The MCP token

The server cannot call `mcp.viasocket.com` itself. For the calls of docs/mcp-api-reference.md, mint a token with
`call_any_read_api_of_viasocket` (`GET https://flow-api.viasocket.com/mcp/agent-token`, `Authorization` empty). It
answers `data.token`, which lasts 24 hours and works only on `mcp.viasocket.com`. Send it as
`Authorization: Bearer <token>`. Keep it out of every file, commit, log and report, never repeat it to the developer,
and mint a new one on a 401.

## Which workspace

The sign-in belongs to one workspace: the one the developer picked when they connected viaSocket.
`get_org_details_by_token` names it. Two of my-automations' calls carry that org id after a flow is saved: every run,
newest first; and pause/resume/delete, whose `<project_id>` is `proj<org_id>`.

END OF PAGE
