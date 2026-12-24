const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { auth } = require('../middleware/auth');
const SiteKit = require('../models/SiteKit');
const Website = require('../models/Website');
const Enquiry = require('../models/Enquiry');
const assistant = require('../services/siteAssistant');

// The backend of every generated site, mounted at /api/kit before the app's CORS rule:
// published sites and sites deployed on a runner (a trycloudflare.com address) call it
// from another origin. Visitor routes are anonymous and rate limited per IP per site;
// owner routes need the owner's JWT (a bearer token, never a cookie, so origin "*" is safe).
const router = express.Router();
router.use(cors({ origin: '*', methods: ['GET', 'POST', 'PUT', 'DELETE'], allowedHeaders: ['Content-Type', 'Authorization'] }));
router.use(express.json({ limit: '50kb' }));

const isId = s => /^[a-f0-9]{24}$/i.test(String(s));
const perVisitor = (max, windowMin, message) => rateLimit({
  windowMs: windowMin * 60000, max, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => `${req.ip}:${req.params.id}`,
  handler: (req, res) => res.status(429).json({ message, source: 'limited' })
});
const askLimit = perVisitor(parseInt(process.env.ASSISTANT_IP_PER_5MIN || '30', 10), 5, 'You are sending messages very fast. Please wait a minute.');
const enquiryLimit = perVisitor(5, 60, 'Too many enquiries from this device. Please call us instead.');

async function published(id) {
  if (!isId(id)) return null;
  return Website.findOne({ _id: id, status: 'published' }, { userId: 1, businessInfo: 1 }).lean();
}

// ---- visitors ----
router.post('/:id/ask', askLimit, async (req, res) => {
  if (!await published(req.params.id)) return res.status(404).json({ message: 'Site not found' });
  const r = await assistant.ask({ websiteId: req.params.id, sessionId: req.body?.sessionId, message: req.body?.message });
  res.status(r.status).json(r.body);
});

router.get('/:id/menu', async (req, res) => {
  if (!await published(req.params.id)) return res.status(404).json({ message: 'Site not found' });
  const p = await assistant.getPack(req.params.id);
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ name: p.name, enabled: p.enabled, offerings: p.offerings, offer: p.offer, hours: p.hours, address: p.address, phone: p.phone, whatsapp: p.whatsapp });
});

router.post('/:id/enquiry', enquiryLimit, async (req, res) => {
  const site = await published(req.params.id);
  if (!site) return res.status(404).json({ message: 'Site not found' });
  const b = req.body || {};
  if (b.website) return res.json({ ok: true }); // honeypot field: bots fill it, people never see it
  const name = String(b.name || '').trim().slice(0, 100);
  const contact = String(b.contact || b.email || b.phone || '').trim().slice(0, 120);
  const message = String(b.message || '').trim().slice(0, 1500);
  if (!contact || !(/@/.test(contact) || /\d{7,}/.test(contact.replace(/\D/g, '')))) return res.status(400).json({ message: 'Please give an email or phone number.' });
  const e = await Enquiry.create({ websiteId: site._id, userId: site.userId, name, contact, message, via: b.via === 'assistant' ? 'assistant' : 'form' });
  require('../services/webhooks').emit(site._id, 'enquiry.created', { id: String(e._id), name, contact, message, via: e.via, status: 'new', createdAt: e.createdAt });
  await SiteKit.updateOne({ websiteId: site._id }, { $inc: { 'totals.enquiries': 1 } }).catch(() => {});
  assistant.bump(site._id, 'enquiries').catch(() => {});
  res.status(201).json({ ok: true, message: `Thanks${name ? `, ${name.split(' ')[0]}` : ''}! ${site.businessInfo?.name || 'We'} will get back to you soon.` });
});

// ---- owner ----
async function ownKit(req, res) {
  if (!isId(req.params.id)) { res.status(404).json({ message: 'Website not found' }); return null; }
  const site = await Website.findOne({ _id: req.params.id, userId: req.user.id }, { _id: 1, status: 1 }).lean();
  if (!site) { res.status(404).json({ message: 'Website not found' }); return null; }
  const kit = await assistant.getKit(site._id);
  if (!kit) { res.status(404).json({ message: 'Website is still being built' }); return null; }
  return { site, kit };
}

