const crypto = require('crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const Website = require('../models/Website');
const { Runner, Deployment } = require('../models/Deployment');

// Runner-facing API (mounted at /runner-api, outside the /api limiter).
// A runner polls every few seconds: heartbeat, claim a queued job, report progress.
const router = express.Router();
router.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 1500 }));

router.use(async (req, res, next) => {
  const token = req.get('X-Runner-Token') || '';
  if (!token.startsWith('aitk_rn_')) return res.status(401).json({ message: 'Runner token required' });
  const runner = await Runner.findOne({ tokenHash: crypto.createHash('sha256').update(token).digest('hex') });
  if (!runner) return res.status(401).json({ message: 'Unknown runner token' });
  req.runner = runner;
  next();
});

// Heartbeat + work list: what to start, what to stop
router.post('/poll', async (req, res) => {
  const r = req.runner;
  r.lastSeen = new Date();
  r.info = { hostname: String(req.body?.hostname || '').slice(0, 60), docker: String(req.body?.docker || '').slice(0, 40),
    running: Number(req.body?.running) || 0, maxSites: Number(req.body?.maxSites) || 3 };
  await r.save();

  const now = new Date();
  // Running deployments past their time are told to stop
  await Deployment.updateMany({ runnerId: r._id, status: 'running', expiresAt: { $lte: now } },
    { $set: { status: 'stop-requested' }, $push: { log: { at: now, msg: 'Time limit reached' } } });
  const toStop = await Deployment.find({ runnerId: r._id, status: 'stop-requested' }, { _id: 1, container: 1, image: 1, expiresAt: 1 }).lean();
  const keep = await Deployment.find({ runnerId: r._id, status: { $in: ['building', 'running'] } }, { _id: 1 }).lean();

  // Claim at most one queued job per poll, if the runner has room
  let job = null;
  if ((Number(req.body?.running) || 0) < (Number(req.body?.maxSites) || 3)) {
    const d = await Deployment.findOneAndUpdate(
      { userId: r.userId, status: 'queued' },
      { $set: { status: 'building', runnerId: r._id }, $push: { log: { at: now, msg: `Picked up by ${r.info.hostname || r.name}` } } },
      { sort: { createdAt: 1 }, new: true }
    ).lean();
    if (d) {
      const w = await Website.findById(d.websiteId, { content: 1, businessInfo: 1 }).lean();
      const css = `<style>${require('../services/siteTheme').themedCSS(w?.businessInfo)}</style>`;
      const html = String(w?.content?.html || '')
        .replace('<link rel="stylesheet" href="styles.css">', css)
        .replace('</body>', `<script>${w?.content?.javascript || ''}</script></body>`);
      // The deployed copy keeps a backend: its assistant, menu and contact form call this server
      const kit = await require('../models/SiteKit').findOne({ websiteId: d.websiteId }, { enabled: 1 }).lean();
      const api = process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
      const full = require('../services/siteKitWidget').addKit(html, { api, site: d.websiteId, name: w?.businessInfo?.name, assistant: kit ? kit.enabled !== false : true });
      job = { id: String(d._id), websiteId: String(d.websiteId), ttlMinutes: d.ttlMinutes, name: w?.businessInfo?.name || 'site', html: full };
    }
  }
  res.json({ job, stop: toStop.map(d => ({ id: String(d._id), container: d.container, image: d.image })), keep: keep.map(d => String(d._id)) });
});

// Progress report for one deployment
router.post('/jobs/:id', async (req, res) => {
  const d = await Deployment.findOne({ _id: req.params.id, runnerId: req.runner._id });
  if (!d) return res.status(404).json({ message: 'Not found' });
  const { status, url, container, image, error, msg } = req.body || {};
  if (msg) d.log.push({ msg: String(msg).slice(0, 300) });
  if (container) d.container = String(container).slice(0, 80);
  if (image) d.image = String(image).slice(0, 120);
  if (url) d.url = String(url).slice(0, 200);
  if (status === 'running' && d.status === 'building') {
    d.status = 'running'; d.startedAt = new Date(); d.expiresAt = new Date(Date.now() + d.ttlMinutes * 60000);
  } else if (['stopped', 'failed'].includes(status)) {
    d.status = status === 'failed' ? 'failed' : (d.expiresAt && d.expiresAt <= new Date() ? 'expired' : 'stopped');
    d.endedAt = new Date();
    if (error) d.error = String(error).slice(0, 500);
  }
  await d.save();
  res.json({ ok: true, status: d.status });
});

module.exports = router;
