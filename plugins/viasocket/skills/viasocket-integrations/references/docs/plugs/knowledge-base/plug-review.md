# Plug Review

The review before publish: rate everything the run built or changed (connection, actions, triggers, fields, code,
components) against these checks, from the saved rows and the dry-run results. The rules behind each check are in
`code-runtime.md`, `input-fields.md`, `actions.md`, `triggers.md` and `connections.md`; verify against the app's
official API docs, never by guessing. Check the code against `code-runtime.md` "Checklist" first: most findings are
there.

A choice the person asked for in this run (which fields are required, what an action checks) passes the check it
touches, and the report names it; it never passes check 2, 4 or a secret.

## Test Cases

Rate each check from 0 to 100: the share of the items it covers that pass. A mistake that breaks the plug or exposes a
secret makes the check 0. Skip a check that does not apply. The tag is its severity for `dh-review-agent.md`: P0
breaks a run, P1 breaks automation, P2 hurts the form, P3 is copy.

1. **Error handling** (P0). Every block that calls an API is one `try` whose `catch` awaits `errorComponent(error)`, preceded at most by
   the not-found return of `code-runtime.md` "Code Rules": no nested `try`, nothing after it, no
   `{ success: false }` returns. Failures inside `try` throw an
   `Error` with a clear message. Components end with `catch (error) { throw error; }`.
2. **Runs in the sandbox** (P0). No `require`, `import`, `process`, `URL`, `btoa`, `setInterval` or `axios.create`;
   no reserved name redeclared (`code-runtime.md` "Code Rules").
