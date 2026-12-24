import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';

const EXAMPLES = [
  'A cloud kitchen in Kondapur, Hyderabad selling millet bowls, salads and cold-pressed juices to office workers at lunch.',
  'Home tuition for class 8 to 10 maths and science in Indiranagar, Bangalore, small batches of 5.',
  'A portfolio site for my wedding photography.',
  'Mobile bike repair that comes to your home or office in Whitefield.'
];

export const VERDICT = {
  business: { label: 'Business', cls: 'ok', note: 'Website, marketing plan, campaigns and assistant' },
  'website-only': { label: 'Website only', cls: 'info', note: 'Just the website' },
  'needs-info': { label: 'Needs details', cls: 'warn', note: 'Answer the questions first' },
  rejected: { label: 'Rejected', cls: 'bad', note: 'Nothing will be built' }
};

export function IdeaStatus({ idea }) {
  if (idea.status === 'queued') return <span className="badge"><i className="spinner" /> Queued{idea.queuePosition > 1 ? ` · #${idea.queuePosition}` : ''}</span>;
  if (idea.status === 'analyzing') return <span className="badge run"><i className="spinner" /> Analysing</span>;
  if (idea.status === 'failed') return <span className="badge bad">Analysis failed</span>;
  if (idea.status === 'building') return <span className="badge run"><i className="spinner" /> Building</span>;
  if (idea.status === 'built') return <span className="badge ok">Built</span>;
  const v = VERDICT[idea.analysis?.verdict];
  return v ? <span className={`badge ${v.cls}`}>{v.label}</span> : null;
}

export default function Ideas() {
  const nav = useNavigate();
  const [text, setText] = useState('');
  const [ideas, setIdeas] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState({});

  const pending = (ideas || []).some(i => ['queued', 'analyzing', 'building'].includes(i.status));
  async function load() {
    try { setIdeas((await api('/api/ideas')).ideas); } catch (e) { setError(e.message); }
  }
  useEffect(() => { load(); }, []);
  // The next step of every idea, so the home screen says what to do, not just what exists
  useEffect(() => {
    if (pending) return;
    api('/api/journey').then(r => setSteps(Object.fromEntries(r.journeys.map(j => [j.ideaId, j.next])))).catch(() => {});
  }, [pending, ideas?.length]);
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(load, 2500);
    return () => clearInterval(t);
  }, [pending]);

  async function submit(e) {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      const { idea } = await api('/api/ideas', { method: 'POST', body: { text } });
      setText('');
      setIdeas(list => [idea, ...(list || [])]);
    } catch (x) { setError(x.message); } finally { setBusy(false); }
  }

  return (
    <>
      <div className="page-head">
        <div><h1>Ideas</h1><p>Start with the idea. It is reviewed in the background and you decide what to build.</p></div>
      </div>

      <form className="card composer" onSubmit={submit}>
        <label htmlFor="idea" className="h-sm">Your idea</label>
        <textarea id="idea" className="textarea composer-input" value={text} onChange={e => setText(e.target.value)} maxLength={3000}
          placeholder="What do you want to start? Who is it for, where, and what will you sell?" required minLength={5} />
        <div className="chips" style={{ marginTop: 10 }}>
          {EXAMPLES.map(x => <button type="button" key={x} className="chip chip-btn" onClick={() => setText(x)}>{x.slice(0, 48)}…</button>)}
        </div>
        {error && <div className="error">{error}</div>}
        <div className="spread" style={{ marginTop: 16 }}>
          <span className="dim" style={{ fontSize: 13 }}>You get names, a verdict, recommendations, risks and questions. Nothing is built until you say so.</span>
          <button className="btn btn-grad btn-sm" disabled={busy || text.trim().length < 5}>{busy ? 'Sending…' : 'Review my idea'}</button>
        </div>
      </form>

      <div className="section-title">
        <h2>Your ideas</h2>
        <Link to="/app/new" className="link-btn">Skip the review: fill in a website form</Link>
      </div>
      {ideas === null && !error && <p className="muted">Loading…</p>}
      {ideas?.length === 0 && <div className="card empty"><h3>No ideas yet</h3><p>Write one above, or tap an example.</p></div>}
      <div className="idea-list">
        {(ideas || []).map(i => (
          <button key={i._id} className="card idea-card" onClick={() => nav(`/app/ideas/${i._id}`)}>
            <div className="spread">
              <h3>{i.analysis?.title || i.text.slice(0, 70)}</h3>
              <IdeaStatus idea={i} />
            </div>
            <p className="muted idea-text">{i.analysis?.summary || i.text}</p>
            {steps[i._id] && <div className="idea-next"><b>{steps[i._id].kind === 'checkpoint' ? 'Checkpoint' : `Next${steps[i._id].stageLabel ? ` · ${steps[i._id].stageLabel}` : ''}`}:</b> {steps[i._id].text}</div>}
            <div className="row dim" style={{ fontSize: 13, gap: 14 }}>
              <span>{new Date(i.createdAt).toLocaleString()}</span>
              {i.analysis?.industry && <span>{i.analysis.industry}</span>}
              {i.analysis?.names?.[0] && i.analysis.verdict !== 'rejected' && <span>Name idea: {i.chosenName || i.analysis.names[0].name}</span>}
              {i.analysis?.source === 'rules' && <span>Rules-only review</span>}
            </div>
          </button>
        ))}
      </div>
    </>
  );
}
