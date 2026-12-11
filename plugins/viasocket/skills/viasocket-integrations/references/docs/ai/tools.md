# AI in the product: tools, the web and a browser

Part of ../ai.md: read that page first. It has the module (`askAi`) and the fields of a call.

A tool is one HTTP endpoint of **this product’s backend**; the assistant calls it mid-answer and reads the result.
Tools for an agent the product runs itself are a different thing (../../agent-tools.md); this
assistant reaches a user’s apps only through such an endpoint or the user’s own MCP server (below).

| The tool does | Its `url` |
| --- | --- |
| read/change the product’s data (`lookup_order`, `create_ticket`) | a product endpoint, with its auth in `headers` |
| act in an app the user connected (`post_to_slack`) | a product endpoint that calls `runAction` on that user’s `script_id`: the enabled app, since the model picks the action at run time (../../actions-and-events.md, "Run an action"); the action’s ids and typed `inputData`: `https://viasocket.com/docs/<app_slug>/<event>.md` |
| act in an app the user connected, with no endpoint per action | that user’s own MCP server, with a flow of theirs as each tool (../../mcp-users.md), its URL in `mcp_servers`: the same tools then serve the chat screen and Claude |

Never make the run URL itself a tool: its `script_id` is a credential. The product’s endpoint holds it, the user’s
setup choices (channel) and the `inputData` shape; the model supplies only what varies (the text) through `fields`.
Up to 20 tools a call; send only those this conversation can need. The product’s endpoint is the last
check before a write.

| `extra_tools[]` field | Required | Meaning |
| --- | --- | --- |
| `name` | yes | Letters, digits, `_` (`lookup_order`). Use this name in the prompt. |
| `description` | yes | When to use it, 1–2 sentences; the model decides from this. Say so if it writes (sends, creates, deletes). |
| `url` | yes | Internet-reachable (viaSocket’s servers call it). Path params as `:name` (`/customers/:id/orders`), filled from the field of that name, which then goes in the path only. `{id}` is refused as an invalid URL. |
| `method` | no | `GET`, `POST` (default), `PUT`, `PATCH`, `DELETE`. |
| `headers` | no | Sent on every call to the tool as given; the endpoint checks them, since nothing else proves the call is viaSocket’s. They travel through viaSocket with the message, so use a key made for this endpoint, never a master key or a viaSocket secret. |
| `fields` | no | `{ "id": { "type": "string", "description": "Customer id" } }`. `GET` → query string; `POST` → JSON body. Give each a description. |
| `required_params` | no | Fields the model must fill: `["id"]`. |
| `tool_and_variable_path` | no | Advanced mapping of prompt variables; `{}` normally. |

**Built in, always on: web and a browser.** The assistant reads pages (text, HTML, screenshot, links), searches the web
and can cite sources, and drives its own headless browser (open, click, type, scroll, submit forms). Nothing enables
them and no option turns them off: to keep it offline, say so in the prompt. The reply does not say whether the web
was used — ask for source URLs in the prompt.

- **The browser answers only with `delivery: "rtlayer"` or `"webhook"`.** On a sync call each browser call fails (“the browser did
  not answer”), and retries end in a **502 after ~1 min** (the thread still records the failed answer). A backend job
  with no screen listening sends with `webhook` (webhook.md), or with `rtlayer` and reads the answer from history (../ai.md, “Threads and history”). Reading/searching work on every path.
- Browsing takes tens of seconds per page and click, more for a form.
- The built-in AI ("Run AI Model") action in a flow reads and searches but does not browse (cut off by the run limit).

## Example: a chat with two tools

**Orders and the user’s Slack** (route behind the product’s login; `post_to_slack` is a product endpoint that runs Slack Send Message on the user’s `script_id`):

```js
import { askAi } from './viasocket-ai.js'

// POST /api/assistant/ask { threadId, message }, behind the product’s login
const PROMPT = `You are Acme’s order assistant. Use lookup_order to fetch an order by
customer id. Use post_to_slack only when the user asks to send something to the team. Answer in 1–2 sentences.`

export async function ask(req, res) {
  const user = req.session.user
  const { content, message_id } = await askAi(user.id, {
    thread_id: req.body.threadId, message: req.body.message, prompt: PROMPT,
    extra_tools: [
      { name: "lookup_order", description: "Fetches one order by customer id",
        url: "https://api.your-product.com/orders/lookup", method: "POST",
        headers: { Authorization: `Bearer ${process.env.ORDERS_API_KEY}` },
        fields: { id: { type: "string", description: "Customer id" } }, required_params: ["id"], tool_and_variable_path: {} },
      { name: "post_to_slack", description: "Posts a message to the Slack channel this user chose at setup",
        url: `https://api.your-product.com/users/${user.id}/slack/post`, method: "POST",
        headers: { Authorization: `Bearer ${process.env.INTERNAL_API_KEY}` },
        fields: { text: { type: "string", description: "The message to post" } }, required_params: ["text"], tool_and_variable_path: {} }
    ]
  })
  res.json({ answer: content, messageId: message_id })
}
```

## Finished when

- An ask for something only the tool knows ended `completed`, the answer used the tool’s data, and the endpoint logged the call.

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| Tool never called / wrong values | `description` doesn’t say when, prompt doesn’t name it, or `fields` lack descriptions / the prompt doesn’t say where values come from. |
| 502 after ~1 min / “browser did not answer” | Sync call using the browser. Send with `delivery: "rtlayer"` or `"webhook"`. |

END OF PAGE
