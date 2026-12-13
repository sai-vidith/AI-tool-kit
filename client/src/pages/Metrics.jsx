import { useEffect, useState } from 'react';
import { api } from '../api';
import { EVAL } from '../evalResults';

const fmt = ms => (ms == null ? '–' : ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`);

export default function Metrics() {
  const [m, setM] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let t;
    const load = () => api('/api/metrics').then(setM).catch(e => setError(e.message)).finally(() => { t = setTimeout(load, 5000); });
    load();
    return () => clearTimeout(t);
  }, []);

  const c = m?.counters || {};
  const sum = prefix => Object.entries(c).filter(([k]) => k.startsWith(prefix)).reduce((a, [, v]) => a + v, 0);
  const llmCalls = sum('llm_calls.');
  const llmOk = sum('llm_ok.');
  const timings = m?.timings || {};

  return (
    <>
      <div className="page-head">
        <div><h1>Metrics</h1><p>Live numbers from this server, and the results of the last full evaluation.</p></div>
        {m && <span className="badge ok">Live · up {Math.round(m.uptimeSec / 60)} min</span>}
      </div>
      {error && <div className="error">{error}</div>}

      <div className="h-sm" style={{ marginBottom: 12 }}>This server, since it started</div>
      <div className="stats" style={{ marginTop: 0 }}>
        <div className="stat"><div className="v">{c.workflows_started || 0}</div><div className="l">workflows started</div></div>
        <div className="stat"><div className="v">{c.workflows_completed || 0}</div><div className="l">workflows completed</div></div>
        <div className="stat"><div className="v">{llmCalls ? `${Math.round((llmOk / llmCalls) * 100)}%` : '–'}</div><div className="l">LLM calls that succeeded ({llmOk}/{llmCalls})</div></div>
        <div className="stat"><div className="v">{fmt(timings.workflow_ms?.p50)}</div><div className="l">median time per website</div></div>
      </div>

      <div className="grid-3" style={{ marginTop: 16 }}>
        <div className="card">
          <div className="h-sm">Stage timings (p50 / p95)</div>
          <ul className="list">
            {['website-generation', 'image-generation', 'marketing-optimization', 'analytics-setup'].map(s => (
              <li key={s} className="spread"><span>{s.replace('-', ' ')}</span><span className="muted">{fmt(timings[`stage_ms.${s}`]?.p50)} / {fmt(timings[`stage_ms.${s}`]?.p95)}</span></li>
            ))}
          </ul>
        </div>
        <div className="card">
          <div className="h-sm">LLM reliability</div>
          <ul className="list">
            <li className="spread"><span>Recovered by retry</span><b>{sum('llm_recovered_by_retry.')}</b></li>
            <li className="spread"><span>Rate-limit / HTTP errors</span><b>{sum('llm_http_error.')}</b></li>
            <li className="spread"><span>Invalid JSON</span><b>{sum('llm_invalid_output.')}</b></li>
            <li className="spread"><span>Gave up, used template</span><b>{sum('llm_failed.')}</b></li>
            <li className="spread"><span>Tokens in / out</span><b>{c.llm_prompt_tokens || 0} / {c.llm_completion_tokens || 0}</b></li>
          </ul>
        </div>
        <div className="card">
          <div className="h-sm">Image sources</div>
          <ul className="list">
            {Object.entries(m?.imageSources || {}).map(([k, v]) => <li key={k} className="spread"><span>{k}</span><b>{v}</b></li>)}
          </ul>
        </div>
      </div>

      <div className="h-sm" style={{ margin: '44px 0 12px' }}>Evaluation · {EVAL.businesses} businesses · {EVAL.runAt} · {EVAL.model}</div>
      <div className="stats" style={{ marginTop: 0 }}>
        <div className="stat"><div className="v grad-text">{EVAL.workflowsCompleted}%</div><div className="l">workflows completed</div></div>
        <div className="stat"><div className="v">{EVAL.aiCopy}%</div><div className="l">AI-written website copy</div></div>
        <div className="stat"><div className="v">{EVAL.aiMarketing}%</div><div className="l">AI-written marketing plans</div></div>
        <div className="stat"><div className="v">${EVAL.costPerSiteUsd.toFixed(5)}</div><div className="l">LLM cost per website (est.)</div></div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="h-sm">Quality checks (pass rate)</div>
        <div className="list" style={{ display: 'grid', gap: 14, marginTop: 16 }}>
          {EVAL.checks.map(([l, v]) => (
            <div key={l}><div className="spread" style={{ fontSize: 15 }}><span>{l}</span><b>{v}%</b></div>
              <div className="meter" style={{ marginTop: 6 }}><i style={{ width: `${v}%` }} /></div></div>
          ))}
        </div>
        <p className="dim" style={{ fontSize: 13, marginTop: 16 }}>
          AI response time p50 {fmt(EVAL.llmP50ms)}, p95 {fmt(EVAL.llmP95ms)}. End-to-end p50 {EVAL.endToEndP50s}s, mostly waiting on the free tier's 8,000 tokens/minute limit.
          {` ${EVAL.recoveredByRetry} calls recovered by retry; ${EVAL.gaveUp} fell back to templates.`}
        </p>
      </div>
    </>
  );
}
