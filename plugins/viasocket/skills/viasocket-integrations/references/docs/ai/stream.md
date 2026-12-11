# AI in the product: the answer as a stream

Part of ../ai.md: read that page first. It has the module (`askAi`) and the fields of a call.

To show the answer while the model writes it: the call stays open and the reply is server-sent events
(`text/event-stream`), one `data: <json>` line per event with a blank line after it. No token, no channel, nothing to
subscribe to; `thread_id` is optional. Checked on 2026-11-24 against the AI service: text, a JSON schema, a tool
call and a refused request; the first text arrived about 1 s after the send.

**1. Read the stream** (the product’s server). Beside `askAi`, in `viasocket-ai.js` (import `embedToken` from `./viasocket.js` too):

```js
export async function* streamAi(userId, body) { // body: “Ask” on ai.md
  const res = await fetch('https://flow-api.viasocket.com/embed/ai/message', {
    method: 'POST',
    headers: { authorization: embedToken(userId), 'content-type': 'application/json' },
    body: JSON.stringify({ ...body, delivery: 'stream' })
  })
  if (!res.ok) throw Object.assign(new Error((await res.json()).message), { status: res.status }) // refused: plain JSON, no stream
  let buffer = ''
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk
    const frames = buffer.split('\n\n')
    buffer = frames.pop() // an event cut in half waits for its other half
    for (const frame of frames) if (frame.startsWith('data:')) yield JSON.parse(frame.slice(5))
  }
}
```

**2. The events**, in the order they arrive (keys not shown can be ignored):

```text
data: {"event":"thread","thread_id":"support-7f3a9c"}

data: {"event":"start","model":"gpt-6-luna","service":"openai","requested_model":"gtwy:chat:fast","bridge_id":"<internal>","message_id":"7856fdf4-e411-11f1-8811-0a4c054c052e"}

data: {"event":"tool_call","name":"lookup_order","args":{"order_id":"4471"},"call_id":"fc_0a38…"}

data: {"event":"tool_result","name":"lookup_order","content":"{\"status\":\"shipped\"}","call_id":"fc_0a38…"}

data: {"event":"delta","content":"Order"}

data: {"event":"delta","content":" 4471 has shipped."}

data: {"event":"done","usage":{"total_tokens":2824,"input_tokens":2746,"output_tokens":78,"cost":0.00048},"message_id":"7856fdf4-e411-11f1-8811-0a4c054c052e","finish_reason":"completed","response":{"data":{"content":"Order 4471 has shipped.","role":"assistant","model":"gpt-6-luna","finish_reason":"completed","tools_data":{"lookup_order":{"status":"shipped"}},"message_id":"7856fdf4-e411-11f1-8811-0a4c054c052e"}}}
```

| Event | Meaning |
| --- | --- |
| `thread` | Always first: `thread_id`, the thread this message went to (the new one when none was sent). |
| `start` | The run began: `model` and `service` that answer, `requested_model` (the tag sent), `message_id`. |
| `delta` | The next piece of the answer in `content`. Append it. With a JSON answer the pieces are fragments of the JSON string: show nothing, or parse at `done`. |
| `tool_call` | A tool was called: `name`, `args`, `call_id`. Show progress. |
| a line with no `event` | A model that cannot stream (today `gemini-4-hydrogen`, behind the balanced and `:best` Gemini tags) sends the whole answer as one JSON line after `thread`: read it as `done`’s `response`. |
| `tool_result` | What it returned: `name`, `content` (a string), the same `call_id`. |
| `done` | **The end.** `response.data.content` is the whole answer, always a string (parse JSON yourself); `message_id`, `finish_reason`, `usage`. Same `response.data` keys as the websocket answer (websocket.md). The connection closes. |
| `error` | The run failed or the connection to the AI was lost: `error`. No `done` follows. The connection closes. |
| anything else | The AI service’s own (`reasoning`, `fallback` when it changes model, `browser_handoff`). Ignore what the product does not handle. |

**3. Hand it to the browser.** The call is server only (the prompt and the tools’ headers are in its body), so the
product’s server relays what its screen needs, on its own route:

```js
app.post('/chat/:threadId', async (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' }).flushHeaders()
  const send = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`)
  try {
    for await (const event of streamAi(req.session.user.id, { thread_id: req.params.threadId, message: req.body.message, prompt })) {
      if (event.event === 'delta') send({ text: event.content })
      if (event.event === 'tool_call') send({ working: event.name })
      if (event.event === 'done') send({ done: true, messageId: event.message_id })
      if (event.event === 'error') send({ error: event.error })
    }
  } catch (error) {
    send({ error: error.message }) // refused before the answer began
  }
  res.end()
})
```

- **Refused requests are not streams**: a bad field, an unknown model or no credits answers plain JSON with its HTTP
  status (Troubleshooting on ai.md), so check the status before reading events.
- **No title on the stream**: read it from the thread list (../ai.md, “Threads and history”).
- **If the connection drops before `done`**, the exchange is still saved: read the answer from history (../ai.md, “Threads and history”)
  under `start`’s `message_id` rather than sending again (a second send runs the model, and bills it, twice).
- **The built-in browser is untested on a stream**: send those with `rtlayer` or `webhook` (tools.md).
- A proxy in front of the product’s own route must not buffer (`X-Accel-Buffering: no` on nginx), or the text arrives all at once.

## Finished when

- A send with `stream` printed `thread`, `start`, several `delta` and `done` one after another (not all at once), and the deltas joined equal `done`’s `response.data.content`.

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| `JSON.parse` fails on a stream’s reply | A stream is `text/event-stream`, not JSON: read it as events. Only a refused request answers JSON, with its HTTP status. |

END OF PAGE
