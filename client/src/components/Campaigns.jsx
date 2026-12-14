import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { FORMATS, THEMES, renderPoster, downloadCanvas } from '../posters';
import { CheckIcon } from './Icons';

const TYPES = Object.entries(THEMES).map(([k, v]) => [k, v.label]);
const slug = s => String(s || 'poster').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function Copyable({ label, text, extra }) {
  const [done, setDone] = useState(false);
  if (!text) return null;
  async function copy() {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* ignore */ }
  }
  return (
    <div className="copy-block">
      <div className="spread"><span className="copy-label">{label}</span>
        <span className="row" style={{ gap: 8 }}>{extra}<button className="link-btn" onClick={copy}>{done ? <><CheckIcon /> Copied</> : 'Copy'}</button></span>
      </div>
      <p>{text}</p>
    </div>
  );
}

function Poster({ fmt, data, name }) {
  const ref = useRef(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    setReady(false);
    renderPoster(ref.current, fmt, data).then(() => live && setReady(true)).catch(() => live && setReady(true));
    return () => { live = false; };
  }, [fmt, data]);
  return (
    <figure className={`poster poster-${fmt}`}>
      <canvas ref={ref} aria-label={`${FORMATS[fmt].label} preview`} />
      <figcaption className="spread">
        <span>{FORMATS[fmt].label}</span>
        <button className="link-btn" disabled={!ready} onClick={() => downloadCanvas(ref.current, `${slug(name)}-${FORMATS[fmt].file}`)}>Download PNG</button>
      </figcaption>
    </figure>
  );
}

