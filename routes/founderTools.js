const express = require('express');
const { auth } = require('../middleware/auth');
const tools = require('../services/founderTools');
const lawWatch = require('../services/lawWatch');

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

module.exports = router;
