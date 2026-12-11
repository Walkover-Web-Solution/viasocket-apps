# AI in the product: the answer over a websocket

Part of ../ai.md: read that page first. It has the module (`askAi`) and the fields of a call.

Channel per thread = `channel_prefix + thread_id`. Order: **token → subscribe → send**.

**1. Token** (backend), handed to the browser. Valid 48h; only this user’s threads.

```js
const socketToken = await aiSocketToken(userId) // hand it to the browser
```

`aiSocketToken` returns `data`:

```json
{ "token": "<rtlayer token>", "org_id": "<rtlayer org id>", "service_id": "<rtlayer service id>", "channel_prefix": "embedai_<project_id>_<n>_", "expires_in": "48h" }
```

**2. Subscribe in the browser before sending** (with the `rtlayer-client` npm package, which the developer adds to the frontend's dependencies themselves), or early messages are lost — this is why the product picks the `thread_id`. One client per page; one listener per open thread, removed when the user leaves it. Messages are JSON strings.

```js
import RTLayer from 'rtlayer-client'
const { token, org_id, service_id, channel_prefix } = socketToken // from your endpoint
const rtlayer = RTLayer(org_id, service_id, token)

function openThread(threadId, ui) {
  const listener = rtlayer.on(`${channel_prefix}${threadId}`, (raw) => {
    const msg = JSON.parse(raw)
    if (msg.status === 'connected') return
    if (msg.error) return ui.showError(msg.error)
    if (msg.response?.function_call) return ui.showProgress(msg.response.Name)
    if (msg.response?.data?.display_name) return ui.setTitle(msg.response.data.display_name)
    if (msg.response?.data?.content !== undefined) return ui.showAnswer(msg.response.data)
  })
  return () => listener.remove()
}
```

**3. Send** (backend): `askAi(userId, { ...body, thread_id, delivery: 'rtlayer' })` with the subscribed `thread_id`:

```json
{
  "success": true,
  "message": "Message accepted, the reply will be published on the channel",
  "data": { "thread_id": "support-7f3a9c", "message_id": "acba104a-c300-11f1-aadf-72304491f82f", "channel": "embedai_<project_id>_<n>_support-7f3a9c" }
}
```

Channel messages (the AI service’s own format; ignore anything with neither `response` nor `error`):

| Message | Meaning |
| --- | --- |
| `{ "success": true, "response": { "function_call": true, "Name": ["lookup_order"] } }` | Tools started. Show progress. |
| `{ "success": true, "response": { "function_call": true, "Name": [...], "result": [ … ] } }` | Tools finished; `result[]` = `{ tool_call_id, role: "tool", name, content }` (content a string). |
| `{ "success": true, "response": { "function_call": true, "message": "Continuing AI reasoning…" } }` | Still working. |
| `{ "success": true, "response": { "data": { "content": "…", "role": "assistant", "message_id": "…", "finish_reason": "completed", "model": "…", "tools_data": { } }, "usage": { … } } }` | **The answer.** `content` is always a string (parse JSON yourself). `model` = model that ran; `message_id` matches the `202`; `tools_data` = tool results by name; `usage` = tokens. Other keys can be ignored. |
| `{ "success": false, "error": "…" }` | Run failed; no answer follows. |
| `{ "response": { "data": { "display_name": "…", "sub_thread_id": "support-7f3a9c", "thread_id": "…", "bridge_id": "…" } } }` | Thread title, once, after a new thread’s first answer. Your id is `sub_thread_id`. |

Only the answer or the failure is guaranteed; progress appears with tools. Typical: tool start ~6 s, answer ~2 s later,
title 4–6 s after.
A missed answer is still in the thread’s history (../ai.md, “Threads and history”), under the same `message_id`; sending again
runs the model, and bills it, twice. Refetch the token and recreate the client on page load or expiry.

## Finished when

- Token, subscribe, send with `rtlayer`, accepted, the answer on the channel, and its `response.data.model` names the chosen model.

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| Nothing on the channel | Subscribed after sending, wrong channel (`channel_prefix + thread_id`), listener removed, or expired token. |

END OF PAGE
