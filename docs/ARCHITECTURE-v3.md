# AI Business Toolkit v3: ideas first, a backend for every site, limits everywhere

v2 (see [ARCHITECTURE.md](ARCHITECTURE.md)) turned one business description into a website, images, a marketing
plan and an audit. v3 changes three things:

1. **The idea comes first, and it is independent of the website.** An idea is reviewed in the background: verdict,
   names, recommendations, risks, questions. Only then does the owner build, and only what the idea needs.
2. **Every generated site gets a small backend:** an assistant that knows the menu, prices, hours and location, a menu
   view, and a contact form that really delivers enquiries. It works on the toolkit's own `/site/:id` page *and* on
   a copy deployed to the owner's own Docker machine.
3. **Nothing can eat the server.** Queues for heavy work, per-visitor and per-site limits, daily AI budgets, a circuit
   breaker, and a rules-first assistant that keeps answering when the AI is unavailable.

## The flow

```
 Owner: "cloud kitchen in Kondapur selling millet bowls…"
   │ POST /api/ideas  ──► Idea{status: queued}  ──► 202 straight away (async)
   │                         │
   │        idea worker (services/ideaService.js): claims with findOneAndUpdate, 2 at a time, lease 3 min
   │                         ├─ rules first: harmful → rejected (never sent to the LLM); portfolio/event → website-only
   │                         ├─ LLM: verdict, 4 names, recommendations, risks, 3-5 questions, business profile
   │                         └─ LLM down → rules-only review, marked source:'rules'
   │
   │ owner answers questions → POST /api/ideas/:id/answers → queued again (round 2), answers become business facts
   │ owner picks a name and parts → POST /api/ideas/:id/build
   ▼
 WebsiteContext{ plan: { kind, modules } }  ──► coordinator (max 2 builds at once, the rest wait in FIFO)
     business:      website → images → marketing → audit      + campaigns tab + assistant on
     website-only:  website → images → audit                 (marketing skipped, assistant off by default)
     rejected:      nothing can be built (API refuses)
   ▼
 afterBuild: idea marked built; SiteKit created, menu seeded from the generated services
   ▼
 Published page /site/:id  (or a runner's nginx copy)  =  generated HTML + inlined site kit
     assistant ─► POST /api/kit/:id/ask      menu ─► GET /api/kit/:id/menu      form ─► POST /api/kit/:id/enquiry
```

## What was added (files)

| Area | Files |
|---|---|
| Ideas | `models/Idea.js`, `services/ideaService.js`, `routes/ideas.js`, `client/src/pages/Ideas.jsx`, `IdeaView.jsx` |
| Plan-based builds and build queue | `services/agentCoordinator.js` (`plan.modules`, `MAX_CONCURRENT_WORKFLOWS`), `models/WebsiteContext.js` (`plan`, `skippedStages`, status `queued`) |
| Site backend | `models/SiteKit.js`, `models/Enquiry.js`, `services/siteAssistant.js`, `routes/siteKit.js`, `templates/site-kit.js`, `services/siteKitWidget.js` |
| Dashboard | `client/src/components/Assistant.jsx` (facts, menu, FAQs, test chat, learned answers, gaps, enquiries), sidebar shell |
| MCP | `mcp/server.js`, `mcp/README.md` |
| Tests | `eval/test-rules.js` (`npm run test:rules`): 21 offline checks of the assistant rules and idea triage |

## The site assistant: cheapest answer first

```
 question ─► 1 rules      intents + owner FAQs, from the site's facts            ~1 ms, no LLM
          └► 2 memory     answers the AI already gave here, after 2 repeats      ~1 ms, no LLM
          └► 3 AI         compact knowledge pack + this chat's short memory      ~300-600 ms
                          only if: site under 40 q/min, site under 80 AI/day, server under 1500 AI/day,
                          circuit breaker closed (3 failures in a row → 60 s without AI)
          └► 4 fallback   "I can help with menu, hours, location, offers… or leave your number"
```

* **Rules are deliberately narrow.** "Can I get a refund if delivery is late?" mentions delivery, but two words in it
  (refund, late) are neither intent words nor in the site's facts, so the rule answer is *weak*: the AI gets the
  first try, and the rule answer is used only if the AI cannot help.
* **Grounded, never invented.** The AI is told to answer only from the facts, return `answerable: false` otherwise,
  and never make up prices, timings or offers. An item with no price gets "contact us", not a number.
  Unanswerable questions become *gaps* the owner sees and can turn into FAQs with one click.
