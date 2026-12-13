#!/usr/bin/env node
/**
 * Evaluation of the AI Business Toolkit pipeline.
 *
 *   node eval/run-eval.js            real run: uses GROQ_API_KEY from .env
 *   node eval/run-eval.js --mock     plumbing test with a fake Groq (results are NOT real)
 *   options: --n 30  --port 5055  --keep-db
 *
 * For each business in eval/businesses.json it starts the full workflow
 * (website -> images -> marketing -> analytics) through the HTTP API, waits for it,
 * then checks the output. It writes eval/results/<timestamp>.json and .md.
 *
 * What is measured
 *  - workflow success rate, per-stage success, stage retries
 *  - end-to-end and per-stage latency (p50 / p95)
 *  - LLM calls, JSON validity, retries that recovered, fallbacks, tokens, est. cost
 *  - content quality checks (rule-based, listed in QUALITY_CHECKS below)
 *  - where website images came from
 */
require('dotenv').config();
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const axios = require('axios');

const args = process.argv.slice(2);
const flag = n => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const MOCK = flag('--mock');
const N = parseInt(opt('--n', '30'), 10);
const PORT = parseInt(opt('--port', '5055'), 10);
const MOCK_PORT = 7071;
const BASE = `http://localhost:${PORT}`;
// Token prices (USD per 1M) used for the cost estimate; defaults are llama-3.1-8b-instant list prices. Set EVAL_PRICE_IN_PER_M / EVAL_PRICE_OUT_PER_M for your model (groq.com/pricing).
const PRICE_IN = parseFloat(process.env.EVAL_PRICE_IN_PER_M || '0.05');
const PRICE_OUT = parseFloat(process.env.EVAL_PRICE_OUT_PER_M || '0.08');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const pct = (arr, p) => { if (!arr.length) return null; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))]; };
const r1 = x => (x == null ? null : Math.round(x * 10) / 10);

const QUALITY_CHECKS = {
  headlineSpecific: w => !!w.content?.hero?.headline && !/^welcome to/i.test(w.content.hero.headline),
  threePlusServices: w => (w.content?.services || []).length >= 3,
  seoDescription50to160: w => { const d = w.seo?.description || ''; return d.length >= 50 && d.length <= 160; },
  seoKeywords3plus: w => (w.seo?.keywords || []).length >= 3,
  htmlNamesBusiness: (w, biz) => (w.content?.html || '').includes(biz.name),
  noUnfilledPlaceholders: w => !/\{\{[A-Z_0-9]+\}\}/.test(w.content?.html || ''),
  noFabricatedTestimonials: w => !(w.content?.testimonials || []).length
};

async function waitFor(url, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { try { await axios.get(url); return; } catch (_) { await sleep(500); } }
  throw new Error(`server did not start at ${url}`);
}

