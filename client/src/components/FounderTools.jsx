import { useEffect, useState } from 'react';
import { api } from '../api';

// Founder tools: what it costs to start, how to split equity, how to run the company and how
// mergers work, and which official pages changed recently.
const rupees = n => (n == null ? '—' : `₹${Math.round(n).toLocaleString('en-IN')}`);
const SECTIONS = [['costs', 'Costs'], ['founders', 'Co-founders'], ['company', 'Running the company'], ['mergers', 'Mergers and sale'], ['updates', 'Latest updates']];

function Costs({ ideaId }) {
  const [c, setC] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { api(`/api/journey/${ideaId}/costs`).then(setC).catch(e => setError(e.message)); }, [ideaId]);
  if (!c) return error ? <div className="error">{error}</div> : null;
  const set = (i, k, v) => setC({ ...c, items: c.items.map((x, j) => (j === i ? { ...x, [k]: v, ...(k === 'amount' ? { by: 'you' } : {}) } : x)) });
  async function save() { setBusy('save'); setError(''); try { setC(await api(`/api/journey/${ideaId}/costs`, { method: 'PUT', body: c })); } catch (e) { setError(e.message); } finally { setBusy(''); } }
  async function estimate() { setBusy('ai'); setError(''); try { await api(`/api/journey/${ideaId}/costs`, { method: 'PUT', body: c }); const r = await api(`/api/journey/${ideaId}/costs/estimate`, { method: 'POST' }); setC(r); if (!r.aiAvailable && r.estimated === 0) setError('The AI is not available right now. Fill the amounts yourself.'); } catch (e) { setError(e.message); } finally { setBusy(''); } }
  const s = c.summary;
  return (
    <>
      <div className="grid-4 stat-row" style={{ marginTop: 0 }}>
        <div className="card"><div className="dim">One-time</div><h3>{rupees(s.oneTime)}</h3></div>
        <div className="card"><div className="dim">Every month</div><h3>{rupees(s.monthly)}</h3></div>
        <div className="card"><div className="dim">First 12 months</div><h3>{rupees(s.twelveMonths)}</h3></div>
        <div className="card"><div className="dim">Runway</div><h3>{s.runwayMonths == null ? '—' : `${s.runwayMonths} months`}</h3></div>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="card" style={{ marginTop: 16 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="row"><label htmlFor="cash" className="dim">Money you have to start</label>
            <input id="cash" className="input" style={{ width: 160 }} type="number" min="0" value={c.cash || ''} onChange={e => setC({ ...c, cash: e.target.value })} /></div>
          <div className="row">
            {s.missing > 0 && <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={estimate}>{busy === 'ai' ? 'Estimating…' : `Let the AI estimate ${s.missing} blank${s.missing > 1 ? 's' : ''}`}</button>}
            <button className="btn btn-grad btn-sm" disabled={!!busy} onClick={save}>{busy === 'save' ? 'Saving…' : 'Save and recalculate'}</button>
          </div>
        </div>
        <table className="cost-table">
          <thead><tr><th>Item</th><th>When</th><th>Amount (₹)</th><th>Note</th></tr></thead>
          <tbody>
            {c.items.map((x, i) => (
              <tr key={x.id || i}>
                <td>{x.label}{x.source && <a href={x.source} target="_blank" rel="noreferrer"> source</a>}</td>
                <td>{x.kind === 'monthly' ? 'Monthly' : 'One-time'}</td>
                <td><input className="input" type="number" min="0" aria-label={`Amount for ${x.label}`} value={x.amount ?? ''} onChange={e => set(i, 'amount', e.target.value === '' ? null : Number(e.target.value))} />
                  {x.by === 'official' && <span className="badge ok">Official fee</span>}{x.by === 'ai' && <span className="badge warn">AI estimate</span>}</td>
                <td className="dim">{x.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="dim" style={{ fontSize: 13, marginTop: 8 }}>Official fees are pre-filled with their source. Replace AI estimates with real quotes before you rely on them.</p>
      </div>
    </>
  );
}

function Founders({ ideaId }) {
  const [d, setD] = useState(null);
  const [list, setList] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { api(`/api/journey/${ideaId}/founders`).then(r => { setD(r); setList(r.founders.length ? r.founders : [{ name: 'Founder 1', scores: {} }, { name: 'Founder 2', scores: {} }]); }).catch(e => setError(e.message)); }, [ideaId]);
  if (!d) return error ? <div className="error">{error}</div> : null;
  const set = (i, k, v) => setList(list.map((f, j) => (j === i ? (k === 'name' ? { ...f, name: v } : { ...f, scores: { ...f.scores, [k]: Number(v) } }) : f)));
  async function calc() { setError(''); try { setD(await api(`/api/journey/${ideaId}/founders`, { method: 'PUT', body: { founders: list } })); } catch (e) { setError(e.message); } }
  return (
    <div className="card">
      <p style={{ marginTop: 0 }}>Score each founder from 0 to 5 on each factor. The split is a starting point for an honest conversation.</p>
      <table className="cost-table">
        <thead><tr><th>Factor</th>{list.map((f, i) => <th key={i}><input className="input" value={f.name} aria-label={`Founder ${i + 1} name`} onChange={e => set(i, 'name', e.target.value)} /></th>)}</tr></thead>
        <tbody>
          {d.factors.map(x => (
            <tr key={x.key}><td>{x.label}</td>
              {list.map((f, i) => <td key={i}><select className="select" aria-label={`${x.label}: ${f.name}`} value={f.scores?.[x.key] ?? 0} onChange={e => set(i, x.key, e.target.value)}>{[0, 1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}</select></td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row" style={{ marginTop: 10 }}>
        {list.length < 6 && <button className="btn btn-ghost btn-sm" onClick={() => setList([...list, { name: `Founder ${list.length + 1}`, scores: {} }])}>Add a founder</button>}
        {list.length > 2 && <button className="btn btn-ghost btn-sm" onClick={() => setList(list.slice(0, -1))}>Remove last</button>}
        <button className="btn btn-grad btn-sm" onClick={calc}>Suggest a split</button>
      </div>
      {error && <div className="error">{error}</div>}
      {d.split && (
        <>
          <div className="split-bar">{d.split.result.map((r, i) => <div key={i} style={{ width: `${r.percent}%` }} className={`seg s${i % 4}`}>{r.name}: {r.percent}%</div>)}</div>
          <ul className="sim-lessons">{d.split.notes.map(n => <li key={n}>{n}</li>)}</ul>
          <h4 style={{ marginTop: 14 }}>Your founders' agreement should cover</h4>
          <ul className="sim-lessons">{d.split.agreement.map(n => <li key={n}>{n}</li>)}</ul>
          <p className="dim" style={{ fontSize: 13 }}>{d.split.disclaimer}</p>
        </>
      )}
    </div>
  );
}

function Company() {
  const [q, setQ] = useState({ entity: 'pvt', gst: true, staff: 0 });
  const [d, setD] = useState(null);
  useEffect(() => { api(`/api/founder-tools/compliance?entity=${q.entity}&gst=${q.gst ? 1 : 0}&staff=${q.staff}`).then(setD).catch(() => {}); }, [q]);
  return (
    <div className="card">
      <div className="row">
        <select className="select" style={{ width: 'auto' }} aria-label="Business form" value={q.entity} onChange={e => setQ({ ...q, entity: e.target.value })}>
          <option value="pvt">Private limited company</option><option value="llp">LLP</option><option value="proprietorship">Sole proprietorship</option>
        </select>
        <label className="row dim"><input type="checkbox" checked={q.gst} onChange={e => setQ({ ...q, gst: e.target.checked })} /> GST registered</label>
        <label className="row dim">Employees <input className="input" style={{ width: 80 }} type="number" min="0" value={q.staff} onChange={e => setQ({ ...q, staff: Number(e.target.value) || 0 })} /></label>
      </div>
      {d && (
        <>
          <table className="cost-table">
            <thead><tr><th>When</th><th>What</th><th>Law</th></tr></thead>
            <tbody>{d.items.map(x => <tr key={x.what}><td>{x.when}</td><td>{x.what}{x.source && <a href={x.source} target="_blank" rel="noreferrer"> source</a>}</td><td className="dim">{x.law}</td></tr>)}</tbody>
          </table>
          {d.note && <p style={{ fontSize: 14 }}><b>Note:</b> {d.note} <a href={d.noteSource} target="_blank" rel="noreferrer">source</a></p>}
          <p className="dim" style={{ fontSize: 13 }}>{d.disclaimer} Checked {d.checked}.</p>
        </>
      )}
    </div>
  );
}

function Mergers() {
  const [d, setD] = useState(null);
  useEffect(() => { api('/api/founder-tools/mergers').then(setD).catch(() => {}); }, []);
  if (!d) return null;
  return (
    <div className="card">
      <ul className="sims">{d.routes.map(r => <li key={r.name} className="sim"><b>{r.name}</b><p><b>For:</b> {r.who}</p><p><b>How:</b> {r.how}</p>{r.source && <a href={r.source} target="_blank" rel="noreferrer">source</a>}</li>)}</ul>
      <h4 style={{ marginTop: 14 }}>Get ready before anyone asks</h4>
      <ul className="sim-lessons">{d.checklist.map(x => <li key={x}>{x}</li>)}</ul>
      <p className="dim" style={{ fontSize: 13 }}>{d.disclaimer} Checked {d.checked}.</p>
    </div>
  );
}

function Updates() {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => api('/api/founder-tools/updates').then(setD).catch(() => {});
  useEffect(() => { load(); }, []);
  async function check() { setBusy(true); await api('/api/founder-tools/updates/check', { method: 'POST' }).catch(() => {}); setTimeout(() => { load(); setBusy(false); }, 8000); }
  if (!d) return null;
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <p style={{ margin: 0 }}>We check {d.watching} official pages {d.enabled ? 'every day' : 'when you ask'} and mark the journey steps whose page changed.</p>
        <button className="btn btn-ghost btn-sm" disabled={busy} onClick={check}>{busy ? 'Checking…' : 'Check now'}</button>
      </div>
      {!d.sources.length ? <p className="dim">Not checked yet.</p> : (
        <table className="cost-table">
          <thead><tr><th>Page</th><th>Last changed</th><th>Last checked</th></tr></thead>
          <tbody>{d.sources.map(s => (
            <tr key={s.url}><td><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a>{s.lastError && <span className="badge bad">Could not reach</span>}</td>
              <td>{s.lastChanged ? <span className="badge warn">{new Date(s.lastChanged).toLocaleDateString()}</span> : <span className="dim">No change seen</span>}</td>
              <td className="dim">{s.lastChecked ? new Date(s.lastChecked).toLocaleString() : '—'}</td></tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}

export default function FounderTools({ ideaId, section, onSection }) {
  const [sec, setSec] = useState(section || 'costs');
  useEffect(() => { if (section) setSec(section); }, [section]);
  const pick = k => { setSec(k); onSection?.(k); };
  return (
    <>
      <div className="tabs" style={{ marginBottom: 14, flexWrap: 'wrap' }}>{SECTIONS.map(([k, l]) => <button key={k} className={`tab ${sec === k ? 'active' : ''}`} onClick={() => pick(k)}>{l}</button>)}</div>
      {sec === 'costs' && <Costs ideaId={ideaId} />}
      {sec === 'founders' && <Founders ideaId={ideaId} />}
      {sec === 'company' && <Company />}
      {sec === 'mergers' && <Mergers />}
      {sec === 'updates' && <Updates />}
    </>
  );
}