* Measured locally on a test site: 13 typical questions, 10 answered by rules in about 1 ms, 3 by the AI in
  about 300-500 ms. The repeated "Can a company of 50 order daily?" was answered by the AI twice and from memory
  the third time.

## Limits (what stops one user or one site from taking the server down)

| Where | Limit | Over the limit |
|---|---|---|
| Whole API, per IP | 300 requests / 15 min | 429 |
| Public page `/site/:id`, per IP | 120 / min; rendered pages cached 15 s | 429 page; most visitors served from cache |
| Assistant, per visitor IP per site | 30 questions / 5 min | 429 "please wait a minute" |
| Assistant, per site | 40 questions / min | rules and memory only, no AI (counted as `limited`) |
| Assistant AI, per site | 80 AI answers / day | rules, memory, fallback |
| Assistant AI, whole server | 1500 AI answers / day | same |
| Enquiries, per IP per site | 5 / hour, honeypot field, contact must look like an email or phone | 429 / silently dropped (bots) |
| Ideas, per user | 3 being analysed at once, 25 / day | 429 with a reason |
| Builds, whole server | 2 at once | queued, position shown in the UI |
| Self-hosted deploys | 3 sites per runner, 10-240 min, 64 MB, 0.25 CPU, read-only | queued / stopped at expiry |

All limits are environment variables (`ASSISTANT_SITE_RPM`, `ASSISTANT_SITE_AI_PER_DAY`, `MAX_CONCURRENT_WORKFLOWS`, …).

## Context engineering

The question is not "how much can we send the model" but "what is the least it needs to be right".

1. **One source of truth, sliced per consumer.** `WebsiteContext` holds everything about a site, but each LLM call
   gets only its slice: the idea review sees the idea and the owner's answers; the website agent sees the business
   profile; the assistant sees the knowledge pack. No call gets the whole document.
2. **A compact knowledge pack per site.** `getPack()` turns the facts, menu, active offer and FAQs into plain labelled
   text (`HOURS: …`, `MENU: - Millet Bowl — ₹199: …`). Typical size 200-300 tokens, hard cap ~1500 tokens: over budget
   it drops item descriptions first, then the tail of the menu. Cached for 60 s and invalidated when the owner edits.
3. **Structured output with validation.** Every call asks for JSON with named keys; `services/llm.js` checks the keys
   and retries; a missing key is a failure, not a guess.
4. **Short, bounded conversation context.** The assistant sends only the last 4 exchanges verbatim plus a one-line
   topic list for older turns, so a long chat costs the same as a short one.
5. **Interactive vs batch budgets.** Builds may wait 30 s for a rate limit; the assistant gets 2 attempts, a 12 s
   timeout and at most 1.5 s of rate-limit waiting, then falls back. Same wrapper, different budgets.

## Memory engineering

| Tier | Where | What | Lifetime |
|---|---|---|---|
| Working | in process, per chat | last 4 exchanges verbatim + topics asked (no LLM summarising cost) | 30 min idle, max 5000 chats (oldest evicted) |
| Episodic | `SiteKit.recent` | last 100 questions with how they were answered | rolling |
| Semantic | `SiteKit.learned` | AI answers promoted after the same question (normalised key, Jaccard ≥ 0.8) came twice | until the facts change, unless the owner approves it |
| Gaps | `SiteKit.gaps` | questions nobody could answer, with counts | until the owner answers or dismisses |
| Owner / idea | `Idea.answers` | answers to the review questions, carried into the business context | permanent |

* **Promotion** turns repeated AI work into free answers: cost and latency fall as a site gets more traffic.
* **Invalidation:** when the owner changes facts or the menu, learned answers they have not approved are dropped,
  because they were produced from the old facts. Approved ones stay.
* **Normalised keys** (lower-case, stop words removed, tokens sorted) make "Do you deliver to Gachibowli?" and
  "Gachibowli delivery?" the same question without embeddings. Embeddings are the next step for paraphrases.

## Bottlenecks (in the order they bite)

1. **LLM rate limit (Groq free tier).** Every build stage and every assistant AI answer shares one per-minute token
   quota. Mitigations: at most 2 builds at once; rules and memory answer most assistant questions; daily AI budgets;
   honour `retry-after`; templates/rules as fallbacks. Fix with money: a paid tier or a second provider.
2. **Single Node process with in-memory state.** The build queue, chat working memory, site rate windows and the
   page cache live in one process. A restart loses chats (acceptable) but not work: ideas are re-claimed after their
   lease, interrupted builds resume from the last completed stage. To scale out: move queues to Redis/BullMQ (or keep
   using Mongo as the queue, which already works across instances), rate limits to Redis.
