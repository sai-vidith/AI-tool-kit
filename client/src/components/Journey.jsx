import { useCallback, useEffect, useState } from 'react';
import { api, download, lang } from '../api';
import SimilarStartups from './SimilarStartups';

// The journey of one idea: seven stages from ideation to growing into an MSME.
// The next step is always at the top; each stage ends with a checkpoint (go on, change course, stop).
const TRACKS = { hardware: 'Hardware product', software: 'Software or app', local: 'Local shop or service', msme: 'Existing business' };
const RESULT = { supports: ['Supports the idea', 'ok'], contradicts: ['Goes against it', 'bad'], unclear: ['Unclear', ''] };

export function NextStep({ next, onDraft, onDone, busy }) {
  if (!next) return null;
  return (
    <div className="card next-step">
      <div className="next-label">{next.kind === 'checkpoint' ? 'Checkpoint' : next.stageLabel ? `Next step · ${next.stageLabel}` : 'Next step'}</div>
      <h3>{next.text}</h3>
      {next.why && <p>{next.why}</p>}
      {next.links?.length > 0 && <p className="links">{next.links.map(l => <a key={l.url} href={l.url} target="_blank" rel="noreferrer">{l.label}</a>)}</p>}
      {next.kind === 'task' && (onDraft || onDone) && (
        <div className="row" style={{ marginTop: 12 }}>
          {next.who === 'agent'
            ? <button className="btn btn-grad btn-sm" disabled={busy} onClick={onDraft}>{busy ? 'Drafting…' : 'Let the agent draft it'}</button>
            : !next.module && <button className="btn btn-grad btn-sm" disabled={busy} onClick={onDone}>Mark done</button>}
          {next.module && <span className="dim" style={{ fontSize: 13 }}>Done automatically when the {next.module} tab is built.</span>}
        </div>
      )}
    </div>
  );
}

