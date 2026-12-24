const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');
const axios = require('axios');
const SiteApi = require('../models/SiteApi');

// Outgoing webhooks: when something happens on a business (a new enquiry), POST it to the
// owner's URL (their CRM, Zapier, a Google Sheet script, their own server).
//  - Signed: X-Toolkit-Signature: sha256=HMAC(secret, timestamp + "." + body), so the receiver
//    can check it came from us and was not replayed (X-Toolkit-Timestamp).
//  - Safe: https only, and the host must not resolve to a private or local address (SSRF guard:
//    without it, anyone could make our server call http://169.254.169.254 or localhost).
//  - Reliable enough: 5 s timeout, 3 tries with backoff, result recorded for the owner.
const TIMEOUT_MS = 5000;
const TRIES = 3;

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:');
}

// Tests only: lets eval/test-v4.js receive webhooks on http://127.0.0.1. Never set in production.
const testLocal = () => process.env.WEBHOOK_TEST_ALLOW_LOCAL === '1' && process.env.NODE_ENV !== 'production';

async function checkUrl(raw) {
  let u;
  try { u = new URL(String(raw)); } catch { throw new Error('Not a valid URL'); }
  if (testLocal() && u.protocol === 'http:' && u.hostname === '127.0.0.1') return u.toString();
  if (u.protocol !== 'https:') throw new Error('The webhook URL must start with https://');
  if (u.username || u.password) throw new Error('Do not put a username or password in the URL');
  if (u.port && !['443', ''].includes(u.port)) throw new Error('Only the standard https port (443) is allowed');
  const host = u.hostname;
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('That address is not reachable from the internet');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new Error('That host name does not resolve');
  if (addrs.some(a => isPrivateIp(a.address))) throw new Error('That address points to a private network');
  return u.toString();
}

function sign(secret, timestamp, body) {
  return 'sha256=' + crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function deliver(api, event, data, { tries = TRIES } = {}) {
  const url = await checkUrl(api.webhook.url); // checked again at send time (DNS can change)
  const body = JSON.stringify({ event, websiteId: String(api.websiteId), at: new Date().toISOString(), data });
  let status = 0, error = null;
  for (let i = 1; i <= tries; i++) {
    const ts = String(Math.floor(Date.now() / 1000));
    try {
      const r = await axios.post(url, body, {
        timeout: TIMEOUT_MS, maxRedirects: 0, validateStatus: () => true,
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'AI-Business-Toolkit-Webhook/1', 'X-Toolkit-Event': event,
          'X-Toolkit-Timestamp': ts, 'X-Toolkit-Signature': sign(api.webhook.secret, ts, body) }
      });
      status = r.status; error = null;
      if (status >= 200 && status < 300) break;
      error = `HTTP ${status}`;
      if (status < 500 && status !== 429) break; // the receiver rejected it: retrying will not help
    } catch (e) { status = 0; error = e.code || e.message; }
    if (i < tries) await sleep(1000 * 2 ** (i - 1));
  }
  const ok = status >= 200 && status < 300;
  await SiteApi.updateOne({ _id: api._id }, {
    $set: { 'webhook.lastStatus': status, 'webhook.lastError': error, 'webhook.lastAt': new Date() },
    $inc: ok ? { 'webhook.delivered': 1 } : { 'webhook.failed': 1 }
  });
  return { ok, status, error };
}

// Fire and forget: called after an enquiry is saved, never slows the visitor down
function emit(websiteId, event, data) {
  require('./connectors').fanOut(websiteId, event, data).catch(e => console.warn('[connectors]', e.message));
  SiteApi.findOne({ websiteId, 'webhook.url': { $nin: [null, ''] } }).lean().then(api => {
    if (!api || !(api.webhook.events || []).includes(event)) return;
    return deliver(api, event, data);
  }).catch(e => console.warn('[webhook]', e.message));
}

module.exports = { checkUrl, sign, deliver, emit, isPrivateIp };
