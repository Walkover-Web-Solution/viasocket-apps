# AI in the product: which model for which job

Part of ../ai.md: read that page first. It has the module (`askAi`) and the fields of a call.

`model` takes a **tag**: the kind of job. viaSocket’s AI service runs the best model it has for that job today, on the
provider in `service`, and skips a model that lacks what the call needs (tools, images). A model name retires one day;
a tag does not, so code written on a tag keeps working and gets the better model when one arrives.

- **Form**: `gtwy:<task>:fast` (the cheapest that does it), `gtwy:<task>` (balanced), `gtwy:<task>:best` (the strongest).
  `@<version>` pins a month’s list (`gtwy:chat@2026-11`); without it the latest applies.
- **Tasks, levels and services** are GTWY’s, and change there: the current list, with what each task is for, is
  https://gtwy.ai/resources/features-stack/model-tags.md. An unknown task or level is refused with 400, and the
  reply lists the tags.
- **`service` is optional with a tag**: the tag picks the model, `service` the provider (one of the services on that
  page); left out, viaSocket’s AI service picks the provider. Name it when sending `apikey`, and always with a model
  name.
- **Start at `:fast`, per call**, not one tag for the whole product. Most AI behind a feature is short and structured
  (a label, a few fields, a yes/no, a one-line reply) and `:fast` gets it right in seconds for far fewer credits.
  Move to the plain tag only when a run on real input came back wrong, and say which call needed it; `:best` only for
  high-stakes or long work. Each job its own tag: triage on `gtwy:classification:fast`, refund decisions on
  `gtwy:reasoning`.
- **Which model ran**: the stream’s `start` event and the webhook answer carry `model` (the model) and
  `requested_model` (the tag). The sync reply carries neither.
- A model name still works in `model`, for a product that must run one exact model. Which model each tag and level
  runs today is on the same GTWY page.

END OF PAGE
