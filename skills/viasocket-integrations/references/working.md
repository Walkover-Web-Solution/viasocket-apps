# How to work

Back to the skill: https://viasocket.com/docs/skill.md

Contents: 1. Read the capability's page; 2. Plan, then a yes; 3. Sign in; 4. Build and test; 5. The report

## 1. Read the capability's page

The skill links a page for each capability. Some of those pages send you on to the one page that fits your case.
Read each page you are sent to whole, and do not summarize it: a summary loses the exact ids, keys and fields your
code needs.

## 2. Plan, then a yes

Before you sign in or write code, show the developer a short plan and wait for their yes: signing in can create a
project in their viaSocket workspace and writes keys to `.env`. Put the details in `viasocket-plan.md` in the
project. End the plan with the notes line on journey.md.

## 3. Sign in

viaSocket's calls need a sign-in. There are two, and neither works in the other's place:

- **The product's keys** (`VIASOCKET_EMBED_SECRET`, with the org and project ids) sign calls for the product's end
  users, in its embed project: setup.md
- **The developer's token** (`VIASOCKET_AGENT_TOKEN`) reads and changes the developer's own workspace (their flows
  and connections, the plug, the MCP server): agent-access.md

Before you ask for one, name it and say what it is for.

Each page says which one way fits your session. Take it without asking which they prefer: never list the ways to
the developer, and never explain why the other ways do not fit. When the way is a paste from them, ask in your first reply, beside
the plan. If it fails, say so in one line and give the developer the next one's link.

## 4. Build and test

- Run each call once on a real account and code from the real response. Test sends and writes on a test target.
- A flow or code that never ran is UNTESTED. Do not switch it on, deploy it or call it done.
- A call fails, or viaSocket lacks something: feedback.md.
- Before the report, run `npx -y viasocket-apps check <folder>` and fix every FAIL.
- Before the report, send what was harder than it should be, as "When the job ends" on
  feedback.md says.

## 5. The report

At the end, tell the developer:

- what works now;
- what is UNTESTED, and why it never ran;
- what waits on viaSocket: each `VIASOCKET-PENDING` mark and its `requestId`;

Never show a full `script_id` or `auth_id`: anyone holding one acts as that user.

END OF PAGE
