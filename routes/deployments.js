const crypto = require('crypto');
const express = require('express');
const { auth } = require('../middleware/auth');
const Website = require('../models/Website');
const { Runner, Deployment } = require('../models/Deployment');

// Owner-facing API: connect a server (runner), deploy a website to it for a limited time, stop it.
const router = express.Router();
const isId = s => /^[a-f0-9]{24}$/i.test(String(s));
const ACTIVE = ['queued', 'building', 'running', 'stop-requested'];
const ONLINE_MS = 45 * 1000;
const view = r => r && ({ _id: r._id, name: r.name, lastSeen: r.lastSeen, info: r.info, online: !!r.lastSeen && Date.now() - new Date(r.lastSeen).getTime() < ONLINE_MS });

// Runners connected to this account
router.get('/runners', auth, async (req, res) => {
  const list = await Runner.find({ userId: req.user.id }).sort({ lastSeen: -1 }).lean();
  res.json({ runners: list.map(view) });
});

// Connect a server: returns the token ONCE (only its hash is stored)
router.post('/runners', auth, async (req, res) => {
  const token = 'aitk_rn_' + crypto.randomBytes(24).toString('base64url');
  const r = await Runner.create({
    userId: req.user.id, name: String(req.body?.name || 'My server').slice(0, 40),
    tokenHash: crypto.createHash('sha256').update(token).digest('hex')
  });
  res.status(201).json({ runner: view(r.toObject()), token });
});

router.delete('/runners/:runnerId', auth, async (req, res) => {
  if (!isId(req.params.runnerId)) return res.status(404).json({ message: 'Not found' });
  await Runner.deleteOne({ _id: req.params.runnerId, userId: req.user.id });
  res.json({ ok: true });
});

router.get('/:websiteId', auth, async (req, res) => {
  if (!isId(req.params.websiteId)) return res.status(404).json({ message: 'Website not found' });
  const list = await Deployment.find({ websiteId: req.params.websiteId, userId: req.user.id }).sort({ createdAt: -1 }).limit(10).lean();
  res.json({ deployments: list });
});

// Queue a deployment; a runner of this owner picks it up
router.post('/:websiteId', auth, async (req, res) => {
  try {
    const { websiteId } = req.params;
    if (!isId(websiteId)) return res.status(404).json({ message: 'Website not found' });
    const site = await Website.findOne({ _id: websiteId, userId: req.user.id }, { 'content.html': 1 }).lean();
    if (!site?.content?.html) return res.status(404).json({ message: 'This website has no content yet' });
    const runners = await Runner.find({ userId: req.user.id }).lean();
    if (!runners.length) return res.status(400).json({ message: 'Connect a server first' });
    if (await Deployment.exists({ websiteId, userId: req.user.id, status: { $in: ACTIVE } })) {
      return res.status(409).json({ message: 'This website already has a deployment running' });
    }
    const ttl = Math.min(Math.max(parseInt(req.body?.ttlMinutes, 10) || 60, 10), 240);
    const d = await Deployment.create({ websiteId, userId: req.user.id, ttlMinutes: ttl, log: [{ msg: `Queued for ${ttl} minutes` }] });
    res.status(201).json({ deployment: d, runnerOnline: runners.some(r => view(r).online) });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

router.post('/:websiteId/:deploymentId/stop', auth, async (req, res) => {
  if (!isId(req.params.deploymentId)) return res.status(404).json({ message: 'Not found' });
  const d = await Deployment.findOne({ _id: req.params.deploymentId, userId: req.user.id });
  if (!d) return res.status(404).json({ message: 'Not found' });
  if (d.status === 'queued') { d.status = 'stopped'; d.endedAt = new Date(); d.log.push({ msg: 'Cancelled before it started' }); }
  else if (['building', 'running'].includes(d.status)) { d.status = 'stop-requested'; d.log.push({ msg: 'Stop requested' }); }
  await d.save();
  res.json({ deployment: d });
});

module.exports = router;
