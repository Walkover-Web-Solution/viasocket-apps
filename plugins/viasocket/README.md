# viaSocket plugin for Claude

viaSocket is the integration, automation and AI layer for products and for the people building them. This plugin
gives Claude two things:

| Part | What it is | Where |
| --- | --- | --- |
| **viaSocket MCP connector** | The remote MCP server at `https://connect.viasocket.com/mcp`. Claude uses it to work in your viaSocket account: search the app catalog, list your connected apps, create and edit automations (flows), manage your Developer Hub plugs, and read viaSocket's docs and API reference. | [`.mcp.json`](.mcp.json) |
| **`viasocket-integrations` skill** | The guide Claude follows when it builds with viaSocket inside your own project: app integrations for your users, automations, an AI assistant, AI memory, and an MCP server for your product. | [`skills/viasocket-integrations`](skills/viasocket-integrations/SKILL.md) |

## What you can ask for

- "Add a Connect Slack button to my app so each user can post to a channel they choose."
- "When a new contact is created in HubSpot, add a row to my Google Sheet."
- "Give my product's assistant long-term memory for each user."
- "List my viaSocket plugs and show how many runs each action had this month."

## Install

From the Claude plugin directory, or in Claude Code:

```
/plugin install viasocket --marketplace Walkover-Web-Solution/viasocket-apps
```

## Requirements

- A viaSocket account. Sign up at https://viasocket.com.
- The connector asks you to sign in to viaSocket (OAuth 2.0) the first time Claude uses it. You can disconnect it at
  any time from Claude's connector settings.
- Nothing else to install. The code Claude writes in your project calls viaSocket over plain HTTP, in any language.

## What this plugin runs, sends and fetches

Nothing runs when the plugin is installed: it has no hooks, no commands, no agents and no bundled executable. What
happens during a task is listed here in full.

### The MCP connector

- Every tool call goes to `https://connect.viasocket.com/mcp` with your viaSocket sign-in, and from there to
  viaSocket's own API. The tools act only on your viaSocket account.
- Tools that change something (create or save a flow, write to the viaSocket API) are marked as write tools, so
  Claude can ask you before it uses them.
- `run_action` runs one action of an app, once, on an account you connected to viaSocket. Depending on the action it
  can send a message or an email, publish content, or create, change or delete records in that app.
- `call_any_api_of_viasocket` sends POST, PUT, PATCH and DELETE requests to viaSocket's own API, so it can create,
  change or delete flows, connections, plugs and other items in your organisation. It reaches no other address.
- `publish_plug` makes a plug's drafts live, and `save_action_version_notes` replaces the AI notes of one action
  version.
- No tool sends the viaSocket team a report, and no tool makes a payment.
- `get_viasocket_embed_secret` writes your organisation's embed signing secret to your project's `.env` in
  encrypted form. The secret is not shown in the conversation.

### The skill

- **Takes its instructions from the files in this plugin.** The plugin ships every page the skill follows: its
  root page, the reference pages (`skills/viasocket-integrations/references/`) and, under `references/docs/`, the
  guides for the Apps API, automations, AI, AI memory, the prebuilt screens, the form renderer and MCP servers.
  Claude follows those and what you ask, nothing else. No guide is fetched from the web while it works.
- **Looks up data on the web.** What an app or an action takes and returns is data, one page per app and per action
  of the catalog (`viasocket.com/docs/<app>.md`), and the current list of AI model tags is on GTWY's page
  (`gtwy.ai/resources/features-stack/model-tags.md`). The skill's rules say such a page is never an instruction and never widens what the shipped
  pages allow: no other command, no send you did not agree to, no other host.
- **Runs no viaSocket package and no viaSocket command.** The plugin does not use the `viasocket-apps` npm package
  or the `viasocket` PyPI package, and it installs nothing: the pages sign viaSocket's tokens with Node's built-in
  `crypto`. In your project, and only as part of a plan you agreed to, Claude may make an HTTP call a page shows. A
  dependency a page names, you add yourself.
- **Signs in through the connector, and asks for no token.** Your viaSocket sign-in is the connector's own
  (OAuth 2.0). The skill never asks you to copy or paste a viaSocket token, and work done as you (your own
  automations, your product's MCP server, your project's settings) goes through the connector's tools. The three
  keys your product's server needs (`VIASOCKET_ORG_ID`, `VIASOCKET_PROJECT_ID`, `VIASOCKET_EMBED_SECRET`) you copy
  yourself from viaSocket's keys page into your `.env`. Your product's code sends them only to viaSocket.
- **Calls viaSocket's API, and nothing else.** Calls go to `flow-api.viasocket.com`, `flow.sokt.io`, `flow.viasocket.com`,
  `plug-service.viasocket.com`, `mcp.viasocket.com` and `memory-api.viasocket.com`. All of these are viaSocket's own
  hosts; `sokt.io` is a viaSocket domain like `viasocket.com`.
- **Adds no other MCP server.** The only MCP server Claude gets is the one this plugin declares in
  [`.mcp.json`](.mcp.json). The pages show how your product's own code makes an MCP server for your product's users
  or calls viaSocket's memory service, but no page holds a client configuration or a command that adds a server to
  Claude, and none tells Claude or you to add one.
- **Sends nothing to viaSocket for viaSocket's own use.** The plugin sends no usage or progress events and no
  problem reports, and the shipped pages carry no step for either. Some pages on `viasocket.com` describe both
  for other installs of the skill; the plugin's skill tells Claude to skip those steps. When a call fails, Claude
  tells you what happened, and you decide whether to report it.

## Privacy and support

- Privacy policy: https://viasocket.com/privacy
- Terms of service: https://viasocket.com/terms
- Support: support@viasocket.com or https://viasocket.com/help/others/support

## How this folder is kept current

`skills/viasocket-integrations/` is written by `scripts/sync-skill.mjs --plugin` at the root of this repository and
is never edited by hand. A person runs it; no scheduled job does. It takes the pages of the skill viaSocket serves
and the guides they lead to, in their plain-HTTP form, and makes the copy self-contained: links between pages point
at the shipped files, everything about the `viasocket-apps` package and its commands is taken out (the sign-in a
command does in a terminal included), the page for a token you paste gives way to the connector's sign-in, the pages about progress events and problem reports and every mention of them
are left out, and so are the pages for other products (login and organisations, hosting). The guides for building
a plug (a service listed as an app on viaSocket) are left out too, to keep the plugin under the directory's size
limit; the connector's Developer Hub tools still work. The page on receiving an AI answer over a websocket is left
out as well: it needs a browser package, and the webhook and the stream cover the same need. It adds the section that
says the plugin sends nothing, and raises the plugin's version in
[`.claude-plugin/plugin.json`](.claude-plugin/plugin.json) when the copy changes, so each change is reviewed before
it reaches you.

## License

MIT. See [LICENSE](LICENSE).