function CampaignCard({ c, websiteId, business, photos, publicUrl, published, onChange, onDelete }) {
  const link = `${publicUrl}?c=${c._id}`;
  const [photo, setPhoto] = useState(photos[0] || '');
  const data = useMemo(() => ({
    type: c.type, occasion: c.occasion, offer: c.offer, validTill: c.validTill, copy: c.copy,
    business, photo, qrLink: link, siteLabel: publicUrl.replace(/^https?:\/\//, '')
  }), [c, business, photo, link, publicUrl]);
  const [busy, setBusy] = useState(false);
  const caption = [c.copy?.caption, (c.copy?.hashtags || []).join(' ')].filter(Boolean).join('\n\n');
  const wa = `https://wa.me/?text=${encodeURIComponent(`${c.copy?.whatsappMessage || c.offer}\n${link}`)}`;
  async function toggleBanner() {
    setBusy(true);
    try { const r = await api(`/api/promotions/${websiteId}/${c._id}/banner`, { method: 'POST', body: { on: !c.bannerOn } }); onChange(r.campaign); }
    finally { setBusy(false); }
  }
  return (
    <div className="card campaign">
      <div className="spread" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div>
          <div className="row" style={{ gap: 8, marginBottom: 6 }}>
            <span className="badge">{THEMES[c.type]?.label}{c.occasion ? ` · ${c.occasion}` : ''}</span>
            {c.source === 'llm' ? <span className="badge ok">AI-written</span> : <span className="badge warn">Template copy</span>}
            {c.bannerOn && <span className="badge run">Banner live on website</span>}
          </div>
          <h3 style={{ margin: '4px 0' }}>{c.copy?.headline}</h3>
          <p className="dim" style={{ margin: 0 }}>Your offer: {c.offer}{c.validTill ? ` · till ${new Date(c.validTill).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''}</p>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <span className="visits" title="Visits through this campaign's QR code and share links">{c.visits || 0} visits</span>
          <button className="btn btn-ghost btn-sm" disabled={busy || !published} title={published ? '' : 'Publish the website first'} onClick={toggleBanner}>
            {c.bannerOn ? 'Hide website banner' : 'Show on website'}
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => onDelete(c._id)}>Delete</button>
        </div>
      </div>

      {photos.length > 1 && (
        <div className="photo-pick" role="radiogroup" aria-label="Poster photo">
          <span className="copy-label">Poster photo</span>
          {photos.map((u, i) => (
            <button key={u} role="radio" aria-checked={u === photo} aria-label={`Photo ${i + 1}`} className={u === photo ? 'on' : ''} onClick={() => setPhoto(u)}>
              <img src={u} alt="" />
            </button>
          ))}
        </div>
      )}

      <div className="poster-grid">
        {['post', 'story', 'a4', 'banner'].map(f => <Poster key={f} fmt={f} data={data} name={business} />)}
      </div>

      <div className="copy-grid">
        <Copyable label="Instagram caption" text={caption} />
        <Copyable label="WhatsApp broadcast" text={c.copy?.whatsappMessage} extra={<a className="link-btn" href={wa} target="_blank" rel="noreferrer">Share on WhatsApp</a>} />
        <Copyable label="Google Business Profile post" text={c.copy?.gbpPost} />
        <Copyable label="SMS" text={c.copy?.smsText} />
        <Copyable label="Best time to post" text={c.copy?.postDay} />
        <Copyable label="Campaign link (tracked)" text={link} />
      </div>
    </div>
  );
}

export default function Campaigns({ websiteId, details, site, publicUrl }) {
  const [list, setList] = useState(null);
  const [f, setF] = useState({ type: 'festival', occasion: 'Sankranti', offer: '', validTill: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const business = details?.businessContext?.name || site?.businessInfo?.name || '';
  const imgs = details?.images || [];
  // Hero first, then the others; the owner can switch per campaign
  const photos = [...imgs].sort((a, b) => (b.type === 'hero') - (a.type === 'hero')).map(i => i.url).filter(Boolean);
  const published = site?.status === 'published';

  useEffect(() => {
    api(`/api/promotions/${websiteId}`).then(r => setList(r.campaigns)).catch(e => setErr(e.message));
  }, [websiteId]);

  async function create(e) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const body = { ...f, occasion: f.type === 'festival' ? f.occasion : undefined };
      const r = await api(`/api/promotions/${websiteId}`, { method: 'POST', body });
      setList(l => [r.campaign, ...(l || [])]);
      setF(x => ({ ...x, offer: '', note: '' }));
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  }
  async function remove(id) {
    await api(`/api/promotions/${websiteId}/${id}`, { method: 'DELETE' });
    setList(l => l.filter(c => c._id !== id));
  }
  const replace = c => setList(l => l.map(x => (x._id === c._id ? c : { ...x, bannerOn: c.bannerOn ? false : x.bannerOn })));
  const set = k => e => setF({ ...f, [k]: e.target.value });

  return (
    <div className="stack-lg">
      <form className="card" onSubmit={create}>
        <div className="h-sm">New campaign</div>
        <p className="dim" style={{ fontSize: 14, margin: '6px 0 4px' }}>
          Tell the marketing agent your real offer. It writes the copy for every channel and designs the posters. It never adds discounts or prices you did not give.
        </p>
        <div className="form-grid">
          <div className="field"><label htmlFor="ct">Campaign type</label>
            <select id="ct" className="input select" value={f.type} onChange={set('type')}>
              {TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select></div>
          {f.type === 'festival'
            ? <div className="field"><label htmlFor="co">Festival</label>
                <input id="co" className="input" value={f.occasion} onChange={set('occasion')} placeholder="Diwali, Sankranti, Eid, Christmas" /></div>
            : <div className="field"><label htmlFor="cv">Valid till (optional)</label>
                <input id="cv" type="date" className="input" value={f.validTill} onChange={set('validTill')} /></div>}
          <div className="field span-2"><label htmlFor="cf">Your offer</label>
            <input id="cf" className="input" required value={f.offer} onChange={set('offer')} placeholder="20% off party orders above 50 guests" /></div>
          {f.type === 'festival' && <div className="field"><label htmlFor="cv2">Valid till (optional)</label>
            <input id="cv2" type="date" className="input" value={f.validTill} onChange={set('validTill')} /></div>}
          <div className={`field ${f.type === 'festival' ? '' : 'span-2'}`}><label htmlFor="cn">Anything else? (optional)</label>
            <input id="cn" className="input" value={f.note} onChange={set('note')} placeholder="Free home delivery within 5 km" /></div>
        </div>
        {err && <div className="error" style={{ marginTop: 12 }}>{err}</div>}
        <button className="btn btn-grad btn-sm" style={{ marginTop: 16 }} disabled={busy}>
          {busy ? <><i className="spinner" /> Writing copy and posters</> : 'Create campaign'}
        </button>
      </form>

      {list === null && <p className="dim">Loading campaigns</p>}
      {list?.length === 0 && <div className="card empty"><h3>No campaigns yet</h3><p>Create one above: festival offer, discount, new launch, weekend special or grand opening.</p></div>}
      {list?.map(c => (
        <CampaignCard key={c._id} c={c} websiteId={websiteId} business={business} photos={photos}
          publicUrl={publicUrl} published={published} onChange={replace} onDelete={remove} />
      ))}
    </div>
  );
}
