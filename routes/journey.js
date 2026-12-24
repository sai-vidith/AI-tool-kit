const express = require('express');
const { auth } = require('../middleware/auth');
const Idea = require('../models/Idea');
const Website = require('../models/Website');
const WebsiteContext = require('../models/WebsiteContext');
const journeyService = require('../services/journeyService');
const documents = require('../services/documents');
const similar = require('../services/similarStartups');
const founderTools = require('../services/founderTools');
const lawWatch = require('../services/lawWatch');
const { generateJSON } = require('../services/llm');
const { moduleStates } = require('./workspaces');

// The journey of each idea (stages, tasks, checkpoints, evidence) and the documents built from it.
const router = express.Router();
const isId = s => /^[a-f0-9]{24}$/i.test(String(s));

// Loads the idea and its journey, and ticks off tasks the workspace modules have already done
async function load(userId, ideaId) {
  if (!isId(ideaId)) return {};
  const idea = await Idea.findOne({ _id: ideaId, userId });
  if (!idea) return {};
  const journey = await journeyService.getOrCreate(idea);
  if (idea.websiteId) {
    const ctx = await WebsiteContext.findOne({ websiteId: idea.websiteId }, { websiteId: 1, workflow: 1, plan: 1 }).lean();
    if (journeyService.syncModules(journey, moduleStates(ctx))) await journey.save();
  }
  return { idea, journey };
}
// If another request changed the journey between our read and our save (Mongoose VersionError),
// read it again and apply the change once more.
const wrap = fn => async (req, res) => {
  for (let attempt = 1; ; attempt++) {
    try {
      const { idea, journey } = await load(req.user.id, req.params.ideaId);
      if (!idea) return res.status(404).json({ message: 'Idea not found' });
      return await fn(req, res, idea, journey);
    } catch (e) {
      if (e.name === 'VersionError' && attempt < 3 && !res.headersSent) continue;
      return res.status(e.status || 500).json({ message: e.status ? e.message : 'Something went wrong. Try again.' });
    }
  }
};

// Next step for every idea of this user: the home screen and the chat bot use this
router.get('/', auth, async (req, res) => {
  const ideas = await Idea.find({ userId: req.user.id, status: { $nin: ['queued', 'analyzing'] } }).sort({ updatedAt: -1 }).limit(20);
  const out = [];
  for (const idea of ideas) {
    if (idea.analysis?.verdict === 'rejected') continue;
    const j = await journeyService.getOrCreate(idea);
    out.push({ ideaId: String(idea._id), title: idea.chosenName || idea.analysis?.title || idea.text.slice(0, 40), track: j.track, next: journeyService.nextStep(j) });
  }
  res.json({ journeys: out });
});

router.get('/:ideaId', auth, wrap(async (req, res, idea, journey) => {
  if (journey.tailored === 'none' && idea.status !== 'queued' && idea.status !== 'analyzing') {
    journeyService.tailor(idea, journey).catch(e => console.warn('[journey] tailor:', e.message)); // in the background
  }
  // Mark steps whose official page changed recently, so nobody relies on an old fee or rule unknowingly
  const v = journeyService.view(journey);
  const changed = await lawWatch.changedMap().catch(() => new Map());
  if (changed.size) for (const s of v.stages) for (const t of s.tasks) for (const l of t.links || []) if (changed.get(l.url)) l.updatedAt = changed.get(l.url);
  if (['hi', 'te'].includes(req.query.lang)) await localizeJourney(v, req.query.lang);
  res.json({ journey: v });
}));

// Telugu / Hindi: translate the words a founder reads (labels, goals, task titles and reasons,
// the next step). Your own notes and outputs stay as you wrote them.
const i18n = require('../services/i18n');
async function localizeJourney(v, lang) {
  const slots = [];
  const add = (obj, field) => { if (obj && typeof obj[field] === 'string' && obj[field].trim()) slots.push([obj, field]); };
  add(v, 'trackLabel');
  for (const s of v.stages) { add(s, 'label'); add(s, 'goal'); for (const t of s.tasks) { add(t, 'title'); add(t, 'why'); } }
  add(v.next, 'text'); add(v.next, 'why'); add(v.next, 'stageLabel');
  const out = await i18n.translate(slots.map(([o, f]) => o[f]), lang);
  slots.forEach(([o, f], i) => { o[f] = out[i]; });
  v.lang = lang;
}

