// Registers the Telegram webhook for the hosted app (needs a public https URL).
//   TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... PUBLIC_URL=https://your-app.onrender.com node scripts/telegram-webhook.js
// For a laptop or the spare PC with no public URL, skip this and run the server with TELEGRAM_POLLING=1.
require('dotenv').config();
const axios = require('axios');
const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_WEBHOOK_SECRET: secret } = process.env;
const base = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
if (!token || !secret || !/^https:\/\//.test(base)) {
  console.error('Set TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET and an https PUBLIC_URL first.');
  process.exit(1);
}
axios.post(`https://api.telegram.org/bot${token}/setWebhook`, { url: `${base}/bots/telegram`, secret_token: secret, allowed_updates: ['message'] })
  .then(r => console.log('Webhook set:', r.data))
  .catch(e => { console.error('Failed:', e.response?.data || e.message); process.exit(1); });
