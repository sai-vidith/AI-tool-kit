import { useEffect, useState } from 'react';
import { api } from '../api';

// Link Telegram or WhatsApp to the account, so the workspace goes everywhere:
// ask for the next step, log what you learned, get the pitch deck as a file.
const EXAMPLES = [
  ['next', 'Your next step, with the official links'],
  ['done', 'Mark it done and get the one after'],
  ['log yes: 7 of 10 offices said they would pay ₹150', 'Add to the evidence log'],
  ['deck', 'The pitch deck arrives as a PowerPoint file'],
  ['plan', 'Your one-page plan as a PDF'],
  ['How do I file a provisional patent?', 'Any question, answered from your idea']
];

export default function ChatSettings() {
  const [info, setInfo] = useState(null);
  const [code, setCode] = useState(null);
  const [error, setError] = useState('');
  const load = () => api('/api/chat-links').then(setInfo).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);
  useEffect(() => { if (!code) return; const t = setInterval(load, 4000); return () => clearInterval(t); }, [code]);

  async function makeCode() { try { setCode(await api('/api/chat-links/code', { method: 'POST' })); } catch (e) { setError(e.message); } }
  async function unlink(id) { await api(`/api/chat-links/${id}`, { method: 'DELETE' }); load(); }

  const none = info && !info.telegram.enabled && !info.whatsapp.enabled;
  return (
    <>
      <div className="page-head"><div><h1>Chat</h1><p>Work on your ideas from Telegram or WhatsApp. No laptop or files to carry: ask, and the deck or plan comes to you.</p></div></div>
      {error && <div className="error">{error}</div>}
      <div className="grid-2">
        <div className="card">
          <h3>Link a chat</h3>
          {none && <p>No chat bot is set up on this server yet. The owner adds TELEGRAM_BOT_TOKEN (free, from @BotFather) or the WhatsApp Cloud API keys. See docs/CHAT-BOT.md.</p>}
          {info && !none && (
            <>
              <p>Get a one-time code, then send it to the bot. The code works for 10 minutes.</p>
              {!code
                ? <button className="btn btn-grad" style={{ marginTop: 12 }} onClick={makeCode}>Get a code</button>
                : <>
                    <div className="link-code" aria-label="Link code">{code.code}</div>
                    <div className="row">
                      {info.telegram.enabled && code.telegramUrl && <a className="btn btn-grad btn-sm" href={code.telegramUrl} target="_blank" rel="noreferrer">Open Telegram</a>}
                      {info.whatsapp.enabled && code.whatsappUrl && <a className="btn btn-ghost btn-sm" href={code.whatsappUrl} target="_blank" rel="noreferrer">Open WhatsApp</a>}
                    </div>
                    <p className="dim" style={{ fontSize: 13 }}>Or send <b>link {code.code}</b> to {[info.telegram.enabled && (info.telegram.username ? `@${info.telegram.username}` : 'the Telegram bot'), info.whatsapp.enabled && (info.whatsapp.number || 'the WhatsApp number')].filter(Boolean).join(' or ')}.</p>
                  </>}
            </>
          )}
          {info?.chats?.length > 0 && (
            <>
              <h4 style={{ marginTop: 20 }}>Linked chats</h4>
              <ul className="evidence">
                {info.chats.map(c => (
                  <li key={c._id} className="row" style={{ justifyContent: 'space-between' }}>
                    <span><span className="badge ok">{c.channel === 'telegram' ? 'Telegram' : 'WhatsApp'}</span> {c.displayName || 'Chat'} · {c.messages} messages</span>
                    <button className="btn btn-ghost btn-sm" onClick={() => unlink(c._id)}>Unlink</button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="card">
          <h3>What you can send</h3>
          <ul className="evidence">
            {EXAMPLES.map(([m, d]) => <li key={m}><code>{m}</code><br /><span className="dim">{d}</span></li>)}
          </ul>
        </div>
      </div>
    </>
  );
}