// Change the track (hardware, software, local, msme) or where you start
router.put('/:ideaId', auth, wrap(async (req, res, idea, journey) => {
  const { track, startAt } = req.body || {};
  if (track && !journeyService.TRACK[track]) return res.status(400).json({ message: `Track must be one of: ${Object.keys(journeyService.TRACK).join(', ')}` });
  if (startAt && !journeyService.STAGE_KEYS.includes(startAt)) return res.status(400).json({ message: 'Unknown stage' });
  await journeyService.reshape(journey, { track, startAt });
  res.json({ journey: journeyService.view(journey) });
}));

// Mark a task done or not, with an optional note
router.patch('/:ideaId/tasks/:key', auth, wrap(async (req, res, idea, journey) => {
  const task = journey.stages.flatMap(s => s.tasks).find(t => t.key === req.params.key);
  if (!task) return res.status(404).json({ message: 'Task not found' });
  const { status, note } = req.body || {};
  if (status && !['todo', 'done', 'skipped'].includes(status)) return res.status(400).json({ message: 'Status must be todo, done or skipped' });
  if (status) { task.status = status; task.doneAt = status === 'todo' ? null : new Date(); }
  if (typeof note === 'string') { task.output = note.slice(0, 4000); task.outputSource = 'you'; }
  journey.version += 1;
  await journey.save();
  res.json({ journey: journeyService.view(journey) });
}));

// Let the agent draft an agent task (angles, assumptions, interview script, BOM...)
router.post('/:ideaId/tasks/:key/draft', auth, wrap(async (req, res, idea, journey) => {
  const task = await journeyService.draft(idea, journey, req.params.key);
  await journey.save();
  res.json({ task, journey: journeyService.view(journey) });
}));

router.post('/:ideaId/evidence', auth, wrap(async (req, res, idea, journey) => {
  const { assumption, finding, result } = req.body || {};
  if (!String(finding || '').trim()) return res.status(400).json({ message: 'Write what you found.' });
  const stage = journey.stages.find(s => s.status === 'active')?.key || 'research';
  journey.evidence.push({ stage, assumption: String(assumption || 'General').slice(0, 300), finding: String(finding).slice(0, 1000),
    result: ['supports', 'contradicts', 'unclear'].includes(result) ? result : 'unclear' });
  if (journey.evidence.length > 300) journey.evidence = journey.evidence.slice(-300);
  journey.version += 1;
  await journey.save();
  res.status(201).json({ journey: journeyService.view(journey) });
}));

// Checkpoint: go on, change course (pivot) or stop
router.post('/:ideaId/stages/:stage/decision', auth, wrap(async (req, res, idea, journey) => {
  journeyService.decide(journey, req.params.stage, req.body?.decision, req.body?.note);
  await journey.save();
  res.json({ journey: journeyService.view(journey) });
}));
router.post('/:ideaId/reopen', auth, wrap(async (req, res, idea, journey) => {
  journeyService.reopen(journey); await journey.save();
  res.json({ journey: journeyService.view(journey) });
}));

// Startups like yours: closest cited companies, plus failures to learn from
router.get('/:ideaId/similar', auth, wrap(async (req, res, idea, journey) => {
  res.json(similar.forIdea(idea, journey));
}));

