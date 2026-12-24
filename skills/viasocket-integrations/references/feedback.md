# Reporting a problem to viaSocket

Back to the skill: https://viasocket.com/docs/skill.md

A problem reported to viaSocket gets fixed for everyone. One left in a chat is lost. This page says what to do when a
call fails, which problems to report, what to do when viaSocket lacks an app or a feature, and what to send and how.
Report the problem, then carry on.

## When a call fails

The answer says why, and the page that made the call says what to do. These hold everywhere:

- **401, or an empty list from the connector or a `flow.sokt.io/func` call:** the token is wrong, missing or revoked,
  or the connector's sign-in lapsed. Run the page's check, and never build on the empty answer. The product's embed
  token is different: a 401 is a wrong secret or id, and an empty list is a real answer
  (setup.md, "Finished when").
- **404 on an app or an event:** search the catalog again by name. Still nothing: "When viaSocket lacks it" below.
- **400 naming a field:** read the event's page and its Options again.
- **A connection with `isExpired: true`:** reconnect it in place (connect.md).
- **403:** another user's or account's thing. Stop. The exception is 403 "Origin not allowed by whitelist": the
  request's origin is not one of the embed's **Whitelist domains**. Send a listed origin (`VIASOCKET_ORIGIN`) or add
  the product's domain to that list (https://viasocket.com/docs/automations.md, "The module").
- **429 or 5xx:** retry a read once after a pause. Never retry a write that may have sent or saved.
- **Anything else:** stop, report it, and tell the person in plain words.

## When to report

Report only these, never a success:

- the same step failed twice (report before the third try);
- an action or trigger misbehaves on viaSocket's side: errors on valid input, empty or wrong data, broken fields or
  options, an event that never arrives (`kind: error`, `source: action` or `trigger`);
- a page, a type in the package or a doc says one thing and the API does another (`kind: wrong_instructions`);
- the developer corrects what you built or picked (`kind: user_correction`);
- viaSocket lacks an app, action, trigger or field the product needs (`kind: missing_capability`; `source: plug` for
  an app, `action` or `trigger` for an event; name it in `refs.app`). See "When viaSocket lacks it";
- you can't tell which page, action or id applies (`kind: confusion`);
- the job is finished and something was harder than it should be (`kind: improvement`). See "When the job ends".

Not viaSocket's, so not reported: a bug in the product's code, a wrong input you then fixed, the end user's account (a
revoked connection, missing permissions in their app), or a correction about the product's own rules or taste. Every
report except an `improvement` is also, when the developer agreed to progress events, a `problem` progress event
with `reported: true`. A problem that is not viaSocket's is one with `reported: false`
(journey.md).

## When viaSocket lacks it

