# AI in the product: the answer at a webhook

Part of ../ai.md: read that page first. It has the module (`askAi`) and the fields of a call.

For a backend job with no screen: the call returns at once and viaSocket POSTs the answer to the product’s own
endpoint when it is ready, however long the model, its tools or its browser take. Nothing to subscribe to, nothing to
poll, and the answer arrives whichever of the product’s servers is up.

**1. Send** with `delivery: "webhook"` and the endpoint:

```js
const { thread_id, message_id } = await askAi(userId, {
  "message": "Research acme-corp.com and summarise what they do.",
  "thread_id": "research-4471",
  "prompt": "Read the company’s website and answer in three sentences.",
  "delivery": "webhook",
  "webhook": {
    "url": "https://app.example.com/ai-answers/4471",
    "headers": {
      "x-webhook-secret": "<a secret the product made>"
    }
  }
})
```

The response, a `202` (`askAi` returns its `data`):

```json
{
  "success": true,
  "message": "Message accepted, the reply will be sent to the webhook",
  "data": { "thread_id": "research-4471", "message_id": "74c13a9c-e1b4-11f1-b133-56fd292e9ad0" }
}
```

- `url`: `https` only, up to 2000 characters, answering from the internet without a login. Put the product’s own
  reference in the path or query (`/ai-answers/4471`): the POST carries `message_id` but not the thread id.
- `headers`: sent on the POST exactly as given, up to 20. Put a secret of the product’s own there and check it on
  every POST; nothing else proves the call is viaSocket’s.
- `thread_id` is optional here (the `202` names it); the thread keeps its history as usual (../ai.md, “Threads and history”).

**2. Receive.** The endpoint gets one `POST`, JSON body, and answers any `2xx` quickly (the body is not read). A new
thread gets a second POST with its title a few seconds later: JSON text sent as `text/plain` (so the handler below parses every type); anything without a `success`
key is that, and is ignored.

*The answer* (`success: true`; keys not shown here can be ignored):

```json
{
  "success": true,
  "response": {
    "data": {
      "content": "Acme Corp makes …",
      "role": "assistant",
      "message_id": "74c13a9c-e1b4-11f1-b133-56fd292e9ad0",
      "finish_reason": "completed",
      "model": "gpt-6-luna",
      "tools_data": {},
      "id": "resp_…",
      "reasoning": null,
      "images": [],
      "image_urls": [],
      "annotations": [],
      "fallback": false,
      "firstAttemptError": ""
    },
    "usage": { "total_tokens": 1291, "input_tokens": 1277, "output_tokens": 14, "cached_tokens": 0, "reasoning_tokens": 0, "cost": 0.0002 }
  },
  "variables": { "orgId": "<org_id>", "projectId": "<project_id>", "userId": "<viaSocket’s own id for the user>", "_user_message": "Research acme-corp.com and summarise what they do." }
}
```

- `response.data.content` is **always a string**, JSON included (parse it); `message_id` is the one from the `202`;
  `model` is the model that ran; `tools_data` is each tool’s result by name; `usage` is tokens and cost.
- `variables` holds viaSocket’s own ids: `userId` is its number for the user, **not** the `unique_identifier` the
  call was signed for, so it cannot name the product’s user. The other keys can be ignored.
- Unlike the websocket (websocket.md), **no progress messages**: tools run silently and only the end result is POSTed.

*A failed run* (`success: false`; no answer follows for this `message_id`):

```json
{
  "success": false,
  "error": "error occurs from openai api: …",
  "variables": { "orgId": "<org_id>", "projectId": "<project_id>", "userId": "<viaSocket’s own id for the user>", "_user_message": "…" }
}
```

*The title* (no `success` key; ignore it, or read `display_name` for a thread list):

```json
{
  "response": {
    "data": { "display_name": "Acme Corp research", "sub_thread_id": "research-4471", "thread_id": "<internal>", "bridge_id": "<internal>", "created_at": "2026-11-16T11:54:21.633Z" }
  },
  "variables": {}
}
```

```js
app.post('/ai-answers/:ref', express.json({ type: () => true }), (req, res) => {
  if (req.get('x-webhook-secret') !== process.env.AI_WEBHOOK_SECRET) return res.sendStatus(401)
  res.sendStatus(200) // first: viaSocket is waiting for this
  const body = req.body
  if (!('success' in body)) return // the thread title
  if (!body.success) return markFailed(req.params.ref, body.error)
  const answer = body.response.data // content, message_id, model, tools_data
  saveAnswer(req.params.ref, answer.message_id, answer.content)
})
```

**3. If nothing arrives.** The POST is made once, with no retry: an endpoint that is down or slow at that moment
misses it. The answer is still in the thread’s history (../ai.md, “Threads and history”), under the same `message_id`, so a job that has
heard nothing after a few minutes reads it from there rather than sending the message again (a second send runs
the model, and bills it, twice).

## Finished when

- The POST arrived at the product’s endpoint and the endpoint checked its secret header.

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| 400 `"webhook" is not allowed` / `"webhook" is required` | `webhook` goes only with `delivery: "webhook"`, and always with it. |

END OF PAGE
