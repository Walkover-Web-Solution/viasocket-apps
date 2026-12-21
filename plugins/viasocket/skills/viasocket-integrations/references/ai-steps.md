# AI on viaSocket, and steps that wait

Back to the skill: ../SKILL.md

Contents: Where each AI thing lives; Which action, in a flow; One action for each job; The AI actions, as a step; A step that waits; Example: sort support tickets, cheaply; Finished when

AI as one step of a flow. The skill’s map names every other AI capability and its page; the table below adds the two
cases it does not settle.

## Where each AI thing lives

| the product or the workflow needs… | read |
| --- | --- |
| AI behind a feature with no conversation (a "Summarise" button that answers in the same request): Run AI Model as the one step of a webhook flow answers the call with that step’s return; the AI API’s `delivery: "sync"` answers too and adds threads, attachments and tools | this page, or docs/ai.md |

## Which action, in a flow

| the step must… | use | the result |
| --- | --- | --- |
| write, summarise, extract or classify text, and the next step needs it now | Run AI Model (`Run_AI_Model`) | in the same run: `content` (text, or JSON text with `response_type: "json_object"`), `model`, `requested_model`, `credits_used` |
| the same work at half the price, when nobody is waiting for the answer, or when the AI may take longer than a minute | Run AI Model in Background (`Run_AI_Model_in_Background`) | later: the run stops at this step and continues when the reply arrives: `content`, `model`, `credits_used` |
| answer yes or no, pick one of the options you name, or give a score, with how sure it is, now (it does not wait, and is not the cheaper path) | Decision Maker (`Decision_Maker`) | in the same run: `answers.<name>.answer` and `confidence`, one per question |
| wait for a person to approve, reject or choose | Send Approval Email (`Send_Approval_Email`, app `email`, not AI) | later: the run stops at this step and continues with the person’s reply |
| summarise, translate or turn text into JSON, transcribe audio, or read a resume, a PDF or an image | Run AI Model, as “One action for each job” below says | in the same run, like any Run AI Model step |
| any other AI job (an image, a video, a web page’s data) | the matching row in the table below, else built-in-actions.md | as that action’s page says |

- **Run AI Model** takes `query` (the text and the ask), `prompt` (standing instructions) and `reasoning` (`low`,
  `medium`, `high`); send `response_type: "json_object"` with `response_json_structure` when the next step reads
  fields rather than prose. `attachments` (“File URLs”) takes up to 10 https links to files the model reads with
  the query (an image, a PDF, an audio file, a document), as a comma-separated list or a JSON array; each must open
  without a login, and the file type is worked out from the file.
  `model_task` picks the model by the kind of job, not by name: a task from GTWY’s Model Tags page,
  https://gtwy.ai/resources/features-stack/model-tags.md (the field’s options are read from it); `default` or left
  out keeps the model the step has always used. `model_tier` is a level from the same page (`fast` cheapest, `best`
  strongest, `balanced` when left out); `model_service` is one of its services and counts only with a `model_task`.
  Together they are that page’s `gtwy:<task>[:<level>]` tag: the action has no `model` input. For short structured
  work (a label, a few fields, a yes or no), send a `model_task` with `model_tier: "fast"`. The result’s `model` is
  the model that ran, `requested_model` the tag asked for.
  Its page: https://viasocket.com/docs/viasocket-utilities/run-ai-model.md.
- **Run AI Model in Background** takes one `query` and nothing else: no `prompt`, no JSON mode, so the instruction
  goes inside the query and the reply is text.
  Its page:
  https://viasocket.com/docs/viasocket-utilities/run-ai-model-in-background.md.
  With no flow, the product’s backend gets the same half price by sending many messages in one call: docs/ai/batch.md.
- **Decision Maker** takes `user_message` (the text to judge), `question_type` (`noul`: yes or no, spelled so; `choice`: pick
  one; `score`: a number on a scale), `question_count` and `questions`. `questions` holds, for question number i,
  `q<i>_key` (a short name with no spaces; the result appears under it), `q<i>_instructions` (the question) and,
  for `choice` or `score`, `q<i>_criteria` (an object: option name → when to pick it; or level number → what it
  means). The result is `answers.<that name>` with `answer`, `confidence` and, for yes or no, `probability_yes`:
  there `answer` is `"Yes"` or `"No"` and `confidence` is how sure it is of that answer (a `No` at
  `probability_yes` 0.25 has `confidence` 0.75).
  Made for sorting tickets, routing leads and flagging risk: the next step branches on the decision instead of
  parsing prose. Its
  page: https://viasocket.com/docs/decisionmaker/decision-maker.md.

## One action for each job

Summarising, translating, turning text into JSON, transcribing audio and reading a resume or a PDF are one job for
one AI model: ask for it in the prompt. In a flow the step is Run AI Model; in product code it is `ai.send`
(docs/ai.md). The older one-job actions for these (Summarize Text, Translate Text, Convert to JSON, Transcribe audio,
Resume parser) keep working in flows that already use them, but new work uses the action in this table.

| the job | in a flow: Run AI Model | in product code: `ai.send` |
| --- | --- | --- |
| summarise a text | `query`: the text; `prompt`: how long and for whom | `message`: the text; `prompt`: how long and for whom |
| translate a text | `query`: the text; `prompt`: the target language | `message`: the text; `prompt`: the target language |
| turn loose text into JSON fields | `query`: the text; `response_type: "json_object"` with `response_json_structure` | `message`: the text; `responseType: "json_schema"` with `jsonSchema` |
| transcribe audio | `attachments`: the audio file’s https URL; `query`: “Transcribe this recording.” | `attachments: [{ url }]`; `message`: “Transcribe this recording.” |
| read a resume, a PDF or an image into fields | `attachments`: the file’s https URL; JSON output as above | `attachments: [{ url }]`; `responseType: "json_schema"` with `jsonSchema` |
| decide something, with how sure it is | Decision Maker (above), not Run AI Model | the same Decision Maker action, run from code as the next section says |

