# AI in the product: which model for which job

Part of ../ai.md: read that page first. It has the module (`askAi`) and the fields of a call.

`model` takes a **tag**: the kind of job. viaSocket’s AI service runs the best model it has for that job today, on the
provider in `service`, and skips a model that lacks what the call needs (tools, images). A model name retires one day;
a tag does not, so code written on a tag keeps working and gets the better model when one arrives.

- **Form**: `gtwy:<task>:fast` (the cheapest that does it), `gtwy:<task>` (balanced), `gtwy:<task>:best` (the strongest).
  `@<version>` pins a month’s list (`gtwy:chat@2026-11`); without it the latest applies.
- **Tasks**: `classification`, `extraction`, `summarization`, `translation` (short, structured work), `chat` (an
  assistant), `agent` (tools, many steps), `writing`, `coding`, `reasoning` (rules that interact, judgement), `vision`
  (images), `media`, `auto` (let it decide). Unknown tag or level: 400, and the reply lists the tags.
- **`service` is optional with a tag** (`openai`, `anthropic`, `gemini`): the tag picks the model, `service` the
  provider; left out, viaSocket’s AI service picks the provider (OpenAI today). Name it when sending `apikey`, and
  always with a model name.
- **Start at `:fast`, per call**, not one tag for the whole product. Most AI behind a feature is short and structured
  (a label, a few fields, a yes/no, a one-line reply) and `:fast` gets it right in seconds at a twentieth of the
  balanced price. Move to the plain tag only when a run on real input came back wrong, and say which call needed it;
  `:best` only for high-stakes or long work. Each job its own tag: triage on `gtwy:classification:fast`, refund
  decisions on `gtwy:reasoning`.
- **Which model ran**: the stream’s `start` event, the websocket answer and the webhook answer carry `model` (the
  model) and `requested_model` (the tag). The sync reply carries neither.
- A model name still works in `model` (`gpt-6-luna`, `claude-sonnet-5-5`), for a product that must run one exact model.

What each level runs today (checked 2026-12-05 through this API, every tag and level; price = the provider’s list
price per 1M tokens, input / output):

| Level | `openai` | `anthropic` | `gemini` |
| --- | --- | --- | --- |
| `:fast`, every task | `gpt-6-luna` (0.10 / 0.50) | `claude-haiku-5-5` (0.10 / 0.50) | `gemini-3.1-flash-lite` |
| plain, the four short tasks (`classification`, `extraction`, `summarization`, `translation`) | `gpt-6-luna` | `claude-haiku-5-5` | `gemini-3.1-flash-lite` |
| plain, `chat`, `agent`, `auto`, `writing`, `coding`, `vision`, `media` | `gpt-6.1-terra` (1 / 5) | `claude-sonnet-5-5` (2 / 10) | `gemini-4-hydrogen` (`media`: `gemini-3.8-flash`, 0.75 / 3.75) |
| plain, `reasoning` | `gpt-5.5` | `claude-opus-4-8` | `gemini-2.5-pro` |
| `:best`, the four short tasks | `gpt-6.1-terra` | `claude-sonnet-5-5` | `gemini-4-hydrogen` |
| `:best`, every other task | `gpt-6.2-sol` | `claude-opus-5-5` (4 / 20) | `gemini-4-neon` |

- Every tier above answered text and the `json_schema` object through this API (a complaint check, 2–4 s on `:fast`,
  3–5 s on `:best`).

END OF PAGE
