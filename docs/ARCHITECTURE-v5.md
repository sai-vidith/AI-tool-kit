# v5: the journey, documents on demand and the chat bot

v5 turns each idea tab into a guided path from the first sketch to a running MSME.

## Journey (models/Journey.js, services/journeyService.js, routes/journey.js)

- Seven stages: ideation, research, validate, build, protect, launch, grow. Each one ends with a
  checkpoint: go on, change course (back to research, evidence kept) or stop.
- Four tracks: hardware, software, local shop or service, existing MSME. The track is detected
  from the idea (rules) and can be changed; finished tasks survive a change of track.
  Existing businesses start at "launch"; earlier stages are skipped, not hidden.
- Flags add compliance steps: drone (DGCA type certificate, registration, pilot certificates,
  import rules), electronics (BIS registration), food (FSSAI). Every legal or money step links to
  the official source.
- Tasks are the founder's ("you") or an agent's. Agent tasks are drafted by the LLM and fall back
  to rule-based drafts; AI drafts are labelled as drafts to check. One LLM call per journey adds up
  to 2 idea-specific tasks per stage.
- Workspace modules tick tasks off by themselves (the website task is done when the website is).
- The next best step is computed, never stored: the first open founder task of the active stage,
  else the next agent task, else the checkpoint.
- The evidence log records findings against assumptions (supports, goes against, unclear) and is
  the training data for later "startups like yours" models (opt-in only).

## Documents (services/documents.js)

Pitch deck (.pptx, pptxgenjs) and one-page plan (.pdf, pdfkit), built from the idea, journey and
evidence with no LLM call, so they take about a second and never invent traction: empty parts say
[add]. Signed 24-hour links (`/files/<token>`, HMAC) let the chat bot hand files over without a login.

## Chat bot (services/chatBot.js, routes/bots.js)

Telegram (webhook or long polling) and WhatsApp Cloud API share one handler. See docs/CHAT-BOT.md.

## Tests

`eval/test-v5.js`: 54 end-to-end checks against a real server and MongoDB, with a mock LLM and a
fake Telegram/WhatsApp API. `eval/test-v4.js` (38) and `npm run test:rules` (24) still pass.