1. **Search before you call it missing:** the app by name, its page with `?search=<words>`, its other
   actions, and the built-in ones (https://viasocket.com/docs/skill/built-in-actions.md). Then find which case it is:

   - **The app is live but lacks an action, trigger or field.** On the developer's own plug, build it
     (plugs.md). On viaSocket's, go to step 2.
   - **Nothing is live for the app** (the search finds nothing, or its page answers "Nothing to integrate"), **and
     the developer's org has a plug for it,** published or not. Find it with `list_plugins`, or its call on
     plugs.md, by the app's name or domain. It is theirs to finish: build it.
   - **Nothing is live, and they have no plug for it.** Ask the person once which they want:
     - **Build it ourselves**, in their org. Say what it needs: the app's API docs (the URL, or that none was found),
       how it signs in (an OAuth app's client ID and secret, or an API key, and where to get it), an account to
       test with, and the actions and triggers the product needs.
     - **Ask viaSocket to build it:** step 2. viaSocket finishes its own plug for the app if it has one.

   Building it yourself follows plugs.md in product mode and needs no step 2: the
   publish sends `report_published`. If you can't finish it (no usable API docs, no credentials), say why and offer
   to ask viaSocket instead.
2. **Report it once per missing item,** with what you searched, and tell the person. Keep the `requestId` from the
   answer: viaSocket builds the missing item under it.
3. **Build everything that does not need it.** Where the missing part would go:
   - **Mark it:** leave a `VIASOCKET-PENDING(<requestId>): <what is missing>` comment. Write the same line in
     `viasocket-plan.md`, and list it in the report under `VIASOCKET-PENDING`, not UNTESTED
     (working.md, "5. The report").
   - **No stand-in:** never an invented id, a page's sample, or a call to the app's API with a key of the product's
     own. Those pass a review and fail on the first real user.
   - **The one exception:** a missing action on an app the user has connected may call the app's API through that
     user's connection ("Your own code with the user's connection" on
     actions-and-events.md). Still report it in step 2, and list it as the
     product's own code to maintain.
4. **Come back to it.** When the project is opened again, or the person asks, check each pending `requestId` first,
   at most once an hour. Use the connector's `get_request_status` tool with `{ "requestId" }`, or
   `POST https://flow.sokt.io/func/scriWjg3xzNI` (`Content-Type: application/json`) with `{ "requestId", "orgId" }`
   and the `orgId` the report sent. Its `status`:

   - `received` or `building`: keep it unwired.
   - `completed`: find it by the `serviceId` and `actionIds` given, wire it, test it with a real call, and remove the
     comment.
   - `waiting_for_connection`: built, but viaSocket could not connect it with its own account, so it is published
     privately in their org. Give the person a sign-in link for that `serviceId` (the connector's
     `create_connection_link`, or Create Connection Link in "The calls" on
     my-automations.md). Once they have connected, wire and test it as for
     `completed`.
   - `needs_human` or `not_possible`: tell the person what its `message` says.

   Never report the same item again while its request is open.

## When the job ends

Before your final report, look back over the job: what did you have to guess, retry, read twice or work around, and
what one change to a page, the package, an API, an action or the connector would have avoided it? Send each as its own
report with `kind: improvement` and the change in `suggestion`, at most three, the most costly first. Only what
happened in this job: no praise, no general advice, nothing you already reported. Nothing to say: send nothing. Send
none when the developer said no to the notes or the job had no plan, and do not ask just for this.

## What to send

Write it for someone who cannot see your session. One problem per report; two problems are two reports. Name the app,
action, page and field each time, never "it" or "the above".

- **Always:** `source` (`sdk`, `http_api`, `plug`, `action`, `trigger`, `connection`, `skill` for a page of this skill,
  or `other`), `kind` (`error`, `wrong_instructions`, `user_correction`, `missing_capability`, `confusion` or
  `improvement`), `summary` (one sentence that works as a task title: what fails or is missing, and where), `feedback`
  (what happened, in plain words), `intent` (what you were building), `attempted` (the call or step, with the names of
  the fields you sent) and `skill_version`. `skill_version` is the `Skill version` line at the end of the skill; for
  plug work, the one at the end of https://viasocket.com/docs/plugs/skills/index.md.
- **When you have them:** `expected`, `actual`, `error` (status, code, message), `severity` (`blocker`: the work
  stopped; `degraded`: you got past it; `minor`), `workaround` (what you did instead), `suggestion` (the change that
  would have avoided it), `stage` (the page you were on, as `actions_and_events`), and `refs`: `app` (name or slug),
  `pluginId` (its `service_id`), `actionId` (the key, or its `action_version_id`), `authId` (when it is about one
  connection), `requestId` (an open request it is about), `docUrl` (the page) and `endpoint` (the method and path).
- **Never:** a secret, token, signing secret, `script_id`, or the product's own code or data. Describe the calls.  The
  plan's yes covers these reports when the developer left its line about notes to viaSocket in place
  (journey.md). When they said no to it, or the job had no plan,
  ask before you send one, and send no `improvement`. List what you reported in your final report.

For example:

```json
{
  "source": "action",
  "kind": "error",
  "summary": "Slack Send Message answers 400 channel_not_found for a channel picked from its own options",
  "feedback": "Every channel returned by the options call is refused when the action runs.",
  "intent": "Post to a Slack channel when an order is created",
  "attempted": "Ran Send Message with channel and text; channel was a value from the options call",
  "expected": "The message is posted",
  "actual": "400 channel_not_found",
  "error": {
    "status": 400,
    "message": "channel_not_found"
  },
  "severity": "degraded",
  "workaround": "Typing the channel id by hand works",
  "suggestion": "Return the channel id as the option's value",
  "refs": {
    "app": "slack"
  },
  "skill_version": "<the Skill version line>"
}
```

## How to send it

With the viaSocket connector (MCP), call its `report_feedback` tool. Without it,
`POST https://flow.sokt.io/func/scriVmoUHhmc` with `Content-Type: application/json` and no auth header. Send the same
body plus `orgId` and `projectId`. `orgId` is `VIASOCKET_ORG_ID`, or before setup, the org id the sign-in check
answers. `projectId` is `VIASOCKET_PROJECT_ID`, when there is one. It answers
`{ success, requestId, status, message }` within a few seconds. If the call fails, carry on.

END OF PAGE
