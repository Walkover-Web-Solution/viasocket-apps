# AI in the product: files the user attaches

Part of ../ai.md: read that page first. It has the module (`askAi`) and the fields of a call.

A user can send images, video, audio, PDFs and documents with a message: put them in `attachments`, by URL. The
product uploads the file where it keeps files and passes a public `https` link, or a pre-signed one that is still valid.

- `url`: `https` only, up to 2000 characters, answering without a login.
- `type`: `image`, `video`, `audio`, `pdf` or `file` (any other document: Word, Excel, PowerPoint, CSV, text). Leave it out and viaSocket works it out from the file.
- Images, PDFs and documents: the models of every provider that take that kind (vision models for images; a model that cannot read a document gets it as text). Video: Gemini models only, so send `service: "gemini"` and a Gemini `model` with it. Audio: Gemini models. The prompt, the tools and the history work as usual.

```js
await askAi(userId, { thread_id: 'support-7f3a9c', message: 'What happens in this clip?', service: 'gemini', model: 'gemini-3.1-pro-preview', attachments: [{ url: 'https://cdn.example.com/clip.mp4', type: 'video' }] })
```

END OF PAGE
