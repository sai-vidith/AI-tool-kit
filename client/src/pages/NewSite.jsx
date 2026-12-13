import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, auth } from '../api';

const INDUSTRIES = ['Bakery', 'Restaurant', 'Cafe', 'Grocery', 'Healthcare', 'Pharmacy', 'Fitness', 'Wellness', 'Beauty', 'Tailoring', 'Fashion Retail',
  'Hardware Retail', 'Education', 'Childcare', 'Electronics Repair', 'Automotive', 'Interior Design', 'Photography', 'Printing', 'Travel', 'Logistics', 'Laundry', 'Other'];
const TONES = ['Friendly', 'Professional', 'Warm and local', 'Premium', 'Playful'];

const EXAMPLE = {
  name: 'Sweet Crumbs Bakery', industry: 'Bakery',
  description: 'Home bakery in Hyderabad selling custom birthday cakes, cupcakes and cookie boxes, with same-day delivery.',
  targetAudience: 'Families and office teams in Hyderabad', keyServices: 'Custom cakes, Cupcakes, Cookie boxes, Bulk orders',
  location: 'Gachibowli, Hyderabad', tone: 'Warm and local'
};

async function uploadPhoto(file, category) {
  const fd = new FormData();
  fd.append('image', file);
  fd.append('category', category);
  const res = await fetch('/api/images/website-upload', { method: 'POST', headers: { Authorization: `Bearer ${auth.token}` }, body: fd });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'Photo upload failed');
}

export default function NewSite() {
  const nav = useNavigate();
  const [f, setF] = useState({ name: '', industry: 'Bakery', description: '', targetAudience: '', keyServices: '', location: '', tone: 'Friendly' });
  const [photos, setPhotos] = useState({ hero: null, about: null });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const set = k => e => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError('');
    try {
      for (const [category, file] of Object.entries(photos)) {
        if (file) { setBusy(`Uploading your ${category} photo…`); await uploadPhoto(file, category); }
      }
      setBusy('Starting the agents…');
      const keyServices = f.keyServices.split(',').map(s => s.trim()).filter(Boolean);
      const description = f.location ? `${f.description} Located in ${f.location}.` : f.description;
      const businessContext = { name: f.name, industry: f.industry, description, targetAudience: f.targetAudience, keyServices, tone: f.tone };
      const data = await api('/api/agents/website-generator/generate', {
        method: 'POST',
        body: { prompt: `Website for ${f.name}: ${description}`, businessContext }
      });
      nav(`/app/sites/${data.websiteId}`, { state: { name: f.name } });
    } catch (err) {
      setError(err.message); setBusy('');
    }
  }

  return (
    <>
      <div className="page-head">
        <div><h1>New website</h1><p>Tell the agents about your business. The more specific, the better the site.</p></div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setF(EXAMPLE)}>Fill an example</button>
      </div>
      <form className="card" onSubmit={submit} style={{ maxWidth: 860 }}>
        <div className="form-grid">
          <div className="field"><label htmlFor="n">Business name</label>
            <input id="n" className="input" value={f.name} onChange={set('name')} required placeholder="Sweet Crumbs Bakery" /></div>
          <div className="field"><label htmlFor="i">Industry</label>
            <select id="i" className="select" value={f.industry} onChange={set('industry')}>{INDUSTRIES.map(x => <option key={x}>{x}</option>)}</select></div>
          <div className="field span-2"><label htmlFor="d">What do you do?</label>
            <textarea id="d" className="textarea" value={f.description} onChange={set('description')} required minLength={20}
              placeholder="What you sell, what makes you different, delivery or opening hours…" /></div>
          <div className="field"><label htmlFor="a">Who are your customers?</label>
            <input id="a" className="input" value={f.targetAudience} onChange={set('targetAudience')} placeholder="Families and office teams" /></div>
          <div className="field"><label htmlFor="l">Location</label>
            <input id="l" className="input" value={f.location} onChange={set('location')} placeholder="Gachibowli, Hyderabad" /></div>
          <div className="field"><label htmlFor="s">Main services or products</label>
            <input id="s" className="input" value={f.keyServices} onChange={set('keyServices')} required placeholder="Custom cakes, Cupcakes, Bulk orders" />
            <span className="hint">Separate with commas.</span></div>
          <div className="field"><label htmlFor="t">Tone</label>
            <select id="t" className="select" value={f.tone} onChange={set('tone')}>{TONES.map(x => <option key={x}>{x}</option>)}</select></div>
          <div className="field"><label htmlFor="ph">Your main photo (optional)</label>
            <input id="ph" type="file" accept="image/jpeg,image/png,image/webp" className="input" style={{ paddingTop: 10 }}
              onChange={e => setPhotos({ ...photos, hero: e.target.files[0] || null })} />
            <span className="hint">Shop front or best product. Used as the banner.</span></div>
          <div className="field"><label htmlFor="pa">About photo (optional)</label>
            <input id="pa" type="file" accept="image/jpeg,image/png,image/webp" className="input" style={{ paddingTop: 10 }}
              onChange={e => setPhotos({ ...photos, about: e.target.files[0] || null })} />
            <span className="hint">You, your team or your workspace.</span></div>
        </div>
        <div className="note">Without your own photos, the image agent picks stock photos for your industry.</div>
        {error && <div className="error">{error}</div>}
        <div className="row" style={{ marginTop: 22 }}>
          <button className="btn btn-grad" disabled={!!busy}>{busy || 'Build my website'}</button>
          <span className="dim" style={{ fontSize: 14 }}>Takes about a minute on the free AI tier.</span>
        </div>
      </form>
    </>
  );
}
