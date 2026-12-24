import { useEffect, useState } from 'react';
import { api, download } from '../api';

// Founder tools: what it costs to start, how to split equity, how to run the company and how
// mergers work, and which official pages changed recently.
const rupees = n => (n == null ? '—' : `₹${Math.round(n).toLocaleString('en-IN')}`);
const SECTIONS = [['diy', 'Do it yourself'], ['paid', 'Get paid'], ['help', 'Help near me'], ['loan', 'Loan-ready'], ['costs', 'Costs'], ['founders', 'Co-founders'], ['company', 'Running the company'], ['mergers', 'Mergers and sale'], ['updates', 'Latest updates']];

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

const LABEL_CLASS = { diy: 'ok', care: 'warn', pro: 'bad' };

function Guide({ k, onBack }) {
  const [g, setG] = useState(null);
  useEffect(() => { api(`/api/founder-tools/diy/${k}`).then(setG).catch(() => {}); }, [k]);
  if (!g) return null;
  return (
    <div className="card">
      <button className="btn btn-ghost btn-sm" onClick={onBack}>Back to all filings</button>
      <h3 style={{ marginTop: 10 }}>{g.title} <span className={`badge ${LABEL_CLASS[g.label]}`}>{g.labelText}</span></h3>
      <p className="dim">{g.time} · {g.fee}</p>
      {g.why && <p><b>Why a professional:</b> {g.why}</p>}
      <h4>Keep these ready before you start</h4>
      <ul className="sim-lessons">{g.documents.map(x => <li key={x}>{x}</li>)}</ul>
      <h4>Steps</h4>
      <ol className="sim-lessons">{g.steps.map(x => <li key={x}>{x}</li>)}</ol>
      {g.mistakes.length > 0 && <><h4>Common mistakes</h4><ul className="sim-lessons">{g.mistakes.map(x => <li key={x}>{x}</li>)}</ul></>}
      <p><b>Save afterwards:</b> {g.save}</p>
      <p>{g.portal && g.portal.startsWith('http') ? <a href={g.portal} target="_blank" rel="noreferrer">Official portal</a> : g.portal}{g.guide && <> · <a href={g.guide} target="_blank" rel="noreferrer">Official guide</a></>}</p>
      <p className="dim" style={{ fontSize: 13 }}>Summary of the official pages, checked {g.checked}. The portal's own instructions win if they differ.</p>
    </div>
  );
}

function Diy({ ideaId }) {
  const [list, setList] = useState(null);
  const [f, setF] = useState(null);
  const [open, setOpen] = useState('');
  const [refs, setRefs] = useState({});
  const [error, setError] = useState('');
  useEffect(() => {
    api('/api/founder-tools/diy').then(setList).catch(e => setError(e.message));
    api(`/api/journey/${ideaId}/filing`).then(setF).catch(e => setError(e.message));
  }, [ideaId]);
  const save = async patch => { try { setF(await api(`/api/journey/${ideaId}/filing`, { method: 'PUT', body: { ...f.profile, ...patch } })); } catch (e) { setError(e.message); } };
  const done = async key => { try { setF(await api(`/api/journey/${ideaId}/filing/done`, { method: 'POST', body: { key, ref: refs[key] || '' } })); } catch (e) { setError(e.message); } };
  if (open) return <Guide k={open} onBack={() => setOpen('')} />;
  if (!list || !f) return error ? <div className="error">{error}</div> : null;
  const p = f.profile;
  return (
    <>
      {error && <div className="error">{error}</div>}
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Your due dates</h3>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <select className="select" style={{ width: 'auto' }} aria-label="Business form" value={p.entity} onChange={e => save({ entity: e.target.value })}>
            <option value="proprietorship">Sole proprietorship</option><option value="llp">LLP</option><option value="pvt">Private limited company</option>
          </select>
          <select className="select" style={{ width: 'auto' }} aria-label="GST" value={p.gst} onChange={e => save({ gst: e.target.value })}>
            <option value="none">No GST</option><option value="monthly">GST, monthly returns</option><option value="qrmp">GST, quarterly (QRMP)</option>
          </select>
          <label className="row dim">Employees <input className="input" style={{ width: 80 }} type="number" min="0" defaultValue={p.staff} onBlur={e => save({ staff: Number(e.target.value) || 0 })} /></label>
          <label className="row dim"><input type="checkbox" checked={p.tds} onChange={e => save({ tds: e.target.checked })} /> I deduct TDS</label>
          <label className="row dim"><input type="checkbox" checked={p.remind} onChange={e => save({ remind: e.target.checked })} /> Remind me on Telegram/WhatsApp</label>
        </div>
        <table className="cost-table">
          <thead><tr><th>Date</th><th>What</th><th>Reference after filing</th><th></th></tr></thead>
          <tbody>{f.due.length === 0 ? <tr><td colSpan="4" className="dim">Nothing due in the next 90 days for this profile.</td></tr> : f.due.map(d => (
            <tr key={d.key}><td>{d.date}</td><td>{d.what}{d.guide && <> · <button className="link-btn" onClick={() => setOpen(d.guide)}>how to</button></>}</td>
              <td>{d.done ? <span className="badge ok">Filed</span> : <input className="input" style={{ width: 160 }} placeholder="ARN / SRN" aria-label={`Reference for ${d.what}`} value={refs[d.key] || ''} onChange={e => setRefs({ ...refs, [d.key]: e.target.value })} />}</td>
              <td>{!d.done && <button className="btn btn-ghost btn-sm" onClick={() => done(d.key)}>Mark filed</button>}</td></tr>
          ))}</tbody>
        </table>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn btn-ghost btn-sm" onClick={() => download(`/api/journey/${ideaId}/documents/brief`, 'brief.pdf')}>Download a one-page brief for your CA, CSC or DIC</button>
        </div>
        <p className="dim" style={{ fontSize: 13 }}>Worked out from your profile. Some dates depend on your turnover or state; the item says so.</p>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Filings you can do yourself</h3>
        <ul className="sims">{list.guides.map(g => (
          <li key={g.key} className="sim"><b>{g.title}</b> <span className={`badge ${LABEL_CLASS[g.label]}`}>{g.labelText}</span>
            <p className="dim">{g.time} · {g.fee}</p><button className="btn btn-ghost btn-sm" onClick={() => setOpen(g.key)}>Steps and documents</button></li>
        ))}</ul>
      </div>
    </>
  );
}