3. **Render free tier sleeps.** The first request after idle takes up to a minute. Deployed copies on a runner keep
   serving their page while the toolkit sleeps; only their assistant waits. Fix: a paid instance or an uptime ping.
4. **MongoDB Atlas M0.** 500 connections and shared CPU. Mitigations: page cache, pack cache, lean reads, one small
   write per assistant answer. Next: batch the usage counters.
5. **Stock photo APIs.** Rate limited and sometimes off-topic: best-of-10 matching by the owner's services, then a
   curated fallback; owners can upload their own.

## When it breaks, what happens

| Failure | What the user sees | Recovery |
|---|---|---|
| LLM down or rate-limited during a build | Stage retries with backoff; after 3 tries a template, labelled "Template fallback" | Owner edits details to rebuild later |
| LLM down during an idea review | Rules-only review, labelled; harmful ideas still rejected | Answer a question to re-run it |
| LLM failing for the assistant | Circuit opens for 60 s; rules, memory and fallback keep answering | Closes by itself |
| A site goes viral | Pages served from the 15 s cache; assistant drops to rules over 40 q/min | Automatic |
| Someone spams the assistant or form | Per-IP limits, honeypot, contact validation | Automatic |
| Server restarts mid-build | Coordinator resumes interrupted workflows, skipping finished stages | Automatic |
| Server restarts mid-review | Idea lease expires, another worker claims it (max 3 attempts, then "failed") | Automatic / re-run |
| MongoDB blip | Logged, process keeps serving (unhandled rejection guard); driver reconnects | Automatic |
| Toolkit asleep, site deployed on a runner | Page still serves from nginx; chat says "assistant offline, use the form" | Wakes on next request |
| Runner machine goes offline | Dashboard shows it offline; expiry still enforced when it returns, its own containers cleaned up | Restart the runner |
| Owner changes facts | Unapproved learned answers dropped so no stale answers | Automatic |
| Prompt injection in a visitor question | The model only sees public facts and can only answer; no tools, no owner data, short output | By design |

## Own server: the spare PC's Docker

* **Auto-deploy.** When a build finishes and the owner has a connected runner with room, the toolkit queues a
  deployment by itself (`services/autoDeploy.js`); a rebuild replaces the running copy so the public link always
  shows the latest content. The owner can untick "Put it online on my server" before building; `AUTO_DEPLOY=off`
  turns it off for the whole server. The deploy never blocks or fails the build.
* **The runner is itself a container** (`runner/Dockerfile`, `--restart unless-stopped`), so it comes back with
  Docker after a reboot. In that mode no port is published on the host: site containers join a private network
  (`aitk-net`), get their files from a named volume mounted read-only per site (`volume-subpath`), and
  cloudflared reaches them by container name. Each site: read-only nginx, 64 MB, 0.25 CPU, no capabilities beyond
  what nginx needs, a time limit, and a sweep that removes anything expired or orphaned.
* **Why Docker on the PC rather than on Render:** Render's free instance can't run containers or keep tunnels, and
  every site served from it shares one small process. Static sites on the PC cost the toolkit nothing; only the
  assistant and form calls come back to the API, and those are rate-limited.

## Design

* Dashboard: light theme (cool grey background, midnight navy sidebar, persimmon actions, amber highlights), headings
  in Bricolage Grotesque, text in Inter.
* Generated sites: 10 industry themes in `services/siteTheme.js` (food, bakery, health, fitness, education,
  photography, beauty, trades, retail, professional) with their own fonts, colours, corner shapes and layout. Sites that match no industry use the dashboard colours.
  The CSS is built when a page is served, so older sites get the current design without rewriting stored content,
  and the chat widget and offer banner take the site's colours.

## MCP

`mcp/server.js` exposes the toolkit to any MCP client (Claude Desktop, Claude Code) as 12 tools: analyse an idea,
answer its questions, build, publish, set facts and menu, create a campaign, ask a site's assistant, read insights
and metrics. It calls the REST API, so every limit and ownership check above still applies. Next step in the other
direction: agents *using* MCP servers, for example a Google Business Profile server to post the campaign the
marketing agent wrote, or a maps server to verify the address.

## Next steps

* Embeddings for memory matching (paraphrases), and per-site vector search over longer FAQs and menus.
* Redis-backed queues and rate limits for more than one server instance.
* WhatsApp as a second channel for the same assistant (same rules → memory → AI pipeline).
* Owner notifications for new enquiries (email/WhatsApp), and weekly "questions you should answer" digest.