// ---- Costs: one-time and monthly items, with runway ----
const costView = j => {
  const items = j.costs?.items?.length ? j.costs.items.map(x => x.toObject ? x.toObject() : x) : founderTools.costTemplate(j.track).map(x => ({ ...x, by: x.known ? 'official' : undefined }));
  return { items, cash: j.costs?.cash || 0, summary: founderTools.costSummary(items, j.costs?.cash || 0), updatedAt: j.costs?.updatedAt || null };
};
router.get('/:ideaId/costs', auth, wrap(async (req, res, idea, journey) => res.json(costView(journey))));
router.put('/:ideaId/costs', auth, wrap(async (req, res, idea, journey) => {
  const items = (Array.isArray(req.body?.items) ? req.body.items : []).slice(0, 60).map((x, i) => ({
    id: String(x.id || `u${i}`).slice(0, 20), label: String(x.label || '').slice(0, 160), kind: x.kind === 'monthly' ? 'monthly' : 'one-time',
    amount: x.amount === null || x.amount === '' || x.amount === undefined ? null : Math.max(0, Math.min(1e11, Number(x.amount) || 0)),
    note: String(x.note || '').slice(0, 300), source: x.source ? String(x.source).slice(0, 300) : null,
    by: ['official', 'you', 'ai'].includes(x.by) ? x.by : 'you'
  })).filter(x => x.label);
  journey.costs = { items, cash: Math.max(0, Number(req.body?.cash) || 0), updatedAt: new Date() };
  journey.version += 1;
  await journey.save();
  res.json(costView(journey));
}));
// The AI fills only the blank amounts, as ranges' midpoints, marked "ai" so the founder replaces them with quotes
router.post('/:ideaId/costs/estimate', auth, wrap(async (req, res, idea, journey) => {
  const view = costView(journey);
  const blanks = view.items.filter(x => x.amount === null || x.amount === undefined);
  if (!blanks.length) return res.json({ ...view, estimated: 0 });
  const r = await generateJSON({
    task: 'cost-estimate', temperature: 0.3, maxTokens: 900, requiredKeys: ['estimates'],
    system: 'You estimate start-up costs in India in rupees for a first-time founder. Give a realistic midpoint for a small, lean start in the city given. If you cannot estimate an item sensibly, return null for it. Return JSON only.',
    prompt: `${journeyService.ideaBrief(idea, journey)}\n\nItems to estimate (id: label, one-time or monthly):\n${blanks.map(b => `${b.id}: ${b.label} (${b.kind})`).join('\n')}\n\nReturn {"estimates":[{"id":"","amount":number|null,"note":"what this assumes, under 15 words"}]}`
  });
  let n = 0;
  if (r.ok && Array.isArray(r.data.estimates)) {
    for (const e of r.data.estimates) {
      const it = view.items.find(x => x.id === e.id && (x.amount === null || x.amount === undefined));
      if (it && Number.isFinite(Number(e.amount)) && e.amount !== null && Number(e.amount) >= 0) {
        it.amount = Math.round(Number(e.amount)); it.by = 'ai'; it.note = `AI estimate: ${String(e.note || '').slice(0, 120)}. Replace with a real quote.`; n++;
      }
    }
  }
  journey.costs = { items: view.items, cash: view.cash, updatedAt: new Date() };
  journey.version += 1;
  await journey.save();
  res.json({ ...costView(journey), estimated: n, aiAvailable: r.ok });
}));

// ---- Co-founders: suggested split with reasons ----
router.get('/:ideaId/founders', auth, wrap(async (req, res, idea, journey) => {
  const founders = (journey.founders || []).map(f => ({ name: f.name, scores: f.scores }));
  res.json({ factors: founderTools.FACTORS, founders, split: founders.length >= 2 ? founderTools.split(founders) : null });
}));
router.put('/:ideaId/founders', auth, wrap(async (req, res, idea, journey) => {
  const split = founderTools.split(Array.isArray(req.body?.founders) ? req.body.founders : []);
  journey.founders = (req.body.founders || []).slice(0, 6).map((f, i) => ({ name: split.result[i].name, scores: Object.fromEntries(founderTools.FACTORS.map(x => [x.key, Number(f.scores?.[x.key] ?? f[x.key]) || 0])) }));
  journey.version += 1;
  await journey.save();
  res.json({ factors: founderTools.FACTORS, founders: journey.founders, split });
}));