async function main() {
  if (!MOCK && !process.env.GROQ_API_KEY) {
    console.error('GROQ_API_KEY is not set. Put it in .env, or run with --mock to test the harness.');
    process.exit(1);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dbName = `aitk_eval_${stamp.slice(0, 19)}`;
  const baseMongo = (process.env.MONGODB_URI || 'mongodb://localhost:27017/aitk').replace(/\/[^/?]*(\?|$)/, `/${dbName}$1`);
  const children = [];
  if (MOCK) children.push(spawn(process.execPath, [path.join(__dirname, 'mock-groq.js'), String(MOCK_PORT)], { stdio: 'ignore' }));
  const env = { ...process.env, PORT: String(PORT), MONGODB_URI: baseMongo, NODE_ENV: 'eval', STAGE_BACKOFF_MS: '1000', RATE_LIMIT_MAX: '100000' };
  if (MOCK) Object.assign(env, { GROQ_API_KEY: 'mock-key', GROQ_BASE_URL: `http://localhost:${MOCK_PORT}` });
  const logFile = fs.createWriteStream(path.join(__dirname, `server-${MOCK ? 'mock' : 'real'}.log`));
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env });
  server.stdout.pipe(logFile); server.stderr.pipe(logFile);
  children.push(server);
  const cleanup = () => children.forEach(c => { try { c.kill(); } catch (_) {} });
  process.on('exit', cleanup);

  try {
    await waitFor(`${BASE}/api/health`, 30000);
    await sleep(2000);
    const businesses = require('./businesses.json').slice(0, N);
    const reg = await axios.post(`${BASE}/api/auth/register`, { name: 'Eval Runner', email: `eval${Date.now()}@example.com`, password: 'eval-pass-123' });
    const h = { headers: { Authorization: `Bearer ${reg.data.token}` } };
    const rows = [];
    for (const [i, biz] of businesses.entries()) {
      const t0 = Date.now();
      const row = { business: biz.name, industry: biz.industry };
      try {
        const start = await axios.post(`${BASE}/api/agents/website-generator/generate`, { prompt: `Website for ${biz.name}`, businessContext: biz }, h);
        row.websiteId = start.data.websiteId;
        let st = null;
        while (Date.now() - t0 < 240000) {
          await sleep(1500);
          st = (await axios.get(`${BASE}/api/agents/website-generator/status/${row.websiteId}`, h)).data.status;
          if (['completed', 'failed'].includes(st.workflowStatus)) break;
        }
        row.workflowStatus = st?.workflowStatus || 'timeout';
        row.failureReason = st?.failureReason;
        row.seconds = r1((Date.now() - t0) / 1000);
        row.stageRuns = st?.stageRuns || [];
        row.contentSource = st?.contentSource?.source || null;
        row.llmAttemptsWebsite = st?.contentSource?.attempts || null;
        row.marketingSource = st?.marketingSource;
        row.imageSources = st?.imageSources || [];
        row.auditScore = st?.audit?.overallScore ?? null;
        const site = (await axios.get(`${BASE}/api/websites/${row.websiteId}`, h)).data;
        const w = site.website || site;
        row.quality = Object.fromEntries(Object.entries(QUALITY_CHECKS).map(([k, f]) => [k, !!f(w, biz)]));
      } catch (e) {
        row.workflowStatus = 'error';
        row.error = e.response?.data?.message || e.message;
      }
      rows.push(row);
      console.log(`[${i + 1}/${businesses.length}] ${biz.name}: ${row.workflowStatus} in ${row.seconds}s, content=${row.contentSource}, marketing=${row.marketingSource}`);
      if (!MOCK) await sleep(parseInt(process.env.EVAL_GAP_MS || '2500', 10)); // stay under Groq free-tier rate limits
    }
    const m = (await axios.get(`${BASE}/api/metrics`)).data;
    const summary = summarise(rows, m);
    fs.mkdirSync(path.join(__dirname, 'results'), { recursive: true });
    const base = path.join(__dirname, 'results', `${MOCK ? 'MOCK-' : ''}${stamp}`);
    fs.writeFileSync(`${base}.json`, JSON.stringify({ mock: MOCK, model: MOCK ? 'mock' : (process.env.GROQ_MODEL || 'qwen/qwen3.8-27b'), when: new Date(), summary, rows, serverMetrics: m }, null, 2));
    fs.writeFileSync(`${base}.md`, toMarkdown(summary, rows));
    console.log('\n' + toMarkdown(summary, rows).split('\n## Per business')[0]);
    console.log(`Saved ${base}.json and .md`);
  } finally {
    cleanup();
  }
}

function summarise(rows, m) {
  const c = m.counters || {}, t = m.timings || {};
  const n = rows.length;
  const done = rows.filter(r => r.workflowStatus === 'completed');
  const sum = pre => Object.entries(c).filter(([k]) => k.startsWith(pre)).reduce((a, [, v]) => a + v, 0);
  const llmCalls = sum('llm_calls.'), llmOk = sum('llm_ok.'), llmInvalid = sum('llm_invalid_output.'),
    llmHttpErr = sum('llm_http_error.'), llmFailed = sum('llm_failed.'), recovered = sum('llm_recovered_by_retry.');
  const tokIn = c.llm_prompt_tokens || 0, tokOut = c.llm_completion_tokens || 0;
  const stages = ['website-generation', 'image-generation', 'marketing-optimization', 'analytics-setup'];
  const qualityKeys = Object.keys(QUALITY_CHECKS);
  const withQ = rows.filter(r => r.quality);
  const stageRetries = rows.reduce((a, r) => a + (r.stageRuns || []).filter(s => s.attempt > 1).length, 0);
  const imgSrc = {};
  rows.forEach(r => (r.imageSources || []).forEach(i => (imgSrc[i.source] = (imgSrc[i.source] || 0) + 1)));
  const secs = done.map(r => r.seconds);
  return {
    businesses: n,
    workflowSuccessRate: n ? r1(100 * done.length / n) : 0,
    stageSuccess: Object.fromEntries(stages.map(s => [s, { ok: c[`stage_success.${s}`] || 0, failedAttempts: c[`stage_failure.${s}`] || 0, p50ms: t[`stage_ms.${s}`]?.p50 ?? null, p95ms: t[`stage_ms.${s}`]?.p95 ?? null }])),
    stageRetries,
    endToEndSeconds: { p50: pct(secs, 50), p95: pct(secs, 95), max: secs.length ? Math.max(...secs) : null },
    llm: {
      calls: llmCalls,
      firstTryOrRetryOk: llmOk,
      invalidJsonOutputs: llmInvalid,
      httpErrors: llmHttpErr,
      recoveredByRetry: recovered,
      gaveUpUsedFallback: llmFailed,
      jsonValidRatePct: llmCalls ? r1(100 * (llmCalls - llmInvalid - llmHttpErr) / llmCalls) : null,
      latencyMs: Object.fromEntries(Object.entries(t).filter(([k]) => k.startsWith('llm_ms.')).map(([k, v]) => [k.slice(7), { p50: v.p50, p95: v.p95 }])),
      tokens: { prompt: tokIn, completion: tokOut },
      estCostUSD: +((tokIn * PRICE_IN + tokOut * PRICE_OUT) / 1e6).toFixed(4),
      estCostPerWebsiteUSD: n ? +((tokIn * PRICE_IN + tokOut * PRICE_OUT) / 1e6 / n).toFixed(6) : null
    },
    contentFromLLMPct: n ? r1(100 * rows.filter(r => r.contentSource === 'llm').length / n) : 0,
    marketingFromLLMPct: n ? r1(100 * rows.filter(r => r.marketingSource === 'llm').length / n) : 0,
    qualityPassRatePct: Object.fromEntries(qualityKeys.map(k => [k, withQ.length ? r1(100 * withQ.filter(r => r.quality[k]).length / withQ.length) : null])),
    allQualityChecksPassPct: withQ.length ? r1(100 * withQ.filter(r => qualityKeys.every(k => r.quality[k])).length / withQ.length) : null,
    imageSources: imgSrc,
    avgAuditScore: done.length ? r1(done.reduce((a, r) => a + (r.auditScore || 0), 0) / done.length) : null
  };
}

