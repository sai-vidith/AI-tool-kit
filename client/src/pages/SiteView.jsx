import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, siteDocument } from '../api';
import Pipeline from '../components/Pipeline';
import Campaigns from '../components/Campaigns';
import Deploy from '../components/Deploy';
import Assistant from '../components/Assistant';
import { BackIcon, ExternalIcon } from '../components/Icons';

function useToast() {
  const [msg, setMsg] = useState('');
  const show = m => { setMsg(m); setTimeout(() => setMsg(''), 2200); };
  return [msg, show];
}

function MarketingPlan({ m }) {
  if (!m) return <p className="muted">The marketing agent has not finished yet.</p>;
  return (
    <div className="kv">
      {m.source === 'fallback' && <div className="note">The AI was busy (rate limit), so this is a starter template. Regenerate later for a plan written for your business.</div>}
      {m.targetAudience && (
        <div className="card">
          <div className="h-sm">Target audience</div>
          <p style={{ marginTop: 8, fontSize: 17 }}>{m.targetAudience.primary}</p>
          {m.targetAudience.painPoints?.length > 0 && <ul className="list">{m.targetAudience.painPoints.map((p, i) => <li key={i}>{p}</li>)}</ul>}
        </div>
      )}
      {m.channels?.length > 0 && (
        <div className="card">
          <div className="h-sm">Channels to start with</div>
          <div className="grid-3" style={{ marginTop: 14 }}>
            {m.channels.map((c, i) => (
              <div key={i} className="card" style={{ background: 'var(--card-2)', padding: 18 }}>
                <h3 style={{ fontSize: 16 }}>{c.name}</h3>
                <p style={{ fontSize: 14 }}>{c.why}</p>
                {c.firstAction && <p style={{ fontSize: 14, color: '#c7d2fe' }}>First step: {c.firstAction}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
      {m.contentIdeas?.length > 0 && (
        <div className="card"><div className="h-sm">Post ideas</div>
          <ul className="list">{m.contentIdeas.map((c, i) => <li key={i}>{typeof c === 'string' ? c : c.idea || JSON.stringify(c)}</li>)}</ul></div>
      )}
      {m.seoKeywords?.length > 0 && (
        <div className="card"><div className="h-sm">Local search keywords</div>
          <div className="chips">{m.seoKeywords.map((k, i) => <span className="chip" key={i}>{k}</span>)}</div></div>
      )}
      {m.weeklyPlan?.length > 0 && (
        <div className="card"><div className="h-sm">Your first week</div>
          <ul className="list">{m.weeklyPlan.map((d, i) => <li key={i}><b>{d.day}</b> · {d.task}</li>)}</ul></div>
      )}
    </div>
  );
}

function Audit({ a }) {
  if (!a) return <p className="muted">The analytics agent has not finished yet.</p>;
  const scores = [['SEO', a.seoScore], ['Accessibility', a.accessibilityScore], ['Best practices', a.bestPracticesScore]];
  const c = a.checks || {};
  const rows = [
    ['Page title', c.hasTitle], ['Meta description 50–160 characters', c.metaDescriptionOk], ['Exactly one main heading', c.hasSingleH1],
    ['Mobile viewport', c.hasViewport], ['All images have alt text', c.images === c.imagesWithAlt], ['Business name on the page', c.mentionsBusinessName],
    ['No unfilled placeholders', !c.unresolvedPlaceholders]
  ];
  return (
    <div className="kv">
      <div className="grid-4" style={{ marginTop: 0 }}>
        <div className="card"><div className="h-sm">Overall</div><div className="score grad-text">{a.overallScore}</div></div>
        {scores.map(([l, v]) => (
          <div className="card" key={l}><div className="h-sm">{l}</div><div className="score">{v}</div>
            <div className="meter" style={{ marginTop: 8 }}><i style={{ width: `${v}%` }} /></div></div>
        ))}
      </div>
      <div className="card">
        <div className="h-sm">Checks</div>
        <ul className="list">{rows.map(([l, ok]) => <li key={l} className="spread"><span>{l}</span>{ok ? <span className="badge ok">Pass</span> : <span className="badge warn">Fix</span>}</li>)}</ul>
        <p className="dim" style={{ fontSize: 13, marginTop: 12 }}>Method: {a.method}. {c.wordCount} words, {c.htmlKB} KB of HTML.</p>
      </div>
    </div>
  );
}


const FIELDS = [
  ['name', 'Business name', 'input'], ['industry', 'Industry', 'input'],
  ['description', 'What the business does', 'textarea'], ['targetAudience', 'Customers', 'input'],
  ['keyServices', 'Services or products (comma separated)', 'input'], ['tone', 'Tone', 'input']
];
function ContextPanel({ d, onSave }) {
  const bc = d?.businessContext || {};
  const initial = () => Object.fromEntries(FIELDS.map(([k]) => [k, Array.isArray(bc[k]) ? bc[k].join(', ') : (bc[k] || '')]));
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (!editing) setF(initial()); }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save(e) {
    e.preventDefault(); setSaving(true); setErr('');
    try { await onSave(f); setEditing(false); } catch (x) { setErr(x.message); } finally { setSaving(false); }
  }
  return (
    <div className="card">
      <div className="spread" style={{ marginBottom: 14 }}>
        <div>
          <div className="h-sm">Shared context</div>
          <p className="dim" style={{ fontSize: 13, margin: '4px 0 0' }}>
            Stored once in MongoDB and read by all four agents. Version {d?.version ?? 1}{d?.updatedAt ? `, updated ${new Date(d.updatedAt).toLocaleString()}` : ''}.
          </p>
        </div>
        {!editing && <button className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>Edit details</button>}
      </div>
      {err && <div className="error">{err}</div>}
      {editing ? (
        <form onSubmit={save}>
          {FIELDS.map(([k, label, type]) => (
            <div key={k} className="field"><label htmlFor={`c-${k}`}>{label}</label>
              {type === 'textarea'
                ? <textarea id={`c-${k}`} className="input textarea" rows={4} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} />
                : <input id={`c-${k}`} className="input" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} required={k === 'name'} />}
            </div>
          ))}
          <p className="dim" style={{ fontSize: 13, margin: "16px 0" }}>Saving updates the context and reruns all four agents on the new details. The share link stays the same.</p>
          <div className="row">
            <button className="btn btn-grad btn-sm" disabled={saving}>{saving ? 'Saving' : 'Save and rebuild'}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setEditing(false); setF(initial()); }}>Cancel</button>
          </div>
        </form>
      ) : (
        <dl className="ctx-list">
          {FIELDS.map(([k, label]) => (
            <div key={k}><dt>{label.replace(' (comma separated)', '')}</dt><dd>{(Array.isArray(bc[k]) ? bc[k].join(', ') : bc[k]) || <span className="dim">Not set</span>}</dd></div>
          ))}
        </dl>
      )}
    </div>
  );
}

export default function SiteView() {
  const { id } = useParams();
  const location = useLocation();
  const [status, setStatus] = useState(null);
  const [site, setSite] = useState(null);
  const [details, setDetails] = useState(null);
  const [tab, setTab] = useState('preview');
  const [error, setError] = useState('');
  const [toast, showToast] = useToast();
  const started = useRef(Date.now());
  const [elapsed, setElapsed] = useState(0);
  const [run, setRun] = useState(0);

  const done = ['completed', 'failed'].includes(status?.workflowStatus);

  useEffect(() => {
    let stop = false, timer;
    const poll = async () => {
      try {
        const s = (await api(`/api/agents/website-generator/status/${id}`)).status;
        if (stop) return;
        setStatus(s);
        if (['completed', 'failed'].includes(s.workflowStatus)) {
          const [w, d] = await Promise.all([api(`/api/websites/${id}`), api(`/api/agents/website-generator/details/${id}`)]);
          if (!stop) { setSite(w.website || w); setDetails(d); }
          return;
        }
      } catch (e) { if (!stop) setError(e.message); }
      timer = setTimeout(poll, 1500);
    };
    poll();
    return () => { stop = true; clearTimeout(timer); };
  }, [id, run]);

  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setElapsed(Math.round((Date.now() - started.current) / 1000)), 1000);
    return () => clearInterval(t);
  }, [done]);

  const publicUrl = `${window.location.origin}/site/${id}`;
  async function publish() {
    try {
      const r = await api(`/api/websites/${id}/publish`, { method: 'POST' });
      setSite(r.website);
      showToast('Published. Your link is live.');
    } catch (e) { setError(e.message); }
  }
  async function saveContext(f) {
    await api(`/api/agents/website-generator/context/${id}`, { method: 'PUT', body: { businessContext: f } });
    started.current = Date.now(); setElapsed(0);
    setStatus(null); setTab('preview'); setRun(r => r + 1);
    showToast('Context updated. The agents are rebuilding the site.');
  }
  async function copy() {
    try { await navigator.clipboard.writeText(publicUrl); showToast('Link copied'); } catch { showToast(publicUrl); }
  }

  const name = site?.businessInfo?.name || details?.businessContext?.name || location.state?.name || 'Your website';
  const published = site?.status === 'published';

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/app/sites" className="dim back-link" style={{ fontSize: 14 }}><BackIcon /> Websites</Link>
          <h1 style={{ marginTop: 6 }}>{name}</h1>
          <p>{done ? (status.workflowStatus === 'completed' ? (status.plan?.kind === 'website-only' ? 'Website ready. Only the parts this site needs were built.' : 'All agents finished.') : `Stopped: ${status.failureReason || 'a stage failed'}`) : status?.workflowStatus === 'queued' ? `Waiting for a free builder${status.queuePosition ? ` (#${status.queuePosition} in line)` : ''}… ${elapsed}s` : `The agents are working… ${elapsed}s`}</p>
        </div>
        {status?.workflowStatus === 'completed' && (
          <div className="row">
            {published
              ? <><a className="btn btn-ghost btn-sm" href={publicUrl} target="_blank" rel="noreferrer">Open live site <ExternalIcon /></a><button className="btn btn-primary btn-sm" onClick={copy}>Copy share link</button></>
              : <button className="btn btn-grad btn-sm" onClick={publish}>Publish and get link</button>}
          </div>
        )}
      </div>
      {error && <div className="error">{error}</div>}

      <div className="split">
        <div className="card" style={{ position: 'sticky', top: 90 }}>
          <div className="spread"><div className="h-sm">Agent workflow</div>
            {status && <span className={`badge ${status.workflowStatus === 'completed' ? 'ok' : status.workflowStatus === 'failed' ? 'bad' : 'run'}`}>{status.workflowStatus || 'starting'}</span>}</div>
          <Pipeline status={status || {}} compact />
          {details && (
            <p className="dim" style={{ fontSize: 13, marginTop: 14 }}>
              Images: {Object.entries((details.images || []).reduce((acc, i) => ({ ...acc, [i.source]: (acc[i.source] || 0) + 1 }), {})).map(([k, v]) => `${v} ${k}`).join(', ') || 'none'}
            </p>
          )}
          {published && <div className="note" style={{ wordBreak: 'break-all' }}>Live at <a href={publicUrl} target="_blank" rel="noreferrer" style={{ color: '#fff' }}>{publicUrl}</a></div>}
        </div>

        <div>
          {!done && (
            <div className="card empty">
              <h3>Building {name}</h3>
              <p>{status?.workflowStatus === 'queued' ? 'Only a few builds run at once so each gets the AI quota it needs. Yours starts as soon as a builder is free.' : 'Each agent hands its work to the next through a shared context in MongoDB. If the AI is rate-limited, the agent waits and retries.'}</p>
              <span className="badge run"><i className="spinner" /> {status?.currentStage?.replace('-', ' ') || 'starting'}</span>
            </div>
          )}
          {done && (
            <>
              <div className="tabs" style={{ marginBottom: 16 }}>
                {[['preview', 'Website'], ['assistant', 'Assistant & enquiries'], ['marketing', 'Marketing plan', 'marketing'], ['campaigns', 'Campaigns', 'campaigns'], ['deploy', 'Deploy'], ['audit', 'Audit'], ['context', 'Business details']]
                  .filter(([, , m]) => !m || details?.plan?.modules?.[m] !== false).map(([k, l]) => (
                  <button key={k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{l}</button>
                ))}
              </div>
              {tab === 'preview' && (
                <div className="browser">
                  <div className="browser-bar"><div className="dots"><i /><i /><i /></div><div className="url">{published ? publicUrl : 'Preview (not published yet)'}</div></div>
                  {site?.content?.html
                    ? <iframe className="preview-frame" style={{ borderRadius: 0 }} title="Website preview" srcDoc={siteDocument(site.content)} sandbox="allow-same-origin" />
                    : <div className="empty"><p>No website content was produced.</p></div>}
                </div>
              )}
              {tab === 'marketing' && <MarketingPlan m={details?.marketing} />}
              {tab === 'campaigns' && <Campaigns websiteId={id} details={details} site={site} publicUrl={publicUrl} />}
              {tab === 'deploy' && <Deploy websiteId={id} hasContent={!!site} />}
              {tab === 'assistant' && <Assistant websiteId={id} />}
              {tab === 'audit' && <Audit a={details?.audit} />}
              {tab === 'context' && <ContextPanel d={details} onSave={saveContext} />}
            </>
          )}
        </div>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}
