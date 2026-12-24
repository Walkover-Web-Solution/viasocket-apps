# A test connection, while building

Back to the skill: https://viasocket.com/docs/skill.md

Test every call once on a real account before you build on it. Running an action, or getting a trigger's real
event, needs a connection, and only a person can sign in. So every app integration needs a test connection. An app
without sign-in needs none: its `auth_id` is `NoAuth`. Code that never ran on a real connection is **UNTESTED**
(working.md, "4. Build and test", says what that means), and the report says so for
each action and trigger. Section 1 makes a test connection wherever you can run a command. Section 2 is for an agent
that cannot run one. Section 3 says why the developer's own connections cannot stand in for it. The last sections say
what to run once it exists.

**The test user id** is the product's own id for whoever connects during the test:

- `apps-api-test-user` for the command in section 1 and for calls made without the product;
- or the id the product gives its own test account when it clicks the product's Connect button.

Every test call runs as that id (`userId` = the test user id).
The test user's id and its `auth_id` never go into the product's code. The product's real users connect their own
accounts.

## 1. From the terminal, before the product has a screen

This works wherever you can run a command: a laptop, a remote shell, a cloud sandbox. It needs Node.js 20+ and the
three keys in `.env`. In the project folder, run:

```bash
npx -y viasocket-apps@latest connect <app_slug> --user apps-api-test-user --no-open
```

- It prints a viasocket.com link (a connect link: one use, until the time it prints). With `--no-open` it never opens a
  browser itself.
- Give the developer that link in the first line of a message, and ask them to open it and sign in with an account
  they can test with. viaSocket's page tells them when the app is connected.
- When the sign-in lands, the command enables the app for that user, or finds it already enabled, and exits with
  code 0.
- It waits up to five minutes (`--timeout <seconds>` changes this) and hears of a success only. If the developer
  says the page showed an error, or that they cancelled, stop the command and run it again for a new link. If
  nothing arrives, it exits with code 1.
- When the developer signs in after that, run the same command with `--check` in place of `--no-open`: it finishes
  without a new link.
- If your environment waits for commands to finish, run it in the background. The link is printed first and the
  result last, so read the link as soon as it appears.

## 2. Through the product's own Connect button

Use this when you cannot run commands at all (a builder). It needs the product's Connect step
(connect.md): the link's two routes, or the token endpoint, the button and the
endpoint that stores the `auth_id`. Run the product and sign in with a test account of its own (make one if there is
none).
Then ask, in the first line of a message:

> Open <the product's address, local or its preview>, sign up or log in, click **Connect <app>** and sign in with an
> account you can test with. Tell me when the page says it is connected.

One click tests the link (or the token endpoint and the popup), the stored `auth_id` and the first real call
together. Ask for it once the button exists. Until then it is the one open item in the report.

## 3. With the viaSocket connector or the agent token

With the developer's own token (agent-access.md), you can list the developer's
connections and make a sign-in link: **List Connections** and **Create Connection Link** on
my-automations.md. These connections belong to the developer, for their own
automations, like any connection made on viaSocket's dashboard. The product's calls cannot use them, because those
calls run as the test user, connected through section 1 or 2. Use them only to look at an app's real data. Never
send the developer to the dashboard to connect for the product's test.

## When the connection is there

1. **Find the `auth_id`.** With the product's own button, the product has already stored it. The command does not
   print it, so call
   `listConnections(<test user id>)`
   and take the entry whose `service_id` is the app's (`serviceIdFor(<test user id>, <app_slug>)` gives it).
   Its `id` is the `auth_id` (there is no `identifier` key).
2. **Run each action once** against a test target (a test channel, a test row), the way the product will run it:
   actions-and-events.md, "Run an action". **Get each trigger's real event**
   (`sampleEvent`), and see one subscription receive an event: "Events" on the same page.

## While you wait

Keep building from the pages. If the developer declines or never answers, carry on. In the report, each **UNTESTED**
call carries the one line the developer runs to test it.

END OF PAGE
