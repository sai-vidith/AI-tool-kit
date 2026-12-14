import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, siteDocument } from '../api';

export default function Dashboard() {
  const [sites, setSites] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/websites?limit=50').then(d => setSites(d.websites || [])).catch(e => setError(e.message));
  }, []);

  return (
    <>
      <div className="page-head">
        <div><h1>Websites</h1><p>Every site your agents have built.</p></div>
        <Link className="btn btn-primary btn-sm" to="/app">+ New from an idea</Link>
      </div>
      {error && <div className="error">{error}</div>}
      {sites === null && !error && <p className="muted">Loading…</p>}
      {sites?.length === 0 && (
        <div className="card empty">
          <h3>No websites yet</h3>
          <p>Start with an idea: it is reviewed first, then built into exactly what it needs.</p>
          <Link className="btn btn-grad" to="/app">Write an idea</Link>
        </div>
      )}
      {sites?.length > 0 && (
        <div className="sites">
          {sites.map(s => (
            <Link to={`/app/sites/${s._id}`} key={s._id} className="card site-card">
              <div className="thumb">
                {s.content?.html
                  ? <iframe title={s.businessInfo?.name} srcDoc={siteDocument(s.content)}  sandbox="" tabIndex={-1} />
                  : <div style={{ display: 'grid', placeItems: 'center', height: '100%' }}><span className="badge run"><i className="spinner" /> Building</span></div>}
              </div>
              <div className="body">
                <div className="spread">
                  <h3>{s.businessInfo?.name}</h3>
                  {s.status === 'published' ? <span className="badge ok">Live</span> : <span className="badge">Draft</span>}
                </div>
                <span className="muted" style={{ fontSize: 14 }}>{s.businessInfo?.industry || 'Business'} · {new Date(s.updatedAt).toLocaleDateString()}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
