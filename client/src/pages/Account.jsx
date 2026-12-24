import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, auth, download } from '../api';

// Your data: download everything we hold about you, or erase it (DPDP Act, 2023).
export default function Account() {
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function erase() {
    setBusy(true); setError('');
    try { await api('/api/account', { method: 'DELETE', body: { password: pw, confirm } }); auth.clear(); nav('/'); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return (
    <>
      <div className="page-head"><div><h1>Account</h1><p>Your data is yours: download it or erase it at any time.</p></div></div>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>What we keep</h3>
        <p>Your ideas, journeys, websites, enquiries from your site visitors, linked chats and files you made. We use them only to run your workspace. Ideas you write are sent to the AI model to draft answers; we don't sell or share your data.</p>
        <button className="btn btn-ghost btn-sm" onClick={() => download('/api/account/export', 'my-data.json')}>Download all my data</button>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Delete my account</h3>
        <p>This erases your account and everything above, and unlinks your chats. It can't be undone.</p>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <input className="input" style={{ width: 200 }} type="password" placeholder="Your password" aria-label="Password" value={pw} onChange={e => setPw(e.target.value)} />
          <input className="input" style={{ width: 200 }} placeholder="Type DELETE" aria-label="Type DELETE to confirm" value={confirm} onChange={e => setConfirm(e.target.value)} />
          <button className="btn btn-sm" style={{ background: 'var(--red)' }} disabled={busy || confirm !== 'DELETE' || !pw} onClick={erase}>{busy ? 'Deleting…' : 'Delete everything'}</button>
        </div>
        {error && <div className="error">{error}</div>}
      </div>
    </>
  );
}
