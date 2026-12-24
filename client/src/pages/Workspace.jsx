import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, siteDocument } from '../api';
import IdeaView from './IdeaView';
import { MarketingPlan, Audit, ContextPanel } from './SiteView';
import Campaigns from '../components/Campaigns';
import Deploy from '../components/Deploy';
import Assistant from '../components/Assistant';
import ApiPanel from '../components/ApiPanel';
import Journey from '../components/Journey';
import FounderTools from '../components/FounderTools';
import { ExternalIcon } from '../components/Icons';

// v4 workspace: one tab per business idea across the top, and inside it one tab per module.
// Modules run at the same time (website and marketing do not wait for each other), each can be
// run again on its own, and you can switch to another idea while this one works.
const OPEN_KEY = 'aitk_open_ws';
const openList = () => { try { return JSON.parse(localStorage.getItem(OPEN_KEY)) || []; } catch { return []; } };
const saveOpen = l => localStorage.setItem(OPEN_KEY, JSON.stringify(l.slice(-8)));

const MODULE_TABS = [
  ['overview', 'Overview'],
  ['journey', 'Journey'],
  ['tools', 'Founder tools'],
  ['website', 'Website', 'website'],
  ['marketing', 'Marketing', 'marketing'],
  ['campaigns', 'Campaigns'],
  ['api', 'API', 'api'],
  ['assistant', 'Assistant'],
  ['deploy', 'Deploy'],
  ['audit', 'Audit', 'audit'],
  ['details', 'Details']
];
const LABEL = { pending: 'Waiting', running: 'Working', done: 'Done', failed: 'Failed', off: 'Not started', blocked: 'Blocked' };
const BADGE = { done: 'ok', running: 'run', failed: 'bad', blocked: 'warn' };

function Dot({ state }) {
  return <i className={`ws-dot ${state || ''}`} aria-hidden="true" />;
}

function ModuleBar({ name, m, onRun, busy, runLabel }) {
  if (!m) return null;
  const again = m.state === 'done' || m.state === 'failed';
  return (
    <div className="card module-bar">
      <div className="row" style={{ gap: 10 }}>
        <span className={`badge ${BADGE[m.state] || ''}`}>{m.state === 'running' && <i className="spinner" />} {LABEL[m.state] || m.state}</span>
        <span className="dim" style={{ fontSize: 13 }}>
          {m.state === 'done' && m.lastMs != null && `Took ${(m.lastMs / 1000).toFixed(1)} s. `}
          {m.state === 'blocked' && `Needs ${m.needs.join(' and ')} first. `}
          {m.state === 'failed' && (m.error || 'It failed after 3 tries.')}
          {m.state === 'off' && (m.needs.length ? `Needs ${m.needs.join(' and ')}.` : 'Not part of this business yet.')}
        </span>
      </div>
      {onRun && m.state !== 'running' && (
        <button className={`btn btn-sm ${again ? 'btn-ghost' : 'btn-grad'}`} onClick={onRun} disabled={busy}>{busy ? 'Starting…' : runLabel || (again ? `Regenerate ${name}` : `Build ${name}`)}</button>
      )}
    </div>
  );
}

