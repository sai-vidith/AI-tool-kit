# v4: workspaces, parallel modules and the REST agent

## 1. One workspace per idea
Every business idea is a workspace with its own tab. Inside it, every module (website, marketing,
campaigns, API, assistant, deploy, audit) has its own tab, its own status and its own Run button.
You can open several businesses as tabs and switch while their agents work.

## 2. A stage graph instead of a pipeline
v3 ran website → images → marketing → audit one after another, so the marketing plan waited for
the website even though it never used it. v4 declares what each stage needs:

```
website-generation ──> image-generation ──> analytics-setup (audit)
        └────────────> api-setup (REST agent)
marketing-optimization  (needs only the business details: starts at once)
```

A scheduler loop per website starts every stage whose needs are done, so independent stages run at
the same time (measured in `eval/test-v4.js`: marketing and website start within a few ms).

- **Run one module again:** `POST /api/workspaces/:ideaId/modules/:module/run`. Its dependents are
  reset with it (a new website means new photos, audit and API spec); nothing else is touched.
- **Failures stay local:** a failed stage blocks only the stages that need it.
- **Bottleneck control:** all stages share one rate-limited LLM, so a global semaphore
  (`MAX_CONCURRENT_STAGES`, default 3) caps stages running at once across all businesses.
  Many businesses can be in progress; only that many stages hold an LLM slot.
- **Same module twice at once** is refused with 409.

## 3. Writing the shared context in parallel
v3 loaded the whole WebsiteContext, took a document lock and saved it back. With parallel stages the
second agent hit the lock, retried and could fail. v4 writes with one atomic `$set` per update, and
every agent writes only its own namespace (`websiteAgent.*`, `marketingAgent.*` ...). No lock is
needed; `$inc: { version: 1 }` still versions every write. The activity log uses atomic `$push`
with `$slice: -200` so it cannot grow without bound.

## 4. REST agent (both directions)
**Inbound: every business gets its own API** (`/api/v1`, OpenAPI 3.1 spec per business).
- Endpoints: business, menu, enquiries (list, create, update), ask the assistant.
- Secret key `sk_...`: shown once, stored only as a SHA-256 hash, can be rotated.
  The key decides the business, so keys are isolated (tested).
- Limits: 120 requests/minute and 5,000/day per key (daily count kept in MongoDB).
- The spec is built from the business's data with templates, not an LLM: a spec must be exact.

**Outbound: webhooks and connectors.**
- Webhook on `enquiry.created`, signed `X-Toolkit-Signature: sha256=HMAC(secret, timestamp.body)`
  with `X-Toolkit-Timestamp` against replays. 5 s timeout, 3 tries with backoff, result recorded.
- SSRF guard: https only, port 443, no credentials in the URL, and the host must not resolve to a
  private, loopback, link-local (169.254.x, cloud metadata) or CGNAT address. Checked again at send time.
- Connectors: Telegram, Slack, Discord. Their secrets are encrypted at rest with AES-256-GCM
  (`CONNECTOR_KEY`). WhatsApp Cloud API and Google Business Profile need business verification,
  so they are on the roadmap, not built.

## 5. Tests
`eval/test-v4.js` runs against a real server and MongoDB with the mock LLM: 38 checks covering
parallel builds of 3 businesses, marketing-only then website later, parallel module reruns,
409 on duplicates, version increments, API keys, isolation, rotation, OpenAPI, webhooks with
signature check, SSRF rejection, and encrypted connectors.
