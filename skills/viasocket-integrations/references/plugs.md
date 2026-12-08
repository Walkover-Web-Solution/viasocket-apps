# Build or fix a plug

Back to the skill: https://viasocket.com/docs/skill.md

A plug adds a service to viaSocket as an app, like Gmail or Slack, so anyone's automations and products on viaSocket
can connect to it. It holds the app's connection (OAuth, API key), its actions and its triggers. Each action and
trigger has a form and the code that calls the app's API. This page names the guide for each kind of plug work, maps
the guides' MCP calls for when you work without the MCP, and says when the job is done.

- **Who can use it:** published privately, only the org that owns it, in its flows, its products and its MCP servers.
  Published publicly, every viaSocket org.
- **What the developer builds:** a plug for an app viaSocket lacks, or for their own product, in the Developer Hub.
  They also fix or extend the plugs their org owns.
- **viaSocket's own plugs:** never edited. Report a missing action, trigger or field on one with `report_feedback`,
  `kind: missing_capability`.

The work lives in the developer's own viaSocket account. So sign in first, as "3. Sign in" on
working.md says. How each way of signing in works:
agent-access.md.

## The guides

Only building or changing needs a guide. Listing or inspecting plugs, their actions, versions or analytics takes a
few reads: the MCP's list tools, or their calls in "Without the viaSocket MCP server" below. To build or change, fetch
the index raw (it also holds what the guides share). Then fetch the one guide the table below names for the task.

```
https://viasocket.com/docs/plugs/skills/index.md
```

| they want… | the index row |
| --- | --- |
| a plug for an app, or two or more actions and triggers added to one | `SKILL-PLUG-CREATION.md` |
| one action or trigger of an existing plug created, fixed or improved | `SKILL-ACTION.md` |
| one connection (auth) of an existing plug created, edited or copied | `SKILL-CONNECTION.md` |

**Mode** ("Who is asking" on https://viasocket.com/docs/plugs/knowledge-base/publish-policy.md):

- **Product mode:** the product you are integrating needs an app, action, trigger or field viaSocket lacks, and you
  are building it (feedback.md "When viaSocket lacks it"). Tell the guide you are in
  product mode.
- **Person mode,** the guide's default: the person asked for the plug work itself.

The guides' other inputs are `APP_NAME`, `APP_DOMAIN`, `PLUGIN_ID` and more; the guide's "Unfilled inputs" line gives
the rest. They come from the developer, or from the MCP's list tools (`list_actions_and_triggers` gives the action
and version ids). Without the MCP, use the calls mapped below.

## Without the viaSocket MCP server

Every guide says the viaSocket MCP signs each call. With the MCP connected, that is so: follow the guide as written.
With the token instead, make the same calls yourself:

- **Every Developer Hub call** is on `https://flow-api.viasocket.com` with the header
  `Authorization: <VIASOCKET_AGENT_TOKEN>`. Where a guide says `call_any_read_api_of_viasocket`, send the GET; where it says
  `call_any_api_of_viasocket`, send the POST, PUT or PATCH with the full body the guide gives. Every call, its path,
  params and body is in `https://viasocket.com/docs/plugs/knowledge-base/dh-agent-api.md`; the same calls are in the API
  reference the MCP reads (`https://app.docstar.io/p/llms.txt?collectionId=eInXd9-ETenX`). Fetch raw.
- **Writes** go through the agent API with `x-dh-agent-via: token` in place of the guide's `mcp`. It writes the `aiLogs`
  entries itself; a plug-row MERGE the guide makes carries its own entry with `"via": "token"`.
- **The MCP's dedicated tools map to:**

  | tool | without the MCP |
  | --- | --- |
  | `get_org_details_by_token` | `GET https://flow-api.viasocket.com/oauth/v1/me` with the header → `data.user` and `data.org` (its `id`); `401` = sign in again |
  | `list_plugins` | `GET /developers/<ORG_ID>/get/plugins?filter=getAllPlugins&identifier=<ORG_ID>&fields=rowid,name,domain,status` → `data[]`, `rowid` is the plug id |
  | `list_auth_versions`, `list_actions_and_triggers`, `list_action_versions` | the reads in `dh-agent-api.md` "Other calls" (always with `fields`: a connection read without it returns the client secret) |
  | `report_feedback` | `POST https://flow.sokt.io/func/scriVmoUHhmc`, no auth header, the body feedback.md gives, with `orgId` as that page says; answers `requestId` |
  | `report_published` | `POST https://flow.sokt.io/func/scriIJ3BvlIh` with the header and `{ pluginId, published, app?, actionIds?, note? }`, once after a publish on their own plug |

- **Secrets:** the token follows "Rules for the token" on agent-access.md. Auth reads
  return each `clientsecret` decrypted: never echo or store one. Client ids and secrets go into the Developer Hub only
  as the guide's connection step says.

## Finished when

The guide's "1. Process" ran through its Report step. The plug was published, or left as drafts, as the guide and the
mode say.

END OF PAGE