3. **Safe reads** (P0). Every property read uses `?.`. Required inputs are checked before the first call and before
   any parse; nothing else is checked (an Update checks only its record id and the parents in its path). A required
   JSON field is checked, then parsed; an optional one parsed only when filled (`input-fields.md` "Arrays of
   Objects").
4. **Auth** (P0). No credential in code; `context.authData` only in a host or path; every host the code calls is in
   the connection's `domains`; OAuth actions list their own `scopes`; a real connection's label shows the account's own
   value.
5. **Matches the API docs** (P0). Method, URL, query and body match the current docs; nothing deprecated or invented;
   ids in URLs encoded.
6. **Every parameter, once** (P0). List the docs' parameters of every endpoint the code calls: each is exactly one
   field, except auth, engine-supplied values and a value the action's purpose fixes. None missing, none twice, none
   deprecated.
7. **Fields mirror the docs** (P0). Required in the docs means `required: true` and checked in code; optional in the
   docs means not required, ids included (`input-fields.md` "Field Design"). A
   parameter taking several values is a multiselect or a `list` field, never a single choice. Enums are dropdowns with
   the API's real values. Types match (number, boolean, date).
8. **Valid form** (P0). The saved form is complete (`facts.fields` and `inputjson.inputFields` match the design;
   `steps.root` lists the top-level fields); valid JSON, unique keys, supported types, `"input groups"` spelled
   exactly. The code reads only fields and system values; every field is used by code, a dropdown or a condition.
   A field that applies only to some choices has a `visibilityCondition` with real keys and single-quoted text.
   Generators read other fields as dotted `context?.inputData?.<key>` paths. Triggers have no `aifield`.
9. **Stable keys** (P0). No key in use was renamed or removed; the same field has the same key across the plug.
10. **Safe payload** (P1). Only filled fields are sent, through the one standard filter; an optional number where `0`
    is not a meaningful value is sent as `x || undefined`; an update leaves unfilled fields unchanged. The
    code is plain: nothing beyond what the request needs (`code-runtime.md` "Code Rules").
11. **Dropdowns** (P1). An id is a dynamic dropdown, or a dynamic multiselect when several are allowed, whenever the API
    lists those records, with its parents in place; text ids only for the record an Update or Delete changes, or when
    nothing lists them. Options carry `sample`. Paging and search are on only when the API supports them. A field
    returns a non-empty list in the dry run, and a clear message when the account has none.
12. **Action design** (P1). One action per job and no two actions for the same job or name. Get, List and Search are
    separate actions. `category` and `subCategory` follow `actions.md` "Choosing the Pattern" (no action that writes is
    `GET`). An upsert only where the API has one. A Delete takes one required text identifier, and its 404 goes to
    `errorComponent` like every other error. A manual trigger has its two-part setup guide.
13. **Components** (P1). Components only for dynamic fields; every component the version calls is linked, and
    `errorComponent` is linked; no component calls another; a linked component was never edited (a new name instead).
14. **Trigger blocks** (P0). The type follows the priority (instant, then manual, then scheduled); one event per
    trigger; the blocks of its type, with code; no `modifytriggerdata` on a scheduled trigger; transfer only on
    new-record triggers.
15. **Polling** (P1). The window comes from `scheduledTime` (default 15 minutes); `perform` returns an array, newest
    first; `context.paginationData` moves only on results with a next page and is never set back; no paging or interval
    fields; `canPaginate` set when it pages.
16. **Output and sample** (P1). The code returns `response?.data` in the API's shape; a List or Search returns
    `{ data, message }` (`actions.md` "List"); nothing the docs let the user choose is hardcoded (limits, page size,
    sort; the fixed page sizes of `code-runtime.md` "Universal Rules" rule 7 excepted). A trigger's `performlist`
    returns one object with `viasocket_help`: a scheduled one fetches the newest real record, an instant or manual one
    returns the webhook body as a fixed object (`triggers.md` "Sample"); the saved `sample` has the shape a live run
    returns. A 2xx response that carries an error throws the app's message. A file answer has the shape of
    `code-runtime.md` "Code Rules", Files.
17. **Safe to repeat** (P1). Running it again does not duplicate or wipe data; no loops (`code-runtime.md`
    "Code Rules").
18. **Dry run** (P0). Every dynamic field, `GET` action, trigger sample and poll this run built passed on the version
    as saved. Write actions were reviewed by reading the code and are marked "not executed".
19. **Field layout** (P2). Parents, then required, then optional fields; large forms only (past the 10–15 threshold)
    put less-used fields behind "Additional Fields"; objects are input groups; users never compute timestamps;
    standalone help fields only for a warning, a prerequisite, a manual trigger's setup or a scheduled trigger's
    timing.
20. **Field text** (P3). Labels in Title Case and generic; help says what to enter, the format, an example and what
    happens when empty; placeholders are bare example values; static options use the API's real values;
    every dropdown, multiselect and boolean has `customInputLabel`, `customHelp` and `customPlaceholder`
    (`input-fields.md` "Custom Mapping"); every action that help names exists in the plug under exactly that name
    (`actions.md` "Always").
21. **Connection** (P0, when the run built or changed one). The auth type is the first the docs support; the body has
    the keys of its kind (`redirectUrl` for Authorization Code, Implicit and OAuth 1.0; `queryParams` an object with
    `response_type` and the minimal `scope`; `scopeSeparator` with scopes); code values are plain JavaScript and
    `requestParams` values synchronous; the token codes return `expires_in` (the refresh also `refresh_token`);
    `requestParams` send the credential as the docs say and `domains` covers every host called; `testCode` calls one
    endpoint, preferably the signed-in account; `label.path` is a bare path checked on a real connection; each field
    has its API key, `password` for secrets, a generic label, help with the menu path and only an opened link, and a
    placeholder that is a bare value in the real format (`connections.md`).
22. **Name and description** (P3). Actions: a verb and an object; triggers: New, Updated or Deleted and an object; the
    description says what it does and how it behaves.

When the person skipped the dry run (`publish-policy.md` "Skipping the Dry Run"), check 18 and the "comes from a real
run" part of check 16 read "skipped by the developer": a sample built from the docs passes when it has the shape the
code returns. Every other check is rated as usual.

## Result

List every check with its rating.

- **Approved**: every rating is 90 or more.
- **Rejected**: any rating under 90. Say which check failed, where and how to fix it; fix it, then review again. Never
  publish a rejected version.

END OF PAGE
