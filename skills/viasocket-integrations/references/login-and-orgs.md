# Login, users and organisations (36Blocks)

Back to the skill: https://viasocket.com/docs/skill.md

Your product gets sign-up and login, a profile page, team management (invite, change role, remove) and organisations
with roles and permissions from the first day. 36Blocks, from the same team as viaSocket, keeps every user account,
so your product needs no users table, no password storage and no auth schema. It is free up to 1,000 monthly active
users and 3 blocks. This page gives the steps to add it, the screens you mount, the calls your server makes and the
test that proves it works.

Use it when your product has no login yet, or when the developer asks for one, for teams or for organisations. Never
move a product that already has its own login onto it. Say that needs 36Blocks support.

## Steps

1. **A block:** one product's auth setup, with an id, the `reference_id`. It holds the theme, the roles and
   permissions, and the redirection URL. Only the developer can create one. Ask them to:
   - sign up at https://36blocks.com and create a block;
   - switch on the sign-in methods it offers (email, Google and others are settings of the block);
   - set its redirection URL to your callback route (step 3), and set its roles;
   - give you the `reference_id`.

   Use one block per product and environment, with staging and production apart. Every page of one product shares
   one block and one callback.
2. **Login page.** Mount the `authorization` screen with the `reference_id` (the snippet below).
3. **Callback route.** 36Blocks sends the browser to the redirection URL with `?proxy_auth_token=…`. That is the
   signed-in user's session, and every 36Blocks call takes it as a header. Your server reads it and stores it in an
   HTTP-only, Secure, SameSite=Lax cookie, never in `localStorage`. A native app keeps it in the device's secure
   storage.
4. **Who is signed in.** Your server calls `GET /c/getDetails` with the token. It answers three things:
   - the **c_user**: one of your product's users. A c_user belongs to one block.
   - their **c_companies**: the organisations inside the block. A c_user can be in several, with a role and
     permissions in each.
   - `currentCompany`, with the user's role and `permissions` in it. Gate features on `permissions`.
5. **The other screens** ("The screens" below), as your product needs them. Each takes the signed-in c_user's
   `proxy_auth_token` as `authToken`. `user-profile` also lets a c_user leave an organisation.
6. **A new organisation (a team):** `POST /c/createCompany`. The c_user's role needs the `create_c_company`
   permission, which is set in the block.
7. **Switching organisation,** when a c_user can be in several: `POST /c/switchCompany` moves the session to that
   organisation. The same `proxy_auth_token` then acts in it (viaSocket's own app keeps using it). The reply also
   carries a `jwt`, a signed token of the user and that organisation. Whether it works as a `proxy_auth_token` is
   unconfirmed.
8. **Logout:** `DELETE /c/logout`, then clear the cookie.

**With the rest of viaSocket:** <!--sdk-->the id you pass to `viasocket.user(id)` comes from this login. It is a
string: `String(id)`; a number throws `uniqueIdentifier is required`.<!--/sdk-->the viaSocket embed token's
`unique_identifier` comes from this login. Connections, automations, AI threads and memory follow that id.
Decide whose they are:

- **Each person's:** use the c_user's `id` from `getDetails`.
- **The organisation's, shared by its members:** use the current c_company's `id`.

Keep the id the same for the same person or organisation every time. Shared AI memory for an organisation is a space
your product names (`teams/<c_company id>`) and grants to each member <!--sdk-->with
`viasocket.user(id, { memorySpaces })`<!--/sdk-->in their embed token's `memory_spaces`
(https://memory-api.viasocket.com/guide.md, "Level 4: sharing, agents and tools", its part "Shared spaces").

## The screens

Every screen is the same script with a different `type`:

| `type` | screen |
| --- | --- |
| `authorization` | login; it takes no `authToken` and has its own container (below the snippet) |
| `user-profile` | my account and my organisations |
| `user-management` | the members of the current organisation |
| `organization-details` | the organisation's settings |

Mount it in the browser only: a React or Vue component that adds the script on mount and removes it on unmount, or a
client component in Next.js. The browser cannot read the HTTP-only cookie of step 3. So the server that renders the
page puts the token into this `configuration`, or a route behind your product's login answers it.

```html
<div id="userProxyContainer"></div>
<script>
  var configuration = {
    type: 'user-profile',
    authToken: '<proxy_auth_token>',
    success: (data) => {},
    failure: (error) => {}
  }
</script>
<script onload="initVerification(configuration)" src="https://36blocks.com/assets/proxy-auth/proxy-auth.js"></script>
```

For `authorization`, the container is `<div id="<reference_id>"></div>` instead of `userProxyContainer`. The
configuration is `{ referenceId: '<reference_id>', type: 'authorization', success, failure }`, with no `authToken`.
Two keys are optional: `state`, returned unchanged with the redirect, and `addInfo: { redirect_path: '/' }`, the path
the redirect lands on.

## The calls

Base `https://routes.msg91.com/api`, header `proxy_auth_token: <token>`, from your product's server.
| call | body | answers |
| --- | --- | --- |
| `GET /c/getDetails` |  | `{ data: [{ id, name, email, c_companies: [{ id, name, role_name }], currentCompany: { id, role, permissions } }], status, hasError, errors }`. `data` has one element; `permissions` is a list of names such as `create_c_company` |
| `POST /c/createCompany` | `{ "company": { "name": "<3 to 50 characters, unique in the block>" } }` | `{ data: { id, name, … } }`; 401 without the `create_c_company` permission, 422 for a name already taken |
| `POST /c/switchCompany` | `{ "company_ref_id": <a c_company id from getDetails> }` | `{ data: { company_ref_id, jwt } }`; the same token now acts in that organisation; 403 when the c_user is not a member |
| `DELETE /c/logout` |  | the token stops working |

## Finished when

Sign in through the login page once with a test account. The callback stores the cookie, `getDetails` returns that
user, and logout ends the session: a second `getDetails` with the same token fails.

END OF PAGE