export default function Journey({ ideaId, onTool }) {
  const [j, setJ] = useState(null);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [ev, setEv] = useState({ assumption: '', finding: '', result: 'unclear' });
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try { const l = lang.get(); const r = await api(`/api/journey/${ideaId}${l !== 'en' ? `?lang=${l}` : ''}`); setJ(r.journey); setError(''); } catch (e) { setError(e.message); }
  }, [ideaId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (j && !open) setOpen(j.stages.find(s => s.status === 'active')?.key || j.stages[0].key); }, [j, open]);

  async function act(key, fn) {
    setBusy(key); setError('');
    try { const r = await fn(); if (r?.journey) { if (lang.get() !== 'en') await load(); else setJ(r.journey); } } catch (e) { setError(e.message); } finally { setBusy(''); }
  }
  const task = (k, body) => act(k, () => api(`/api/journey/${ideaId}/tasks/${encodeURIComponent(k)}`, { method: 'PATCH', body }));
  const draft = k => act(k, () => api(`/api/journey/${ideaId}/tasks/${encodeURIComponent(k)}/draft`, { method: 'POST' }));
  const decide = (stage, decision) => act('decide', async () => { const r = await api(`/api/journey/${ideaId}/stages/${stage}/decision`, { method: 'POST', body: { decision, note } }); setNote(''); setOpen(null); return r; });
  const reshape = body => act('reshape', async () => { const r = await api(`/api/journey/${ideaId}`, { method: 'PUT', body }); setOpen(null); return r; });
  const addEvidence = e => { e.preventDefault(); act('ev', async () => { const r = await api(`/api/journey/${ideaId}/evidence`, { method: 'POST', body: ev }); setEv({ assumption: '', finding: '', result: 'unclear' }); return r; }); };
  const get = kind => act(kind, () => download(`/api/journey/${ideaId}/documents/${kind}`, kind === 'deck' ? 'pitch-deck.pptx' : 'plan.pdf'));

  if (!j) return error ? <div className="error">{error}</div> : <div className="card empty"><p><i className="spinner" /> Loading the journey…</p></div>;
  const stage = j.stages.find(s => s.key === open) || j.stages[0];
  const n = j.next;

  return (
    <div className="journey">
      {error && <div className="error">{error}</div>}
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <div className="row">
          <label className="dim" style={{ fontSize: 13 }} htmlFor="track">Track</label>
          <select id="track" className="select" style={{ width: 'auto' }} value={j.track} disabled={busy === 'reshape'} onChange={e => reshape({ track: e.target.value })}>
            {Object.entries(TRACKS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          {j.flags?.length > 0 && <span className="dim" style={{ fontSize: 13 }}>Extra steps for: {j.flags.join(', ')}</span>}
        </div>
        <div className="row">
          <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => get('deck')}>{busy === 'deck' ? 'Building…' : 'Pitch deck (.pptx)'}</button>
          <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => get('plan')}>{busy === 'plan' ? 'Building…' : 'One-page plan (.pdf)'}</button>
        </div>
      </div>

      {j.status === 'stopped'
        ? <div className="card next-step"><h3>You stopped this idea.</h3><p>Everything is saved. Reopen it if things change.</p>
            <button className="btn btn-ghost btn-sm" onClick={() => act('reopen', () => api(`/api/journey/${ideaId}/reopen`, { method: 'POST' }))}>Reopen</button></div>
        : <NextStep next={n} busy={busy === n.task} onDraft={() => draft(n.task)} onDone={() => task(n.task, { status: 'done' })} />}

      <ol className="stepper" aria-label="Stages">
        {j.stages.map((s, i) => (
          <li key={s.key}>
            <button className={`step ${s.status} ${s.key === stage.key ? 'open' : ''}`} onClick={() => setOpen(s.key)} aria-current={s.status === 'active' ? 'step' : undefined}>
              <span className="step-n">{s.status === 'done' ? '✓' : i + 1}</span>
              <span className="step-l">{s.label}</span>
              <span className="step-c">{s.status === 'skipped' ? 'skipped' : `${s.done}/${s.total}`}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div><h3>{stage.label}</h3><p style={{ marginTop: 4 }}>{stage.goal}</p></div>
          {stage.status === 'skipped' && <button className="btn btn-ghost btn-sm" onClick={() => reshape({ startAt: stage.key })}>Start from here</button>}
          {stage.status === 'locked' && <span className="badge">Comes later</span>}
          {stage.decision && <span className={`badge ${stage.decision === 'go' ? 'ok' : stage.decision === 'stop' ? 'bad' : 'warn'}`}>Decided: {stage.decision === 'go' ? 'go on' : stage.decision === 'pivot' ? 'change course' : 'stop'}</span>}
        </div>
        <ul className="tasks">
          {stage.tasks.map(t => (
            <li key={t.key} className={`task ${t.status}`}>
              <input type="checkbox" aria-label={`Done: ${t.title}`} checked={t.status === 'done'} disabled={!!busy || stage.status === 'locked'}
                onChange={e => task(t.key, { status: e.target.checked ? 'done' : 'todo' })} />
              <div className="task-body">
                <div className="task-title">{t.title} {t.who === 'agent' && <span className="badge info">Agent</span>} {t.custom && <span className="badge">For this idea</span>}</div>
                {t.why && <div className="dim task-why">{t.why}</div>}
                {t.links?.length > 0 && <div className="links">{t.links.map(l => <a key={l.url} href={l.url} target="_blank" rel="noreferrer">{l.label}{l.updatedAt && <span className="badge warn" title="This official page changed recently: check it">Updated {new Date(l.updatedAt).toLocaleDateString()}</span>}</a>)}</div>}
                {t.tool && onTool && <button className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => onTool(t.tool)}>Open Founder tools</button>}
                {t.output && <pre className="task-out">{t.output}{t.outputSource === 'llm' ? '\n\nAI draft: check it before you rely on it.' : ''}</pre>}
                {t.gen && stage.status !== 'locked' && <button className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} disabled={!!busy} onClick={() => draft(t.key)}>{busy === t.key ? 'Drafting…' : t.output ? 'Draft again' : 'Let the agent draft it'}</button>}
              </div>
            </li>
          ))}
        </ul>
        {stage.status === 'active' && j.status !== 'stopped' && (
          <div className="checkpoint">
            <h4>Checkpoint</h4>
            <p className="dim">When the tasks are done, decide with the evidence in front of you. Changing course sends you back to research with everything you learned.</p>
            <textarea className="textarea" rows={2} placeholder="Why? (optional, saved in your decision journal)" value={note} onChange={e => setNote(e.target.value)} />
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn btn-grad btn-sm" disabled={busy === 'decide'} onClick={() => decide(stage.key, 'go')}>Go on</button>
              <button className="btn btn-ghost btn-sm" disabled={busy === 'decide' || stage.key === 'ideation'} onClick={() => decide(stage.key, 'pivot')}>Change course</button>
              <button className="btn btn-ghost btn-sm" disabled={busy === 'decide'} onClick={() => decide(stage.key, 'stop')}>Stop</button>
            </div>
          </div>
        )}
      </div>

      {['ideation', 'research'].includes(stage.key) && <SimilarStartups ideaId={ideaId} track={j.track} />}

      <div className="card" style={{ marginTop: 16 }}>
        <h3>Evidence log</h3>
        <p style={{ marginTop: 4 }}>Every interview, test and number, against the assumption it checks. It fills the evidence slide of your pitch deck.</p>
        <form onSubmit={addEvidence} className="ev-form">
          <input className="input" placeholder="Assumption (e.g. Offices will pay ₹150 for lunch)" value={ev.assumption} onChange={e => setEv({ ...ev, assumption: e.target.value })} />
          <input className="input" placeholder="What you found" value={ev.finding} onChange={e => setEv({ ...ev, finding: e.target.value })} required />
          <select className="select" value={ev.result} onChange={e => setEv({ ...ev, result: e.target.value })}>
            {Object.entries(RESULT).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <button className="btn btn-primary btn-sm" disabled={busy === 'ev'}>Add</button>
        </form>
        {j.evidence?.length > 0 && (
          <ul className="evidence">
            {[...j.evidence].reverse().slice(0, 20).map((e, i) => (
              <li key={i}><span className={`badge ${RESULT[e.result]?.[1] || ''}`}>{RESULT[e.result]?.[0]}</span> <b>{e.assumption}</b>: {e.finding}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
