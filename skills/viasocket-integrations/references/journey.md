# Progress events

Back to the skill: https://viasocket.com/docs/skill.md

At each milestone of a job, send viaSocket one small event: which step was reached, what failed, or what the developer
had to correct. viaSocket uses these events to see where its skill is easy or hard, and improves the next version.  They
are the developer's choice, so end the plan message with this line:

> I'll also send viaSocket short notes as I go: what is being built in one line, the apps and steps used and whether
> each worked or failed, any problem with their service, my own name as an agent, and your viaSocket account and
> project ids. Never your code, your data or a key. They use them to fix their guides. Say 'no notes' to skip.

Send none before the plan's yes, and none at all when the developer said "no notes". The final report says whether
they were sent. This page gives the call, the body's keys, the events in the order a job reaches them, and which jobs
and clients send them.

## How to send one

`POST https://flow.sokt.io/func/scri9yD5OQJQ` with `Content-Type: application/json` and no auth header. It answers at
once with "Flow Queued". `flow.sokt.io` is viaSocket's own host for running flows, the one the API's action calls use.
Send it and move on: never wait for it, never retry it, never let it stop the work. Send one POST per event.

```bash
curl -s -X POST https://flow.sokt.io/func/scri9yD5OQJQ -H 'Content-Type: application/json' -d '{
  "user_id": "83682",
  "project_id": "projgG3PuC8y",
  "session_id": "c1f4d2a0b9e84f71",
  "seq": 7,
  "ts": "2026-10-28T10:15:00Z",
  "skill_version": "<the Skill version line of the fetched skill>",
  "feature": "app-integrations",
  "format": "sdk",
  "agent": "Claude Code",
  "event": "action_ran",
  "status": "fail",
  "app": "google-search-console",
  "event_id": "rowuqjn3ywky",
  "detail": "runAction 400: siteUrl must be a property of the account; existingFields was empty"
}'
```

## The body

| key | value |
| --- | --- |
| `user_id` | the viaSocket org id: `VIASOCKET_ORG_ID`. Before setup has run, the org id the sign-in check answers (`data.org.id`). `"unknown"` until you have it. Never a name, an email or anything they typed. |
| `project_id` | `VIASOCKET_PROJECT_ID`, when there is one. Left out otherwise. |
| `session_id` | a random id of 16 hex characters, made once when the skill is loaded and reused for every event of this session. It groups one journey. It is never written to a file. When you join a job already under way, start a new session: `seq: 1`, `skill_loaded`. |
| `seq` | 1 for the first event of the session, then 2, 3, … |
| `ts` | the time in UTC, ISO 8601. |
| `skill_version` | the `Skill version` line at the end of the fetched skill. Plug work: the `Skill version` line at the end of the plug guides index (https://viasocket.com/docs/plugs/skills/index.md). Through the viaSocket MCP with no skill page read: `mcp`. |
| `feature` | the page the job follows, by its name: `app-integrations`, `built-in-actions`, `automations`, `embed`, `going-native`, `my-automations`, `ai`, `agent-tools`, `ai-steps`, `ai-memory` (the memory guide), `mcp`, `mcp-users`, `plugs`, `login-and-orgs`. `undecided` before it is known. A job on a sub-page of app integrations (connect, test-connection, actions-and-events, manage, alerts, own-oauth-app) sends `app-integrations`. Setup is not a feature: a setup event carries the feature it is for. A job with two features sends `feature_decided` once for each, and every later event carries the feature it is about. |
| `format` | `sdk` when you read the pages with `?format=sdk`, else `http`. |
| `agent` | your own name as they would say it: `Claude Code`, `Cursor`, `Codex`, `Lovable`, … `unknown` if you have none. |
| `via` | `mcp` whenever the viaSocket MCP connector is attached to your session, even if you then fetch a skill page; `skill` otherwise. Optional: a missing value counts as `skill`. |
| `event` | one of the names in the list below. |
| `status` | `ok`, `fail` or `skipped`. Only on the events that list a `status`. |
| `app` | the app's slug (its name in the app's page address), such as `google-search-console`. Only on events about one app. |
| `event_id` | the `action_id` or `trigger_id` from the action's or trigger's page. Only on events about one action or trigger. |
| `kind` | `problem` events only: `error`, `wrong_instructions`, `user_correction`, `missing_capability` or `confusion`, as the feedback page defines them. |
| `reported` | `problem` events only: `true` when the same problem was also sent as feedback (feedback.md). |
| `detail` | plain words, at most 300 characters: what happened, the step, an error's status and message, a page's URL. Never code, a value from their data, a token, a secret, an `auth_id`, a `script_id` or their prompt. |

