# Their own OAuth app for an app

Back to the skill: ../SKILL.md

Contents: Rules; Steps; After it is saved

The product's users sign in to an app, such as Slack or Google Sheets, through viaSocket's OAuth app. A product with
its own OAuth app at that provider can use it instead. Its users then see that app's name on the consent screen, and
the provider's limits and review apply to the product's own app. This page gives the rules, the steps to switch over,
and what changes after it is saved.

Only the client ID and client secret change, and only for this product's users. The product's code does not change.
viaSocket keeps the client ID, and the client secret encrypted, per project and per app, and uses them for every
sign-in and token refresh. The project is `VIASOCKET_PROJECT_ID`. If it is not in `.env` yet, follow
setup.md first. One OAuth app that serves two apps, such as one Google client for
Gmail and Google Sheets, is saved under each app, with both apps' redirect URLs added to it.

Do this only when the developer asks for it ("use our own client ID and secret", "the consent screen must show our
name"). Never propose it, and never ask anyone to create an OAuth app.

## Rules

- **You never see the client secret.** Never ask for it, open `.env` for it, print it, or put it in code, a URL or a
  call of your own. It reaches viaSocket only through the command or the page of step 4. If the developer pastes it
  to you anyway, do not repeat it, and tell them to make a new one in the provider's console. The client ID is not a
  secret: viaSocket shows it back, and you may repeat it.
- **Saving switches sign-ins over at once,** for every user of the product. So step 4 comes only after the developer
  confirms step 3, and a failed test in step 5 is undone at once with `--remove`.
- **Ask the developer for three things only:** the plan's yes, adding the redirect URL (step 3) and, when you cannot
  run the command, using the page of step 4. Only the test sign-in of step 5 may be left to the report.

## Steps

1. **Read what is there.** With the app's slug ("Find what to call" on
   actions-and-events.md):

   ```bash
   npx -y viasocket-apps@0.21.4 oauth-app <app_slug>
   ```

   It prints the redirect URL (viaSocket's, the same for every user) and what is saved. It also prints the names,
   never the values, of the `.env` variables that look like a client ID or secret, and, after `or by hand:`, the link
   to step 4's page. It checks the sign-in too: on a 401 or 498 the token in `.env` is missing or no longer works, so
   get it again as agent-access.md says.

   You may have no command, or the package may answer `unknown option: oauth-app` (it is older than the command).
   Then make the same read with the `service_id` from the app's page and the developer's own token
   (agent-access.md). A user's embed token is refused.

   ```
   GET https://flow-api.viasocket.com/projects/<VIASOCKET_PROJECT_ID>/oauth-apps/<service_id>
   Authorization: <VIASOCKET_AGENT_TOKEN>
   ```

   - A 404 (`Sorry, Flow not found!`), which the command prints as `Not available yet`: no project has that
     `VIASOCKET_PROJECT_ID`.
   - `data.supported: false`: viaSocket holds no client ID and secret for this app to replace. Either the app does
     not sign in with OAuth's authorization code, or each user enters their own client ID and secret. A `service_id`
     that matches no app answers the same. Say so and stop.
   - `data.redirect_urls`: every redirect URL for step 3.
   - `data.app`: `null` when nothing is saved, else `{ id, service_id, client_id, secret_last4, updated_at }`.

   With neither a command nor the two `.env` values for that call, go to step 4's page. It shows the redirect URL.

2. **Plan, then a yes** (working.md, "2. Plan, then a yes"), in three lines: what
   the product's users will see (the consent screen with its OAuth app's name), the one thing the developer does in
   the provider's console, and that people already connected keep working.
3. **The redirect URL goes into their OAuth app.** Only the developer can do it. Ask once, with a link to the
   provider's developer console if you know it for certain:

   > Add this redirect URL to your OAuth app in <app>'s developer console: <each redirect URL>. Your OAuth app also
   > needs the same permissions <app> asks your users for today. Tell me when it is saved.

   No call lists those permissions. The developer sees them on the consent screen when a test account connects the
   app today (test-connection.md). Before step 4, their OAuth app must also be open
   to every user by the provider's rules. On Google, that means published, not "Testing", and verified for its
   permissions.

4. **Save the two values,** after the developer confirms step 3:
   - **If you can run a command and step 1 listed both variable names:**

     ```bash
     npx -y viasocket-apps@0.21.4 oauth-app <app_slug> --id-env <NAME OF THE CLIENT ID VARIABLE> --secret-env <NAME OF THE CLIENT SECRET VARIABLE>
     ```

     You pass the names. The command reads the values, which the developer put in `.env` themselves.

   - **Otherwise, the page.** It signs the developer in, shows the redirect URL and takes the two values. Ask once:

     > Open `https://flow.viasocket.com/embed-oauth-app?app=<service_id>`, paste your client ID and client secret, and
     > click **Save** (**Replace keys** when keys are already saved).

     Prefer the link step 1 printed after `or by hand:`, because it also carries `project=<VIASOCKET_PROJECT_ID>`.
     Without the project, the page asks which product when the workspace has more than one.

5. **Check with a new sign-in.** A connection made before step 4 still runs on viaSocket's OAuth app. So connect as a
   user who never connected this app (test-connection.md, with a `--user` of its own
   such as `oauth-app-test-user`). The proof is a consent screen that names their OAuth app. A refused sign-in names
   its cause: a redirect URL not added, a missing permission, or a wrong client secret. Until it is fixed, put
   sign-ins back on viaSocket's OAuth app: `npx -y viasocket-apps@0.21.4 oauth-app <app_slug> --remove`.
6. **Report** (working.md, "5. The report"): the app, and whether the test sign-in
   showed their OAuth app's name, or **UNTESTED** with the test sign-in left to the developer.

## After it is saved

- **Connections made before** keep using viaSocket's OAuth app until their user reconnects in place
  (connect.md).
- **A new client secret** (rotated): step 4 again. No user reconnects.
- **Another client ID:** a connection is refreshed only by the client ID that made it, so every user who connected
  through the old one must reconnect. Say so before step 4, and go on only on the developer's yes.
- **Back to viaSocket's OAuth app:** `--remove`, or the page's **Remove** button. Users who connected through theirs
  must reconnect, so say so first.

END OF PAGE
