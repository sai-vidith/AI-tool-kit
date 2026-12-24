const express = require('express');
const { auth } = require('../middleware/auth');
const tools = require('../services/founderTools');
const lawWatch = require('../services/lawWatch');
const diy = require('../services/diyGuides');

// Reference tools that do not belong to one idea: the compliance calendar, mergers, and the
// latest changes on official pages.
const router = express.Router();

router.get('/compliance', auth, (req, res) => {
  res.json(tools.compliance({ entity: req.query.entity, gst: req.query.gst !== '0', staff: Number(req.query.staff) || 0 }));
});
router.get('/mergers', auth, (req, res) => res.json(tools.MERGERS));
router.get('/updates', auth, async (req, res) => {
  res.json({ watching: lawWatch.sources().length, enabled: process.env.LAW_WATCH === '1', sources: await lawWatch.updates() });
});
// Owners can ask for a check now (rate-limited by the global /api limiter; the job is polite: one page at a time)
let running = null;
router.post('/updates/check', auth, async (req, res) => {
  if (!running) running = lawWatch.checkAll().finally(() => { running = null; });
  res.status(202).json({ started: true });
});

// Do it yourself: filing guides, late-payment interest, invoice clause, where to get help
router.get('/diy', auth, (req, res) => res.json({ checked: diy.CHECKED, labels: diy.LABELS, guides: diy.list() }));
router.get('/diy/:key', auth, (req, res) => {
  const g = diy.get(req.params.key);
  return g ? res.json(g) : res.status(404).json({ message: 'No such guide' });
});
router.post('/late-interest', auth, (req, res) => {
  try { res.json(diy.lateInterest(req.body || {})); } catch (e) { res.status(e.status || 500).json({ message: e.message }); }
});
router.get('/invoice-clause', auth, (req, res) => res.json({ text: diy.INVOICE_CLAUSE(String(req.query.udyam || '').slice(0, 40)) }));
router.get('/help', auth, (req, res) => res.json(diy.HELP));

module.exports = router;
