const express = require('express');
const { auth } = require('../middleware/auth');
const Idea = require('../models/Idea');
const WebsiteContext = require('../models/WebsiteContext');
const coordinator = require('../services/agentCoordinator');

// Workspaces (v4): one per idea. Each module of a business (website, marketing, API...) has
// its own status and can be run on its own, and several businesses can be worked on at once.
const router = express.Router();
const isId = s => /^[a-f0-9]{24}$/i.test(String(s));
const RUNNABLE = coordinator.STAGES.map(s => s.module);

function moduleStates(ctx) {
  if (!ctx) return {};
  const wf = ctx.workflow || {};
  const out = {};
  for (const s of coordinator.STAGES) {
    let state = 'pending';
    if ((wf.completedStages || []).includes(s.stage)) state = 'done';
    else if ((wf.failedStages || []).includes(s.stage)) state = 'failed';
    else if (coordinator.runningModules(ctx.websiteId).includes(s.module)) state = 'running';
    else if ((wf.skippedStages || []).includes(s.stage) || ctx.plan?.modules?.[s.module] === false) state = 'off';
    else if (s.needs.some(n => (wf.failedStages || []).includes(n))) state = 'blocked';
    else if (!coordinator.isRunning(ctx.websiteId) && s.needs.some(n => !(wf.completedStages || []).includes(n))) state = 'off';
    const runs = (wf.stageRuns || []).filter(r => r.stage === s.stage);
    const last = runs[runs.length - 1];
    out[s.module] = { state, needs: s.needs.map(n => coordinator.STAGES.find(x => x.stage === n).module), lastMs: last?.ok ? last.ms : null, error: state === 'failed' ? last?.error : null, attempts: runs.length };
  }
  return out;
}

// Tabs: every idea of this user with a one-word state
router.get('/', auth, async (req, res) => {
  const ideas = await Idea.find({ userId: req.user.id }, { text: 1, status: 1, chosenName: 1, websiteId: 1, 'analysis.title': 1, 'analysis.verdict': 1, updatedAt: 1 })
    .sort({ updatedAt: -1 }).limit(50).lean();
  const ctxs = await WebsiteContext.find({ websiteId: { $in: ideas.filter(i => i.websiteId).map(i => i.websiteId) } }, { websiteId: 1, workflow: 1, plan: 1 }).lean();
  const byWeb = new Map(ctxs.map(c => [String(c.websiteId), c]));
  res.json({ workspaces: ideas.map(i => {
    const c = i.websiteId ? byWeb.get(String(i.websiteId)) : null;
    const busy = ['queued', 'analyzing'].includes(i.status) || (c && coordinator.isRunning(c.websiteId));
    return { id: String(i._id), title: i.chosenName || i.analysis?.title || i.text.slice(0, 40), verdict: i.analysis?.verdict || null,
      status: i.status, websiteId: i.websiteId ? String(i.websiteId) : null, busy: !!busy,
      modules: c ? moduleStates(c) : null, updatedAt: i.updatedAt };
  }) });
});

router.get('/:ideaId', auth, async (req, res) => {
  if (!isId(req.params.ideaId)) return res.status(404).json({ message: 'Workspace not found' });
  const idea = await Idea.findOne({ _id: req.params.ideaId, userId: req.user.id }).lean();
  if (!idea) return res.status(404).json({ message: 'Workspace not found' });
  const ctx = idea.websiteId ? await WebsiteContext.findOne({ websiteId: idea.websiteId }, { websiteId: 1, workflow: 1, plan: 1, version: 1 }).lean() : null;
  res.json({ id: String(idea._id), websiteId: idea.websiteId ? String(idea.websiteId) : null, status: idea.status,
    building: ctx ? coordinator.isRunning(ctx.websiteId) : false, version: ctx?.version || null, modules: moduleStates(ctx) });
});

// Run (or run again) one module. Others keep their results and keep running.
router.post('/:ideaId/modules/:module/run', auth, async (req, res) => {
  if (!isId(req.params.ideaId)) return res.status(404).json({ message: 'Workspace not found' });
  const { module } = req.params;
  if (!RUNNABLE.includes(module)) return res.status(400).json({ message: `Unknown module. Use one of: ${RUNNABLE.join(', ')}` });
  const idea = await Idea.findOne({ _id: req.params.ideaId, userId: req.user.id }).lean();
  if (!idea) return res.status(404).json({ message: 'Workspace not found' });
  if (!idea.websiteId) return res.status(409).json({ message: 'Start the business first (pick a name on the Overview tab).' });
  try {
    const r = await coordinator.runModule(idea.websiteId, module);
    res.status(202).json(r);
  } catch (e) { res.status(e.status || 500).json({ message: e.message }); }
});

router.moduleStates = moduleStates;
module.exports = router;
