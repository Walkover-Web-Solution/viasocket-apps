# Alerts to the product's server

Back to the skill: https://viasocket.com/docs/skill.md

viaSocket can tell your server when something goes wrong for one of your users. Your product then tells that user,
or your own team, in its own way. There are two alerts, each a POST to an https address of yours:

- **A user's connection expired:** sent once, when a run needs the connection and its token can no longer be
  refreshed. It names the connection (`auth_id`) and the app.
- **A flow failed:** about every 15 minutes, one POST per project listing the flows that failed since the last one,
  with links to their failed runs. Nothing is sent when none failed.

viaSocket does not store, queue or retry an alert. Each is sent once, so keep your own record if you need one. The
sections below save the two addresses, show each alert, and then build and test the endpoint. Setting them up uses
the four keys that setup.md writes to `.env`.

## 1. Where to put the addresses

Both are keys under `config` in the embed project's settings: `alertWebhookUrl` for an expired connection,
`webhookStepFail` for a failed flow. A person can type them on the embed project's **Settings** page, in the
**Alerts** section. From code, read the project first. The write replaces all the settings, so send them back whole
with the two keys added. Sending the keys alone would wipe the rest.

```bash
curl -s "https://flow-api.viasocket.com/projects/$VIASOCKET_PROJECT_ID" -H "Authorization: $VIASOCKET_AGENT_TOKEN"
```

Set the two keys under `data.settings.config` in its answer, keep every other key as it came, and send:

```bash
curl -s -X PUT "https://flow-api.viasocket.com/orgs/$VIASOCKET_ORG_ID/projects/$VIASOCKET_PROJECT_ID" \
  -H "Authorization: $VIASOCKET_AGENT_TOKEN" -H "Content-Type: application/json" \
  -d '{ "title": "<data.title, as it came>", "settings": <data.settings, with config.alertWebhookUrl and config.webhookStepFail set> }'
```

The answer carries the saved `settings`. `null` or an empty string switches an alert off. `alertWebhookUrl` must be
an https address on the public internet, not a viaSocket host. Otherwise the write fails with a 400 that says why.
`webhookStepFail` is not checked. Both keys may hold the same address, because the endpoint tells the alerts apart
(section 4).

## 2. A user's connection expired

```json
{
  "event": "connection_expired",
  "project_id": "<the embed project>",
  "user_id": "<viaSocket's own id for the user, not the product's: find the user by auth_id>",
  "auth_id": "<the connection: the Connect button with this authId reconnects it in place>",
  "service_id": "<the app>",
  "service_name": "Google Sheets",
  "connection_label": "{\"Email\":\"ops@example.com\"}",
  "expired_at": "2026-11-20T09:00:00.000Z"
}
```

Headers:

- `x-viasocket-event: connection_expired`
- `x-viasocket-delivery`: one id per POST, for your log
- `x-viasocket-signature`: `sha256=` and the hex HMAC-SHA256 of the raw body with `VIASOCKET_EMBED_SECRET`. A
  project with no secret gets no signature header.

Your server finds the user by the `auth_id` it stored at Connect, and asks them to reconnect. Reconnecting with the
Connect button and that `authId` (connect.md) keeps every flow built on the
connection.

No alert is sent when nothing runs on a connection. None is sent either when its expiry is first found outside a live
run's steps, such as a test of a step or a trigger's own check before the steps run. The connection is still marked
expired, so later runs send no alert for it. Either way it shows `isExpired: true` in the user's connections
(manage.md).

## 3. A flow failed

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
are for your team, not your users. This alert has no signature header and no user id. Your server finds the user by
the `script_id` it saved when the flow was made (actions-and-events.md for an enabled
app or a subscription, https://viasocket.com/docs/automations.md for an automation). For a flow a user built in the
prebuilt UI, that is the `id` of its `published` event (https://viasocket.com/docs/embed.md).

Why a flow failed is in its run history. Read it from your server and show it in your own words
(https://viasocket.com/docs/automations.md, "Run history").

## 4. The endpoint

- It is a route on your server, reachable over https (a tunnel while developing).
- It answers 2xx at once and does its work after. For an expired connection viaSocket waits 10 seconds, and a
  slower answer counts as not delivered.
- It tells the alerts apart by the body: `event` for an expired connection, `eventId` for a failed flow.
- It answers 401 to an expired-connection alert whose `x-viasocket-signature` is missing or wrong. It answers 2xx
  without acting to `"event": "test"` and to anything it does not recognise.

## 5. Test it

viaSocket sends no test of its own, so post the samples yourself:

- **Expired connection:** section 2's body, signed. Send it once as `"event": "test"` (2xx, nothing done), once as
  `connection_expired` for a test user (2xx, the user is told), and once with a wrong signature (401).
- **Failed flow:** section 3's body. For a real one, give a test user a flow whose code step throws, run it once, and
  wait up to 15 minutes.

## Finished when

- Both addresses are saved (read the project again and see them), or the report says which was left off and why.
- Each alert was exercised as section 5 says, or is **UNTESTED** in the report.

END OF PAGE
