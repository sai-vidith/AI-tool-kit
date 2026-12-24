const axios = require('axios');
const FormData = require('form-data');

/**
 * Voice notes to text.
 *  - ASR_URL set: any OpenAI-compatible /audio/transcriptions server you run yourself (for example
 *    faster-whisper-server or an IndicConformer wrapper on your own machine). Audio never leaves it.
 *  - otherwise Groq's hosted Whisper (whisper-large-v3: Hindi and Telugu supported), same GROQ_API_KEY.
 */
const MAX_BYTES = 20 * 1024 * 1024;

async function transcribe(buffer, { filename = 'voice.ogg', lang } = {}) {
  if (!buffer?.length) return null;
  if (buffer.length > MAX_BYTES) throw Object.assign(new Error('That voice note is too long. Keep it under a few minutes.'), { user: true });
  const self = process.env.ASR_URL;
  const url = self ? `${self.replace(/\/$/, '')}/audio/transcriptions` : `${process.env.GROQ_BASE_URL || 'https://api.groq.com'}/openai/v1/audio/transcriptions`;
  const key = self ? process.env.ASR_API_KEY : process.env.GROQ_API_KEY;
  if (!self && !key) return null;
  const form = new FormData();
  form.append('file', buffer, { filename });
  form.append('model', process.env.ASR_MODEL || 'whisper-large-v3');
  if (lang && lang !== 'en') form.append('language', lang);
  form.append('response_format', 'json');
  const r = await axios.post(url, form, { headers: { ...form.getHeaders(), ...(key ? { Authorization: `Bearer ${key}` } : {}) }, timeout: 60000, maxBodyLength: MAX_BYTES * 2 });
  const text = String(r.data?.text || '').trim();
  return text || null;
}

module.exports = { transcribe };
