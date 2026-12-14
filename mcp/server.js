#!/usr/bin/env node
/**
 * MCP server for the AI Business Toolkit.
 *
 * Lets Claude Desktop, Claude Code or any MCP client use the toolkit as tools: analyse an idea,
 * answer its questions, build it, fill in the site's facts and menu, run a campaign, ask a
 * site's assistant, read metrics. It is a thin client of the REST API, so every rule the
 * web app enforces (ownership, rate limits, budgets, rejected ideas) applies here too.
 *
 * Config (environment):
 *   TOOLKIT_URL       default https://ai-business-toolkit.onrender.com
 *   TOOLKIT_TOKEN     a JWT from /api/auth/login, or
 *   TOOLKIT_EMAIL + TOOLKIT_PASSWORD  to log in at start
 * stdout carries the MCP protocol, so all logging goes to stderr.
 */
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { z } = require('zod');

const BASE = (process.env.TOOLKIT_URL || 'https://ai-business-toolkit.onrender.com').replace(/\/$/, '');
let token = process.env.TOOLKIT_TOKEN || '';
const log = (...a) => console.error('[aitk-mcp]', ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function login() {
  if (token) return token;
  const { TOOLKIT_EMAIL: email, TOOLKIT_PASSWORD: password } = process.env;
  if (!email || !password) throw new Error('Set TOOLKIT_TOKEN, or TOOLKIT_EMAIL and TOOLKIT_PASSWORD');
  const r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.token) throw new Error(`Login failed: ${d.message || r.status}`);
  token = d.token;
  return token;
}

