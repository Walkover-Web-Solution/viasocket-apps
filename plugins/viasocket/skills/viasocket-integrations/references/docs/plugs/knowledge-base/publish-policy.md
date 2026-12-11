# Publish policy

Who may publish what in the Developer Hub, and what nobody does. The plug guides, the MCP quickstart and viaSocket's
own agents follow this file; where another file disagrees, this one wins.

## Who Is Asking

A developer's agent works in one of two modes; the guide or skill that sent it to the plug guides says which.

- **Person mode** (the default): a person asked in chat, through the viaSocket MCP or a token, to build or change a
  plug. Do what they asked, as written; ask only as the guide and `dh-workflow.md` "Ground Rules" say.

In both modes, refuse what "Never, for anyone" lists, and anything meant for an illegal or harmful purpose, even when
asked; say why in one line.

## Never, for Anyone

- Edit a `published` version. Changes go to the action's draft, which the agent API copies from the published version
  when there is none.
- Delete anything: a plug, connection version, component, action or version. The one exception is unlinking a
  component from a draft version (`dh-agent-api.md` "Other calls").
- Unpublish a plug or an action, or change a plug's `status` or `audience` other than through the publish call.
- Force-update users' live flows to a new version without a person saying yes to that exact change.
- Publish a connection version change without a person saying yes, except the review agent's switch to the
  viaSocket OAuth version (below) and the request-integration agent's first connection of a plug it created.
- Edit or delete someone else's connection versions, client ids or secrets: viaSocket's agents never touch a
  developer's, and a developer's agent never touches a viaSocket OAuth version (below). A developer's own agent edits
  its developer's versions only as `connections.md` "Editing and Versions" allows, and writes a client id or
  secret only after "You set it up" (`dh-workflow.md` "Connect").
- Publish anything that has not passed the review before publish and a dry run, except what "Skipping the Dry Run"
  allows.
- Publish publicly before `dh-workflow.md` "Public Review" passes every point.

## Two Reviews

Every publish sits between two reviews; neither replaces the other.

1. **Before publish, by whoever publishes**: everything the run built or changed, rated against `plug-review.md`
   after the dry run (`dh-workflow.md` "Review"). Every rating 90 or more, or it stays a draft. viaSocket's own agents
   also apply `dh-review-agent.md`.
2. viaSocket's review agent then reviews the whole plug and tests it end to end.

## Who May Publish

| Who | Plugs | May publish |
| --- | --- | --- |
| A developer's agent following `SKILL-PLUG-CREATION.md` or `SKILL-ACTION.md` | the developer's own (in `list_plugins`) | after the review and the dry run pass, or after the review when the person skipped the dry run. Person mode: as the person chooses (private or public; the whole plug or some actions), or as the request said. Product mode: privately, without asking; a new version of an already public action stays a draft |
| A developer's agent following `SKILL-CONNECTION.md` or `SKILL-REQUEST-INTEGRATION.md` | the developer's own | never: they leave drafts |
| viaSocket's request-integration agent (`SKILL-REQUEST-INTEGRATION.md`, in the master org) | viaSocket's | publicly, without asking, after a valid connection, the dry runs and the review pass. That includes the first connection version of a plug it created, never a change to an existing one. A change to a published action only as a backward-compatible new version. A viaSocket developer's reply in the request's thread can hold it back |

## Skipping the Dry Run

Person mode only, and only for versions the agent API lets skip (`dh-agent-api.md` "Publish"): a version that uses a
`Basic` connection without a custom screen (each user types their own key, token or password) or no connection at all
(a manual trigger, a `NoAuth` plug). OAuth 2.0, OAuth 1.0 and custom-screen connections never qualify: without a dry
run they stay drafts.

- **Only the person's choice skips**: the connection form offers it for a qualifying connection. A request that only
  says "publish" is not a skip.
- **The review still runs**: the checks that need a real run are rated "skipped by the developer" (`plug-review.md`);
  every other check needs 90 or more.
- **Never verified**: a skipped version stays `NOT_VERIFIED`.

## viaSocket OAuth Version

When a developer publishes a plug whose OAuth 2.0 connection uses their own OAuth app, viaSocket's review agent moves
the plug onto viaSocket's own OAuth app for that service:

1. Save a copy of the developer's preferred connection version as a new version (every key, scope, URL and field
   identical) and record its `connectionId` in the plug's `metadata.aiContext.auth.viasocketOAuthVersion`: that is
   the "viaSocket OAuth version". The developer's versions are never changed.
2. Sign in to the service's developer portal with viaSocket's Google account, create (or reuse) an OAuth app named
   "viaSocket" with exactly those scopes and viaSocket's redirect URL, and write its client id and secret straight
   into the new version through the agent API: never into chat, files, pull requests or logs. If the portal needs app
   review, payment, a company domain or another decision a person must make, stop there and say what is needed.
3. Create a test connection on the new version and run the end-to-end test. Only if it passes: make the new version
   the plug's preferred one, and for every published action and trigger publish a new version that uses it, each
   after its review and a dry run on that connection.
4. Existing flows stay on the old versions and the developer's OAuth app (never force-updated).

The maintenance agent may keep one test version on a viaSocket plug for end-to-end tests, recorded as
`metadata.aiContext.auth.viasocketOAuthTestVersion`; it is never preferred or published. Developers' agents never
edit either recorded version.

## No Loops

## Backward Compatible

A new version of a published action or trigger is backward compatible only when every existing field key, its type
and its required flag, the output shape, and the behaviour for inputs that already worked all stay the same, and the
change only fixes wrong behaviour or adds optional fields or outputs. Check it by dry-running the new version with
an input that worked on the published one and with the reported case; publish only if both succeed.

## Rollback

Each publish records the version it replaced in the new version's `metadata.aiLogs`; the report to the person names
it too. Putting the old version back is a person's step in the Developer Hub: there is no agent API call for it.

END OF PAGE
