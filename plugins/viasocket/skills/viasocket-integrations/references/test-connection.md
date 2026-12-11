# A test connection, while building

Back to the skill: ../SKILL.md

Test every call once on a real account before you build on it. Running an action, or getting a trigger's real event,
needs a connection, and only a person can sign in. So every app integration needs a test connection. An app without
sign-in needs none: its `auth_id` is `NoAuth`. Code that never ran on a real connection is **UNTESTED** (working.md,
"4. Build and test", says what that means), and the report says so for each action and trigger. Section 1 is the way
to make a test connection. Section 2 says why the developer's own connections cannot stand in for it. The last
sections say what to run once it exists.

**The test user id** is the product's own id for whoever connects during the test:

- `apps-api-test-user` for calls made without the product;
- or the id the product gives its own test account when it clicks the product's Connect button.

Every test call runs as that id (`userId` = the test user id).
The test user's id and its `auth_id` never go into the product's code. The product's real users connect their own
accounts.

## 1. Through the product's own Connect button

It needs the product's Connect button (connect.md): the token endpoint, the button, and the endpoint that stores the
`auth_id`. Run the product and sign in with a test account of its own (make one if there is none). Then ask, in the
first line of a message:

> Open <the product's address, local or its preview>, sign up or log in, click **Connect <app>** and sign in with an
> account you can test with. Tell me when the page says it is connected.

One click tests the token endpoint, the popup, the stored `auth_id` and the first real call together. If you cannot
run commands at all (a builder), ask for this click once the button exists. Until then it is the one open item in
the report.

## 2. With the viaSocket connector or the agent token

With the developer's own token (agent-access.md), you can list the developer's connections and make a sign-in link:
**List Connections** and **Create Connection Link** on my-automations.md. These connections belong to the developer,
for their own automations, like any connection made on viaSocket's dashboard. The product's calls cannot use them,
because those calls run as the test user, connected through section 1. Use them only to look at an app's real data.
Never send the developer to the dashboard to connect for the product's test.

## When the connection is there

1. **Find the `auth_id`.** With the product's own button, the product has already stored it. To read it yourself, call
   `listConnections(<test user id>)` and take the entry whose `service_id` is the app's
   (`serviceIdFor(<test user id>, <app_slug>)` gives it). Its `id` is the `auth_id` (there is no `identifier` key).
2. **Run each action once** against a test target (a test channel, a test row), the way the product will run it:
   actions-and-events.md, "Run an action". **Get each trigger's real event**
   (`sampleEvent`), and see one subscription receive an event: "Events" on the same page.

## While you wait

Keep building from the pages. If the developer declines or never answers, carry on. In the report, each **UNTESTED**
call carries the one line the developer runs to test it.

END OF PAGE
