import { useEffect, useState } from 'react';
import { api } from '../api';

// REST agent tab: the business's own API (key, endpoints, spec) and its webhook.
const FIELDS = {
  slack: [['url', 'Slack incoming-webhook URL', 'https://hooks.slack.com/services/...']],
  discord: [['url', 'Discord webhook URL', 'https://discord.com/api/webhooks/...']],
  telegram: [['botToken', 'Bot token from @BotFather', '123456789:AA...'], ['chatId', 'Chat id', '123456789']]
};

// Outbound connectors: the toolkit sends new enquiries into tools the owner already uses
function Connectors({ websiteId }) {
  const [list, setList] = useState(null);
  const [types, setTypes] = useState([]);
  const [type, setType] = useState('telegram');
  const [cfg, setCfg] = useState({});
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  async function load() { try { const r = await api(`/api/site-api/${websiteId}/connectors`); setList(r.connectors); setTypes(r.types); } catch (e) { setErr(e.message); } }
  useEffect(() => { load(); }, [websiteId]); // eslint-disable-line react-hooks/exhaustive-deps
  async function add(e) {
    e.preventDefault(); setErr(''); setMsg('');
    try { await api(`/api/site-api/${websiteId}/connectors`, { method: 'POST', body: { type, config: cfg } }); setCfg({}); await load(); setMsg('Connected. Its secret is stored encrypted.'); } catch (x) { setErr(x.message); }
  }
  async function test(id) {
    setErr(''); setMsg('');
    try { const r = await api(`/api/site-api/${websiteId}/connectors/${id}/test`, { method: 'POST' }); setMsg(r.ok ? 'Test message sent.' : `Not sent: ${r.error || `HTTP ${r.status}`}`); await load(); } catch (x) { setErr(x.message); }
  }
  async function remove(id) { await api(`/api/site-api/${websiteId}/connectors/${id}`, { method: 'DELETE' }); load(); }
  return (
    <form className="card" onSubmit={add}>
      <div className="h-sm">Connectors</div>
      <p className="dim" style={{ fontSize: 13, margin: '4px 0 10px' }}>Get every new enquiry in a Telegram chat, Slack or Discord channel. Free, and no business verification needed.</p>
      {list?.length > 0 && <ul className="list">{list.map(c => (
        <li key={c.id} className="spread"><span><b>{c.label}</b> <span className="dim" style={{ fontSize: 13 }}>sent {c.delivered}, failed {c.failed}{c.lastError ? ` (last error: ${c.lastError})` : ''}</span></span>
          <span className="row" style={{ gap: 8 }}><button type="button" className="link-btn" onClick={() => test(c.id)}>Test</button><button type="button" className="link-btn" onClick={() => remove(c.id)}>Remove</button></span></li>))}</ul>}
      <div className="row" style={{ marginTop: 10, flexWrap: 'wrap' }}>
        <select className="input" style={{ width: 170 }} value={type} onChange={e => { setType(e.target.value); setCfg({}); }}>
          {types.map(t => <option key={t.type} value={t.type}>{t.label}</option>)}
        </select>
        {(FIELDS[type] || []).map(([k, label, ph]) => <input key={k} className="input" style={{ flex: 1, minWidth: 180 }} aria-label={label} placeholder={ph} value={cfg[k] || ''} onChange={e => setCfg({ ...cfg, [k]: e.target.value })} />)}
        <button className="btn btn-ghost btn-sm">Connect</button>
      </div>
      {err && <div className="error">{err}</div>}
      {msg && <div className="note">{msg}</div>}
    </form>
  );
}

