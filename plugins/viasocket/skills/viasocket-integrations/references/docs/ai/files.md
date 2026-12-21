# AI in the product: files the user attaches

Part of ../ai.md: read that page first. It has the module (`askAi`) and the fields of a call.

A user can send images, video, audio, PDFs and documents with a message: put them in `attachments`, by URL. The
product uploads the file where it keeps files and passes a public `https` link, or a pre-signed one that is still valid.

- `url`: `https` only, up to 2000 characters, answering without a login.
- `type`: `image`, `video`, `audio`, `pdf` or `file` (any other document: Word, Excel, PowerPoint, CSV, text). Leave it out and viaSocket works it out from the file.
- Every provider answers on every kind (run on 2026-12-17 with `gtwy:chat:fast` on OpenAI, Anthropic and Gemini). Images, PDFs and documents: the model reads them. Audio and video: Gemini hears and watches the file itself; the other providers get the words spoken in a recording and a description of a video, so music, a tone of voice or a detail on screen needs `service: "gemini"` with `model: "gtwy:chat:fast"` (`gtwy:media` and `gemini-3.8-flash` did not hear a music file). The prompt, the tools and the history work as usual.
- A PDF and an image in one message: OpenAI models answered on the image only. Send the two in separate messages, or send `service: "anthropic"` or `"gemini"`.

```js
await askAi(userId, { thread_id: 'support-7f3a9c', message: 'What happens in this clip?', service: 'gemini', model: 'gtwy:chat:fast', attachments: [{ url: 'https://cdn.example.com/clip.mp4', type: 'video' }] })
```

END OF PAGE
