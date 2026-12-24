const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const SiteApi = require('../models/SiteApi');
const SiteKit = require('../models/SiteKit');
const Website = require('../models/Website');
const Enquiry = require('../models/Enquiry');
const assistant = require('../services/siteAssistant');
const webhooks = require('../services/webhooks');

// Public REST API of each business (v4, REST agent). Mounted at /api/v1.
// The secret key decides which business a request belongs to, so paths carry no site id.
const router = express.Router();
router.use(cors({ origin: '*', methods: ['GET', 'POST', 'PATCH'], allowedHeaders: ['Content-Type', 'Authorization'] }));
router.use(express.json({ limit: '20kb' }));

const PER_KEY_PER_MIN = parseInt(process.env.API_KEY_PER_MIN || '120', 10);
const PER_KEY_PER_DAY = parseInt(process.env.API_KEY_PER_DAY || '5000', 10);
const hash = k => crypto.createHash('sha256').update(k).digest('hex');
const today = () => new Date().toISOString().slice(0, 10);

// Open: the API description of one business, for Swagger UI / Postman import
router.get('/sites/:id/openapi.json', async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(404).json({ message: 'Not found' });
  const ctx = await require('../models/WebsiteContext').findOne({ websiteId: req.params.id }, { 'apiAgent.openapi': 1 }).lean();
  if (!ctx?.apiAgent?.openapi) return res.status(404).json({ message: 'This business has no API yet' });
  res.json(ctx.apiAgent.openapi);
});

async function keyAuth(req, res, next) {
  const m = /^Bearer\s+(sk_[A-Za-z0-9_-]{20,})$/.exec(req.get('authorization') || '');
  if (!m) return res.status(401).json({ message: 'Send your secret key as "Authorization: Bearer sk_..."' });
  const api = await SiteApi.findOne({ keyHash: hash(m[1]) }).lean();
  if (!api) return res.status(401).json({ message: 'Unknown or revoked key' });
  // Daily quota per key, counted in the database so it holds across restarts
  const day = today();
  const u = await SiteApi.findOneAndUpdate(
    { _id: api._id, $or: [{ 'usage.day': { $ne: day } }, { 'usage.requests': { $lt: PER_KEY_PER_DAY } }] },
    [{ $set: { lastUsedAt: '$$NOW', 'usage.requests': { $cond: [{ $eq: ['$usage.day', day] }, { $add: ['$usage.requests', 1] }, 1] }, 'usage.day': day } }],
    { new: true, projection: { _id: 1 } });
  if (!u) return res.status(429).json({ message: 'Daily request limit for this key reached' });
  req.api = api;
  next();
}

const perKey = rateLimit({
  windowMs: 60000, max: PER_KEY_PER_MIN, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => String(req.api?._id || req.ip),
  handler: (req, res) => res.status(429).json({ message: 'Too many requests for this key. Slow down.' })
});

router.use(keyAuth, perKey);

router.get('/business', async (req, res) => {
  const [site, pack] = await Promise.all([
    Website.findById(req.api.websiteId, { businessInfo: 1, status: 1 }).lean(),
    assistant.getPack(req.api.websiteId)
  ]);
  res.json({ id: String(req.api.websiteId), name: site?.businessInfo?.name, industry: site?.businessInfo?.industry,
    description: site?.businessInfo?.description, published: site?.status === 'published',
    hours: pack?.hours || null, phone: pack?.phone || null, whatsapp: pack?.whatsapp || null, address: pack?.address || null, offer: pack?.offer || null });
});

router.get('/menu', async (req, res) => {
  const kit = await SiteKit.findOne({ websiteId: req.api.websiteId }, { offerings: 1 }).lean();
  res.json({ offerings: (kit?.offerings || []).map(o => ({ name: o.name, price: o.price || '', description: o.description || '', category: o.category || '' })) });
});

const shape = e => ({ id: String(e._id), name: e.name || '', contact: e.contact, message: e.message || '', via: e.via, status: e.status, createdAt: e.createdAt });

router.get('/enquiries', async (req, res) => {
  const q = { websiteId: req.api.websiteId };
  if (['new', 'done'].includes(req.query.status)) q.status = req.query.status;
  if (req.query.since && !isNaN(Date.parse(req.query.since))) q.createdAt = { $gt: new Date(req.query.since) };
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '20', 10) || 20));
  const rows = await Enquiry.find(q).sort({ createdAt: -1 }).limit(limit).lean();
  res.json({ enquiries: rows.map(shape) });
});

router.post('/enquiries', async (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim().slice(0, 100);
  const contact = String(b.contact || '').trim().slice(0, 120);
  const message = String(b.message || '').trim().slice(0, 1500);
  if (!contact || !(/@/.test(contact) || /\d{7,}/.test(contact.replace(/\D/g, '')))) return res.status(400).json({ message: 'contact must be an email or phone number' });
  const e = await Enquiry.create({ websiteId: req.api.websiteId, userId: req.api.userId, name, contact, message, via: 'api' });
  await SiteKit.updateOne({ websiteId: req.api.websiteId }, { $inc: { 'totals.enquiries': 1 } }).catch(() => {});
  webhooks.emit(req.api.websiteId, 'enquiry.created', shape(e.toObject()));
  res.status(201).json({ enquiry: shape(e.toObject()) });
});

router.patch('/enquiries/:id', async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id) || !['new', 'done'].includes(req.body?.status)) return res.status(400).json({ message: 'Send {"status":"new"|"done"}' });
  const e = await Enquiry.findOneAndUpdate({ _id: req.params.id, websiteId: req.api.websiteId }, { $set: { status: req.body.status } }, { new: true }).lean();
  if (!e) return res.status(404).json({ message: 'Enquiry not found' });
  res.json({ enquiry: shape(e) });
});

router.post('/ask', async (req, res) => {
  const r = await assistant.ask({ websiteId: req.api.websiteId, sessionId: `api:${req.api._id}`, message: req.body?.message });
  res.status(r.status).json(r.body);
});

module.exports = router;
