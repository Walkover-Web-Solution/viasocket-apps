# Add or change an action or trigger — viaSocket Developer Hub

Create, fix or improve actions and triggers on an existing plug in viaSocket's Developer Hub, then connect, dry-run,
review and publish them. Changes go to a draft, never to a published version. Use it when someone wants an action or
trigger added to a plug, or an existing one changed, refactored or fixed. For several, run the steps once per item.

## Read First

Read these whole, from `../knowledge-base/` (shipped beside this guide):

- `dh-workflow.md`: the steps, and where the org, the API host and the token come from ("Tools")
- `dh-agent-api.md`: the calls
- `code-runtime.md`: the code rules; its "Checklist" before the first save
- `input-fields.md`, and `actions.md` or `triggers.md`: what to build. Read each up to where its intro says, then only
  the sections it names for your item.
- `publish-policy.md`: before publishing

Any other file: through `knowledge-base/index.md`.

## When to Ask

- **Mode:** person mode, unless the guide that sent you says product mode (`publish-policy.md` "Who Is Asking").
- **At the start:** an unclear goal, missing API docs, and, for an existing action on another connection version than
  the plug's preferred one, which version to use (`dh-workflow.md` "Save and Edit").
- **Later:** only the connection form, a write-action dry run and the publish form (`dh-workflow.md`). Nothing else.

## Steps

1. **Find the plug and the item** the request names (`dh-workflow.md` "Find What Exists"), skipping deleted actions
   and versions:

   | The request | Do |
   | --- | --- |
   | changes an existing action or trigger | That one: by its id, else the one whose name or key matches. No match: ask which one. |
   | adds one, and an action already does this job | Update that one: never a second action for the same job. |
   | adds one, and nothing does it | Create it, with a new key. |

2. **Research the API** (`dh-workflow.md` "Research the API") for every endpoint it uses.
3. **Plan**, then check the plan against `plug-review.md`:
   - pattern: `actions.md` "Choosing the Pattern", then that pattern's section; a trigger: `triggers.md` "<trigger
     type> Trigger"
   - fields: `input-fields.md` "Field Design", then each field type's section
   - code: `actions.md` "Action Perform"; a trigger: `triggers.md` "<trigger type> Trigger" and "Sample"

   Tell the person the plan in a few lines and carry on without waiting.
4. **Save** (`dh-workflow.md` "Save and Edit"): new components first, then one action save, or a PATCH when only a few
   fields, a block, the sample or the name change. Updating an existing action: start from its newest version and keep
   every field and block the change does not touch. The connection: on a create, the version the request names, else
   the plug's preferred one; on an update, the version chosen at the start (none for a manual trigger). Code that calls
   a host the connection does not list: the host needs a new connection version (`SKILL-CONNECTION.md`); then save the
   action in full with that `connectionId`.
5. **Connect, dry run, review** (`dh-workflow.md` "Connect", "Dry Run", "Review").
6. **Publish** (`dh-workflow.md` "Publish").
7. **Report** (`dh-workflow.md` "Report"): what changed, which version, and the link.

Agent API calls send `x-dh-agent-skill: viasocket-developer-hub-action`.

END OF PAGE
