# viaSocket skill · built-in actions

Back to the skill: ../SKILL.md

The function named here, `listActions`, is in the module of https://viasocket.com/docs/apps-api.md

Actions viaSocket runs itself, so the product needs no second service for them: an AI call, a wait, a translation,
a PDF, a currency rate.

- **No sign-in for most:** send `NoAuth` as the `auth_id` when enabling the app and in a step's `service_action_functions` (a step without one is refused).
  A row noted "needs a connection" is connected like any other app.
- **A row that waits** (`pauses` in the listing: `delay` a set time, `async` the app’s reply, `intervention` a
  person) runs only as a step of an automation (https://viasocket.com/docs/automations.md): the run stops there and goes on
  when the wait ends. Run any other from code like any action (actions-and-events.md, "Flow or
  enabled app").
- **A paid action** (its result carries `credits_used`: Run AI Model, translation, currency, web data) run through an
  enabled app (`runAction`) is refused with 402 while the workspace’s plan or the project is out of credits
  (`Plan credits are exhausted…` or `…credits limit for the billing period…`). Do not retry it. A flow that holds a
  paid action does not run then either: its webhook still answers 200 `Flow Queued`; other starts get 402.
- **Which AI action suits which job,** and how a waiting step hands its reply on:
  ai-steps.md.

## Utilities

| Built in | Use it to | app slug · key · version | `action_id` |
| --- | --- | --- | --- |
| [Run AI Model](https://viasocket.com/docs/viasocket-utilities/run-ai-model.md) | Write, classify, extract, read a page it is given a URL for, or search the web; the prompt decides the job. | `viasocket-utilities` · `Run_AI_Model` · `v5` | `rowskkqydb6f` |
| [Run AI Model in Background](https://viasocket.com/docs/viasocket-utilities/run-ai-model-in-background.md) · waits: `async` | The same job at a lower price when the reply can come later; the run continues from the next step when it does. | `viasocket-utilities` · `Run_AI_Model_in_Background` · `v1` | `rowhjikegc45` |
| [Delay ("Pause Workflow")](https://viasocket.com/docs/viasocket-utilities/pause-workflow.md) · waits: `delay` | Wait a fixed time before the next step. | `viasocket-utilities` · `Pause_Workflow` · `v32` | `row6hurrxf00` |
| [Memory](https://viasocket.com/docs/memory/memory.md) · needs a connection | Keep a value between runs (key-value storage): the last id seen, a counter, a setting. Not AI memory (https://memory-api.viasocket.com/guide.md). | `memory` · `Memory` · `v3` | `rown00e31rlb` |
| [Send SMS](https://viasocket.com/docs/sms/send-sms.md) · needs a connection | Send an SMS to a phone number. | `sms` · `Send_SMS` · `v14` | `row7kkf59dv5` |

## AI

| Built in | Use it to | app slug · key · version | `action_id` |
| --- | --- | --- | --- |
| [AI Image Generator](https://viasocket.com/docs/image-generator/ai-image-generator.md) · waits: `async` | Create or edit images with AI | `image-generator` · `AI_Image_Generator` · `v8` | `rowmjzkcfmmx` |
| [Decision Maker](https://viasocket.com/docs/decisionmaker/decision-maker.md) | Evaluate input using configured yes/no, choice, or score questions and return decisions with confidence. | `decisionmaker` · `Decision_Maker` · `v4` | `row1yu6cpp0q` |
| [Add Audio to Image](https://viasocket.com/docs/audio-image/add-audio-to-image.md) | Combine an image and an audio track to create a video. | `audio-image` · `Add_Audio_to_Image` · `v4` | `rowyks7n6hdh` |
| [Transcribe Audio](https://viasocket.com/docs/speech-to-text/transcribe-audio.md) | Convert an audio file into a transcript with tone, a short summary, and key points. | `speech-to-text` · `Transcribe_Audio` · `v10` | `rowchi48nmy6` |
| [Translate Text](https://viasocket.com/docs/text_translater/translate-text.md) | Translates the provided text into the selected language. | `text_translater` · `Translate_Text` · `v3` | `rowcyx7qgysg` |

## Business / Government Services

| Built in | Use it to | app slug · key · version | `action_id` |
| --- | --- | --- | --- |
| [Convert Currency](https://viasocket.com/docs/converter/convert-currency.md) | Convert amount at current rate | `converter` · `Convert_Currency` · `v3` | `rowk8wy7wf92` |
| [Get GST Details](https://viasocket.com/docs/giddh_gst/get-gst-details.md) | Look up the GST registration details of a GSTIN. | `giddh_gst` · `Get_GST_Details` · `v3` | `rownt5yjerdb` |

## Documents / Data Parsing

| Built in | Use it to | app slug · key · version | `action_id` |
| --- | --- | --- | --- |
| [Convert HTML to PDF](https://viasocket.com/docs/pdf_generator/convert-html-to-pdf.md) | Convert HTML input into a PDF file. | `pdf_generator` · `Convert_HTML_to_PDF` · `v7` | `rowez7rnrrsd` |
| [Convert to JSON](https://viasocket.com/docs/json_converter/convert-to-json.md) | Converts text or key-value inputs into a structured format usable by other tools. | `json_converter` · `Convert_to_JSON` · `v4` | `row54shumutg` |
| [Summarize Text](https://viasocket.com/docs/text_summarizer/summarize-text.md) | Create a concise summary of the provided text. | `text_summarizer` · `Summarize_Text` · `v3` | `row1z1uega4f` |

## Messaging

| Built in | Use it to | app slug · key · version | `action_id` |
| --- | --- | --- | --- |
| [Send WhatsApp Message](https://viasocket.com/docs/Send_WhatsApp_Message/send-whatsapp-message.md) · needs a connection | Send text, media, template, or bulk messages to a chosen WhatsApp contact or group. | `Send_WhatsApp_Message` · `Send_WhatsApp_Message` · `v1` | `rowoligs005m` |
| [Send WhatsApp Message](https://viasocket.com/docs/whatsapp/send-whatsapp-message.md) · needs a connection | Send text, media, template, or bulk messages to a chosen WhatsApp contact or group. | `whatsapp` · `Send_WhatsApp_Message` · `v17` | `row0e05l0i9o` |

## Network / Web

| Built in | Use it to | app slug · key · version | `action_id` |
| --- | --- | --- | --- |
| [Extract Website Data](https://viasocket.com/docs/WebScrapingOrCrawling/extract-website-data.md) | Extract data from a website and return it in specified formats. | `WebScrapingOrCrawling` · `Extract_Website_Data` · `v21` | `rowgwfy8tllu` |
| [LinkedIn Profile Scraper](https://viasocket.com/docs/linkdinscraper/linkedin-profile-scraper.md) · waits: `async` | Extract key fields (name, headline, company, location, experience, education, image) from a public LinkedIn p… | `linkdinscraper` · `LinkedIn_Profile_Scraper` · `v4` | `rowj60i92jbu` |
| [Resume Parser](https://viasocket.com/docs/resumeinbuilt/resume-parser.md) · waits: `async` | Extract a candidate's name, contact info, skills, work experience, and education from a resume or CV (PDF, DO… | `resumeinbuilt` · `Resume_Parser` · `v6` | `row82cu6u8sb` |

## Scripting

| Built in | Use it to | app slug · key · version | `action_id` |
| --- | --- | --- | --- |
| [Convert File](https://viasocket.com/docs/Url_builder/convert-file.md) | Convert file URLs to Base64 or Base64/Data URI to hosted files. | `Url_builder` · `Convert_File` · `v2` | `rowi0unfj54s` |

**Browser use for an AI agent** is not a catalog action: it is part of AI in the product, https://viasocket.com/docs/ai.md.

A step of an automation takes the `action_id`; code takes the key and version, as `listActions(userId, '<app slug>')` lists them (actions-and-events.md).

END OF PAGE