export default function Workspace() {
  const { id } = useParams();
  const nav = useNavigate();
  const [tabs, setTabs] = useState([]);
  const [ws, setWs] = useState(null);
  const [site, setSite] = useState(null);
  const [details, setDetails] = useState(null);
  const [tab, setTab] = useState('overview');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const [picked, setPicked] = useState(false);
  const [toolSec, setToolSec] = useState('costs');

  // Keep this idea in the open tabs
  useEffect(() => { const l = openList().filter(x => x !== id); saveOpen([...l, id]); setTab('overview'); setPicked(false); setSite(null); setDetails(null); setWs(null); }, [id]);

  const loadTabs = useCallback(async () => {
    const { workspaces } = await api('/api/workspaces');
    const open = openList();
    setTabs(open.map(o => workspaces.find(w => w.id === o)).filter(Boolean));
  }, []);

  const load = useCallback(async () => {
    try {
      const w = await api(`/api/workspaces/${id}`);
      setWs(w);
      if (!picked && w.status) { setPicked(true); if (['ready', 'building', 'built'].includes(w.status)) setTab('journey'); }
      if (w.websiteId) {
        const [s, d] = await Promise.all([api(`/api/websites/${w.websiteId}`).catch(() => null), api(`/api/agents/website-generator/details/${w.websiteId}`)]);
        setSite(s?.website || s); setDetails(d);
      }
      setError('');
    } catch (e) { setError(e.message); }
  }, [id, picked]);

  useEffect(() => { load(); loadTabs().catch(() => {}); }, [load, loadTabs, tick]);
  // Poll while anything in any open tab is working
  const anyBusy = ws?.building || ['queued', 'analyzing'].includes(ws?.status) || tabs.some(t => t.busy);
  useEffect(() => {
    if (!anyBusy) return;
    const t = setInterval(() => setTick(x => x + 1), 2000);
    return () => clearInterval(t);
  }, [anyBusy]);

  async function run(module) {
    setBusy(module); setError('');
    try { await api(`/api/workspaces/${id}/modules/${module}/run`, { method: 'POST' }); setTick(x => x + 1); }
    catch (e) { setError(e.message); } finally { setBusy(''); }
  }
  function close(tid, e) {
    e.stopPropagation();
    const l = openList().filter(x => x !== tid); saveOpen(l);
    if (tid === id) nav(l.length ? `/app/ideas/${l[l.length - 1]}` : '/app'); else loadTabs();
  }
  async function saveContext(f) {
    await api(`/api/agents/website-generator/context/${ws.websiteId}`, { method: 'PUT', body: { businessContext: f } });
    setTick(x => x + 1);
  }

  const m = ws?.modules || {};
  const wid = ws?.websiteId;
  const publicUrl = wid ? `${window.location.origin}/site/${wid}` : '';
  const published = site?.status === 'published';
  const current = tabs.find(t => t.id === id);
  async function publish() {
    try { const r = await api(`/api/websites/${wid}/publish`, { method: 'POST' }); setSite(r.website); } catch (e) { setError(e.message); }
  }

  return (
    <>
      <div className="ws-tabs" role="tablist" aria-label="Open businesses">
        {tabs.map(t => (
          <button key={t.id} role="tab" aria-selected={t.id === id} className={`ws-tab ${t.id === id ? 'active' : ''}`} onClick={() => nav(`/app/ideas/${t.id}`)}>
            <Dot state={t.busy ? 'running' : t.modules && Object.values(t.modules).some(x => x.state === 'failed') ? 'failed' : t.websiteId ? 'done' : 'idea'} />
            <span className="ws-title">{t.title}</span>
            <span className="ws-x" role="button" aria-label={`Close ${t.title}`} onClick={e => close(t.id, e)}>×</span>
          </button>
        ))}
        <Link to="/app" className="ws-tab ws-new">+ New idea</Link>
      </div>

      <div className="page-head" style={{ marginTop: 10 }}>
        <div>
          <h1>{current?.title || 'Business'}</h1>
          <p>{wid ? (ws?.building ? 'Agents are working. You can switch tabs or open another business meanwhile.' : 'Every part has its own tab. Run any of them again on its own.') : 'Review the idea, pick a name and choose what to build.'}</p>
        </div>
        {wid && m.website?.state === 'done' && (
          <div className="row">
            {published
              ? <a className="btn btn-ghost btn-sm" href={publicUrl} target="_blank" rel="noreferrer">Open live site <ExternalIcon /></a>
              : <button className="btn btn-grad btn-sm" onClick={publish}>Publish and get link</button>}
          </div>
        )}
      </div>
      {error && <div className="error">{error}</div>}

      <div className="tabs" style={{ marginBottom: 16, flexWrap: 'wrap' }}>
        {MODULE_TABS.filter(([k]) => k === 'overview' || (['journey', 'tools'].includes(k) && ws && !['queued', 'analyzing'].includes(ws.status) && ws.status !== 'failed') || wid).map(([k, l, mod]) => (
          <button key={k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>
            {mod && m[mod] && <Dot state={m[mod].state} />} {l}
          </button>
        ))}
      </div>

      {tab === 'journey' && <Journey ideaId={id} onTool={k => { setToolSec(k); setTab('tools'); }} />}
      {tab === 'tools' && <FounderTools ideaId={id} section={toolSec} onSection={setToolSec} />}
      {tab === 'overview' && <IdeaView ideaId={id} embedded onBuilt={() => setTick(x => x + 1)} />}

      {tab === 'website' && (
        <>
          <ModuleBar name="website" m={m.website} busy={busy === 'website'} onRun={() => run('website')} />
          {m.images && m.website?.state === 'done' && <p className="dim" style={{ fontSize: 13, margin: '0 0 10px' }}>Photos: {LABEL[m.images.state]}. Audit: {LABEL[m.audit?.state]}.</p>}
          {site?.content?.html && m.website?.state !== 'running'
            ? <div className="browser"><div className="browser-bar"><div className="dots"><i /><i /><i /></div><div className="url">{published ? publicUrl : 'Preview (not published yet)'}</div></div>
                <iframe className="preview-frame" style={{ borderRadius: 0 }} title="Website preview" srcDoc={siteDocument(site.content)} sandbox="allow-same-origin" /></div>
            : <div className="card empty"><p>{m.website?.state === 'running' ? 'The website agent is writing the copy and building the page…' : 'No website yet. Build it here whenever you are ready; your marketing plan does not have to wait for it.'}</p></div>}
        </>
      )}
      {tab === 'marketing' && (
        <>
          <ModuleBar name="marketing plan" m={m.marketing} busy={busy === 'marketing'} onRun={() => run('marketing')} />
          {m.marketing?.state === 'done' && <MarketingPlan m={details?.marketing} />}
        </>
      )}
      {tab === 'campaigns' && (m.website?.state === 'done' || m.marketing?.state === 'done'
        ? <Campaigns websiteId={wid} details={details} site={site} publicUrl={publicUrl} />
        : <div className="card empty"><p>Campaigns use your marketing plan or website. Build either one first.</p></div>)}
      {tab === 'api' && (
        <>
          <ModuleBar name="API" m={m.api} busy={busy === 'api'} onRun={m.website?.state === 'done' ? () => run('api') : null} />
          {m.api?.state === 'done' ? <ApiPanel websiteId={wid} /> : <div className="card empty"><p>The REST agent gives this business its own API: menu, enquiries and the assistant, with a secret key and webhooks. {m.website?.state !== 'done' && 'It needs the website first.'}</p></div>}
        </>
      )}
      {tab === 'assistant' && (m.website?.state === 'done' ? <Assistant websiteId={wid} /> : <div className="card empty"><p>The assistant answers from the website's facts. Build the website first.</p></div>)}
      {tab === 'deploy' && <Deploy websiteId={wid} hasContent={m.website?.state === 'done'} />}
      {tab === 'audit' && (
        <>
          <ModuleBar name="audit" m={m.audit} busy={busy === 'website'} onRun={null} />
          {m.audit?.state === 'done' && <Audit a={details?.audit} />}
        </>
      )}
      {tab === 'details' && details && <ContextPanel d={details} onSave={saveContext} />}
    </>
  );
}