function Paid() {
  const [q, setQ] = useState({ amount: '', dueDate: '', paidDate: '', bankRate: '' });
  const [r, setR] = useState(null);
  const [udyam, setUdyam] = useState('');
  const [clause, setClause] = useState('');
  const [error, setError] = useState('');
  async function calc() { setError(''); try { setR(await api('/api/founder-tools/late-interest', { method: 'POST', body: q })); } catch (e) { setError(e.message); setR(null); } }
  useEffect(() => { api(`/api/founder-tools/invoice-clause?udyam=${encodeURIComponent(udyam)}`).then(x => setClause(x.text)).catch(() => {}); }, [udyam]);
  return (
    <>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Put this on every invoice</h3>
        <label className="row dim">Your Udyam number <input className="input" style={{ width: 220 }} value={udyam} onChange={e => setUdyam(e.target.value)} placeholder="UDYAM-TS-00-0000000" /></label>
        <p style={{ background: 'var(--surface-2, #f4f4f6)', padding: 12, borderRadius: 8 }}>{clause}</p>
        <button className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(clause)}>Copy</button>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Interest a late buyer owes you</h3>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label className="row dim">Amount ₹ <input className="input" style={{ width: 120 }} type="number" value={q.amount} onChange={e => setQ({ ...q, amount: e.target.value })} /></label>
          <label className="row dim">Was due <input className="input" type="date" value={q.dueDate} onChange={e => setQ({ ...q, dueDate: e.target.value })} /></label>
          <label className="row dim">Paid (blank = today) <input className="input" type="date" value={q.paidDate} onChange={e => setQ({ ...q, paidDate: e.target.value })} /></label>
          <label className="row dim">RBI bank rate % <input className="input" style={{ width: 80 }} type="number" step="0.01" value={q.bankRate} onChange={e => setQ({ ...q, bankRate: e.target.value })} /></label>
          <button className="btn btn-sm" onClick={calc}>Calculate</button>
        </div>
        {error && <div className="error">{error}</div>}
        {r && <p><b>{r.daysLate} days late.</b> Interest {rupees(r.interest)}, total {rupees(r.total)} at {r.annualRate}% a year. <span className="dim">{r.note}</span> <a href={r.source} target="_blank" rel="noreferrer">Section 16</a></p>}
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>If they still don't pay</h3>
        <ol className="sim-lessons">
          <li>Check that your Udyam registration is dated before the supply. Claims are rejected otherwise.</li>
          <li>Collect the purchase order, invoices, delivery proof, the payment ledger and your reminders.</li>
          <li>File on the <a href="https://odr.msme.gov.in/" target="_blank" rel="noreferrer">MSME ODR portal</a> (it replaced Samadhaan for new claims). It starts with conciliation.</li>
          <li>If your buyer has a turnover above ₹250 crore or is a central public sector enterprise, they must be on TReDS: ask to be paid through it and get your money early without collateral.</li>
        </ol>
      </div>
    </>
  );
}

