import { useEffect, useState } from 'react';
import { api } from '../api';

// Startups like yours: the closest companies from cited stories, why they match, how they
// started, and the ones that failed. Retrieval, not prediction: it never says you will succeed.
function Company({ m, fail }) {
  return (
    <li className={`sim ${fail ? 'fail' : ''}`}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <b>{m.name}</b>
        <span className={`badge ${fail ? 'bad' : m.outcome === 'growing' ? 'ok' : ''}`}>{fail ? 'Shut down' : m.outcome === 'growing' ? 'Still growing' : 'Outcome unknown'}</span>
      </div>
      <div className="dim" style={{ fontSize: 13 }}>{[m.sector, m.city, m.founded].filter(Boolean).join(' · ')}</div>
      {m.started ? <p><b>How it started:</b> {m.started}</p> : m.summary && <p>{m.summary}</p>}
      {m.firstCustomers && <p><b>First customers:</b> {m.firstCustomers}</p>}
      {m.lessons?.length > 0 && <ul className="sim-lessons">{m.lessons.map(l => <li key={l}>{l}</li>)}</ul>}
      <div className="dim" style={{ fontSize: 12, marginTop: 6 }}>
        Similar because of: {m.why.join(', ')} · {m.sources.map((s, i) => <a key={s} href={s} target="_blank" rel="noreferrer">{i ? ` source ${i + 1}` : 'source'}</a>)}
      </div>
    </li>
  );
}

export default function SimilarStartups({ ideaId, track }) {
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api(`/api/journey/${ideaId}/similar`).then(setR).catch(e => setError(e.message)); }, [ideaId, track]);
  if (error) return <div className="error">{error}</div>;
  if (!r) return null;
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>Startups like yours</h3>
      <p style={{ marginTop: 4 }}>The closest companies in our library of cited stories ({r.corpus.curated + r.corpus.imported} companies). Learn how they started; this is not a prediction.</p>
      {!r.matches.length && !r.failures.length && <p className="dim">No close match yet. The library grows as people add stories.</p>}
      {r.matches.length > 0 && <ul className="sims">{r.matches.map(m => <Company key={m.id} m={m} />)}</ul>}
      {r.failures.length > 0 && <><h4 style={{ marginTop: 16 }}>Ones that failed, to learn from</h4><ul className="sims">{r.failures.map(m => <Company key={m.id} m={m} fail />)}</ul></>}
    </div>
  );
}
