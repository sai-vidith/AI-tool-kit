// Tiny in-process metrics registry: counters and timings, exposed at GET /api/metrics.
// Timings keep the last 500 values per name so p50/p95 can be computed.
const counters = {};
const timings = {};

function inc(name, by = 1) { counters[name] = (counters[name] || 0) + by; }
function observe(name, ms) {
  (timings[name] = timings[name] || []).push(ms);
  if (timings[name].length > 500) timings[name].shift();
}
function pct(arr, p) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}
function snapshot() {
  const t = {};
  for (const [k, v] of Object.entries(timings)) t[k] = { count: v.length, p50: pct(v, 50), p95: pct(v, 95), max: Math.max(...v) };
  return { counters: { ...counters }, timings: t };
}
module.exports = { inc, observe, snapshot };