function toMarkdown(s, rows) {
  const L = [];
  L.push(`# Evaluation results${rows.length && process.argv.includes('--mock') ? ' (MOCK: not real, harness test only)' : ''}`, '');
  L.push(`- Businesses: **${s.businesses}**`);
  L.push(`- Workflows completed (all 4 agents): **${s.workflowSuccessRate}%**`);
  L.push(`- End-to-end time: p50 **${s.endToEndSeconds.p50}s**, p95 **${s.endToEndSeconds.p95}s**`);
  L.push(`- Stage retries used: ${s.stageRetries}`);
  L.push(`- Website copy written by the LLM (not fallback): **${s.contentFromLLMPct}%**; marketing plan by LLM: **${s.marketingFromLLMPct}%**`);
  L.push(`- LLM calls: ${s.llm.calls}; valid JSON on the call: ${s.llm.jsonValidRatePct}%; invalid JSON: ${s.llm.invalidJsonOutputs}; HTTP errors: ${s.llm.httpErrors}; recovered by retry: ${s.llm.recoveredByRetry}; gave up (fallback): ${s.llm.gaveUpUsedFallback}`);
  L.push(`- Tokens: ${s.llm.tokens.prompt} in / ${s.llm.tokens.completion} out; est. cost $${s.llm.estCostUSD} total, $${s.llm.estCostPerWebsiteUSD} per website`);
  L.push(`- All quality checks passed: **${s.allQualityChecksPassPct}%** of websites`);
  L.push(`- Image sources: ${JSON.stringify(s.imageSources)}; average audit score: ${s.avgAuditScore}/100`, '');
  L.push('## Stage results', '', '| Stage | Succeeded | Failed attempts | p50 ms | p95 ms |', '|---|---|---|---|---|');
  for (const [k, v] of Object.entries(s.stageSuccess)) L.push(`| ${k} | ${v.ok} | ${v.failedAttempts} | ${v.p50ms} | ${v.p95ms} |`);
  L.push('', '## Quality checks (pass rate)', '', '| Check | Pass % |', '|---|---|');
  for (const [k, v] of Object.entries(s.qualityPassRatePct)) L.push(`| ${k} | ${v} |`);
  L.push('', '## LLM latency', '', '| Task | p50 ms | p95 ms |', '|---|---|---|');
  for (const [k, v] of Object.entries(s.llm.latencyMs)) L.push(`| ${k} | ${v.p50} | ${v.p95} |`);
  L.push('', '## Per business', '', '| Business | Status | Seconds | Copy | Marketing | Failed checks |', '|---|---|---|---|---|---|');
  for (const r of rows) L.push(`| ${r.business} | ${r.workflowStatus} | ${r.seconds ?? ''} | ${r.contentSource ?? ''} | ${r.marketingSource ?? ''} | ${r.quality ? Object.entries(r.quality).filter(([, v]) => !v).map(([k]) => k).join(', ') : (r.error || r.failureReason || '')} |`);
  return L.join('\n') + '\n';
}

main().catch(e => { console.error('Eval failed:', e.message); process.exit(1); });
