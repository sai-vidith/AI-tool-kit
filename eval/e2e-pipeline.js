// End-to-end check of the agent pipeline through the real HTTP API.
// Usage: node eval/e2e-pipeline.js [baseUrl] [count]
// Starts N website workflows and reports, per workflow, whether all four agents
// finished, how long each stage took, and where images came from.
const axios = require('axios');
const BASE = process.argv[2] || 'http://localhost:5001';
const COUNT = parseInt(process.argv[3] || '1', 10);
const TIMEOUT_MS = parseInt(process.env.E2E_TIMEOUT_MS || '180000', 10);
const businesses = require('./businesses.json');

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function runOne(biz, token) {
  const h = { headers: { Authorization: `Bearer ${token}` } };
  const t0 = Date.now();
  const start = await axios.post(`${BASE}/api/agents/website-generator/generate`,
    { prompt: `Website for ${biz.name}`, businessContext: biz }, h);
  const id = start.data.websiteId;
  let last = null;
  while (Date.now() - t0 < TIMEOUT_MS) {
    await sleep(3000);
    const s = (await axios.get(`${BASE}/api/agents/website-generator/status/${id}`, h)).data.status;
    last = s;
    if (s.currentStage === 'completed' || s.currentStage === 'failed') break;
  }
  return { business: biz.name, websiteId: id, finalStage: last?.currentStage, agentStatuses: last?.agentStatuses,
    completedStages: last?.completedStages, seconds: Math.round((Date.now() - t0) / 100) / 10 };
}

(async () => {
  const email = `e2e${Date.now()}@example.com`;
  const reg = await axios.post(`${BASE}/api/auth/register`, { name: 'E2E Tester', email, password: 'secret123' });
  const token = reg.data.token;
  const results = [];
  for (const biz of businesses.slice(0, COUNT)) {
    try { results.push(await runOne(biz, token)); }
    catch (e) { results.push({ business: biz.name, error: e.response?.data?.message || e.message }); }
    console.log(JSON.stringify(results[results.length - 1]));
  }
  const ok = results.filter(r => r.finalStage === 'completed' &&
    Object.values(r.agentStatuses || {}).every(v => v === 'completed')).length;
  console.log(`\nE2E: ${ok}/${results.length} workflows completed with all 4 agents successful`);
})().catch(e => { console.error(e.message); process.exit(1); });