function Loan({ ideaId }) {
  const [v, setV] = useState(null);
  const [q, setQ] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api(`/api/journey/${ideaId}/loan`).then(r => { setV(r); setQ(r.input); }).catch(e => setError(e.message)); }, [ideaId]);
  async function save() { setError(''); try { const r = await api(`/api/journey/${ideaId}/loan`, { method: 'PUT', body: q }); setV(r); setQ(r.input); } catch (e) { setError(e.message); } }
  if (!v || !q) return error ? <div className="error">{error}</div> : null;
  const num = (k, label, w = 110) => <label className="row dim">{label} <input className="input" style={{ width: w }} type="number" min="0" value={q[k]} onChange={e => setQ({ ...q, [k]: e.target.value })} /></label>;
  const p = v.projections;
  return (
    <>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Your numbers</h3>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {num('amount', 'Project cost ₹', 130)}{num('machinery', 'of which machinery ₹', 120)}
          <select className="select" style={{ width: 'auto' }} aria-label="Activity" value={q.sector} onChange={e => setQ({ ...q, sector: e.target.value })}>
            <option value="manufacturing">Manufacturing</option><option value="service">Service</option><option value="trading">Trading</option>
          </select>
          <label className="row dim"><input type="checkbox" checked={q.isNew} onChange={e => setQ({ ...q, isNew: e.target.checked })} /> New unit</label>
          <label className="row dim"><input type="checkbox" checked={q.rural} onChange={e => setQ({ ...q, rural: e.target.checked })} /> Rural area</label>
          <label className="row dim" title="SC, ST, OBC, minorities, women, ex-servicemen, persons with disabilities, transgender, North-East, hill and border areas, aspirational districts"><input type="checkbox" checked={q.special} onChange={e => setQ({ ...q, special: e.target.checked })} /> Special category</label>
        </div>
        <div className="row" style={{ flexWrap: 'wrap', marginTop: 8 }}>
          {num('revenue', 'Sales a month ₹')}{num('margin', 'Left after materials %', 70)}{num('fixed', 'Rent, salaries, bills a month ₹')}{num('growth', 'Growth a year %', 70)}{num('rate', 'Interest %', 70)}{num('years', 'Years', 60)}
          <button className="btn btn-sm" onClick={save}>Work it out</button>
        </div>
        {error && <div className="error">{error}</div>}
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Which loan fits</h3>
        <ul className="sims">{v.schemes.map(s => (
          <li key={s.key} className="sim"><b>{s.name}</b> <span className={`badge ${s.fits ? 'ok' : 'bad'}`}>{s.fits ? (v.best === s.key ? 'Best fit' : 'Fits') : 'Does not fit'}</span>
            <p>{s.why}</p>
            {s.split && <p className="dim">You put in {rupees(s.split.own)}{s.split.subsidy ? `, subsidy ${rupees(s.split.subsidy)}` : ''}, bank loan {rupees(s.split.loan)}</p>}
            <p className="dim" style={{ fontSize: 13 }}>{s.note} <a href={s.source} target="_blank" rel="noreferrer">Official page</a></p>
            {s.fits && s.docs.length > 0 && <details><summary>Documents to bring</summary><ul className="sim-lessons">{s.docs.map(d => <li key={d}>{d}</li>)}</ul></details>}
          </li>))}</ul>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Can the business repay {rupees(v.loan)}?</h3>
        <p>EMI about <b>{rupees(p.emi)}</b> a month. {p.verdict}</p>
        <table className="cost-table">
          <thead><tr><th>Year</th><th>Sales</th><th>Net profit</th><th>Interest</th><th>Repayment</th><th>DSCR</th></tr></thead>
          <tbody>{p.rows.map(r => <tr key={r.year}><td>{r.year}</td><td>{rupees(r.sales)}</td><td>{rupees(r.profit)}</td><td>{rupees(r.interest)}</td><td>{rupees(r.repayment)}</td><td>{r.dscr ?? '—'}</td></tr>)}</tbody>
        </table>
        <p className="dim" style={{ fontSize: 13 }}>DSCR is how many times the profit (before interest and depreciation) covers the year's repayment. {v.disclaimer}</p>
        <button className="btn btn-ghost btn-sm" onClick={() => download(`/api/journey/${ideaId}/documents/loan`, 'project-report.pdf')}>Download the project report draft (PDF)</button>
      </div>
    </>
  );
}

function Help() {
  const [d, setD] = useState(null);
  useEffect(() => { api('/api/founder-tools/help').then(setD).catch(() => {}); }, []);
  if (!d) return null;
  return (
    <div className="card">
      <p style={{ marginTop: 0 }}>You don't need a CA for most early filings. When you do want help, these are free or cheap. Take the one-page brief from "Do it yourself" so one visit or one paid hour goes further.</p>
      <ul className="sims">{d.map(h => <li key={h.name} className="sim"><b>{h.name}</b><p>{h.for}</p><a href={h.find} target="_blank" rel="noreferrer">Find one</a></li>)}</ul>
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
      {sec === 'diy' && <Diy ideaId={ideaId} />}
      {sec === 'paid' && <Paid />}
      {sec === 'help' && <Help />}
      {sec === 'loan' && <Loan ideaId={ideaId} />}
      {sec === 'costs' && <Costs ideaId={ideaId} />}
      {sec === 'founders' && <Founders ideaId={ideaId} />}
      {sec === 'company' && <Company />}
      {sec === 'mergers' && <Mergers />}
      {sec === 'updates' && <Updates />}
    </>
  );
}
