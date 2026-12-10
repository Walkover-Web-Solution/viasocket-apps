# Alerts to the product's server

Back to the skill: https://viasocket.com/docs/skill.md

When something goes wrong for one of the product's users, viaSocket can POST it to an https address on the product's
server, so the product tells that user, or its own team, in its own way. There are two alerts:

- **A connection expired:** a run needed one of the user's OAuth connections and its token could no longer be
  refreshed.
- **Flows failed:** about every 15 minutes, one POST per project listing the flows that failed since the last one.
  Nothing is sent when none failed.

viaSocket sends each alert once: it does not store, queue or retry them. Keep your own record if you need one.

## Save the addresses

They are two keys under `config` in the embed project's settings: `alertWebhookUrl` for an expired connection and
`webhookStepFail` for failed flows. Both may be the same address. A person can type them in the embed project's
**Settings**, **Alerts** section.

From code, with the developer's token (agent-access.md), read the project, add the
two keys, and write the settings back whole: the write replaces all of them, so sending only the two keys would wipe
the rest.

```bash
curl -s "https://flow-api.viasocket.com/projects/$VIASOCKET_PROJECT_ID" -H "Authorization: $VIASOCKET_AGENT_TOKEN"
```

```bash
curl -s -X PUT "https://flow-api.viasocket.com/orgs/$VIASOCKET_ORG_ID/projects/$VIASOCKET_PROJECT_ID" \
  -H "Authorization: $VIASOCKET_AGENT_TOKEN" -H "Content-Type: application/json" \
  -d '{ "title": "<data.title, as it came>", "settings": <data.settings, with config.alertWebhookUrl and config.webhookStepFail set> }'
```

The answer carries the saved `settings`. `null` or an empty string turns an alert off. `alertWebhookUrl` must be an
https address on the public internet, not a viaSocket one, or the write fails with a 400 that says why.

## The connection-expired alert

```json
{
  "event": "connection_expired",
  "project_id": "<the embed project>",
  "user_id": "<viaSocket's own id for the user, not the product's: find the user by auth_id>",
  "auth_id": "<the connection>",
  "service_id": "<the app>",
  "service_name": "Google Sheets",
  "connection_label": "{\"Email\":\"ops@example.com\"}",
  "expired_at": "2026-11-20T09:00:00.000Z"
}
```

Headers:

- `x-viasocket-event: connection_expired`
- `x-viasocket-delivery`: one id per POST, for your log.
- `x-viasocket-signature`: proves the alert came from viaSocket (below).

viaSocket signs the raw body with the project's signing secret, the `VIASOCKET_EMBED_SECRET` the server already has:
`sha256=` and the hex HMAC-SHA256 of the body. The server makes the same signature from the body it received and
accepts the alert only when the two match.

A project with no signing secret of its own (one still signing with the workspace's key) gets no signature, so its
server cannot check the sender. Create the project's secret first (setup.md, "A
leaked secret").

The product finds the user by the `auth_id` it saved at Connect, and asks them to reconnect. Connect with that
`authId` (connect.md) reconnects in place, so every flow on the connection keeps
working.

Not every expired connection gets this alert. viaSocket marks a connection expired once, the first time it finds
the dead token, and sends the alert only when a real run found it. When a test found it first (testing a step, for
example), there is no alert, and later runs send none because the connection is already marked. So also check the
user's connections: every expired one shows `isExpired: true` (manage.md).

## The flows-failed alert

```json
{
  "integrationName": "<the embed project's title>",
  "eventId": "stepfail",
  "payload": {
    "scripts": {
      "<script_id>": {
        "title": "<the flow's title>",
        "scriptUrl": "<the flow in the viaSocket dashboard>",
        "logUrls": ["<one failed run in the viaSocket dashboard>"]
      }
    }
  }
}
```

A flow that failed several times has one entry with several `logUrls`. The links open viaSocket's dashboard, so they
are for the product's team, not its users. This alert names no user and has no signature. The product finds the user
by the `script_id` it saved when the flow was made: the enabled app or subscription
(actions-and-events.md), the automation (https://viasocket.com/docs/automations.md),
or the `id` of a `published` event in the prebuilt UI (https://viasocket.com/docs/embed.md). Why a flow failed is in
its run history, which the server reads and shows in its own words (https://viasocket.com/docs/automations.md, "Run
history").

## Build the endpoint

It is a route on the product's server, at the https address saved above. viaSocket does not act on its answer and
never retries, so the route only has to:

- tell the alerts apart by the body: `event` for an expired connection, `eventId` for failed flows.
- ignore an expired-connection alert whose signature is missing or wrong.

A good habit is to answer at once and do the work after: viaSocket stops waiting for an expired-connection answer
after 10 seconds and logs that alert as not delivered (it is still not resent).

## Test it

viaSocket sends no test alert, so post the bodies above to the endpoint yourself:

- **A connection expired:** signed, for a test user: the user is told. With a wrong signature: nothing happens.
- **Flows failed:** the product finds the flow's user. For a real one, give a test user a flow whose code step
  throws, run it once, and wait up to 15 minutes.

## Finished when

- Both addresses are saved (read the project again to see them), or the report says which was left off and why.
- Each alert was tested as "Test it" says, or is **UNTESTED** in the report.

END OF PAGE
