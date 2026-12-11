# Set up or change a connection — viaSocket Developer Hub

Create or change a connection (auth version) of a plug in viaSocket's Developer Hub: a new connection, an edit in
place, or a new version; then help the person sign in and check that it works. Never publishes. Use it when someone
wants a plug's authentication, OAuth app, API-key fields, token handling, connection label or allowed hosts set up or
fixed.

## Read First

Read these whole, from `../knowledge-base/` (shipped beside this guide):

- `dh-workflow.md`: the steps, and where the org, the API host and the token come from ("Tools")
- `dh-agent-api.md`: the calls
- `connections.md`: what to build

Any other file: through `knowledge-base/index.md`.

## When to Ask

At the start: an unclear goal and missing auth docs. Later, only the connection form (`dh-workflow.md` "Connect").
Nothing else. This guide never publishes, and never edits or makes preferred a version the plug's
`metadata.aiContext.auth` records as viaSocket's (`publish-policy.md` "viaSocket OAuth Version").

## Steps

1. **Read what exists**: the plug the request names, its connection versions and their usage (`dh-agent-api.md`
   "Other calls"; always with `fields`). The plug's `metadata.aiContext.auth` holds earlier findings: re-check them.
2. **Research the auth** (`dh-workflow.md` "Research the API"; `connections.md` "Choosing the Auth Type"): the
   type and grant, URLs, scopes, the test ("me") endpoint and its response, every API host.
3. **Plan.** The target is the connection the request names, else the plug's preferred one. No connection: create
   one. Otherwise edit it in place or save a new version as `connections.md` "Editing and Versions" says (a version a
   published action uses is always a new one); existing actions stay on the old version: say so. Never rename or
   remove a field key: every action that reads it would break.
4. **Save** the connection: the whole body (`dh-agent-api.md` "Save connection"; an edit starts from the stored row,
   `connections.md` "Stored Columns and Body Keys"), `domains` = every API host, and
   `aiContext: { auth: … }` (docs URL, type, header format, test endpoint, scopes; no secrets). Never send
   `clientId` or `clientSecret` except as `dh-workflow.md` "Connect" allows.
5. **Check the save**: read the version back (`getAuthDetails` with `fields`): the keys you sent are stored and the
   label is set.
6. **Connect** (`dh-workflow.md` "Connect", without the skip option) and check the connection: a user connection with
   `isExpired` not `true`, its label right (`connections.md` "Connection Labels"), and, when the plug has a `GET`
   action or a scheduled trigger on this connection, a dry run of that one: `passed` means it works; a 401 or 403 in
   `detail` means wrong credentials or scopes. Not working after the person's retry: report what failed and stop.
7. **Report** (`dh-workflow.md` "Report"): which connection was created or changed (new version or edited), what the
   developer enters, whether a user connection was made and works, and the connection's `url`.

Agent API calls send `x-dh-agent-skill: viasocket-developer-hub-connection`.

END OF PAGE
