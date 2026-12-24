// End-to-end test of v4 (workspaces, parallel modules, REST agent, webhooks) through the real API.
// Needs a running server (with MongoDB) and, for speed, the mock LLM:
//   node eval/mock-groq.js 7071 &   GROQ_BASE_URL=http://127.0.0.1:7071 WEBHOOK_TEST_ALLOW_LOCAL=1 node server.js
//   node eval/test-v4.js http://localhost:5055
const http = require('http');
const crypto = require('crypto');
const BASE = process.argv[2] || 'http://localhost:5001';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let token = null, passed = 0, failed = 0;

async function call(path, { method = 'GET', body, headers = {} } = {}) {
  const h = { 'Content-Type': 'application/json', ...headers };
  if (token && !h.Authorization) h.Authorization = `Bearer ${token}`;
  const r = await fetch(BASE + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await r.json(); } catch {}
  return { status: r.status, data };
}
function check(name, ok, info = '') {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? `  (${info})` : ''}`);
}
async function until(fn, ms = 90000, every = 1000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const v = await fn(); if (v) return v; await sleep(every); }
  return null;
}
const overlap = (a, b) => a.start < b.end && b.start < a.end;

(async () => {
  const email = `v4-${Date.now()}@test.local`;
  const reg = await call('/api/auth/register', { method: 'POST', body: { name: 'V4 Tester', email, password: 'test-pass-123' } });
  token = reg.data?.token;
  check('register', !!token, reg.status);

  // 1. Three ideas at once: each is its own workspace
  const texts = [
    'A home bakery in Hyderabad selling eggless cakes and cookies, orders on WhatsApp, delivery in Habsiguda and Tarnaka',
    'Physiotherapy clinic in Secunderabad for sports injuries and back pain, home visits for elderly patients',
    'Weekend coding classes for school kids in Uppal, Scratch and Python, small batches of 8'
  ];
  const ideas = [];
  for (const text of texts) ideas.push((await call('/api/ideas', { method: 'POST', body: { text } })).data?.idea);
  check('3 ideas accepted', ideas.every(i => i?._id));
  const ready = await until(async () => {
    const all = await Promise.all(ideas.map(i => call(`/api/ideas/${i._id}`)));
    return all.every(r => r.data?.idea?.status === 'ready') && all.map(r => r.data.idea);
  });
  check('all 3 analysed in the background', !!ready);

  // 2. Workspace tabs list
  const tabs = await call('/api/workspaces');
  check('workspace tabs list has 3 ideas', tabs.data?.workspaces?.length === 3);

  // 3. Build all three at the same time: two full businesses (with API) and one marketing-only
  const builds = await Promise.all(ready.map((i, n) => call(`/api/ideas/${i._id}/build`, { method: 'POST', body: {
    name: i.analysis.names[0].name, autoDeploy: false,
    modules: n === 2 ? { website: false, marketing: true, api: false } : { website: true, marketing: true, api: true } } })));
  check('3 builds started together', builds.every(b => b.status === 202), builds.map(b => b.status).join(','));
  const [w1, w2, w3] = builds.map(b => b.data.websiteId);

  const done = await until(async () => {
    const s = await Promise.all([w1, w2, w3].map(w => call(`/api/agents/website-generator/status/${w}`)));
    return s.every(x => ['completed', 'failed'].includes(x.data?.status?.workflowStatus)) && s.map(x => x.data.status);
  }, 180000);
  check('all 3 workspaces finished', !!done, done ? done.map(d => d.workflowStatus).join(',') : 'timeout');
  if (!done) return finish();

  // 4. Parallelism: in a full business, marketing ran at the same time as the website
  const ctx1 = await call(`/api/agents/website-generator/details/${w1}`);
  const st1 = done[0];
  check('full business: 5 modules done', ['website-generation', 'image-generation', 'marketing-optimization', 'analytics-setup', 'api-setup'].every(s => st1.completedStages.includes(s)), st1.completedStages.join(','));
  const ws1 = await call(`/api/workspaces/${ready[0]._id}`);
  check('workspace shows module states', ws1.data?.modules?.website?.state === 'done' && ws1.data?.modules?.api?.state === 'done', JSON.stringify(Object.fromEntries(Object.entries(ws1.data?.modules || {}).map(([k, v]) => [k, v.state]))));

  // Timing proof from the activity log is coarse, so use stage runs: marketing must finish
  // before the website+images+audit chain would have let it start in v3.
  // Proof of parallel work: the marketing stage started before the website stage finished
  const d1 = (await call(`/api/agents/website-generator/details/${w1}`)).data;
  const span = st => { const r = d1.workflow.stageRuns.find(x => x.ok && x.stage === st); if (!r) return null; const end = Date.parse(r.at); return { start: end - r.ms, end }; };
  const sw = span('website-generation'), sm = span('marketing-optimization');
  check('marketing ran at the same time as the website', sw && sm && overlap(sw, sm), sw && sm ? `website ${sw.end - sw.start} ms, marketing ${sm.end - sm.start} ms, start gap ${Math.abs(sm.start - sw.start)} ms` : 'missing runs');
  const st3 = done[2];
  check('marketing-only workspace: marketing done, website not built', st3.completedStages.includes('marketing-optimization') && !st3.completedStages.includes('website-generation'), st3.completedStages.join(','));

  // 5. Add the website to the marketing-only workspace later, from its tab
  const addWeb = await call(`/api/workspaces/${ready[2]._id}/modules/website/run`, { method: 'POST' });
  check('run website module later', addWeb.status === 202, JSON.stringify(addWeb.data));
  const ws3 = await until(async () => {
    const r = await call(`/api/workspaces/${ready[2]._id}`);
    return !r.data.building && r.data.modules.website.state === 'done' && r.data;
  }, 120000);
  check('website, photos and audit built after marketing', ws3 && ws3.modules.images.state === 'done' && ws3.modules.audit.state === 'done' && ws3.modules.marketing.state === 'done',
    ws3 ? JSON.stringify(Object.fromEntries(Object.entries(ws3.modules).map(([k, v]) => [k, v.state]))) : 'timeout');

  // 6. Regenerate only marketing on business 1 while also regenerating its website: both run at once
  const before = (await call(`/api/agents/website-generator/details/${w1}`)).data;
  const [rm, rw] = await Promise.all([
    call(`/api/workspaces/${ready[0]._id}/modules/marketing/run`, { method: 'POST' }),
    call(`/api/workspaces/${ready[0]._id}/modules/website/run`, { method: 'POST' })
  ]);
  check('two modules of one business requested together', rm.status === 202 && rw.status === 202, `${rm.status} ${rw.status}`);
  check('website rerun resets its dependents (images, audit, api)', ['images', 'audit', 'api'].every(m => rw.data?.reset?.includes(m)), (rw.data?.reset || []).join(','));
  const again = await call(`/api/workspaces/${ready[0]._id}/modules/marketing/run`, { method: 'POST' });
  check('same module twice at once is refused (409)', again.status === 409, again.status);
  const ws1b = await until(async () => { const r = await call(`/api/workspaces/${ready[0]._id}`); return !r.data.building && r.data; }, 120000);
  const runs = (await call(`/api/agents/website-generator/status/${w1}`)).data.status.stageRuns;
  check('business 1 finished again with all modules', ws1b && Object.values(ws1b.modules).every(m => m.state === 'done'));
  const after = (await call(`/api/agents/website-generator/details/${w1}`)).data;
  check('context version went up with parallel writes', after.version > before.version, `${before.version} -> ${after.version}`);

  // 7. REST agent: key, API calls, webhook
  const k = await call(`/api/site-api/${w1}/key`, { method: 'POST' });
  const key = k.data?.key;
  check('create API key (shown once)', /^sk_/.test(key || ''), k.status);
  const info = await call(`/api/site-api/${w1}`);
  check('owner view hides the key, shows prefix + endpoints', info.data?.keyPrefix === key.slice(0, 10) && !JSON.stringify(info.data).includes(key) && info.data.endpoints.length >= 6, info.data?.endpoints?.length);
  const spec = await call(`/api/v1/sites/${w1}/openapi.json`, { headers: { Authorization: 'none' } });
  check('public OpenAPI spec', spec.data?.openapi === '3.1.0' && !!spec.data.paths['/menu'], spec.status);
  const KH = { Authorization: `Bearer ${key}` };
  check('no key -> 401', (await call('/api/v1/menu', { headers: { Authorization: 'x' } })).status === 401);
  check('wrong key -> 401', (await call('/api/v1/menu', { headers: { Authorization: 'Bearer sk_' + 'a'.repeat(30) } })).status === 401);
  const menu = await call('/api/v1/menu', { headers: KH });
  check('GET /menu with key', menu.status === 200 && Array.isArray(menu.data.offerings), menu.data?.offerings?.length);
  const biz = await call('/api/v1/business', { headers: KH });
  check('GET /business', biz.status === 200 && !!biz.data.name, biz.data?.name);

  // Webhook receiver on localhost (allowed only with WEBHOOK_TEST_ALLOW_LOCAL=1, never in production)
  const got = [];
  const recv = http.createServer((req, res) => { let b = ''; req.on('data', c => b += c); req.on('end', () => { got.push({ h: req.headers, b }); res.end('ok'); }); });
  await new Promise(r => recv.listen(7099, '127.0.0.1', r));
  const bad = await call(`/api/site-api/${w1}/webhook`, { method: 'PUT', body: { url: 'https://169.254.169.254/latest/meta-data' } });
  check('SSRF guard rejects cloud metadata address', bad.status === 400, bad.data?.message);
  const bad2 = await call(`/api/site-api/${w1}/webhook`, { method: 'PUT', body: { url: 'http://example.com/hook' } });
  check('webhook must be https', bad2.status === 400, bad2.data?.message);
  const wh = await call(`/api/site-api/${w1}/webhook`, { method: 'PUT', body: { url: 'http://127.0.0.1:7099/hook' } });
  const secret = wh.data?.secret;
  check('set webhook, secret shown once', wh.status === 200 && /^whsec_/.test(secret || ''), wh.data?.message);
  const created = await call('/api/v1/enquiries', { method: 'POST', headers: KH, body: { name: 'Ravi', contact: 'ravi@example.com', message: 'Do you deliver on Sunday?' } });
  check('POST /enquiries', created.status === 201, created.status);
  const hook = await until(async () => got[0], 10000, 200);
  const sigOk = hook && hook.h['x-toolkit-signature'] === 'sha256=' + crypto.createHmac('sha256', secret).update(`${hook.h['x-toolkit-timestamp']}.${hook.b}`).digest('hex');
  check('webhook delivered with a valid HMAC signature', !!sigOk, hook ? hook.h['x-toolkit-event'] : 'no delivery');
  const list = await call('/api/v1/enquiries?status=new', { headers: KH });
  check('GET /enquiries lists it', list.data?.enquiries?.some(e => e.contact === 'ravi@example.com'));
  const patched = await call(`/api/v1/enquiries/${created.data.enquiry.id}`, { method: 'PATCH', headers: KH, body: { status: 'done' } });
  check('PATCH /enquiries/:id', patched.data?.enquiry?.status === 'done');
  const ask = await call('/api/v1/ask', { method: 'POST', headers: KH, body: { message: 'What are your timings?' } });
  check('POST /ask answers through the assistant', ask.status === 200 && !!ask.data?.source, ask.data?.source);
  // Isolation: business 1's key cannot see business 2's enquiries
  const k2 = (await call(`/api/site-api/${w2}/key`, { method: 'POST' })).data.key;
  const l2 = await call('/api/v1/enquiries', { headers: { Authorization: `Bearer ${k2}` } });
  check('keys are isolated per business', l2.status === 200 && !l2.data.enquiries.some(e => e.contact === 'ravi@example.com'));
  const rot = await call(`/api/site-api/${w1}/key`, { method: 'POST' });
  check('rotated key: old key stops working', (await call('/api/v1/menu', { headers: KH })).status === 401 && (await call('/api/v1/menu', { headers: { Authorization: `Bearer ${rot.data.key}` } })).status === 200);
  // Outbound connectors: secrets validated, encrypted, never returned; failures recorded
  const badC = await call(`/api/site-api/${w1}/connectors`, { method: 'POST', body: { type: 'slack', config: { url: 'https://evil.example.com/x' } } });
  check('connector rejects a non-Slack URL', badC.status === 400, badC.data?.message);
  const slackUrl = 'https://hooks.slack.com/services/T000/B000/abcdefabcdefabcdef';
  const c1 = await call(`/api/site-api/${w1}/connectors`, { method: 'POST', body: { type: 'slack', config: { url: slackUrl } } });
  const cl = await call(`/api/site-api/${w1}/connectors`);
  check('connector saved, secret never returned', c1.status === 201 && cl.data.connectors.length === 1 && !JSON.stringify(cl.data).includes('hooks.slack.com'));
  const raw = await require('mongoose').connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/aitk_v4').then(m => m.connection.db.collection('siteapis').findOne({ websiteId: new (require('mongoose').Types.ObjectId)(w1) }));
  check('connector secret is encrypted in the database', raw && !JSON.stringify(raw).includes('hooks.slack.com') && raw.connectors[0].config.split('.').length === 3);
  await require('mongoose').disconnect();
  const tc = await call(`/api/site-api/${w1}/connectors/${c1.data.connector.id}/test`, { method: 'POST' });
  const cl2 = await call(`/api/site-api/${w1}/connectors`);
  check('connector send result is recorded', typeof tc.data?.ok === 'boolean' && (cl2.data.connectors[0].delivered + cl2.data.connectors[0].failed) === 1, JSON.stringify(tc.data));
  recv.close();
  finish();
})().catch(e => { console.error(e); failed++; finish(); });

function finish() { console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0); }
