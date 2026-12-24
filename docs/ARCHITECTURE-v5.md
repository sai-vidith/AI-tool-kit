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

`eval/test-v5.js`: 71 end-to-end checks against a real server and MongoDB, with a mock LLM and a
fake Telegram/WhatsApp API. `eval/test-v4.js` (38) and `npm run test:rules` (24) still pass.

## Startups like yours (services/similarStartups.js)

Retrieval over a cited library, not prediction. `data/companies.json` holds hand-written summaries
(how they started, first customers, lessons, outcome) where every entry links its sources;
`scripts/import-wikidata.js` adds Indian companies from Wikidata (CC0) for breadth. Ranking is
TF-IDF with cosine similarity, a small synonym table (UAV → drone, kirana → grocery) and boosts for
the same track and sector. Each match says which words it shares. Failures come back in their own
list. Data we do not use: Crunchbase (no redistribution) and non-commercial datasets.

## Founder tools (services/founderTools.js, routes/founderTools.js)

- Costs: a template per track; official fees pre-filled with their source (patent ₹1,600 and
  examination ₹4,000 for startups, trademark ₹4,500 per class, DGCA Form D-1 ₹100, Udyam free).
  The AI fills only blank amounts and marks them as estimates. Runway = (cash − one-time) ÷ monthly.
- Co-founders: weighted scores (time, role, risk, capital, expertise, network, idea) → a suggested
  split, plus vesting advice and a founders' agreement checklist.
- Running the company: compliance calendar for private limited companies, LLPs and
  proprietorships, plus GST, TDS, advance tax, EPF (20+ staff) and ESI (10+ staff), each with its law.
- Mergers: fast-track (s.233), regular (s.230-232), share purchase and asset transfer, and a
  readiness checklist.
- Latest updates (services/lawWatch.js): official pages are fetched once a day (LAW_WATCH=1),
  their visible text hashed (dates and counters stripped), and changes recorded. Journey links to a
  changed page show "Updated <date>". Nothing is rewritten automatically; a person reviews it.

## Do it yourself (v5.2)

Most early founders can't or don't want to pay a CA for every filing. Founder tools now opens on
**Do it yourself**:

- `services/diyGuides.js`: 12 filing guides (Udyam, GST registration, nil GST return by SMS, GST
  returns, provisional patent, trademark, FSSAI, ITR, DIR-3 KYC, delayed-payment claim, company
  incorporation, audit). Each lists every document up front, the steps on the official portal, time,
  fee, common mistakes, what reference to save, and a label: safe to do yourself, do it carefully,
  or get a professional (incorporation and the statutory audit).
- Due dates are worked out from the journey's `filing` profile (form, GST scheme, staff, TDS) for
  the next 90 days. Founders mark each one filed with its ARN/SRN.
- `services/dueReminders.js` (DUE_REMINDERS=1): once a day, pushes filings due in 3 days or tomorrow to
  every linked Telegram/WhatsApp chat; each reminder is sent once.
- Get paid: the MSMED Act 45-day invoice clause with the Udyam number, the section 16 interest
  calculator (compound, monthly rests, 3x the RBI bank rate), and the ODR/TReDS steps.
- Help near me: CSC, DIC, MSME Champions, Startup India, incubators, TReDS, plus a one-page brief PDF
  (`documents.brief`) so one visit or one paid hour goes further.

## Your data and backups

- `GET /api/account/export`: everything held about the signed-in user (every collection with a
  `userId` or `createdBy` field, found automatically), with passwords, tokens and keys removed.
- `DELETE /api/account` with the password and `confirm: "DELETE"`: erases the account and all of
  that data, and unlinks chats. The Account page in the app does both (DPDP Act, 2023).
- `scripts/backup.js`: all collections to a gzipped JSON-lines file on the machine that runs it.
  Atlas free clusters have no backups, so run it on your own computer on a schedule. Never put the
  file in the repository or a public CI artifact: it holds user data.

## Loan-ready pack

`services/loanPack.js` matches the founder's numbers to PM Mudra Yojana (Shishu to Tarun Plus),
PMEGP (own contribution 5-10%, subsidy 15-35% by category and area, ₹50 lakh / ₹20 lakh caps) and
CGTMSE (collateral-free guarantee), lists the documents each asks for, and projects 3 years of
sales, profit, EMI and DSCR. `documents.loan` turns it into a project report draft (PDF); chat `loan`
sends it.

## Telugu and Hindi, voice notes

- `services/i18n.js`: chat help and language-switch text are translated by hand; everything else
  (task titles, reasons, guides, replies) is machine-translated once and cached in `translations`.
  Translator: `TRANSLATE_URL` (your own IndicTrans2 server, MIT) if set, else the LLM. Commands,
  links, amounts and form names are kept as they are. Failure shows English, never a blank.
- Questions are answered by the LLM directly in the chat's language (no second translation).
- `services/speech.js`: voice notes on Telegram and WhatsApp become text through `ASR_URL` (any
  OpenAI-compatible speech server you run, e.g. faster-whisper or an IndicConformer wrapper) or
  Groq's hosted Whisper. The bot shows "Heard: ..." so the founder can see what it understood.
- Web app: a language picker in the sidebar; the journey (stage names, goals, tasks, next step)
  comes back translated with `?lang=te|hi`. The rest of the web UI is English for now.
