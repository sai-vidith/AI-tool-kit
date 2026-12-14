const axios = require('axios');
const metrics = require('./metrics');

/**
 * One place for every JSON-producing LLM call.
 *  - Groq's OpenAI-compatible API, model from GROQ_MODEL (default qwen/qwen3.8-27b; llama-3.1-8b-instant is no longer served)
 *  - asks for JSON mode, then still validates: parse + required keys
 *  - retries on HTTP 429/5xx, timeouts and invalid JSON (exponential backoff)
 *  - records calls, latency, tokens, retries and failures in services/metrics
 * Returns { data, ok, attempts, ms, usage }. ok=false means the caller should use
 * its fallback and SAY so (the result is marked source: 'fallback').
 */
const BASE = () => (process.env.GROQ_BASE_URL || 'https://api.groq.com') + '/openai/v1';
const MODEL = () => process.env.GROQ_MODEL || 'qwen/qwen3.8-27b';
const MAX_ATTEMPTS = parseInt(process.env.LLM_MAX_ATTEMPTS || '4', 10);
const MAX_429_WAIT_MS = parseInt(process.env.LLM_MAX_429_WAIT_MS || '30000', 10);

// "1m2.5s" / "7.66s" / "450ms" -> milliseconds (Groq's x-ratelimit-reset-* format)
function parseDuration(v) {
  if (!v) return 0;
  let ms = 0;
  for (const [, n, unit] of String(v).matchAll(/([\d.]+)(ms|h|m|s)/g)) {
    ms += parseFloat(n) * ({ ms: 1, s: 1000, m: 60000, h: 3600000 })[unit];
  }
  return ms;
}

function extractJSON(text) {
  const cleaned = (text || '').replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
  try { return JSON.parse(cleaned); } catch (_) { /* try the outermost object */ }
  const m = cleaned.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch (_) { /* give up */ } }
  return null;
}

// Interactive callers (the site assistant) pass a small maxAttempts, timeoutMs and max429WaitMs:
// a visitor should get a rule-based answer in a second, not wait 30 s for a rate limit to clear.
// messages: optional earlier chat turns, placed between the system prompt and this prompt.
async function generateJSON({ task, system, prompt, messages = [], requiredKeys = [], temperature = 0.6, maxTokens = 2048,
  maxAttempts = MAX_ATTEMPTS, timeoutMs = 45000, max429WaitMs = MAX_429_WAIT_MS }) {
  const key = process.env.GROQ_API_KEY;
  const t0 = Date.now();
  if (!key) {
    metrics.inc(`llm_skipped_no_key.${task}`);
    return { data: null, ok: false, attempts: 0, ms: 0, reason: 'no GROQ_API_KEY' };
  }
  let lastReason = '';
  let waitMs = 0; // set from Groq's retry-after header on HTTP 429
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const c0 = Date.now();
    metrics.inc(`llm_calls.${task}`);
    try {
      const res = await axios.post(`${BASE()}/chat/completions`, {
        model: MODEL(),
        messages: [
          ...(system ? [{ role: 'system', content: system }] : []),
          ...messages,
          { role: 'user', content: prompt }
        ],
        temperature,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' }
      }, { headers: { Authorization: `Bearer ${key}` }, timeout: timeoutMs });
      metrics.observe(`llm_ms.${task}`, Date.now() - c0);
      const usage = res.data.usage || {};
      metrics.inc('llm_prompt_tokens', usage.prompt_tokens || 0);
      metrics.inc('llm_completion_tokens', usage.completion_tokens || 0);
      const data = extractJSON(res.data.choices?.[0]?.message?.content);
      const missing = data ? requiredKeys.filter(k => data[k] === undefined || data[k] === null) : requiredKeys;
      if (data && missing.length === 0) {
        metrics.inc(`llm_ok.${task}`);
        if (attempt > 1) metrics.inc(`llm_recovered_by_retry.${task}`);
        return { data, ok: true, attempts: attempt, ms: Date.now() - t0, usage };
      }
      lastReason = data ? `missing keys: ${missing.join(', ')}` : 'invalid JSON';
      metrics.inc(`llm_invalid_output.${task}`);
    } catch (err) {
      const status = err.response?.status;
      lastReason = status ? `HTTP ${status}` : err.code || err.message;
      metrics.inc(`llm_http_error.${task}`);
      if (status && status < 500 && status !== 429) break; // 400/401/404: retrying won't help
      if (status === 429) {
        // Free-tier limits are per minute: honour the server's retry-after (capped) instead of a short backoff
        // retry-after can be shorter than the token window, so also read x-ratelimit-reset-tokens ("7.5s", "1m2.3s")
        const h = err.response?.headers || {};
        const ra = parseFloat(h['retry-after']) * 1000;
        const reset = parseDuration(h['x-ratelimit-reset-tokens']);
        const wait = Math.max(Number.isFinite(ra) ? ra : 0, reset || 0);
        waitMs = wait ? Math.min(wait + 250, max429WaitMs) : 0;
      }
    }
    if (attempt < maxAttempts) {
      await new Promise(r => setTimeout(r, Math.max(waitMs, 1000 * 2 ** (attempt - 1))));
      waitMs = 0;
    }
  }
  metrics.inc(`llm_failed.${task}`);
  console.warn(`[llm] ${task} failed after retries: ${lastReason}`);
  return { data: null, ok: false, attempts: maxAttempts, ms: Date.now() - t0, reason: lastReason };
}

module.exports = { generateJSON, extractJSON, parseDuration, MODEL };
