# The product's own OAuth app

Back to the skill: https://viasocket.com/docs/skill.md

By default, the product's users connect apps such as Slack, Google Sheets and more through viaSocket's OAuth app, so
the consent screen says viaSocket. A product with its own OAuth app at the provider can use it instead. Then:

- the consent screen shows the product's name.
- the provider's limits and app review apply to the product's OAuth app.
- only this product's users are affected. Only the client ID and secret change; the product's code (its Connect
  button and its calls to viaSocket) stays the same.

It works only for OAuth 2.0 with an authorization code, where the user signs in on the provider's consent screen, and
not for an app where each user types their own client ID and secret.

How it works:

- viaSocket saves the client ID and the secret (encrypted) in the product's embed project, once per app, for as many
  apps as the product wants.
- Every new connection to that app signs in through the product's OAuth app. Connections made before keep using
  viaSocket's, because a token can only be refreshed by the OAuth app that created it.

Set it up only when the developer asks ("use our own client ID and secret", "the consent screen must show our name").
Never suggest it yourself, and never ask anyone to create an OAuth app. It needs `VIASOCKET_PROJECT_ID` and
`VIASOCKET_AGENT_TOKEN` in `.env`; when they are missing, follow setup.md first.

Never ask for the client secret, read it from `.env`, print it or put it in code. If the developer pastes it in the
chat, never write it back in a reply, and ask them to make a new one in the provider's console. The client ID is not a
secret: you may show it.

## Set it up

1. **Check the app and get its redirect URL,** with the app's slug, such as `slack` (to find it: "Find what to call"
   on actions-and-events.md). This only reads:

   ```bash
   npx -y viasocket-apps oauth-app <app_slug>
   ```

   It prints the redirect URL, what is saved now, and how to save the keys (step 4). When it says the app does not
   sign in with OAuth, stop: there is nothing to replace.

   When you cannot run commands, or the command answers `unknown option: oauth-app` (the package is older than the
   command), use the dashboard page of step 4: it shows the redirect URL too.

2. **Show the plan and wait for a yes** (working.md). Tell the developer:
   - new sign-ins will show their OAuth app's name on the consent screen;
   - they add a redirect URL and the permissions to their OAuth app (step 3);
   - users who are already connected keep working.

3. **The developer sets up their OAuth app.** Without these two settings the provider refuses every sign-in. Send
   the developer this message:

   > Open your OAuth app in <app>'s developer console and:
   >
   > 1. Add this redirect URL: <redirect URL>
   > 2. Allow the same permissions your users see on <app>'s consent screen when they connect today.
   >
   > Tell me when both are saved.

4. **Save the client ID and secret,** after the developer says step 3 is done. From then on, every new sign-in goes
   through their OAuth app.
   - **If step 1 listed both variable names,** run this with those names. The command reads the values from `.env`
     itself, so you never see them:

     ```bash
     npx -y viasocket-apps oauth-app <app_slug> --id-env <CLIENT_ID_VARIABLE> --secret-env <CLIENT_SECRET_VARIABLE>
     ```

   - **If not,** send the developer this message:

     > Open <link>, paste your client ID and client secret, and click **Save** (or **Replace keys** if keys are
     > already saved).

     The link is the one step 1 printed after `or by hand:`. Without it, use
     `https://flow.viasocket.com/embed-oauth-app?app=<app_slug>`.

5. **Test it with a new user.** Saving changed every new sign-in, so make sure one works. Connect the app for a user
   who has never connected it, such as `--user oauth-app-test-user`
   (test-connection.md). Existing connections still use viaSocket's OAuth app, so
   they do not test anything.
   - **It works** when the consent screen shows their OAuth app's name.
   - **It fails** when the provider shows an error. The error says what is wrong, such as a missing redirect URL, a
     missing permission, a wrong secret or any other setting of their OAuth app. Every new sign-in fails until it
     is fixed, so first switch back to viaSocket's OAuth app:

     ```bash
     npx -y viasocket-apps oauth-app <app_slug> --remove
     ```

     Then fix it with the developer and repeat steps 4 and 5.

## Finished when

The test connection's consent screen showed their OAuth app's name. When you could not run the test, the report
marks it **UNTESTED** and leaves it to the developer.

## Changing it later

- **Moving users who connected before:** they keep working on viaSocket's OAuth app until they reconnect in place
  (connect.md). Then they use theirs.
- **A new client secret for the same OAuth app:** save it again (step 4). Nobody reconnects.
- **A different OAuth app (a new client ID):** everyone who connected through the old one must reconnect. Tell the
  developer, and save only after their yes.
- **Back to viaSocket's OAuth app:** `--remove`, or **Remove** on the dashboard page. Everyone who connected through
  theirs must reconnect, so tell the developer first.
END OF PAGE
