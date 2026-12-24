const crypto = require('crypto');
const express = require('express');
const axios = require('axios');
const FormData = require('form-data');
const { auth } = require('../middleware/auth');
const { ChatLink } = require('../models/ChatLink');
const chatBot = require('../services/chatBot');

/**
 * Chat adapters for the founder's workspace.
 *
 * Telegram (free, no business verification):
 *   TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME, and either
 *   - webhook: TELEGRAM_WEBHOOK_SECRET; register with scripts/telegram-webhook.js (needs a public https URL), or
 *   - polling: TELEGRAM_POLLING=1 (works on a laptop or the spare PC with no public URL)
 *
 * WhatsApp Cloud API (needs a Meta business app and a phone number):
 *   WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, WHATSAPP_VERIFY_TOKEN, WHATSAPP_APP_SECRET, WHATSAPP_DISPLAY_NUMBER
 *   Webhook: GET/POST {PUBLIC_URL}/bots/whatsapp. Every POST is checked against X-Hub-Signature-256.
 *   Files are sent as signed links, so PUBLIC_URL must be the public https address.
 */
const TG = () => `${process.env.TELEGRAM_API_BASE || 'https://api.telegram.org'}/bot${process.env.TELEGRAM_BOT_TOKEN}`;
const WA = () => `${process.env.WHATSAPP_API_BASE || 'https://graph.facebook.com'}/${process.env.WHATSAPP_API_VERSION || 'v21.0'}/${process.env.WHATSAPP_PHONE_ID}/messages`;
const tgOn = () => !!process.env.TELEGRAM_BOT_TOKEN;
const waOn = () => !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID);

async function tgSend(chatId, replies) {
  for (const r of replies) {
    if (r.document) {
      const form = new FormData();
      form.append('chat_id', String(chatId));
      if (r.caption) form.append('caption', r.caption.slice(0, 1000));
      form.append('document', r.document.buffer, { filename: r.document.filename, contentType: r.document.type });
      await axios.post(`${TG()}/sendDocument`, form, { headers: form.getHeaders(), timeout: 20000 });
    } else {
      await axios.post(`${TG()}/sendMessage`, { chat_id: chatId, text: r.text.slice(0, 4000), disable_web_page_preview: true }, { timeout: 10000 });
    }
  }
}

