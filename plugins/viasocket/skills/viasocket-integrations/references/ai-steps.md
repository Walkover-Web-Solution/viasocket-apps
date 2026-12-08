# AI on viaSocket, and steps that wait

Back to the skill: ../SKILL.md

Contents: Where each AI thing lives; Which action, in a flow; Every AI built-in, as a step; A step that waits; Example: sort support tickets, cheaply; Finished when

AI as one step of a flow. The skill’s map names every other AI capability and its page; the table below adds the two
cases it does not settle.

## Where each AI thing lives

| the product or the workflow needs… | read |
| --- | --- |
| AI behind a feature with no conversation (a "Summarise" button that answers in the same request): Run AI Model as the one step of a webhook flow answers the call with that step’s return; the AI API’s `delivery: "sync"` answers too and adds threads, attachments and tools | this page, or https://viasocket.com/docs/ai.md |
| the same AI on the user’s own Claude account (their login token or API key, connected once as the Claude Connector app), in the product or as a step of a flow | https://viasocket.com/docs/ai/claude-account.md |

## Which action, in a flow

| the step must… | use | the result |
| --- | --- | --- |
| write, summarise, extract or classify text, and the next step needs it now | Run AI Model (`Run_AI_Model`) | in the same run: `content` (text, or JSON text with `response_type: "json_object"`), `model`, `credits_used` |
| the same work at half the price, when nobody is waiting for the answer, or when the AI may take longer than a minute | Run AI Model in Background (`Run_AI_Model_in_Background`) | later: the run stops at this step and continues when the reply arrives: `content`, `model`, `credits_used` |
| answer yes or no, pick one of the options you name, or give a score, with how sure it is, now (it does not wait, and is not the cheaper path) | Decision Maker (`Decision_Maker`) | in the same run: `answers.<name>.answer` and `confidence`, one per question |
| create or edit an image | AI Image Generator (`AI_Image_Generator`) | later, like Run AI Model in Background |
| wait for a person to approve, reject or choose | Send Approval Email (`Send_Approval_Email`, app `email`, not AI) | later: the run stops at this step and continues with the person’s reply |
| translate or summarise a text, turn loose text into JSON fields, transcribe audio, turn an image and a sound into a video | the matching row in the table below | in the same run |

- **Run AI Model** takes `query` (the text and the ask), `prompt` (standing instructions) and `reasoning` (`low`,
  `medium`, `high`); send `response_type: "json_object"` with `response_json_structure` when the next step reads
  fields rather than prose.
  Its page: https://viasocket.com/docs/viasocket-utilities/run-ai-model.md.
- **Run AI Model in Background** takes one `query` and nothing else: no `prompt`, no JSON mode, so the instruction
  goes inside the query and the reply is text.
  Its page:
  https://viasocket.com/docs/viasocket-utilities/run-ai-model-in-background.md.
  With no flow, the product’s backend gets the same half price by sending many messages in one call: https://viasocket.com/docs/ai/batch.md.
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

## Every AI built-in, as a step

The plugs the catalog tags AI (some are also under Documents or Network on built-in-actions.md), plus the two utilities AI actions, live. Each name links to its page.

| Built in | Use it to | app slug · key · version | `action_id` |
| --- | --- | --- | --- |
| [Run AI Model](https://viasocket.com/docs/viasocket-utilities/run-ai-model.md) | Write, classify, extract, read a page it is given a URL for, or search the web; the prompt decides the job. | `viasocket-utilities` · `Run_AI_Model` · `v5` | `rowskkqydb6f` |
| [Run AI Model in Background](https://viasocket.com/docs/viasocket-utilities/run-ai-model-in-background.md) · waits: `async` | The same job at a lower price when the reply can come later; the run continues from the next step when it does. | `viasocket-utilities` · `Run_AI_Model_in_Background` · `v1` | `rowhjikegc45` |
| [AI Image Generator](https://viasocket.com/docs/image-generator/ai-image-generator.md) · waits: `async` | Create or edit images with AI | `image-generator` · `AI_Image_Generator` · `v8` | `rowmjzkcfmmx` |
| [Convert to JSON](https://viasocket.com/docs/json_converter/convert-to-json.md) | Converts text or key-value inputs into a structured format usable by other tools. | `json_converter` · `Convert_to_JSON` · `v4` | `row54shumutg` |
| [Extract Website Data](https://viasocket.com/docs/WebScrapingOrCrawling/extract-website-data.md) | Extract data from a website and return it in specified formats. | `WebScrapingOrCrawling` · `Extract_Website_Data` · `v21` | `rowgwfy8tllu` |
| [Decision Maker](https://viasocket.com/docs/decisionmaker/decision-maker.md) | Evaluate input using configured yes/no, choice, or score questions and return decisions with confidence. | `decisionmaker` · `Decision_Maker` · `v4` | `row1yu6cpp0q` |
| [Add Audio to Image](https://viasocket.com/docs/audio-image/add-audio-to-image.md) | Combine an image and an audio track to create a video. | `audio-image` · `Add_Audio_to_Image` · `v4` | `rowyks7n6hdh` |
| [LinkedIn Profile Scraper](https://viasocket.com/docs/linkdinscraper/linkedin-profile-scraper.md) · waits: `async` | Extract key fields (name, headline, company, location, experience, education, image) from a public LinkedIn p… | `linkdinscraper` · `LinkedIn_Profile_Scraper` · `v4` | `rowj60i92jbu` |
| [Resume Parser](https://viasocket.com/docs/resumeinbuilt/resume-parser.md) · waits: `async` | Extract a candidate's name, contact info, skills, work experience, and education from a resume or CV (PDF, DO… | `resumeinbuilt` · `Resume_Parser` · `v6` | `row82cu6u8sb` |
| [Summarize Text](https://viasocket.com/docs/text_summarizer/summarize-text.md) | Create a concise summary of the provided text. | `text_summarizer` · `Summarize_Text` · `v3` | `row1z1uega4f` |
| [Transcribe Audio](https://viasocket.com/docs/speech-to-text/transcribe-audio.md) | Convert an audio file into a transcript with tone, a short summary, and key points. | `speech-to-text` · `Transcribe_Audio` · `v10` | `rowchi48nmy6` |
| [Translate Text](https://viasocket.com/docs/text_translater/translate-text.md) | Translates the provided text into the selected language. | `text_translater` · `Translate_Text` · `v3` | `rowcyx7qgysg` |

Run one that does not wait from code like any action (actions-and-events.md, "Flow or enabled app"),
or any of them as a step of an automation (https://viasocket.com/docs/automations.md).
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
  text, https://viasocket.com/docs/automations.md); when the run stops at a waiting step, the call ends before the reply exists (a `delay`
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
(https://viasocket.com/docs/automations.md); for the product’s own automations the same steps go through Save Steps on my-automations.md.

## Finished when

- The job named the action by this page’s tables, and the report says why.
- A step that waits was followed by the step that uses or delivers its reply, never read in the same step.
- One real run showed the reply in the run history, not only the placeholder.

END OF PAGE
