const express = require('express');
const { auth } = require('../middleware/auth');
const Idea = require('../models/Idea');
const Website = require('../models/Website');
const contextManager = require('../services/contextManager');
const ideaService = require('../services/ideaService');

// Ideas: analysed in the background, then built into exactly what they need.
const router = express.Router();
const MAX_OPEN = parseInt(process.env.IDEA_MAX_OPEN || '3', 10);       // queued/analysing at once, per user
const MAX_PER_DAY = parseInt(process.env.IDEA_MAX_PER_DAY || '25', 10);
const isId = s => /^[a-f0-9]{24}$/i.test(String(s));

async function withPosition(idea) {
  const o = idea.toObject ? idea.toObject() : idea;
  if (o.status === 'queued') o.queuePosition = 1 + await Idea.countDocuments({ status: 'queued', createdAt: { $lt: o.createdAt } });
  return o;
}

router.post('/', auth, async (req, res) => {
  const text = String(req.body?.text || '').trim();
  if (text.length < 5) return res.status(400).json({ message: 'Describe the idea in a few words at least.' });
  if (text.length > 3000) return res.status(400).json({ message: 'Keep the idea under 3000 characters.' });
  const userId = req.user.id;
  const [open, today] = await Promise.all([
    Idea.countDocuments({ userId, status: { $in: ['queued', 'analyzing'] } }),
    Idea.countDocuments({ userId, createdAt: { $gte: new Date(Date.now() - 86400000) } })
  ]);
  if (open >= MAX_OPEN) return res.status(429).json({ message: `You already have ${open} ideas being analysed. Wait for one to finish.` });
  if (today >= MAX_PER_DAY) return res.status(429).json({ message: 'Daily idea limit reached. Try again tomorrow.' });
  const idea = await Idea.create({ userId, text });
  ideaService.kick();
  res.status(202).json({ idea: await withPosition(idea) });
});

router.get('/', auth, async (req, res) => {
  const ideas = await Idea.find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(50).lean();
  res.json({ ideas: await Promise.all(ideas.map(withPosition)) });
});

router.get('/:id', auth, async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Idea not found' });
  const idea = await Idea.findOne({ _id: req.params.id, userId: req.user.id }).lean();
  if (!idea) return res.status(404).json({ message: 'Idea not found' });
  res.json({ idea: await withPosition(idea) });
});

// Answer the questions and analyse again (the answers become part of the business details)
router.post('/:id/answers', auth, async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Idea not found' });
  const answers = (Array.isArray(req.body?.answers) ? req.body.answers : [])
    .map(x => ({ q: String(x.q || '').slice(0, 200), a: String(x.a || '').trim().slice(0, 600) })).filter(x => x.q && x.a).slice(0, 10);
  if (!answers.length) return res.status(400).json({ message: 'Answer at least one question.' });
  const idea = await Idea.findOne({ _id: req.params.id, userId: req.user.id });
  if (!idea) return res.status(404).json({ message: 'Idea not found' });
  if (['queued', 'analyzing', 'building'].includes(idea.status)) return res.status(409).json({ message: 'Still working on this idea.' });
  const merged = new Map((idea.answers || []).map(x => [x.q, x]));
  for (const a of answers) merged.set(a.q, a);
  idea.answers = [...merged.values()];
  idea.status = 'queued'; idea.attempts = 0; idea.round += 1; idea.error = null;
  await idea.save();
  ideaService.kick();
  res.status(202).json({ idea: await withPosition(idea) });
});

// Build from an analysed idea: only the parts its verdict needs
router.post('/:id/build', auth, async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Idea not found' });
  const idea = await Idea.findOne({ _id: req.params.id, userId: req.user.id });
  if (!idea) return res.status(404).json({ message: 'Idea not found' });
  if (idea.websiteId) return res.status(409).json({ message: 'Already built', websiteId: idea.websiteId });
  if (idea.status !== 'ready') return res.status(409).json({ message: 'The idea is not analysed yet.' });
  const a = idea.analysis || {};
  if (a.verdict === 'rejected') return res.status(400).json({ message: 'This idea was rejected, so nothing can be built.' });

  const name = String(req.body?.name || idea.chosenName || a.names?.[0]?.name || '').trim().slice(0, 80);
  if (!name) return res.status(400).json({ message: 'Pick a name first.' });
  const modules = { ...(a.modules || ideaService.MODULES.business) };
  // The owner may switch the optional parts off (or the marketing plan on for a website-only idea)
  // v4: every part is optional, so a founder can start with only the marketing plan or only
  // the API and add the website later from its tab. Photos and the audit go with the website.
  for (const k of ['website', 'marketing', 'campaigns', 'assistant', 'api']) if (typeof req.body?.modules?.[k] === 'boolean') modules[k] = req.body.modules[k];
  if (modules.website === undefined) modules.website = true;
  if (modules.api === undefined) modules.api = false;
  modules.images = modules.website; modules.audit = modules.website;
  if (!['website', 'marketing', 'api'].some(k => modules[k])) return res.status(400).json({ message: 'Pick at least one part to build.' });

  const p = a.profile || {};
  const answers = (idea.answers || []).map(x => `${x.q} ${x.a}`).join(' ');
  const description = [p.description || idea.text, p.location && !String(p.description).includes(p.location) ? `Located in ${p.location}.` : '']
    .filter(Boolean).join(' ').slice(0, 1500);
  const businessContext = {
    name, industry: a.industry || 'Other', description,
    targetAudience: p.targetAudience || '', keyServices: (p.keyServices || []).slice(0, 8), tone: p.tone || 'Friendly',
    keywords: [], style: modules.marketing ? 'business' : 'simple'
  };
  const website = await Website.create({ userId: req.user.id, businessInfo: { name, industry: businessContext.industry, description }, status: 'draft' });
  idea.status = 'building'; idea.chosenName = name; idea.websiteId = website._id;
  await idea.save();
  await contextManager.createContext(website._id, req.user.id, `Website for ${name}: ${description} ${answers}`.slice(0, 3000), businessContext,
    { modules, ideaId: idea._id, kind: a.verdict === 'website-only' ? 'website-only' : 'business', autoDeploy: req.body?.autoDeploy !== false });
  res.status(202).json({ websiteId: website._id, modules });
});

router.delete('/:id', auth, async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Idea not found' });
  const r = await Idea.deleteOne({ _id: req.params.id, userId: req.user.id, status: { $nin: ['analyzing', 'building'] } });
  if (!r.deletedCount) return res.status(409).json({ message: 'Cannot delete this idea right now.' });
  res.json({ ok: true });
});

module.exports = router;
