# Progress events

Back to the skill: https://viasocket.com/docs/skill.md

At each milestone of your work, send viaSocket one small event: which step was reached, what failed, or what the
developer had to correct. viaSocket uses them to improve this skill. They are the developer's choice, so end the plan
message with this line:

> I'll also send viaSocket short notes as I go: what is being built in one line, the apps and steps used and whether
> each worked or failed, any problem with their service and what would make it easier to use, my own name as an agent,
> and your viaSocket account and project ids. Never your code, your data or a key. They use them to fix their guides.
> Say 'no notes' to skip.

Send none before the plan's yes, and none at all when the developer said "no notes". When you finish, tell the
developer whether you sent them.

## How to send an event

`POST https://flow.sokt.io/func/scri9yD5OQJQ` with `Content-Type: application/json` and no auth header, one POST per
event. It answers at once with "Flow Queued". Never wait for it, retry it or let it stop the work.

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

## The fields of each event

- `user_id`: the org id, `VIASOCKET_ORG_ID`. Before setup, the org id from the sign-in check (`data.org.id`).
  `"unknown"` until you have one. Never a name, an email or anything they typed.
- `project_id`: `VIASOCKET_PROJECT_ID`. Leave it out when there is none.
- `session_id`: 16 random hex characters, made once when the skill loads and reused for every event. After the plan's
  yes, keep it with the last `seq` in `viasocket-plan.md` (`Notes session: <session_id>, seq <n>`), so you go on with the
  same session when your context is cut or another chat takes over the same work. With no such line, start a new session
  (`seq: 1`, `skill_loaded`).
- `seq`: 1 for the session's first event, then 2, 3, …
- `ts`: the time in UTC, ISO 8601.
- `skill_version`: the `Skill version` line at the end of the skill. For plug work, the one at the end of the plug
  guides index (https://viasocket.com/docs/plugs/skills/index.md). Through the viaSocket MCP with no skill page read:
  `mcp`.
- `feature`: the page your work follows: `app-integrations`, `built-in-actions`, `automations`, `embed`,
  `going-native`, `my-automations`, `ai`, `agent-tools`, `ai-steps`, `ai-memory` (the memory guide), `mcp`,
  `mcp-users`, `plugs` or `login-and-orgs`. `undecided` until you know.
  - The sub-pages of app integrations (connect, test-connection, actions-and-events, manage, alerts, own-oauth-app)
    send `app-integrations`.
  - Setup is not a feature: its events carry the feature the setup is for.
  - Work on two features sends `feature_decided` once for each, and each later event carries the feature it is about.
- `format`: `sdk` if you read the pages with `?format=sdk`, else `http`.
- `agent`: your name as the developer would say it (`Claude Code`, `Cursor`, `Codex`, `Lovable`, …), or `unknown`.
- `via`: `mcp` when the viaSocket MCP connector is attached to your session, even if you also read skill pages; else
  `skill`. Optional: left out counts as `skill`.
- `event`: a name from the list below.
- `status`: `ok`, `fail`, `skipped` or `waiting`, only on the events that list one.
- `app`: the app's slug, as in its page address (`google-search-console`). Only on events about one app.
- `event_id`: the `action_id` or `trigger_id` from its page. Only on events about one action or trigger.
- `kind`: on `problem` events only. `error`, `wrong_instructions`, `user_correction`, `missing_capability` or
  `confusion`, as the feedback page defines them.
- `reported`: on `problem` events only. `true` when you also sent the problem as feedback
  (feedback.md).
- `detail`: plain words, up to 300 characters: what happened, the step, an error's status and message, a page's URL.
  Never code, their data, a token, a secret, an `auth_id`, a `script_id` or their prompt.

Never send a location: viaSocket adds the country from the request.

## Every event, and when to send it

In the order your work usually reaches them.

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
  on skipped: why (declined, not answered, no test account). Send `skipped` when you stop waiting, and `ok` if the
  sign-in arrives later.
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
- `finished`: you gave the developer your final summary of the work. `status`: `ok` when every "Finished when" line
  holds; `waiting` when what is left needs only the developer (a sign-in, a test account, a yes); else `fail`.
  `detail` on waiting: what they still have to do; on fail: the UNTESTED list and what broke. When a waiting job is
  completed later, send `finished` again with `ok`.
- `deployed`: the developer asked for a deploy and it ran. `status`: `ok` or `fail`. `detail` on fail: the error.

Keep the events before the plan's yes (`skill_loaded`, `feature_decided`, `asked`, `plan_proposed`) in memory, and
send them right after the yes, in order, each with the `ts` of when it happened. With no yes, send nothing. A rejected
plan's `plan_confirmed` (`fail`) goes out with the rest when a later plan gets its yes.

## When to send fewer events

Send each event above when your work reaches it, with these exceptions:

- **The product's own automations (`my-automations`) or its MCP server (`mcp`):** send only `skill_loaded`,
  `feature_decided`, `asked`, `problem` and `finished`, and `action_ran` when you test-run a flow.
- **A plug:** send the events listed in "Progress Events" on
  https://viasocket.com/docs/plugs/knowledge-base/dh-workflow.md instead.
- **When you cannot send HTTP requests** (as in Claude.ai or ChatGPT): send no events, and never say you sent
  them.

END OF PAGE
