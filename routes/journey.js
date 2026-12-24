const express = require('express');
const { auth } = require('../middleware/auth');
const Idea = require('../models/Idea');
const Website = require('../models/Website');
const WebsiteContext = require('../models/WebsiteContext');
const journeyService = require('../services/journeyService');
const documents = require('../services/documents');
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
const wrap = fn => async (req, res) => {
  try {
    const { idea, journey } = await load(req.user.id, req.params.ideaId);
    if (!idea) return res.status(404).json({ message: 'Idea not found' });
    await fn(req, res, idea, journey);
  } catch (e) { res.status(e.status || 500).json({ message: e.message }); }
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
  res.json({ journey: journeyService.view(journey) });
}));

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