async function waSend(to, replies) {
  const h = { headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` }, timeout: 10000 };
  for (const r of replies) {
    let body;
    if (r.document && r.url) body = { type: 'document', document: { link: r.url, filename: r.document.filename, caption: (r.caption || '').slice(0, 1000) } };
    else if (r.document) body = { type: 'text', text: { body: `${r.caption || 'Your file is ready'}. Download it from the app (the server has no public address set, so I cannot attach it here).` } };
    else body = { type: 'text', text: { body: r.text.slice(0, 4000), preview_url: false } };
    await axios.post(WA(), { messaging_product: 'whatsapp', recipient_type: 'individual', to, ...body }, h);
  }
}

async function onTelegramUpdate(u) {
  const m = u.message || u.edited_message;
  if (!m?.chat?.id || typeof m.text !== 'string') return;
  if (m.chat.type !== 'private') return; // the workspace is personal: groups are ignored
  const replies = await chatBot.handle({ channel: 'telegram', from: m.chat.id, name: [m.from?.first_name, m.from?.last_name].filter(Boolean).join(' '), text: m.text })
    .catch(e => { console.error('[bot] telegram:', e.message); return [{ text: 'Something went wrong on my side. Try again in a minute.' }]; });
  await tgSend(m.chat.id, replies).catch(e => console.error('[bot] telegram send:', e.response?.data?.description || e.message));
}

const router = express.Router();

// Telegram webhook. Telegram sends the secret we registered in this header.
router.post('/telegram', express.json({ limit: '1mb' }), (req, res) => {
  const want = process.env.TELEGRAM_WEBHOOK_SECRET;
  const got = req.get('X-Telegram-Bot-Api-Secret-Token') || '';
  if (!tgOn() || !want || got.length !== want.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want))) return res.sendStatus(401);
  res.sendStatus(200); // answer at once; Telegram retries slow webhooks
  onTelegramUpdate(req.body || {});
});

// WhatsApp: Meta's one-time verification
router.get('/whatsapp', (req, res) => {
  if (req.query['hub.mode'] === 'subscribe' && process.env.WHATSAPP_VERIFY_TOKEN && req.query['hub.verify_token'] === process.env.WHATSAPP_VERIFY_TOKEN) {
    return res.status(200).send(String(req.query['hub.challenge'] || ''));
  }
  res.sendStatus(403);
});

// WhatsApp messages. The raw body is needed to check Meta's signature.
router.post('/whatsapp', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
  const secret = process.env.WHATSAPP_APP_SECRET;
  const sig = String(req.get('X-Hub-Signature-256') || '');
  const want = secret ? 'sha256=' + crypto.createHmac('sha256', secret).update(req.body || '').digest('hex') : '';
  if (!waOn() || !secret || sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return res.sendStatus(401);
  res.sendStatus(200);
  let body; try { body = JSON.parse(req.body.toString('utf8')); } catch { return; }
  for (const entry of body.entry || []) for (const ch of entry.changes || []) {
    const v = ch.value || {};
    for (const m of v.messages || []) {
      if (m.type !== 'text') { waSend(m.from, [{ text: 'I can read text messages for now. Send "help".' }]).catch(() => {}); continue; }
      const name = v.contacts?.find(c => c.wa_id === m.from)?.profile?.name;
      chatBot.handle({ channel: 'whatsapp', from: m.from, name, text: m.text?.body })
        .then(r => waSend(m.from, r))
        .catch(e => console.error('[bot] whatsapp:', e.response?.data?.error?.message || e.message));
    }
  }
});

// ---- the web app's side: link codes and linked chats ----
const links = express.Router();
links.get('/', auth, async (req, res) => {
  const chats = await ChatLink.find({ userId: req.user.id }, { channel: 1, displayName: 1, messages: 1, lastAt: 1, createdAt: 1 }).lean();
  res.json({
    chats,
    telegram: { enabled: tgOn(), username: process.env.TELEGRAM_BOT_USERNAME || null },
    whatsapp: { enabled: waOn(), number: process.env.WHATSAPP_DISPLAY_NUMBER || null }
  });
});
links.post('/code', auth, async (req, res) => {
  const code = await chatBot.newCode(req.user.id);
  const u = process.env.TELEGRAM_BOT_USERNAME;
  res.json({ code, expiresInMin: 10, telegramUrl: u ? `https://t.me/${u}?start=${code}` : null,
    whatsappUrl: process.env.WHATSAPP_DISPLAY_NUMBER ? `https://wa.me/${process.env.WHATSAPP_DISPLAY_NUMBER.replace(/\D/g, '')}?text=${encodeURIComponent(`link ${code}`)}` : null });
});
links.delete('/:id', auth, async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(404).json({ message: 'Not found' });
  const r = await ChatLink.deleteOne({ _id: req.params.id, userId: req.user.id });
  res.json({ ok: r.deletedCount === 1 });
});

// Long polling for Telegram, for machines with no public URL
let polling = false;
async function startPolling() {
  if (!tgOn() || process.env.TELEGRAM_POLLING !== '1' || polling) return;
  polling = true;
  await axios.post(`${TG()}/deleteWebhook`, {}, { timeout: 10000 }).catch(() => {});
  let offset = 0;
  console.log('[bot] Telegram polling started');
  while (polling) {
    try {
      const r = await axios.get(`${TG()}/getUpdates`, { params: { offset, timeout: 25 }, timeout: 35000 });
      for (const u of r.data.result || []) { offset = u.update_id + 1; await onTelegramUpdate(u); }
    } catch (e) { await new Promise(r => setTimeout(r, 5000)); }
  }
}
const stopPolling = () => { polling = false; };

module.exports = { router, links, startPolling, stopPolling, tgSend, waSend };
