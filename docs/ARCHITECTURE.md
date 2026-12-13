# AI Business Toolkit: how it works (v2, Dec 2026)

One prompt from a small-business owner → a published website, images, a marketing plan and an audit.

## The pipeline

```
 Owner ──POST /api/agents/website-generator/generate──► API (Express, JWT auth, rate limit)
                                                          │ creates Website (draft) + WebsiteContext
                                                          ▼
                                   ┌──────── Coordinator (services/agentCoordinator.js) ────────┐
                                   │  for each stage: run agent → timeout → retry w/ backoff     │
                                   │  record stageRuns + metrics; fail workflow with a reason    │
                                   └───────┬─────────────┬────────────────┬───────────────┬──────┘
                                           ▼             ▼                ▼               ▼
                                     Website agent   Image agent     Marketing agent  Analytics agent
                                     LLM: copy+SEO   upload > Pexels  LLM: channels,   static HTML audit
                                     → HTML/CSS/JS   > AI > stock     keywords, plan   (SEO, alt text…)
                                           │             │                │               │
                                           └─────────────┴──── WebsiteContext (MongoDB) ──┘
                                                  shared "blackboard" every agent reads/writes
                         status: GET /status/:id   metrics: GET /api/metrics   site: GET /site/:id
```

**Pattern names to use in the interview:** orchestrator (central coordinator) + specialised agents + shared
blackboard state. Agents are *workers*: they do one stage and return or throw. Only the coordinator decides
what runs next.

## Where the LLM is used (and where it is not)
| Stage | LLM? | What it does |
|---|---|---|
| Website | Yes (Groq, `GROQ_MODEL`, default `qwen/qwen3.8-27b`) | Writes hero, about, 3-5 services, SEO title/description/keywords as JSON. Code turns it into HTML/CSS/JS. Prompt forbids invented testimonials, prices, awards or statistics. |
| Images | No (search/generation APIs) | Owner's uploads first, then Pexels search, then Stability AI (if key), then a built-in curated set. Each image records its `source`. |
| Marketing | Yes | 3 channels with first actions, 5 content ideas, 8 local SEO keywords, 5-day plan. |
| Analytics | No | Deterministic checks on the generated HTML: title, meta description length, one H1, H2s, alt text, unreplaced placeholders, word count. |

`services/llm.js` wraps every LLM call: JSON mode, parse + required-key validation, retry on 429/5xx/timeouts/invalid
JSON with exponential backoff, metrics (calls, latency, tokens, failures). If it still fails, the agent uses a template
and marks the output `source: 'fallback'`, so nothing pretends to be AI output when it isn't.

## What changed from v1 (be honest about this; it's a good story)
v1 was built in a hackathon. When I rebuilt and tested it end to end in Dec 2026, the workflow **never completed**.
Bugs found and fixed:
1. **Three overlapping triggers.** Stages were started by events, by agents polling a notification list every 5 s, *and*
   by two `setTimeout`s. Stages ran twice or were skipped. → One coordinator owns the sequence (v2).
2. **Saving a read-only object.** `getContext()` returns a Mongoose `.lean()` object; write paths called `.save()` on it
   → crash. → `getContextDoc()` for writes.
3. **Duplicate insert.** The route created the Website, then the agent inserted another with the same `_id` (E11000).
   → update-or-create.
4. **Mongoose `type` key trap.** `generatedImages: [{ type: String, url: String }]` made Mongoose treat the array as
   `[String]`, so every image save failed. → `type: { type: String }`.
5. **Decommissioned model.** Every call used `llama3-8b-8192`, which Groq retired, so everything silently fell back to
   templates. → model from `GROQ_MODEL`.
6. **Only the first service image was filled**; cards 2..n kept `{{SERVICE_n_IMAGE_PLACEHOLDER}}`.
7. **Made-up numbers.** Analytics returned `Math.random()` load times and fake GA IDs; marketing returned a fixed
   "ROI 200-300%". → real HTML checks, LLM plan, no invented figures. Fake testimonials removed from prompts.
8. `/api/health` was shadowed by the public `/:username/:businessname` route; an unauthenticated debug route listed users.

## The Docker / Redis / "MCP registry" part
`agents/runner.js`, `agents/registry.js` and the Dockerfiles describe a version where each agent runs in its own
container, registers in Redis with heartbeats, and pulls tasks from a Redis list (BLPOP). **That path does not run
today**: `runner.js` does `new WebsiteAgent()`, but the agent modules export `{ router, agent }`, and only the voice-bot
agent has `processTask`. The server you demo runs all agents in one Node process. Say it like this:
> "The demo runs the agents in one process behind a coordinator. I also designed a distributed version: a registry
> with heartbeats in Redis and a task queue per agent type. The next step is to wire each agent's `process` function
> into that runner so stages can scale independently."

## Likely questions and short answers
- **Why an orchestrator and not agents calling each other?** One place knows the order, retries and failures, so a
  run is predictable and debuggable. v1 had agents triggering each other and it raced.
- **What if a stage fails?** Up to 3 attempts with 2 s / 4 s backoff and a 120 s timeout each; then the workflow is
  marked failed with the reason, and completed stages are skipped on resume.
- **How do you stop bad LLM output?** JSON mode + parse + required keys, retry, then a labelled fallback. Prompt rules
  against invented facts. Evaluation measures JSON validity and content checks.
- **Why MongoDB?** Each agent writes a differently shaped document section; a flexible document per website fits.
- **How would it scale?** Move stages onto a queue (Redis/BullMQ or Pub/Sub), run agent workers separately, keep
  the coordinator as a state machine in the DB, object storage for images.
- **Security:** JWT on all API routes, owner check on status, rate limiting, upload type check + random file names,
  CSP on published sites, no secrets in code (`.env`).

## Measuring it
`npm run eval` (needs `GROQ_API_KEY`) runs 30 Indian small-business profiles (`eval/businesses.json`) through the
full pipeline and writes `eval/results/*.md`: workflow success rate, stage retries, p50/p95 latency, LLM JSON validity,
retries that recovered, fallbacks, tokens and estimated cost, content-quality pass rates and image sources.
`npm run eval:mock` tests the harness with a fake LLM that injects errors; its numbers are not real results.