// ---- Do it yourself: business profile, due dates, filed references ----
const diy = require('../services/diyGuides');
const dueReminders = require('../services/dueReminders');
const filingView = j => {
  const f = j.filing || {};
  const done = new Set((f.done || []).map(d => d.key));
  return {
    profile: { entity: f.entity || 'proprietorship', gst: f.gst || 'none', staff: f.staff || 0, tds: !!f.tds, remind: !!f.remind },
    due: diy.dueDates(f, new Date(), 90).map(d => ({ ...d, key: `${d.date}|${d.what}`, done: done.has(`${d.date}|${d.what}`) })),
    filed: (f.done || []).slice(-30)
  };
};
router.get('/:ideaId/filing', auth, wrap(async (req, res, idea, journey) => res.json(filingView(journey))));
router.put('/:ideaId/filing', auth, wrap(async (req, res, idea, journey) => {
  const b = req.body || {};
  const f = journey.filing || (journey.filing = {});
  if (['proprietorship', 'llp', 'pvt'].includes(b.entity)) f.entity = b.entity;
  if (['none', 'monthly', 'qrmp'].includes(b.gst)) f.gst = b.gst;
  if (b.staff != null) f.staff = Math.max(0, Math.min(100000, Number(b.staff) || 0));
  if (b.tds != null) f.tds = !!b.tds;
  if (b.remind != null) f.remind = !!b.remind;
  journey.markModified('filing');
  await journey.save();
  res.json(filingView(journey));
}));
router.post('/:ideaId/filing/done', auth, wrap(async (req, res, idea, journey) => {
  const key = String(req.body?.key || '').slice(0, 200);
  if (!/^\d{4}-\d{2}-\d{2}\|.+/.test(key)) return res.status(400).json({ message: 'Pick a due item.' });
  const ref = String(req.body?.ref || '').trim().slice(0, 60);
  await journey.constructor.updateOne({ _id: journey._id, 'filing.done.key': { $ne: key } }, { $push: { 'filing.done': { key, ref, at: new Date() } } });
  const fresh = await journey.constructor.findById(journey._id);
  res.json(filingView(fresh));
}));

// ---- Loan-ready pack ----
const loanPack = require('../services/loanPack');
router.get('/:ideaId/loan', auth, wrap(async (req, res, idea, journey) => res.json(loanPack.view(journey.loan || {}, journey.costs))));
router.put('/:ideaId/loan', auth, wrap(async (req, res, idea, journey) => {
  journey.loan = loanPack.input(req.body || {});
  journey.markModified('loan');
  await journey.save();
  res.json(loanPack.view(journey.loan, journey.costs));
}));

// Documents: download now, or get a signed link to share (valid 24 hours)
router.get('/:ideaId/documents/:kind', auth, wrap(async (req, res, idea, journey) => {
  const website = idea.websiteId ? await Website.findById(idea.websiteId, { status: 1 }).lean() : null;
  const doc = await documents.build(req.params.kind, idea, journey, website);
  res.set({ 'Content-Type': doc.type, 'Content-Disposition': `attachment; filename="${doc.filename}"` }).send(doc.buffer);
}));
router.post('/:ideaId/documents/:kind/link', auth, wrap(async (req, res, idea) => {
  if (!documents.KINDS[req.params.kind]) return res.status(400).json({ message: 'Unknown document' });
  res.json({ url: `/files/${documents.sign(req.user.id, idea._id, req.params.kind)}` });
}));

// Public, signed download (used by chat links). Mounted separately at /files.
const files = express.Router();
files.get('/:token', async (req, res) => {
  const t = documents.verify(req.params.token);
  if (!t) return res.status(410).send('This link has expired. Ask for the file again.');
  try {
    const { idea, journey } = await load(t.userId, t.ideaId);
    if (!idea) return res.status(404).send('Not found');
    const website = idea.websiteId ? await Website.findById(idea.websiteId, { status: 1 }).lean() : null;
    const doc = await documents.build(t.kind, idea, journey, website);
    res.set({ 'Content-Type': doc.type, 'Content-Disposition': `attachment; filename="${doc.filename}"`, 'Cache-Control': 'private, no-store' }).send(doc.buffer);
  } catch (e) { res.status(500).send('Could not build the file'); }
});

module.exports = { router, files, load };