## The AI actions, as a step

The AI actions to use, live from the catalog. Each name links to its page.

| Built in | Use it to | app slug · key · version | `action_id` |
| --- | --- | --- | --- |
| [Run AI Model](https://viasocket.com/docs/viasocket-utilities/run-ai-model.md) | Write, classify, extract, read a page it is given a URL for, or search the web; the prompt decides the job. | `viasocket-utilities` · `Run_AI_Model` · `v7` | `rowskkqydb6f` |
| [Run AI Model in Background](https://viasocket.com/docs/viasocket-utilities/run-ai-model-in-background.md) · waits: `async` | The same job at a lower price when the reply can come later; the run continues from the next step when it does. | `viasocket-utilities` · `Run_AI_Model_in_Background` · `v1` | `rowhjikegc45` |
| [AI Image Generator](https://viasocket.com/docs/image-generator/ai-image-generator.md) · waits: `async` | Create or edit images with AI | `image-generator` · `AI_Image_Generator` · `v8` | `rowmjzkcfmmx` |
| [Extract Website Data](https://viasocket.com/docs/WebScrapingOrCrawling/extract-website-data.md) | Extract data from a website and return it in specified formats. | `WebScrapingOrCrawling` · `Extract_Website_Data` · `v21` | `rowgwfy8tllu` |
| [Add Audio to Image](https://viasocket.com/docs/audio-image/add-audio-to-image.md) | Combine an image and an audio track to create a video. | `audio-image` · `Add_Audio_to_Image` · `v4` | `rowyks7n6hdh` |

Every other built-in action, AI ones included, is on built-in-actions.md.

Run one that does not wait from code like any action (actions-and-events.md, "Run an action"),
or any of them as a step of an automation (docs/automations.md).
Which ones are paid, and the refusal when credits run out: built-in-actions.md.

## A step that waits

An action whose `pauses` is set (`async`: the app’s reply; `delay`: a set time; `intervention`: a person) ends the
run at that step. viaSocket keeps the run, and when the reply comes it continues from the next step; the waiting
step’s result, read at `context.res.<stepname>`, is then the reply.

- **In a test, the step answers at once with a placeholder.** Run AI Model in Background answers `message` ("Your
  request has been queued…"), `batch_id`, and the reply’s keys empty (`content`, `model`, `credits_used`); another
  waiting action answers its own placeholder. Map the next step from the reply’s keys; the values are real in a real
  run, and the run history shows them.
- **The caller gets no result.** A webhook flow answers its caller with the last step’s return (or a `customResponse`
  text, docs/automations.md); when the run stops at a waiting step, the call ends before the reply exists (a `delay`
  answers its caller at once: `200` with the text `Flow delayed`; `async` answers `200`
  `{"success":true,"message":"Flow is currently paused, waiting for this step to complete."}`, and `intervention` the same
  with `…waiting for human intervention.`). A step after it
  carries the reply out: a call to the product’s own endpoint (`axios.post` in the step’s code), or a write to an app.
- **A wait is not a timeout.** 58 seconds is the limit of one run’s code; a waiting step is outside it. Never sleep
  or poll in a step.

Actions that are not AI wait the same way. **Send Approval Email** of the Email app (`email`, key
`Send_Approval_Email`, `action_id` `row397b6n1dt`; `intervention`) emails a person a message with buttons; the button
they press is the reply, and the run continues with it, https://viasocket.com/docs/email/send-approval-email.md. Delay ("Pause Workflow",
`delay`) waits a set time: https://viasocket.com/docs/viasocket-utilities/pause-workflow.md. Any other action that waits says so on its
page and in `pauses` of the action listing.

## Example: sort support tickets, cheaply

The product POSTs each ticket to the flow. The AI’s reply arrives later; the second step hands it to the product.

```js
const classify = `
return await runAiInBackground({ inputData: {
  query: "Classify this support ticket as billing, bug or question. Reply with the one word only.\\n\\n" + (context?.req?.body?.text || "")
}})`

const deliver = `
const category = (context?.res?.classify?.content || "").trim()
if (context?.res?.classify?.error || !category) return { skipped: true } // empty in a test: the reply is real only in a run
return await axios.post("https://your-product.com/api/tickets/" + context?.req?.body?.id + "/category", {
  category
}, { headers: { "x-key": "<key>" } })` // <key>: a key the product made for this flow; step code lives on viaSocket, so never a viaSocket secret here

await saveSteps(token, scriptId, [
  { stepname: 'classify', code: classify, service_action_functions: [{ name: 'runAiInBackground', auth_id: 'NoAuth', action_id: 'rowhjikegc45' }] },
  { stepname: 'deliver', code: deliver, service_action_functions: [] }
])
```

The same flow with Run AI Model in place of Run AI Model in Background answers the POST with the category in the
same call, at twice the price: choose by whether someone is waiting. `saveSteps` is the automations module’s call
(docs/automations.md); for the product’s own automations the same steps go through Save Steps on my-automations.md.

## Finished when

- The job named the action by this page’s tables, and the report says why.
- A step that waits was followed by the step that uses or delivers its reply, never read in the same step.
- One real run showed the reply in the run history, not only the placeholder.

END OF PAGE
