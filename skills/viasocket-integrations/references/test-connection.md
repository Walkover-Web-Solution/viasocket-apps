# A test connection, while building

Back to the skill: https://viasocket.com/docs/skill.md

Test every call once on a real account before you build on it. Code written from a page's sample breaks on the
first real response. Running an action, or getting a trigger's real event, needs a connection, and only a person can
sign in. So a test connection is a step of every app integration, not an option. Code that never ran on a real
connection is **UNTESTED** (the skill's "Build and test" says what that means), and the report says so for each action
and trigger.

**The test user id** is the product's own id for whoever connects during the test:

- `apps-api-test-user` for the command in section 1 and for calls made without the product;
- or the id the product gives its own test account when it clicks the product's Connect button.

Every test call runs as that id (`userId` = the test user id).
The test user's ids never go into the product's code. The product's real users connect their own accounts.

## 1. From the terminal, before the product has a screen

This is the quickest way. It works only on a machine the developer's browser can reach (a cloud sandbox's `127.0.0.1`
is not; use section 2 there). It needs Node.js 20+ and the three keys in `.env`. In the project folder, run:

```bash
npx -y viasocket-apps connect <app_slug> --user apps-api-test-user --no-open
```

- It prints the URL of a one-button page on `127.0.0.1` (`--no-open`: it never opens their browser itself).
- Ask them to open that URL, click Connect and sign in.
- When the sign-in lands, it enables the app for that user, or finds it already enabled.
- It waits up to five minutes (`--timeout <seconds>` changes this). If nothing arrives, it exits with code 1: run it
  again and give them the new URL.
- If your environment waits for commands to finish, run it in the background. The URL is printed first and the
  result last, so read the URL as soon as it appears.

## 2. Through the product's own Connect button

Use this when section 1 cannot run, once the product's Connect button exists.

Testing the way real users will connect is the best test, so build the Connect button first
(connect.md): the token endpoint, the button with the app's icon, and the endpoint
that stores the `auth_id`. Run the product, sign in with a test account of its own (make one if there is none), and
ask, in the first line of a message:

> Open <the product's address, local or its preview>, sign up or log in, click **Connect <app>** and sign in with an
> account you can test with. Tell me when the page says it is connected.

One click tests the token endpoint, the popup, the stored `auth_id` and the first real call together. If you cannot
run commands at all (a builder), this click is the one thing left in the report, asked once the button exists.

## 3. With the viaSocket connector or the agent token

With the developer's own token (agent-access.md), you can list the developer's
connections and make a sign-in link: **List Connections** and **Create Connection Link** on
my-automations.md. These are the developer's connections, for their own automations.
Use them to look at an app's real data, not as the product's test: the product's calls still run as its test user,
connected through section 1 or 2.

## When the connection is there

1. **Find the `auth_id`.** The command does not print it. Call
   `listConnections(<test user id>)`
   and take the entry whose `service_id` is the app's (`serviceIdFor(<test user id>, <app_slug>)` gives it).
   Its `id` is the `auth_id` (there is no `identifier` key). With the product's own button, the product has already stored it.
2. **Run each action once** against a test target (a test channel, a test row), the way the product will run it:
   actions-and-events.md, "Flow or enabled app".
3. **Keep the real result.** Write later code from its shape, not from a page's sample.

## While you wait

Keep building from the pages. When the `auth_id` arrives, test each call at once, before you write the screen that
uses it. If they decline or never answer, carry on: list every call as UNTESTED in the report, with the one line they
need to run to test it themselves.

Never send them to viaSocket's dashboard to connect: a connection made there belongs to the developer's own workspace,
not to the product's test user, so the product's calls cannot use it.

END OF PAGE