async function api(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) headers.Authorization = `Bearer ${await login()}`;
  const r = await fetch(`${BASE}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let d; try { d = text ? JSON.parse(text) : {}; } catch { d = { message: text.slice(0, 300) }; }
  if (!r.ok) throw new Error(`${r.status}: ${d.message || 'request failed'}`);
  return d;
}

const ok = data => ({ content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }] });
const fail = err => ({ isError: true, content: [{ type: 'text', text: String(err.message || err) }] });
const tool = (fn) => async (args) => { try { return ok(await fn(args || {})); } catch (e) { return fail(e); } };

async function waitForIdea(id, seconds = 60) {
  for (let i = 0; i < seconds / 3; i++) {
    const { idea } = await api(`/api/ideas/${id}`);
    if (['ready', 'failed', 'built', 'building'].includes(idea.status)) return idea;
    await sleep(3000);
  }
  return (await api(`/api/ideas/${id}`)).idea;
}
const ideaView = i => ({ id: i._id, status: i.status, queuePosition: i.queuePosition, text: i.text, answers: i.answers, websiteId: i.websiteId, analysis: i.analysis });

const server = new McpServer({ name: 'ai-business-toolkit', version: '1.0.0' });

server.registerTool('analyze_idea', {
  title: 'Analyse a business idea',
  description: 'Queue a business idea for analysis and wait (up to a minute) for the result: verdict (business, website-only, needs-info, rejected), name ideas, recommendations, risks, questions to answer, and which parts would be built.',
  inputSchema: { text: z.string().min(5).max(3000).describe('The idea in the owner\'s words') }
}, tool(async ({ text }) => ideaView(await waitForIdea((await api('/api/ideas', { method: 'POST', body: { text } })).idea._id))));

server.registerTool('answer_idea_questions', {
  title: 'Answer an idea\'s questions',
  description: 'Give answers to the questions from analyze_idea; the idea is analysed again with them.',
  inputSchema: { ideaId: z.string(), answers: z.array(z.object({ q: z.string(), a: z.string() })).min(1) }
}, tool(async ({ ideaId, answers }) => { await api(`/api/ideas/${ideaId}/answers`, { method: 'POST', body: { answers } }); return ideaView(await waitForIdea(ideaId)); }));

server.registerTool('build_from_idea', {
  title: 'Build from an idea',
  description: 'Start building an analysed idea. A business gets a website, images, marketing plan, campaigns and an assistant; a website-only idea gets the website. Returns the websiteId; the build runs in the background (see site_status).',
  inputSchema: {
    ideaId: z.string(), name: z.string().describe('The business name to use (e.g. one of the suggested names)'),
    marketing: z.boolean().optional(), campaigns: z.boolean().optional(), assistant: z.boolean().optional()
  }
}, tool(async ({ ideaId, name, marketing, campaigns, assistant }) =>
  api(`/api/ideas/${ideaId}/build`, { method: 'POST', body: { name, modules: { marketing, campaigns, assistant } } })));

server.registerTool('list_ideas', { title: 'List ideas', description: 'The owner\'s ideas with their status and verdict.', inputSchema: {} },
  tool(async () => (await api('/api/ideas')).ideas.map(i => ({ id: i._id, status: i.status, verdict: i.analysis?.verdict, title: i.analysis?.title || i.text.slice(0, 60), websiteId: i.websiteId }))));

server.registerTool('list_sites', { title: 'List websites', description: 'The owner\'s websites.', inputSchema: {} },
  tool(async () => (await api('/api/websites?limit=50')).websites.map(w => ({ id: w._id, name: w.businessInfo?.name, industry: w.businessInfo?.industry, status: w.status, publicUrl: w.status === 'published' ? `${BASE}/site/${w._id}` : null }))));

server.registerTool('site_status', {
  title: 'Website build status', description: 'Build progress, which stages ran or were skipped, the marketing plan summary and the audit scores.',
  inputSchema: { websiteId: z.string() }
}, tool(async ({ websiteId }) => {
  const d = await api(`/api/agents/website-generator/details/${websiteId}`);
  return { workflow: d.workflow, contentSource: d.contentSource?.source, audit: d.audit && { overall: d.audit.overallScore, seo: d.audit.seoScore, accessibility: d.audit.accessibilityScore },
    marketing: d.marketing && { audience: d.marketing.targetAudience?.primary, channels: (d.marketing.channels || []).map(c => c.name) }, images: d.images };
}));

server.registerTool('publish_site', { title: 'Publish a website', description: 'Publish a built website and return its public URL.', inputSchema: { websiteId: z.string() } },
  tool(async ({ websiteId }) => { await api(`/api/websites/${websiteId}/publish`, { method: 'POST' }); return { publicUrl: `${BASE}/site/${websiteId}` }; }));

server.registerTool('update_site_facts', {
  title: 'Set a site\'s facts and menu',
  description: 'Set what the site\'s assistant answers from: opening hours, phone, WhatsApp, address, delivery and booking info, the menu or price list, and FAQs. Only the fields given are changed.',
  inputSchema: {
    websiteId: z.string(),
    facts: z.object({ hours: z.string(), phone: z.string(), whatsapp: z.string(), email: z.string(), address: z.string(), delivery: z.string(), booking: z.string(), extra: z.string() }).partial().optional(),
    offerings: z.array(z.object({ name: z.string(), price: z.string().optional(), description: z.string().optional(), category: z.string().optional() })).optional(),
    faqs: z.array(z.object({ q: z.string(), a: z.string() })).optional()
  }
}, tool(async ({ websiteId, facts, offerings, faqs }) => api(`/api/kit/${websiteId}/owner`, { method: 'PUT', body: { facts, offerings, faqs } })));

server.registerTool('create_campaign', {
  title: 'Create a promotion campaign',
  description: 'Write campaign copy for every channel (Instagram, WhatsApp, Google Business, SMS) from the owner\'s real offer. Posters are rendered in the dashboard.',
  inputSchema: {
    websiteId: z.string(), type: z.enum(['festival', 'discount', 'launch', 'weekend', 'opening']),
    offer: z.string().describe('The real offer, in the owner\'s words. Never invent one.'),
    occasion: z.string().optional(), validTill: z.string().optional().describe('YYYY-MM-DD'), showBanner: z.boolean().optional()
  }
}, tool(async ({ websiteId, type, offer, occasion, validTill, showBanner }) => {
  const d = await api(`/api/promotions/${websiteId}`, { method: 'POST', body: { type, offer, occasion, validTill } });
  const c = d.campaign || d;
  if (showBanner && c._id) await api(`/api/promotions/${websiteId}/${c._id}/banner`, { method: 'POST', body: { on: true } });
  return c;
}));

server.registerTool('ask_site_assistant', {
  title: 'Ask a site\'s assistant',
  description: 'Ask the assistant on a published site a question, as a visitor would. Shows whether rules, memory, the AI or the fallback answered.',
  inputSchema: { websiteId: z.string(), question: z.string().max(500) }
}, tool(async ({ websiteId, question }) => api(`/api/kit/${websiteId}/ask`, { method: 'POST', auth: false, body: { message: question, sessionId: 'mcp' } })));

server.registerTool('site_insights', {
  title: 'Assistant and enquiry insights',
  description: 'What visitors asked today (rules vs memory vs AI), questions nobody could answer, learned answers waiting for approval, and the latest enquiries.',
  inputSchema: { websiteId: z.string() }
}, tool(async ({ websiteId }) => {
  const d = await api(`/api/kit/${websiteId}/owner`);
  return { usageToday: d.kit.usage, totals: d.kit.totals, unanswered: d.kit.gaps, learned: d.kit.learned.map(l => ({ q: l.q, a: l.a, hits: l.hits, approved: l.approved })),
    enquiries: d.enquiries.slice(0, 10).map(e => ({ name: e.name, contact: e.contact, message: e.message, at: e.createdAt, status: e.status })) };
}));

server.registerTool('get_metrics', { title: 'Server metrics', description: 'Queues, LLM calls and latency, workflow and stage timings.', inputSchema: {} },
  tool(async () => api('/api/metrics', { auth: false })));

(async () => {
  await server.connect(new StdioServerTransport());
  log(`ready, toolkit at ${BASE}`);
})().catch(e => { log('failed to start:', e.message); process.exit(1); });
