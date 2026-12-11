# AI in the product: many messages nobody waits for (a batch)

Part of ../ai.md: read that page first. It has the module (`askAi`) and the fields of a call.

For work with no one waiting: classify last night’s tickets, summarise every new order, tag a backlog. One call
queues up to 100 messages; each is answered on its own, and the answers are POSTed to the product’s own endpoint
**within 24 hours** (15 and 52 minutes in two tests; never promised sooner), at a **lower price** than the same messages sent
one by one. Use ../ai.md, “Ask” instead whenever a person or the next line of code is waiting.

A batch message is text only: no thread, `prompt`, `model`, tools, files or JSON mode. The whole ask, instruction
and text, goes inside the message, and the answer is text. Inside a flow the same thing is the Run AI Model in
Background step: ../../ai-steps.md.

**1. Send:**

```js
const { batch_id, messages } = await askAiBatch(userId, [
  "Answer with one word, billing, bug or other. Ticket: I was charged twice this month.",
  "Answer with one word, billing, bug or other. Ticket: The export button does nothing."
], {"url":"https://app.example.com/ai-batch","headers":{"x-webhook-secret":"<a secret the product made>"}})
```

`askAiBatch` returns `data` of the `202`:

```json
{
  "batch_id": "batch_6b0ec68700f48190bb6df0484d2d39ea",
  "messages": [
    { "message_id": "5f46ff3d-5e70-45c5-980f-e712b19f3369", "message": "Answer with one word, billing, bug or other. Ticket: I was charged twice this month." },
    { "message_id": "7ed7fb1e-a304-4901-9568-5a38853a6852", "message": "Answer with one word, billing, bug or other. Ticket: The export button does nothing." }
  ]
}
```

| field | rule |
| --- | --- |
| `messages` | 1 to 100 strings, each up to 50000 characters. Any other key in the body is refused (`400`). |
| `webhook` | required: `{ "url": "https://…", "headers"?: { … } }`, as in webhook.md: `https` only, reachable from the internet; `headers` are sent as given, so put a secret of the product’s own there and check it |

- The reply’s `messages` are in the order sent. **Save each `message_id` with the product’s own record** (the ticket,
  the order): it is the only thing that ties an answer to its message.
- The call is refused like a single ask (402) when the workspace or the project is out of credits.

**2. Receive.** The endpoint gets **one `POST` for the whole batch**, JSON body, with the headers given:

```json
{
  "success": true,
  "response": [
    {
      "data": {
        "content": "billing",
        "role": "assistant",
        "model": "gpt-6-luna",
        "finish_reason": "completed",
        "tools_data": {},
        "id": "resp_…"
      },
      "usage": { "input_tokens": 42, "output_tokens": 5, "total_tokens": 47, "cached_tokens": 0, "cost": 0.0000072 },
      "batch_id": "batch_6b0ec68700f48190bb6df0484d2d39ea",
      "message_id": "5f46ff3d-5e70-45c5-980f-e712b19f3369",
      "isBatch": true,
      "variables": { "orgId": "<org_id>", "projectId": "<project_id>", "userId": "<viaSocket’s own id for the user>" }
    },
    {
      "data": {
        "content": "bug",
        "role": "assistant",
        "model": "gpt-6-luna",
        "finish_reason": "completed",
        "tools_data": {},
        "id": "resp_…"
      },
      "usage": { "input_tokens": 42, "output_tokens": 5, "total_tokens": 47, "cached_tokens": 0, "cost": 0.0000072 },
      "batch_id": "batch_6b0ec68700f48190bb6df0484d2d39ea",
      "message_id": "7ed7fb1e-a304-4901-9568-5a38853a6852",
      "isBatch": true,
      "variables": { "orgId": "<org_id>", "projectId": "<project_id>", "userId": "<viaSocket’s own id for the user>" }
    }
  ],
  "variables": {}
}
```

- `response` is a list, one entry per message. Match each by `message_id`, never by position.
- `data.content` is the answer, a string; `data.model` is the model that ran; `usage` is that message’s tokens and cost.
- `variables` holds viaSocket’s own ids: `userId` is its number for the user, **not** the `unique_identifier` the
  call was signed for, so it cannot name the product’s user. Keys not shown here can be ignored.

```js
app.post('/ai-batch', express.json(), (req, res) => {
  if (req.get('x-webhook-secret') !== process.env.AI_WEBHOOK_SECRET) return res.sendStatus(401)
  res.sendStatus(200)
  for (const answer of req.body.response || []) saveAnswer(answer.message_id, answer.data?.content)
})
```

**3. What is not there.** No status call and no history for a batch: the POST is the only way the answers arrive,
so the endpoint must be up for the next 24 hours. Checked on 2026-12-01 against production: a two-message batch,
its `202`, the refusals above and the POST with its headers. Not seen yet: how a message that fails inside a batch is reported,
so treat an entry without `data.content`, or a `message_id` that never arrives within 24 hours, as failed.

## Finished when

- A test batch’s POST arrived, the endpoint checked its secret header, and every `message_id` matched a saved record.

END OF PAGE
