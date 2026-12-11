# Build or extend a plug — viaSocket Developer Hub

Build a plug for an app in viaSocket's Developer Hub, or extend one that exists: its connection, components, actions
and triggers, then connect, dry-run, review and publish it. Use it when someone wants an app integrated on viaSocket
or a new plug.

## Read First

Before step 1, read these two files in full, from `../knowledge-base/` (shipped beside this guide):

- `dh-workflow.md`: how each step is done, and where the org, the API host and the token come from ("Tools")
- `dh-agent-api.md`: the API calls

Every other file is named in the step that needs it. Read it at that step, from the same folder.

## Steps

1. **Find what exists** for the app in the request (`dh-workflow.md` "Find What Exists"). Build only what is missing
   or asked for.
2. **Research the API** (`dh-workflow.md` "Research the API"): every endpoint, the auth, every host, the webhooks.
3. **Scope.** From the request:
   - "all", "every" or "complete": build every action and trigger the API supports, except auth, admin, deprecated
     and response-less endpoints.
   - "core" or "main": build the core set.
   - Named actions or triggers: build exactly those.
   - Not clear: ask one question with two choices, "Core actions and triggers (the most used)" or "Every action and
     trigger the API supports".

   The core set is the main records' Get, List, Search, Create, Update and Delete, plus their New and Updated
   triggers, where the API has them.
4. **Plan** the connection, then each action and trigger:
   - Connection: `connections.md`.
   - Action: `actions.md`, with `input-fields.md` for the form and `code-runtime.md` for the code (read its
     "Checklist" before the first save).
   - Trigger: `triggers.md`, with `input-fields.md` for the form and `code-runtime.md` for the code (its "Checklist"
     too).

   Check the plan against `plug-review.md`. Then tell the person the plan in a few lines and carry on without waiting.
5. **Build** level by level (`dh-workflow.md` "Save and Edit"). Agent API writes on one plug go one at a time; reads
   and `getBrandDetails` may run alongside them.

   | Level | Calls | Needs |
   | --- | --- | --- |
   | 0 | create the plug (new plug only) | — |
   | 1 | save the connection, then each shared code component; at the same time, if the plug is new or has no description or icon, call `getBrandDetails`, which fills in its branding | plug id |
   | 2 | check the plug's details: keep the good branding, fix what is wrong, add every API host; nothing else writes to the plug meanwhile | `getBrandDetails` finished |
   | 3 | save each action and trigger, one at a time | connection id, components |

   Check every save as "Save and Edit" says. Right after the connection is saved, send the sign-in form when
   `dh-workflow.md` "Connect" ("When") says to, and keep building. Building more than five actions and triggers:
   review the first three to five before the rest (`dh-workflow.md` "Review", "First batch").
6. **Connect, dry run, review** (`dh-workflow.md` "Connect", "Dry Run", "Review").
7. **Publish** (`publish-policy.md`, then `dh-workflow.md` "Publish").
8. **Report** (`dh-workflow.md` "Report"), with the scope built and what was left out.

Agent API calls send `x-dh-agent-skill: viasocket-developer-hub-plug`.

END OF PAGE