router.get('/:id/owner', auth, async (req, res) => {
  const o = await ownKit(req, res); if (!o) return;
  const enquiries = await Enquiry.find({ websiteId: o.site._id }).sort({ createdAt: -1 }).limit(50).lean();
  const pack = await assistant.getPack(o.site._id);
  const k = o.kit.toObject();
  const recent = k.recent || [];
  const bySource = recent.reduce((m, r) => ({ ...m, [r.source]: (m[r.source] || 0) + 1 }), {});
  res.json({
    kit: { enabled: k.enabled, facts: k.facts || {}, offerings: k.offerings || [], faqs: k.faqs || [], learned: k.learned || [],
      gaps: (k.gaps || []).sort((a, b) => b.count - a.count), usage: k.usage, totals: k.totals },
    recentBySource: bySource, enquiries, published: o.site.status === 'published',
    limits: assistant.LIMITS, packTokens: pack?.tokens || 0
  });
});

router.put('/:id/owner', auth, async (req, res) => {
  const o = await ownKit(req, res); if (!o) return;
  const b = req.body || {};
  const str = (v, n) => String(v ?? '').trim().slice(0, n);
  if (b.facts) {
    for (const f of ['hours', 'phone', 'whatsapp', 'email', 'address', 'delivery', 'booking', 'extra']) {
      if (b.facts[f] !== undefined) o.kit.facts[f] = str(b.facts[f], f === 'extra' ? 1000 : 300);
    }
  }
  if (Array.isArray(b.offerings)) o.kit.offerings = b.offerings.slice(0, 60).map(x => ({ name: str(x.name, 80), price: str(x.price, 40), description: str(x.description, 300), category: str(x.category, 40) })).filter(x => x.name);
  if (Array.isArray(b.faqs)) o.kit.faqs = b.faqs.slice(0, 40).map(x => ({ q: str(x.q, 200), a: str(x.a, 800) })).filter(x => x.q && x.a);
  if (typeof b.enabled === 'boolean') o.kit.enabled = b.enabled;
  // Memory invalidation: the facts changed, so answers the AI gave from the old facts may be wrong.
  // Keep only the ones the owner approved.
  o.kit.learned = (o.kit.learned || []).filter(l => l.approved);
  await o.kit.save();
  assistant.invalidate(o.site._id);
  res.json({ ok: true });
});

router.post('/:id/owner/learned/:lid', auth, async (req, res) => {
  const o = await ownKit(req, res); if (!o) return;
  const l = o.kit.learned.id(req.params.lid);
  if (!l) return res.status(404).json({ message: 'Not found' });
  if (req.body?.delete) l.deleteOne();
  else {
    if (typeof req.body?.a === 'string') l.a = req.body.a.trim().slice(0, 800);
    if (typeof req.body?.approved === 'boolean') l.approved = req.body.approved;
  }
  await o.kit.save();
  assistant.invalidate(o.site._id);
  res.json({ ok: true });
});

router.delete('/:id/owner/gaps/:gid', auth, async (req, res) => {
  const o = await ownKit(req, res); if (!o) return;
  o.kit.gaps.pull(req.params.gid);
  await o.kit.save();
  res.json({ ok: true });
});

router.post('/:id/owner/enquiries/:eid', auth, async (req, res) => {
  const o = await ownKit(req, res); if (!o) return;
  if (!isId(req.params.eid)) return res.status(404).json({ message: 'Not found' });
  await Enquiry.updateOne({ _id: req.params.eid, websiteId: o.site._id }, { $set: { status: req.body?.status === 'done' ? 'done' : 'new' } });
  res.json({ ok: true });
});

// The owner tries the assistant from the dashboard (works before publishing, counts like a visitor)
router.post('/:id/owner/ask', auth, async (req, res) => {
  const o = await ownKit(req, res); if (!o) return;
  const r = await assistant.ask({ websiteId: o.site._id, sessionId: `owner-${req.user.id}`, message: req.body?.message, owner: true });
  res.status(r.status).json(r.body);
});

module.exports = router;
