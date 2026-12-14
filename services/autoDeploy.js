const { Runner, Deployment } = require('../models/Deployment');

// After a successful build, put the site online on the owner's own server (e.g. the spare PC's
// Docker) when one is connected and has room. A rebuild replaces the copy that is running, so
// the deployed site always shows the latest content. Never blocks or fails the build.
const ONLINE_MS = 45 * 1000;
const ACTIVE = ['queued', 'building', 'running', 'stop-requested'];
const TTL = Math.min(Math.max(parseInt(process.env.AUTO_DEPLOY_TTL || '240', 10) || 240, 10), 240);

async function autoDeploy(websiteId, userId, { reason = 'after the build' } = {}) {
  if (process.env.AUTO_DEPLOY === 'off') return { skipped: 'turned off on the server' };
  const runners = await Runner.find({ userId }).lean();
  const online = runners.filter(r => r.lastSeen && Date.now() - new Date(r.lastSeen).getTime() < ONLINE_MS);
  if (!online.length) return { skipped: runners.length ? 'your server is offline' : 'no server connected' };

  const current = await Deployment.findOne({ websiteId, userId, status: { $in: ACTIVE } });
  if (current) {
    // Replace the running copy with the new build
    if (current.status === 'queued') { current.status = 'stopped'; current.endedAt = new Date(); }
    else current.status = 'stop-requested';
    current.log.push({ msg: 'Replaced by a fresh build' });
    await current.save();
  } else {
    const capacity = online.reduce((n, r) => n + (r.info?.maxSites || 3), 0);
    const busy = await Deployment.countDocuments({ userId, status: { $in: ['queued', 'building', 'running'] } });
    if (busy >= capacity) return { skipped: `your server is full (${busy}/${capacity} sites)` };
  }
  const d = await Deployment.create({
    websiteId, userId, ttlMinutes: TTL, auto: true,
    log: [{ msg: `Deployed automatically ${reason}, for ${TTL} minutes` }]
  });
  return { deploymentId: d._id };
}

module.exports = { autoDeploy };