export default function ApiPanel({ websiteId }) {
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState('');
  const [key, setKey] = useState('');
  const [secret, setSecret] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState('');
  const [test, setTest] = useState(null);
  async function load() {
    try { const r = await api(`/api/site-api/${websiteId}`); setInfo(r); setUrl(u => u || r.webhook.url || ''); setErr(''); }
    catch (e) { setErr(e.message); }
  }
  useEffect(() => { load(); }, [websiteId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function newKey() {
    if (info?.keyPrefix && !window.confirm('Make a new key? The current key stops working at once.')) return;
    setBusy('key');
    try { const r = await api(`/api/site-api/${websiteId}/key`, { method: 'POST' }); setKey(r.key); await load(); } catch (e) { setErr(e.message); } finally { setBusy(''); }
  }
  async function saveHook(e) {
    e.preventDefault(); setBusy('hook'); setTest(null);
    try { const r = await api(`/api/site-api/${websiteId}/webhook`, { method: 'PUT', body: { url } }); if (r.secret) setSecret(r.secret); await load(); } catch (x) { setErr(x.message); } finally { setBusy(''); }
  }
  async function testHook() {
    setBusy('test');
    try { setTest(await api(`/api/site-api/${websiteId}/webhook/test`, { method: 'POST' })); await load(); } catch (x) { setErr(x.message); } finally { setBusy(''); }
  }

  if (!info) return err ? <div className="note">{err}</div> : <p className="muted">Loading…</p>;
  const base = `${window.location.origin}/api/v1`;
  const shownKey = key || `${info.keyPrefix || 'sk_your_key'}…`;
  return (
    <div className="kv">
      {err && <div className="error">{err}</div>}
      <div className="card">
        <div className="spread">
          <div><div className="h-sm">Secret key</div>
            <p className="dim" style={{ fontSize: 13, margin: '4px 0 0' }}>For servers only: your billing app, a delivery partner, a CRM, or your own script. Never put it in a web page.</p></div>
          <button className="btn btn-grad btn-sm" onClick={newKey} disabled={busy === 'key'}>{info.keyPrefix ? 'Rotate key' : 'Create key'}</button>
        </div>
        {key && <div className="note" style={{ wordBreak: 'break-all' }}><b>Copy it now, it is shown once:</b> <code>{key}</code></div>}
        <p className="dim" style={{ fontSize: 13, marginTop: 10 }}>
          {info.keyPrefix ? <>Current key starts with <code>{info.keyPrefix}</code>. Requests today: {info.requestsToday}. Last used: {info.lastUsedAt ? new Date(info.lastUsedAt).toLocaleString() : 'never'}.</> : 'No key yet.'}
        </p>
      </div>

      <div className="card">
        <div className="spread"><div className="h-sm">Endpoints</div><a className="link-btn" href={info.specUrl} target="_blank" rel="noreferrer">OpenAPI spec (import into Postman)</a></div>
        <ul className="list">{info.endpoints.map(e => <li key={e}><code>{e}</code></li>)}</ul>
        <div className="h-sm" style={{ marginTop: 14 }}>Try it</div>
        <pre className="code">{`curl ${base}/menu \\\n  -H "Authorization: Bearer ${shownKey}"`}</pre>
        <p className="dim" style={{ fontSize: 13 }}>Limits: 120 requests a minute and 5,000 a day per key.</p>
      </div>

      <form className="card" onSubmit={saveHook}>
        <div className="h-sm">Webhook</div>
        <p className="dim" style={{ fontSize: 13, margin: '4px 0 10px' }}>We POST every new enquiry to this https address (Zapier, Make, a Google Sheets script or your own server), signed with <code>X-Toolkit-Signature</code>.</p>
        <div className="row">
          <input className="input" style={{ flex: 1 }} placeholder="https://example.com/hooks/enquiries" value={url} onChange={e => setUrl(e.target.value)} />
          <button className="btn btn-ghost btn-sm" disabled={busy === 'hook'}>Save</button>
          {info.webhook.url && <button type="button" className="btn btn-ghost btn-sm" onClick={testHook} disabled={busy === 'test'}>Send a test</button>}
        </div>
        {secret && <div className="note" style={{ wordBreak: 'break-all' }}><b>Signing secret, shown once:</b> <code>{secret}</code></div>}
        {test && <div className={test.ok ? 'note' : 'error'}>{test.ok ? `Delivered (HTTP ${test.status}).` : `Not delivered: ${test.error || `HTTP ${test.status}`}.`}</div>}
        {info.webhook.url && <p className="dim" style={{ fontSize: 13, marginTop: 10 }}>Delivered {info.webhook.delivered}, failed {info.webhook.failed}{info.webhook.lastAt ? `. Last: ${info.webhook.lastStatus ? `HTTP ${info.webhook.lastStatus}` : info.webhook.lastError} at ${new Date(info.webhook.lastAt).toLocaleString()}` : ''}.</p>}
        <details style={{ marginTop: 10 }}><summary className="dim" style={{ fontSize: 13, cursor: 'pointer' }}>How to check the signature</summary>
          <pre className="code">{`// Node.js
const sig = 'sha256=' + crypto.createHmac('sha256', SECRET)
  .update(req.headers['x-toolkit-timestamp'] + '.' + rawBody).digest('hex');
if (sig !== req.headers['x-toolkit-signature']) return res.status(401).end();`}</pre></details>
      </form>
      <Connectors websiteId={websiteId} />
    </div>
  );
}