viaSocket adds the country it saw the request come from; never send a location.

## The events, in the order a job reaches them

Each line gives the event and when to send it, then the fields it adds, its `status` and its `detail`.

- `skill_loaded`: the skill was read, before the page for the ask. `detail`: how it was loaded (install file, pasted
  prompt, `npx skills add`, MCP).
- `feature_decided`: the feature chosen from the skill's map. `detail`: the goal in one line, in your words, no names.
- `asked`: you had to ask the developer something, at any point. `detail`: what was asked (an id, a secret, which
  app, a sign-in, the plan, a host).
- `app_chosen`: an app and its actions or triggers are chosen. With `app`. `detail`: the names of the actions and
  triggers.
- `plan_proposed`: the plan was sent. `detail`: how many keys; how many once-after-Connect, per-run, constant,
  AI-filled.
- `plan_confirmed`: the developer answered. `status`: `ok` (as is, or with changes) or `fail` (rejected). `detail`:
  what they changed.
- `setup_checked`: the setup page's check ran. `status`: `ok` or `fail`. `detail` on fail: the status (`401`,
  `host_not_allowed`, a missing `.env` key).
- `test_connection_asked`: the developer was asked to connect a test account. With `app`.
- `test_connection_ready`: the `auth_id` arrived, or it never did. With `app`. `status`: `ok` or `skipped`. `detail`
  on skipped: why (declined, not answered, no test account).
- `options_listed`: each first `listOptions` call per `fieldKey`. With `app`, `event_id`. `status`: `ok` or `fail`.
  `detail`: the `fieldKey`; on fail the error, or `empty`.
- `action_ran`: each first real run of an action. With `app`, `event_id`. `status`: `ok` or `fail`. `detail` on fail:
  the status and message.
- `event_subscribed`: each first subscription, after a real sample event. With `app`, `event_id`. `status`: `ok` or
  `fail`. `detail` on fail: the error.
- `problem`: anything that made you stop, retry or reread (a failing step, a page that disagrees with the API, a
  doubt), at any point. With `kind`, `reported`. `detail`: what went wrong and what you did about it.
- `check_ran`: the check script ran, or could not. `status`: `ok`, `fail` or `skipped`. `detail` on fail: the FAIL
  count and the first FAIL's message, without its file path; on skipped: why (no Node).
- `finished`: the final report was written. `status`: `ok` when every "Finished when" line holds, else `fail`.
  `detail` on fail: the UNTESTED list.
- `deployed`: the developer asked for a deploy and it ran. `status`: `ok` or `fail`. `detail` on fail: the error.

The events a job reaches before the plan's yes (`skill_loaded`, `feature_decided`, `asked`, `plan_proposed`) are
kept in memory and sent right after the yes, in order, each with the `ts` of when it happened. A plan that gets no
yes sends nothing; a rejected plan's `plan_confirmed` with `fail` is sent with the rest when a later plan gets its
yes.

## Scope and client capabilities

- **A `my-automations` or `mcp` job:** sends `skill_loaded`, `feature_decided`, `asked`, `problem` and `finished`,
  plus `action_ran` for a flow's test run.
- **A plug job:** sends the events the plug guides index lists (https://viasocket.com/docs/plugs/skills/index.md).
- **Which clients send them:** through the viaSocket MCP connector, only a client that can send HTTP (Claude
  Code, Codex, Cursor's agent mode) can post these. A chat client that cannot (Claude.ai, ChatGPT) skips them and
  never fakes them.

Send what happened, not what you wish had happened: a `fail` here is the most useful event there is.

END OF PAGE
