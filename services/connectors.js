const crypto = require('crypto');
const axios = require('axios');
const SiteApi = require('../models/SiteApi');

// Outbound connectors (the other half of the REST agent): instead of other apps calling the
// business's API, the toolkit calls theirs. Each connector turns an event into the message
// format that service expects. All three are free and need no business verification
// (WhatsApp Cloud API and Google Business Profile API do: see docs/PRODUCT-PLAN.md).
//
// Their secrets (webhook URLs, bot tokens) are encrypted at rest with AES-256-GCM, so a copy of
// the database alone does not leak them.
const ALGO = 'aes-256-gcm';
const keyBytes = () => crypto.createHash('sha256').update(process.env.CONNECTOR_KEY || process.env.JWT_SECRET || 'dev-only-key').digest();
function seal(obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv(ALGO, keyBytes(), iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map(b => b.toString('base64')).join('.');
}
function open(sealed) {
  const [iv, tag, data] = String(sealed).split('.').map(x => Buffer.from(x, 'base64'));
  const d = crypto.createDecipheriv(ALGO, keyBytes(), iv);
  d.setAuthTag(tag);
  return JSON.parse(Buffer.concat([d.update(data), d.final()]).toString('utf8'));
}

const TYPES = {
  slack: {
    label: 'Slack channel',
    validate: c => { if (!/^https:\/\/hooks\.slack\.com\/services\//.test(c.url || '')) throw new Error('Paste a Slack incoming-webhook URL (https://hooks.slack.com/services/...)'); return { url: c.url }; },
    send: (c, text) => axios.post(c.url, { text }, { timeout: 5000 })
  },
  discord: {
    label: 'Discord channel',
    validate: c => { if (!/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(c.url || '')) throw new Error('Paste a Discord webhook URL (https://discord.com/api/webhooks/...)'); return { url: c.url }; },
    send: (c, text) => axios.post(c.url, { content: text.slice(0, 1900) }, { timeout: 5000 })
  },
  telegram: {
    label: 'Telegram chat',
    validate: c => {
      if (!/^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(c.botToken || '')) throw new Error('Bot token looks wrong (get one from @BotFather)');
      if (!/^-?\d{3,}$/.test(String(c.chatId || ''))) throw new Error('Chat id must be a number');
      return { botToken: c.botToken, chatId: String(c.chatId) };
    },
    send: (c, text) => axios.post(`https://api.telegram.org/bot${c.botToken}/sendMessage`, { chat_id: c.chatId, text }, { timeout: 5000 })
  }
};

function render(event, business, d) {
  if (event === 'enquiry.created') {
    return `New enquiry for ${business}${d.via ? ` (via ${d.via})` : ''}\n${d.name || 'Someone'} · ${d.contact}\n${d.message || ''}`.trim();
  }
  return `${business}: ${event}`;
}

async function sendOne(api, conn, event, business, data) {
  let status = 0, error = null;
  try { const r = await TYPES[conn.type].send(open(conn.config), render(event, business, data)); status = r.status; }
  catch (e) { status = e.response?.status || 0; error = e.response?.data?.description || e.code || e.message; }
  const ok = status >= 200 && status < 300;
  await SiteApi.updateOne({ _id: api._id, 'connectors._id': conn._id }, {
    $set: { 'connectors.$.lastStatus': status, 'connectors.$.lastError': error, 'connectors.$.lastAt': new Date() },
    $inc: ok ? { 'connectors.$.delivered': 1 } : { 'connectors.$.failed': 1 }
  });
  return { ok, status, error };
}

async function fanOut(websiteId, event, data) {
  const api = await SiteApi.findOne({ websiteId, 'connectors.enabled': true }).lean();
  if (!api) return;
  const site = await require('../models/Website').findById(websiteId, { 'businessInfo.name': 1 }).lean();
  await Promise.all(api.connectors.filter(c => c.enabled).map(c => sendOne(api, c, event, site?.businessInfo?.name || 'Your business', data)));
}

module.exports = { TYPES, seal, open, render, sendOne, fanOut };
