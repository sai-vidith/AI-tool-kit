import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

const FACTS = [
  ['hours', 'Opening hours', 'Mon–Sat, 11 am to 10 pm'], ['phone', 'Phone', '+91 …'], ['whatsapp', 'WhatsApp', '+91 …'],
  ['email', 'Email', ''], ['address', 'Address', 'Shop no, street, area, city'], ['delivery', 'Delivery', 'Within 5 km, free above ₹399'],
  ['booking', 'Booking / orders', 'Call or WhatsApp to book a table'], ['extra', 'Anything else visitors ask', 'Parking, payment methods, policies…']
];
const SRC = { rules: ['Instant (rules)', 'ok'], memory: ['Remembered', 'info'], ai: ['AI', 'run'], fallback: ['Fallback', 'warn'] };

function TestChat({ websiteId }) {
  const [log, setLog] = useState([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [log]);
  async function ask(text) {
    const m = (text ?? q).trim(); if (!m) return;
    setQ(''); setBusy(true); setLog(l => [...l, { who: 'u', text: m }]);
    try {
      const r = await api(`/api/kit/${websiteId}/owner/ask`, { method: 'POST', body: { message: m } });
      setLog(l => [...l, { who: 'a', text: r.answer, source: r.source, ms: r.ms, degraded: r.degraded }]);
    } catch (e) { setLog(l => [...l, { who: 'a', text: e.message, source: 'fallback' }]); } finally { setBusy(false); }
  }
  return (
    <div className="card">
      <div className="h-sm">Try it as a visitor</div>
      <div className="chat-log">
        {log.length === 0 && <p className="dim" style={{ fontSize: 14 }}>Ask what your customers ask. Each answer shows whether rules, memory or the AI answered it.</p>}
        {log.map((m, i) => (
          <div key={i} className={`chat-msg ${m.who}`}>
            <div>{m.text}</div>
            {m.source && <div className="chat-meta"><span className={`badge ${SRC[m.source]?.[1] || ''}`}>{SRC[m.source]?.[0] || m.source}</span> {m.ms != null && `${m.ms} ms`} {m.degraded && `· ${m.degraded}`}</div>}
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="chips" style={{ margin: '8px 0' }}>
        {['What are your hours?', 'Show me the menu', 'Where are you?', 'Any offers?'].map(x => <button key={x} type="button" className="chip chip-btn" onClick={() => ask(x)}>{x}</button>)}
      </div>
      <form className="row" onSubmit={e => { e.preventDefault(); ask(); }}>
        <input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder="Type a question" maxLength={500} style={{ flex: 1 }} />
        <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? '…' : 'Ask'}</button>
      </form>
    </div>
  );
}

export default function Assistant({ websiteId }) {
  const [d, setD] = useState(null);
  const [facts, setFacts] = useState({});
  const [menu, setMenu] = useState([]);
  const [faqs, setFaqs] = useState([]);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const r = await api(`/api/kit/${websiteId}/owner`);
      setD(r); setFacts(r.kit.facts || {}); setMenu(r.kit.offerings || []); setFaqs(r.kit.faqs || []);
    } catch (e) { setError(e.message); }
  }
  useEffect(() => { load(); }, [websiteId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(extra = {}) {
    setSaving(true); setError('');
    try {
      await api(`/api/kit/${websiteId}/owner`, { method: 'PUT', body: { facts, offerings: menu, faqs, ...extra } });
      setSaved('Saved. The assistant uses it straight away.'); setTimeout(() => setSaved(''), 2500); await load();
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  }
  async function learned(l, body) { await api(`/api/kit/${websiteId}/owner/learned/${l._id}`, { method: 'POST', body }); load(); }
  async function dropGap(g) { await api(`/api/kit/${websiteId}/owner/gaps/${g._id}`, { method: 'DELETE' }); load(); }
  async function enquiry(e, status) { await api(`/api/kit/${websiteId}/owner/enquiries/${e._id}`, { method: 'POST', body: { status } }); load(); }
  const setRow = (i, k, v) => setMenu(m => m.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const setFaq = (i, k, v) => setFaqs(m => m.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  if (!d) return error ? <div className="error">{error}</div> : <p className="muted">Loading…</p>;
  const u = d.kit.usage?.day === new Date().toISOString().slice(0, 10) ? d.kit.usage : {};
  const answered = (u.rules || 0) + (u.memory || 0) + (u.llm || 0) + (u.fallback || 0);
  const newEnquiries = d.enquiries.filter(e => e.status === 'new').length;

  return (
    <div className="kv">
      {error && <div className="error">{error}</div>}
      <div className="card">
        <div className="spread">
          <div>
            <div className="h-sm">Site assistant</div>
            <p className="dim" style={{ fontSize: 13, margin: '4px 0 0', maxWidth: 640 }}>
              A chat button on your live site (and on any copy you deploy). It answers from the facts below: rules first, then answers it has
              learned, then the AI. Over its limits it keeps answering with rules. Contact-form messages land in Enquiries.
            </p>
          </div>
          <label className="switch">
            <input type="checkbox" checked={d.kit.enabled} onChange={e => save({ enabled: e.target.checked })} />
            <span>{d.kit.enabled ? 'On' : 'Off'}</span>
          </label>
        </div>
        {!d.published && <div className="note">Publish the site to put the assistant and the enquiry form live. You can test it below now.</div>}
        <div className="grid-4" style={{ marginTop: 14 }}>
          <div className="stat-box"><b>{answered}</b><span>questions today</span></div>
          <div className="stat-box"><b>{answered ? Math.round(100 * ((u.rules || 0) + (u.memory || 0)) / answered) : 0}%</b><span>answered without AI</span></div>
          <div className="stat-box"><b>{u.llm || 0}<small> / {d.limits.SITE_AI_PER_DAY}</small></b><span>AI answers today</span></div>
          <div className="stat-box"><b>{newEnquiries}</b><span>new enquiries</span></div>
        </div>
        <p className="dim" style={{ fontSize: 12, marginTop: 10 }}>Knowledge pack sent to the AI: about {d.packTokens} tokens. Limits: {d.limits.SITE_RPM} questions a minute per site, {d.limits.SITE_AI_PER_DAY} AI answers a day per site.</p>
      </div>

      <div className="two-col">
        <TestChat websiteId={websiteId} />
        <div className="card">
          <div className="spread"><div className="h-sm">Enquiries</div><span className="badge">{d.kit.totals?.enquiries || 0} total</span></div>
          {d.enquiries.length === 0 && <p className="dim" style={{ fontSize: 14, marginTop: 10 }}>No enquiries yet. Visitors reach you through the contact form and the assistant's "Call me back".</p>}
          <ul className="list enquiries">
            {d.enquiries.slice(0, 8).map(e => (
              <li key={e._id} className={e.status}>
                <div className="spread"><b>{e.name || 'Visitor'} · {e.contact}</b>
                  <button className="link-btn" onClick={() => enquiry(e, e.status === 'new' ? 'done' : 'new')}>{e.status === 'new' ? 'Mark done' : 'Reopen'}</button></div>
                {e.message && <div className="muted" style={{ fontSize: 14 }}>{e.message}</div>}
                <div className="dim" style={{ fontSize: 12 }}>{new Date(e.createdAt).toLocaleString()} · via {e.via}</div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {(d.kit.gaps.length > 0 || d.kit.learned.length > 0) && (
        <div className="two-col">
          <div className="card">
            <div className="h-sm">Questions nobody could answer</div>
            <p className="dim" style={{ fontSize: 13, margin: '4px 0 8px' }}>Add an answer and it becomes an FAQ: instant from then on.</p>
            {d.kit.gaps.length === 0 && <p className="dim" style={{ fontSize: 14 }}>None.</p>}
            <ul className="list">{d.kit.gaps.slice(0, 8).map(g => (
              <li key={g._id} className="spread"><span>{g.q} <span className="dim">×{g.count}</span></span>
                <span className="row"><button className="link-btn" onClick={() => { setFaqs(f => [...f, { q: g.q, a: '' }]); dropGap(g); }}>Answer it</button>
                  <button className="link-btn dim" onClick={() => dropGap(g)}>Dismiss</button></span></li>
            ))}</ul>
          </div>
          <div className="card">
            <div className="h-sm">Learned answers</div>
            <p className="dim" style={{ fontSize: 13, margin: '4px 0 8px' }}>Asked more than once and answered by the AI, so they are now answered from memory. Approve to keep them when you change your facts.</p>
            {d.kit.learned.length === 0 && <p className="dim" style={{ fontSize: 14 }}>None yet.</p>}
            <ul className="list">{d.kit.learned.slice(0, 8).map(l => (
              <li key={l._id}><b>{l.q}</b> <span className="dim">· used {l.hits}×</span><div className="muted" style={{ fontSize: 14 }}>{l.a}</div>
                <span className="row">{!l.approved ? <button className="link-btn" onClick={() => learned(l, { approved: true })}>Approve</button> : <span className="badge ok">Approved</span>}
                  <button className="link-btn dim" onClick={() => learned(l, { delete: true })}>Delete</button></span></li>
            ))}</ul>
          </div>
        </div>
      )}

      <form className="card" onSubmit={e => { e.preventDefault(); save(); }}>
        <div className="spread"><div className="h-sm">Facts the assistant answers from</div>
          <div className="row">{saved && <span className="badge ok">{saved}</span>}<button className="btn btn-grad btn-sm" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button></div></div>
        <div className="form-grid" style={{ marginTop: 12 }}>
          {FACTS.map(([k, label, ph]) => (
            <div className={`field ${k === 'extra' ? 'span-2' : ''}`} key={k}><label htmlFor={`f-${k}`}>{label}</label>
              <input id={`f-${k}`} className="input" value={facts[k] || ''} placeholder={ph} onChange={e => setFacts({ ...facts, [k]: e.target.value })} /></div>
          ))}
        </div>

        <div className="h-sm" style={{ marginTop: 18 }}>Menu / price list</div>
        <p className="dim" style={{ fontSize: 13, margin: '4px 0 8px' }}>Shown in the chat and used for price questions. Leave a price empty and the assistant says to contact you.</p>
        <div className="menu-rows">
          {menu.map((r, i) => (
            <div className="menu-row" key={i}>
              <input className="input" value={r.name} placeholder="Item or service" onChange={e => setRow(i, 'name', e.target.value)} aria-label="Item name" />
              <input className="input" value={r.price} placeholder="₹ price" onChange={e => setRow(i, 'price', e.target.value)} aria-label="Price" />
              <input className="input" value={r.description} placeholder="Short description" onChange={e => setRow(i, 'description', e.target.value)} aria-label="Description" />
              <button type="button" className="link-btn dim" onClick={() => setMenu(m => m.filter((_, j) => j !== i))} aria-label={`Remove ${r.name}`}>Remove</button>
            </div>
          ))}
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMenu(m => [...m, { name: '', price: '', description: '' }])}>Add item</button>

        <div className="h-sm" style={{ marginTop: 18 }}>FAQs</div>
        <div className="menu-rows">
          {faqs.map((r, i) => (
            <div className="faq-row" key={i}>
              <input className="input" value={r.q} placeholder="Question" onChange={e => setFaq(i, 'q', e.target.value)} aria-label="Question" />
              <input className="input" value={r.a} placeholder="Answer" onChange={e => setFaq(i, 'a', e.target.value)} aria-label="Answer" />
              <button type="button" className="link-btn dim" onClick={() => setFaqs(m => m.filter((_, j) => j !== i))}>Remove</button>
            </div>
          ))}
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFaqs(m => [...m, { q: '', a: '' }])}>Add FAQ</button>
      </form>
    </div>
  );
}
