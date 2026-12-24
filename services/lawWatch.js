const crypto = require('crypto');
const axios = require('axios');
const LawSource = require('../models/LawSource');

/**
 * Keeps the legal and scheme steps current: fetches each official page once a day, hashes its
 * visible text and records when it changed. The app then shows "updated on <date>: check the
 * page" next to any step that links to it, so a founder is never relying on an old fee or rule
 * without knowing. It does not rewrite the steps on its own: a person reviews the change.
 *
 * Sources can be replaced with LAW_WATCH_SOURCES (JSON array of {url,label,topic}).
 * LAW_WATCH=1 turns the daily job on.
 */
const DEFAULT = [
  { url: 'https://ipindia.gov.in/page-content/filing-process-1', label: 'IP India: patent filing', topic: 'patents' },
  { url: 'https://digitalsky.dgca.gov.in/', label: 'DGCA DigitalSky', topic: 'drones' },
  { url: 'https://www.crsbis.in/BIS/howtoapply.do', label: 'BIS compulsory registration', topic: 'electronics' },
  { url: 'https://udyamregistration.gov.in/', label: 'Udyam registration', topic: 'msme' },
  { url: 'https://www.startupindia.gov.in/content/sih/en/startup-scheme.html', label: 'Startup India scheme', topic: 'startups' },
  { url: 'https://www.mca.gov.in/content/mca/global/en/notifications-tender/circulars.html', label: 'MCA circulars', topic: 'company law' },
  { url: 'https://tutorial.gst.gov.in/userguide/returns/', label: 'GST returns guide', topic: 'gst' },
  { url: 'https://foscos.fssai.gov.in/', label: 'FSSAI FoSCoS', topic: 'food' },
  { url: 'https://www.kviconline.gov.in/pmegpeportal/', label: 'PMEGP', topic: 'schemes' }
];
const sources = () => { try { return JSON.parse(process.env.LAW_WATCH_SOURCES) || DEFAULT; } catch { return DEFAULT; } };

function visibleText(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    // dates, times and counters change on every load and are not real changes
    .replace(/\b\d{1,2}[:/.-]\d{1,2}([:/.-]\d{2,4})?\b/g, ' ').replace(/\b(visitors?|hits?|views?)\s*:?\s*[\d,.]+/gi, ' ')
    .replace(/\s+/g, ' ').trim();
}

async function checkOne(src) {
  const now = new Date();
  try {
    const r = await axios.get(src.url, { timeout: 20000, maxContentLength: 5e6, responseType: 'text',
      headers: { 'User-Agent': 'ai-business-toolkit-law-watch/1.0 (open-source; checks official pages once a day)' } });
    const text = visibleText(r.data);
    const hash = crypto.createHash('sha256').update(text).digest('hex');
    const prev = await LawSource.findOne({ url: src.url }).lean();
    const changed = !!(prev?.hash && prev.hash !== hash);
    await LawSource.updateOne({ url: src.url }, {
      $set: { label: src.label, topic: src.topic, hash, excerpt: text.slice(0, 400), lastChecked: now, lastStatus: r.status, lastError: null,
        ...(changed || !prev ? { lastChanged: prev ? now : null } : {}) },
      ...(changed ? { $inc: { changes: 1 } } : {})
    }, { upsert: true });
    return { url: src.url, ok: true, changed };
  } catch (e) {
    await LawSource.updateOne({ url: src.url }, { $set: { label: src.label, topic: src.topic, lastChecked: now, lastStatus: e.response?.status || 0, lastError: e.code || e.message } }, { upsert: true });
    return { url: src.url, ok: false, error: e.code || e.message };
  }
}

async function checkAll() {
  const out = [];
  for (const s of sources()) out.push(await checkOne(s)); // one at a time: polite to government servers
  return out;
}

let timer = null;
function start() {
  if (timer || process.env.LAW_WATCH !== '1') return;
  const run = () => checkAll().then(r => console.log(`[law-watch] checked ${r.length}, changed ${r.filter(x => x.changed).length}`)).catch(() => {});
  setTimeout(run, 60000).unref?.();
  timer = setInterval(run, 24 * 3600 * 1000); timer.unref?.();
}

async function updates() {
  return LawSource.find({}, { hash: 0 }).sort({ lastChanged: -1, label: 1 }).lean();
}
// url -> last change date, for marking links in the journey
async function changedMap() {
  const rows = await LawSource.find({ lastChanged: { $ne: null } }, { url: 1, lastChanged: 1 }).lean();
  return new Map(rows.map(r => [r.url, r.lastChanged]));
}

module.exports = { sources, visibleText, checkOne, checkAll, start, updates, changedMap, DEFAULT };
