# Build or fix a plug

Back to the skill: https://viasocket.com/docs/skill.md

A plug adds a service to viaSocket as an app, like Gmail, Slack and more, so automations, products and MCP servers on
viaSocket can connect to it once it is published. It holds the service's connection, its actions and its triggers,
each with a form and the code that calls the service's API.

Plugs are built in the developer's own viaSocket account, so sign in to it first, as "3. Sign in" on
working.md says.

## The guides

To build or change a plug, fetch the guide index raw, then the one guide its "Pick One" table names, and follow it:

```
https://viasocket.com/docs/plugs/skills/index.md
```

- **Reading needs no guide:** to list or inspect plugs, their actions, versions or analytics, use the MCP's list tools,
  or their calls in "Without the viaSocket MCP server" below.

## Without the viaSocket MCP server

The guides make their calls through the viaSocket MCP. With the token instead, send it as "Using the token (ways 2
and 3)" on agent-access.md says, and make the same calls yourself, as "Calling it"
on https://viasocket.com/docs/plugs/knowledge-base/dh-agent-api.md says. The guide says when to call each tool,
with the MCP or without it. Without it, these tools become:

- **The list tools:** the reads in "Other calls" on that dh-agent-api.md page.
- **`report_published`:** `POST https://flow.sokt.io/func/scriIJ3BvlIh` with the token header and
  `{ pluginId, published, app?, actionIds?, note? }`.

## Feedback

Report to viaSocket with `report_feedback` when something goes wrong, never a success:

- **While building:** when to report and what to send are in "Feedback" on
  https://viasocket.com/docs/plugs/knowledge-base/dh-workflow.md.
- **viaSocket's own plugs:** never edited. Report a missing action, trigger or field on one as
  `kind: missing_capability`.
- **Without the MCP:** send it as "How to send it" on feedback.md says.

END OF PAGE
