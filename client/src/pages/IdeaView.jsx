import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { BackIcon } from '../components/Icons';
import { IdeaStatus, VERDICT } from './Ideas';

// v4: every part is optional and has its own tab; photos and the audit go with the website.
// Anything left out can be added later from its tab.
const PARTS = [
  ['website', 'Website', 'Copy, layout, photos, SEO audit'],
  ['marketing', 'Marketing plan', 'Audience, channels, first week'],
  ['campaigns', 'Campaigns', 'Offers, posters, captions'],
  ['assistant', 'Site assistant', 'Answers visitors, takes enquiries'],
  ['api', 'Business API', 'REST API + webhooks for other apps']
];

function Meter({ label, value }) {
  return (
    <div className="card" style={{ padding: 16 }}>
      <div className="h-sm">{label}</div>
      <div className="score" style={{ fontSize: 30 }}>{value ?? '–'}</div>
      <div className="meter" style={{ marginTop: 6 }}><i style={{ width: `${value || 0}%` }} /></div>
    </div>
  );
}

export default function IdeaView({ ideaId, embedded = false, onBuilt, onChange }) {
  const params = useParams();
  const id = ideaId || params.id;
  const nav = useNavigate();
  const [idea, setIdea] = useState(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [custom, setCustom] = useState('');
  const [answers, setAnswers] = useState({});
  const [mods, setMods] = useState(null);
  const [busy, setBusy] = useState('');
  const [server, setServer] = useState(null);      // the owner's own Docker server, if connected
  const [autoDeploy, setAutoDeploy] = useState(true);
  useEffect(() => { api('/api/deployments/runners').then(r => setServer((r.runners || []).find(x => x.online) || (r.runners || [])[0] || null)).catch(() => {}); }, []);

  const working = idea && ['queued', 'analyzing'].includes(idea.status);
  async function load() {
    try {
      const { idea: i } = await api(`/api/ideas/${id}`);
      setIdea(i); onChange?.(i);
      if (i.analysis) {
        setName(n => n || i.chosenName || i.analysis.names?.[0]?.name || '');
        setMods(m => m || { ...i.analysis.modules });
      }
    } catch (e) { setError(e.message); }
  }
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!working) return;
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [working]); // eslint-disable-line react-hooks/exhaustive-deps

  async function reanalyse(e) {
    e.preventDefault(); setError(''); setBusy('answers');
    try {
      const list = Object.entries(answers).filter(([, a]) => a.trim()).map(([q, a]) => ({ q, a }));
      const { idea: i } = await api(`/api/ideas/${id}/answers`, { method: 'POST', body: { answers: list } });
      setIdea(i); setAnswers({}); setMods(null);
    } catch (x) { setError(x.message); } finally { setBusy(''); }
  }
  async function build() {
    setError(''); setBusy('build');
    try {
      const finalName = (custom || name).trim();
      const r = await api(`/api/ideas/${id}/build`, { method: 'POST', body: { name: finalName, modules: mods, autoDeploy } });
      if (onBuilt) { onBuilt(r); setBusy(''); load(); } else nav(`/app/sites/${r.websiteId}`, { state: { name: finalName } });
    } catch (x) { setError(x.message); setBusy(''); }
  }
  async function remove() {
    if (!window.confirm('Delete this idea?')) return;
    try { await api(`/api/ideas/${id}`, { method: 'DELETE' }); nav('/app'); } catch (x) { setError(x.message); }
  }

  if (!idea) return error ? <div className="error">{error}</div> : <p className="muted">Loading…</p>;
  const a = idea.analysis;
  const v = VERDICT[a?.verdict];
  const rejected = a?.verdict === 'rejected';

  return (
    <>
      {embedded ? (
        <div className="spread" style={{ marginBottom: 14 }}>
          <p className="muted" style={{ maxWidth: 760, margin: 0 }}>{idea.text}</p>
          <div className="row"><IdeaStatus idea={idea} />{!['analyzing', 'building', 'built'].includes(idea.status) && <button className="btn btn-ghost btn-sm" onClick={remove}>Delete</button>}</div>
        </div>
      ) : (
      <div className="page-head">
        <div>
          <Link to="/app" className="dim back-link" style={{ fontSize: 14 }}><BackIcon /> Ideas</Link>
          <h1 style={{ marginTop: 6 }}>{a?.title || 'New idea'}</h1>
          <p style={{ maxWidth: 760 }}>{idea.text}</p>
        </div>
        <div className="row"><IdeaStatus idea={idea} />{!['analyzing', 'building'].includes(idea.status) && <button className="btn btn-ghost btn-sm" onClick={remove}>Delete</button>}</div>
      </div>
      )}
      {error && <div className="error">{error}</div>}

      {working && (
        <div className="card empty">
          <h3>{idea.status === 'queued' ? `Waiting in the queue${idea.queuePosition > 1 ? ` (#${idea.queuePosition})` : ''}` : 'Reviewing your idea'}</h3>
          <p>This runs in the background: you can leave this page and come back.</p>
          <span className="badge run"><i className="spinner" /> {idea.status === 'queued' ? 'Queued' : 'Analysing'}</span>
        </div>
      )}
      {idea.status === 'failed' && <div className="error">The review failed: {idea.error || 'unknown error'}. Try answering a question to run it again.</div>}

      {a && !working && (
        <div className="idea-grid">
          <div className="stack-md">
            <div className={`card verdict verdict-${a.verdict}`}>
              <div className="spread"><div className="h-sm">Verdict</div>{a.source === 'rules' && <span className="badge warn" title="The AI was unavailable">Rules-only review</span>}</div>
              <h2 style={{ marginTop: 6 }}>{v?.label}</h2>
              <p>{a.verdictReason}</p>
              {a.summary && <p className="muted" style={{ marginTop: 8 }}>{a.summary}</p>}
            </div>

            {!rejected && (
              <div className="grid-3" style={{ marginTop: 0 }}>
                <Meter label="Clarity" value={a.scores?.clarity} />
                <Meter label="Viability" value={a.scores?.viability} />
                <div className="card" style={{ padding: 16 }}><div className="h-sm">Industry</div><div style={{ fontSize: 20, fontWeight: 600, marginTop: 6 }}>{a.industry}</div>
                  <div className="dim" style={{ fontSize: 13 }}>{a.profile?.location || 'Location not given'}</div></div>
              </div>
            )}

            {a.recommendations?.length > 0 && (
              <div className="card"><div className="h-sm">Recommendations</div><ul className="list">{a.recommendations.map((r, i) => <li key={i}>{r}</li>)}</ul></div>
            )}
            {a.risks?.length > 0 && (
              <div className="card"><div className="h-sm">Risks to watch</div><ul className="list">{a.risks.map((r, i) => <li key={i}>{r}</li>)}</ul></div>
            )}

            {a.questions?.length > 0 && idea.status !== 'built' && idea.status !== 'building' && (
              <form className="card" onSubmit={reanalyse}>
                <div className="h-sm">Questions about your idea</div>
                <p className="dim" style={{ fontSize: 13, margin: '4px 0 10px' }}>Answer any of them and the review runs again with your answers. They also go into the website.</p>
                {a.questions.map(q => (
                  <div className="field" key={q.q}>
                    <label htmlFor={q.q}>{q.q}</label>
                    <textarea id={q.q} className="textarea" rows={2} value={answers[q.q] || ''} onChange={e => setAnswers({ ...answers, [q.q]: e.target.value })} />
                    {q.why && <span className="hint">{q.why}</span>}
                  </div>
                ))}
                <button className="btn btn-ghost btn-sm" disabled={busy === 'answers' || !Object.values(answers).some(x => x.trim())}>{busy === 'answers' ? 'Sending…' : 'Review again with my answers'}</button>
              </form>
            )}
            {idea.answers?.length > 0 && (
              <div className="card"><div className="h-sm">Your answers</div>
                <dl className="ctx-list">{idea.answers.map(x => <div key={x.q}><dt>{x.q}</dt><dd>{x.a}</dd></div>)}</dl></div>
            )}
          </div>

          {!rejected && (
            <div className="card build-card">
              {idea.websiteId ? (
                <>
                  <div className="h-sm">Started</div>
                  <h3 style={{ margin: '6px 0 12px' }}>{idea.chosenName}</h3>
                  <p className="dim" style={{ fontSize: 13 }}>Each part has its own tab above. Parts run at the same time, and you can run any of them again on its own.</p>
                </>
              ) : (
                <>
                  <div className="h-sm">Pick a name</div>
                  <div className="name-list">
                    {(a.names || []).map(n => (
                      <label key={n.name} className={`name-opt ${name === n.name && !custom ? 'on' : ''}`}>
                        <input type="radio" name="bizname" checked={name === n.name && !custom} onChange={() => { setName(n.name); setCustom(''); }} />
                        <span><b>{n.name}</b>{n.why && <small>{n.why}</small>}</span>
                      </label>
                    ))}
                  </div>
                  <input className="input" placeholder="Or type your own name" value={custom} onChange={e => setCustom(e.target.value)} maxLength={80} style={{ marginTop: 8 }} />

                  <div className="h-sm" style={{ marginTop: 20 }}>What gets built</div>
                  <p className="dim" style={{ fontSize: 13, margin: '4px 0 8px' }}>{v?.note}. You can change the optional parts.</p>
                  <div className="parts">
                    {PARTS.map(([k, label, sub]) => (
                      <label key={k} className={`part ${mods?.[k] ? 'on' : ''}`}>
                        <input type="checkbox" checked={!!mods?.[k]} onChange={e => setMods({ ...mods, [k]: e.target.checked })} />
                        <span><b>{label}</b><small>{sub}</small></span>
                      </label>
                    ))}
                  </div>
                  {server && (
                    <label className={`part ${autoDeploy && server.online ? 'on' : ''}`} style={{ marginTop: 8 }}>
                      <input type="checkbox" disabled={!server.online} checked={autoDeploy && server.online} onChange={e => setAutoDeploy(e.target.checked)} />
                      <span><b>Put it online on {server.name}</b><small>{server.online ? 'Runs in Docker on your server with a public link, updated on every rebuild' : 'Your server is offline; start the runner to use it'}</small></span>
                    </label>
                  )}
                  <button className="btn btn-grad" style={{ width: '100%', marginTop: 18 }} disabled={busy === 'build' || !(custom || name).trim() || idea.status !== 'ready' || !['website', 'marketing', 'api'].some(k => mods?.[k])} onClick={build}>
                    {busy === 'build' ? 'Starting…' : `Start ${(custom || name).trim() || 'it'}`}
                  </button>
                  {a.verdict === 'needs-info' && <p className="dim" style={{ fontSize: 13, marginTop: 10 }}>Answering the questions first gives a much better site.</p>}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
