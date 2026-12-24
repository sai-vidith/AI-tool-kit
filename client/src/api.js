// Thin fetch wrapper: adds the JWT, parses JSON, turns API errors into readable messages.
const TOKEN_KEY = 'aitk_token';

export const auth = {
  get token() { return localStorage.getItem(TOKEN_KEY); },
  set(token) { localStorage.setItem(TOKEN_KEY, token); },
  clear() { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem('aitk_user'); },
  get user() { try { return JSON.parse(localStorage.getItem('aitk_user')); } catch { return null; } },
  setUser(u) { localStorage.setItem('aitk_user', JSON.stringify(u)); }
};

// Language for content the server translates (journey steps): 'en' | 'hi' | 'te'
export const lang = {
  get: () => localStorage.getItem('aitk_lang') || 'en',
  set: l => localStorage.setItem('aitk_lang', l)
};

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth.token) headers.Authorization = `Bearer ${auth.token}`;
  const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { message: text }; }
  if (res.status === 401) { auth.clear(); }
  if (!res.ok) {
    const detail = data?.errors?.map(e => e.msg || e.message).filter(Boolean).join(', ');
    throw new Error(detail || data?.message || `Request failed (${res.status})`);
  }
  return data;
}

export const STAGES = [
  { key: 'website-generation', module: 'website', agent: 'Website agent', short: 'Website', desc: 'Writes the copy and builds the HTML, CSS and JS' },
  { key: 'image-generation', module: 'images', agent: 'Image agent', short: 'Images', desc: 'Picks images: your uploads, then stock or AI' },
  { key: 'marketing-optimization', module: 'marketing', agent: 'Marketing agent', short: 'Marketing', desc: 'Audience, channels, content ideas, weekly plan' },
  { key: 'analytics-setup', module: 'audit', agent: 'Analytics agent', short: 'Analytics', desc: 'Audits SEO, accessibility and best practices' }
];

// Builds a standalone document for previewing a generated site in an iframe.
export function siteDocument(content) {
  if (!content?.html) return '';
  const css = content.css ? `<style>${content.css}</style>` : '';
  return content.html
    .replace('<link rel="stylesheet" href="styles.css">', css)
    .replace('<script src="script.js"></script>', '');
}

// Downloads a file from an authenticated endpoint (the pitch deck, the plan)
export async function download(path, fallbackName) {
  const res = await fetch(path, { headers: auth.token ? { Authorization: `Bearer ${auth.token}` } : {} });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
