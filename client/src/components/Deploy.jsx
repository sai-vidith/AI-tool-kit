import { useEffect, useState } from 'react';
import { api } from '../api';
import { ExternalIcon } from './Icons';

const LIVE = ['queued', 'building', 'running', 'stop-requested'];
const LABEL = { queued: 'Waiting for server', building: 'Building', running: 'Live', 'stop-requested': 'Stopping', stopped: 'Stopped', expired: 'Expired', failed: 'Failed' };
const BADGE = { running: 'ok', building: 'run', queued: 'run', 'stop-requested': 'warn', failed: 'bad' };
const time = d => d ? new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';

function left(exp, now) {
  const ms = new Date(exp).getTime() - now;
  if (ms <= 0) return 'ending';
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000);
  return `${m}:${String(s).padStart(2, '0')} left`;
}

function ConnectServer({ onDone }) {
  const [name, setName] = useState('Spare PC');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  async function create() {
    setBusy(true);
    try { const r = await api('/api/deployments/runners', { method: 'POST', body: { name } }); setToken(r.token); }
    finally { setBusy(false); }
  }
  const cmd = `$env:TOOLKIT_URL="${location.origin}"; $env:RUNNER_TOKEN="${token}"; node runner/agent.js`;
  return (
    <div className="card">
      <div className="h-sm">Connect a server</div>
      <p className="dim" style={{ fontSize: 14, margin: '6px 0 12px' }}>
        Any machine with Docker can host your sites: a spare PC, a VPS, a Raspberry Pi. It needs no open ports and never sees the database.
      </p>
      {!token ? (
        <div className="row" style={{ gap: 10 }}>
          <input className="input" style={{ maxWidth: 260 }} value={name} onChange={e => setName(e.target.value)} aria-label="Server name" />
          <button className="btn btn-grad btn-sm" disabled={busy} onClick={create}>Create runner token</button>
        </div>
      ) : (
        <>
          <p style={{ fontSize: 14 }}>Run this on the server, in the toolkit folder. The token is shown only once.</p>
          <pre className="code-line">{cmd}</pre>
          <button className="btn btn-ghost btn-sm" onClick={onDone}>Done</button>
        </>
      )}
    </div>
  );
}

export default function Deploy({ websiteId, hasContent }) {
  const [runners, setRunners] = useState(null);
  const [deps, setDeps] = useState([]);
  const [ttl, setTtl] = useState(30);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [connect, setConnect] = useState(false);
  const [now, setNow] = useState(Date.now());

  async function load() {
    const [r, d] = await Promise.all([api('/api/deployments/runners'), api(`/api/deployments/${websiteId}`)]);
    setRunners(r.runners); setDeps(d.deployments);
  }
  useEffect(() => { load().catch(e => setErr(e.message)); }, [websiteId]);
  const active = deps.find(d => LIVE.includes(d.status));
  useEffect(() => {
    const t = setInterval(() => { setNow(Date.now()); }, 1000);
    const p = setInterval(() => { load().catch(() => {}); }, active ? 3000 : 10000);
    return () => { clearInterval(t); clearInterval(p); };
  }, [websiteId, !!active]);

  async function deploy() {
    setBusy(true); setErr('');
    try { await api(`/api/deployments/${websiteId}`, { method: 'POST', body: { ttlMinutes: ttl } }); await load(); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  async function stop(id) {
    await api(`/api/deployments/${websiteId}/${id}/stop`, { method: 'POST' });
    await load();
  }

  const online = runners?.filter(r => r.online) || [];
  return (
    <div className="stack-lg">
      <div className="card">
        <div className="spread" style={{ alignItems: 'flex-start', gap: 12 }}>
          <div>
            <div className="h-sm">Deploy to your own server</div>
            <p className="dim" style={{ fontSize: 14, margin: '6px 0 0', maxWidth: 560 }}>
              Runs this website in a small Docker container on a connected server and gives it a public link through a Cloudflare tunnel.
              It switches itself off when the time is up, so nothing is left running.
            </p>
          </div>
          <div className="runner-list">
            {runners === null ? <span className="dim">Loading servers</span> :
              runners.length === 0 ? <span className="dim">No server connected</span> :
              runners.map(r => (
                <div key={r._id} className="runner">
                  <i className={`dot ${r.online ? 'on' : ''}`} />
                  <b>{r.name}</b>
                  <span className="dim">{r.online ? `online · ${r.info?.running || 0}/${r.info?.maxSites || 3} sites · Docker ${r.info?.docker || ''}` : 'offline'}</span>
                </div>
              ))}
            <button className="link-btn" onClick={() => setConnect(c => !c)}>{connect ? 'Close' : 'Connect a server'}</button>
          </div>
        </div>

        {!active && (
          <div className="row" style={{ gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
            <select className="input select" style={{ width: 170 }} value={ttl} onChange={e => setTtl(+e.target.value)} aria-label="Time limit">
              {[15, 30, 60, 120].map(m => <option key={m} value={m}>Live for {m < 60 ? `${m} minutes` : `${m / 60} hour${m > 60 ? 's' : ''}`}</option>)}
            </select>
            <button className="btn btn-grad btn-sm" disabled={busy || !hasContent || !runners?.length} onClick={deploy}>
              {busy ? <><i className="spinner" /> Queuing</> : 'Deploy now'}
            </button>
            {runners?.length > 0 && online.length === 0 && <span className="dim" style={{ fontSize: 13 }}>The server is offline; the job will wait for it.</span>}
          </div>
        )}
        {err && <div className="error" style={{ marginTop: 12 }}>{err}</div>}
      </div>

      {connect && <ConnectServer onDone={() => { setConnect(false); load(); }} />}

      {deps.map(d => (
        <div key={d._id} className={`card deploy ${LIVE.includes(d.status) ? 'live' : ''}`}>
          <div className="spread" style={{ gap: 12, alignItems: 'flex-start' }}>
            <div>
              <div className="row" style={{ gap: 8 }}>
                <span className={`badge ${BADGE[d.status] || ''}`}>{d.status === 'building' || d.status === 'queued' ? <i className="spinner" /> : null} {LABEL[d.status]}</span>
                {d.auto && <span className="badge info">Auto after build</span>}
                {d.status === 'running' && d.expiresAt && <span className="dim" style={{ fontSize: 13 }}>{left(d.expiresAt, now)}</span>}
                <span className="dim" style={{ fontSize: 13 }}>{d.ttlMinutes} min limit · {new Date(d.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
              </div>
              {d.url && d.status === 'running' && (
                <a className="deploy-url" href={d.url} target="_blank" rel="noreferrer">{d.url.replace('https://', '')} <ExternalIcon /></a>
              )}
              {d.container && <div className="dim" style={{ fontSize: 13, marginTop: 4 }}>Container {d.container} · {d.image} · 64 MB · read-only</div>}
              {d.error && <div className="error" style={{ marginTop: 8 }}>{d.error}</div>}
            </div>
            {['queued', 'building', 'running'].includes(d.status) && <button className="btn btn-ghost btn-sm" onClick={() => stop(d._id)}>Stop now</button>}
          </div>
          {LIVE.includes(d.status) && (
            <ol className="deploy-log">
              {d.log.map((l, i) => <li key={i}><span>{time(l.at)}</span>{l.msg}</li>)}
            </ol>
          )}
        </div>
      ))}
    </div>
  );
}
