const express = require('express');
const crypto = require('crypto');
const { auth } = require('../middleware/auth');
const SiteApi = require('../models/SiteApi');
const Website = require('../models/Website');
const WebsiteContext = require('../models/WebsiteContext');
const webhooks = require('../services/webhooks');

// Owner side of the REST agent: see the API, create or rotate the key, set the webhook.
const router = express.Router();
const isId = s => /^[a-f0-9]{24}$/i.test(String(s));

async function own(req, res) {
  if (!isId(req.params.id)) { res.status(404).json({ message: 'Website not found' }); return null; }
  const site = await Website.findOne({ _id: req.params.id, userId: req.user.id }, { _id: 1 }).lean();
  if (!site) { res.status(404).json({ message: 'Website not found' }); return null; }
  const api = await SiteApi.findOne({ websiteId: site._id });
  if (!api) { res.status(404).json({ message: 'The API is not built yet. Run the API module first.' }); return null; }
  return api;
}

const view = (api, ctx) => ({
  keyPrefix: api.keyPrefix || null, keyCreatedAt: api.keyCreatedAt || null, lastUsedAt: api.lastUsedAt || null,
  requestsToday: api.usage?.day === new Date().toISOString().slice(0, 10) ? api.usage.requests : 0,
  webhook: { url: api.webhook?.url || '', events: api.webhook?.events || [], lastStatus: api.webhook?.lastStatus ?? null,
    lastError: api.webhook?.lastError || null, lastAt: api.webhook?.lastAt || null, delivered: api.webhook?.delivered || 0, failed: api.webhook?.failed || 0,
    secretSet: !!api.webhook?.secret },
  endpoints: ctx?.apiAgent?.endpoints || [],
  specUrl: `/api/v1/sites/${api.websiteId}/openapi.json`
});

router.get('/:id', auth, async (req, res) => {
  const api = await own(req, res); if (!api) return;
  const ctx = await WebsiteContext.findOne({ websiteId: api.websiteId }, { 'apiAgent.endpoints': 1 }).lean();
  res.json(view(api, ctx));
});

// Create or rotate the secret key. The full key is returned ONCE; only its hash is kept.
router.post('/:id/key', auth, async (req, res) => {
  const api = await own(req, res); if (!api) return;
  const key = 'sk_' + crypto.randomBytes(24).toString('base64url');
  api.keyHash = crypto.createHash('sha256').update(key).digest('hex');
  api.keyPrefix = key.slice(0, 10);
  api.keyCreatedAt = new Date();
  await api.save();
  res.status(201).json({ key, keyPrefix: api.keyPrefix, note: 'Copy it now. It will not be shown again; the old key stopped working.' });
});

router.delete('/:id/key', auth, async (req, res) => {
  const api = await own(req, res); if (!api) return;
  api.keyHash = undefined; api.keyPrefix = undefined; api.keyCreatedAt = undefined;
  await api.save();
  res.json({ ok: true });
});

router.put('/:id/webhook', auth, async (req, res) => {
  const api = await own(req, res); if (!api) return;
  const url = String(req.body?.url || '').trim();
  if (!url) {
    api.webhook.url = ''; await api.save();
    return res.json({ ok: true, webhook: view(api).webhook });
  }
  try { api.webhook.url = await webhooks.checkUrl(url); } catch (e) { return res.status(400).json({ message: e.message }); }
  let secret;
  if (!api.webhook.secret || req.body?.newSecret) { secret = 'whsec_' + crypto.randomBytes(24).toString('base64url'); api.webhook.secret = secret; }
  await api.save();
  res.json({ ok: true, webhook: view(api).webhook, ...(secret ? { secret, note: 'Use this secret to check X-Toolkit-Signature. Shown once.' } : {}) });
});

router.post('/:id/webhook/test', auth, async (req, res) => {
  const api = await own(req, res); if (!api) return;
  if (!api.webhook?.url) return res.status(400).json({ message: 'Set a webhook URL first' });
  try {
    const r = await webhooks.deliver(api, 'enquiry.created', { id: 'test', name: 'Test customer', contact: 'test@example.com', message: 'This is a test enquiry', via: 'api', status: 'new', createdAt: new Date() }, { tries: 1 });
    res.json(r);
  } catch (e) { res.status(400).json({ message: e.message }); }
});

// ---- outbound connectors ----
const connectors = require('../services/connectors');
const connView = c => ({ id: String(c._id), type: c.type, label: c.label, enabled: c.enabled, lastStatus: c.lastStatus ?? null,
  lastError: c.lastError || null, lastAt: c.lastAt || null, delivered: c.delivered || 0, failed: c.failed || 0 });

router.get('/:id/connectors', auth, async (req, res) => {
  const api = await own(req, res); if (!api) return;
  res.json({ connectors: (api.connectors || []).map(connView), types: Object.entries(connectors.TYPES).map(([k, v]) => ({ type: k, label: v.label })) });
});

router.post('/:id/connectors', auth, async (req, res) => {
  const api = await own(req, res); if (!api) return;
  const type = String(req.body?.type || '');
  const T = connectors.TYPES[type];
  if (!T) return res.status(400).json({ message: 'Unknown connector type' });
  if ((api.connectors || []).length >= 5) return res.status(400).json({ message: 'At most 5 connectors per business' });
  let cfg;
  try { cfg = T.validate(req.body?.config || {}); } catch (e) { return res.status(400).json({ message: e.message }); }
  api.connectors.push({ type, label: String(req.body?.label || T.label).slice(0, 60), config: connectors.seal(cfg) });
  await api.save();
  res.status(201).json({ connector: connView(api.connectors[api.connectors.length - 1]) });
});

router.post('/:id/connectors/:cid/test', auth, async (req, res) => {
  const api = await own(req, res); if (!api) return;
  const c = api.connectors.id(req.params.cid);
  if (!c) return res.status(404).json({ message: 'Connector not found' });
  const site = await Website.findById(api.websiteId, { 'businessInfo.name': 1 }).lean();
  res.json(await connectors.sendOne(api, c, 'enquiry.created', site?.businessInfo?.name || 'Your business', { name: 'Test customer', contact: 'test@example.com', message: 'This is a test enquiry', via: 'test' }));
});

router.delete('/:id/connectors/:cid', auth, async (req, res) => {
  const api = await own(req, res); if (!api) return;
  const c = api.connectors.id(req.params.cid);
  if (!c) return res.status(404).json({ message: 'Connector not found' });
  c.deleteOne(); await api.save();
  res.json({ ok: true });
});

module.exports = router;
