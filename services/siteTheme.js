// Visual themes for generated websites, picked from the business's industry.
// The HTML structure stays the same (so the image agent, the audit and the site kit keep working);
// the theme decides fonts, colours, shapes and layout. The CSS is built when the page is served,
// so every site, old or new, gets the current design without rewriting stored content.

const THEMES = {
  food: {
    label: 'Spice', match: /restaurant|food|biryani|kitchen|cafe|café|dhaba|tiffin|catering|meal|bowl|thali|mess\b|juice|tea|chai|sweet shop/i,
    primary: '#b23a1e', accent: '#f2b134', ink: '#2a1610', bg: '#fbf6ef', surface: '#ffffff', text: '#2a1d17', muted: '#6e5a50',
    head: 'Fraunces', headW: '600;700', body: 'DM Sans', radius: '16px', headCase: 'none'
  },
  bakery: {
    label: 'Patisserie', match: /bake|bakery|cake|cupcake|cookie|dessert|pastry|chocolat|ice cream/i,
    primary: '#9a3b5a', accent: '#f4c38a', ink: '#2b1a1f', bg: '#fff7f2', surface: '#ffffff', text: '#2e1f24', muted: '#76606a',
    head: 'Playfair Display', headW: '600;700', body: 'DM Sans', radius: '20px', headCase: 'none'
  },
  health: {
    label: 'Clinic', match: /health|clinic|doctor|dental|dentist|physio|therapy|hospital|pharma|medic|diagnost|nutrition|ayurved/i,
    primary: '#0f766e', accent: '#99f6e4', ink: '#0b2a2c', bg: '#f3f9f8', surface: '#ffffff', text: '#12302f', muted: '#52706e',
    head: 'Manrope', headW: '700;800', body: 'Manrope', radius: '14px', headCase: 'none'
  },
  fitness: {
    label: 'Energy', match: /fitness|gym|yoga|crossfit|sport|martial|dance|zumba|pilates|trainer/i,
    primary: '#e4572e', accent: '#c6f432', ink: '#111315', bg: '#f5f5f3', surface: '#ffffff', text: '#16181b', muted: '#5e6168',
    head: 'Archivo', headW: '800;900', body: 'Archivo', radius: '6px', headCase: 'uppercase'
  },
  education: {
    label: 'Campus', match: /educat|tuition|coaching|school|academy|tutor|class(es)?\b|course|training institute|learning/i,
    primary: '#2f3e9e', accent: '#ffc857', ink: '#151a3b', bg: '#f6f7fd', surface: '#ffffff', text: '#1a1f3d', muted: '#5a6085',
    head: 'Lexend', headW: '600;700', body: 'Lexend', radius: '14px', headCase: 'none'
  },
  photo: {
    label: 'Editorial', match: /photo|wedding|portfolio|studio|film|video|art\b|artist|design studio|interior/i,
    primary: '#1c1c1c', accent: '#c9a45c', ink: '#0e0e0e', bg: '#faf8f4', surface: '#ffffff', text: '#1c1c1c', muted: '#6b665d',
    head: 'Cormorant Garamond', headW: '600;700', body: 'Jost', radius: '2px', headCase: 'none'
  },
  beauty: {
    label: 'Blush', match: /beauty|salon|spa|makeup|bridal|nail|skin|hair|parlou?r|mehendi/i,
    primary: '#8e3b76', accent: '#f6c1d0', ink: '#2a1426', bg: '#fcf6f8', surface: '#ffffff', text: '#2d1a29', muted: '#7a6075',
    head: 'DM Serif Display', headW: '400', body: 'DM Sans', radius: '24px', headCase: 'none'
  },
  trades: {
    label: 'Workshop', match: /auto|bike|car\b|repair|mechanic|garage|plumb|electric|carpent|clean|pest|laundry|courier|logistic|construction/i,
    primary: '#c2410c', accent: '#facc15', ink: '#18202a', bg: '#f4f5f7', surface: '#ffffff', text: '#18202a', muted: '#596372',
    head: 'Space Grotesk', headW: '600;700', body: 'Inter', radius: '10px', headCase: 'none'
  },
  retail: {
    label: 'Market', match: /retail|shop|store|boutique|fashion|cloth|jewel|grocery|organic|handloom|craft|gift|furniture/i,
    primary: '#14532d', accent: '#fbbf24', ink: '#0f1f17', bg: '#f6f7f2', surface: '#ffffff', text: '#14231b', muted: '#56665c',
    head: 'Outfit', headW: '600;700', body: 'Outfit', radius: '16px', headCase: 'none'
  },
  pro: {
    label: 'Professional', match: /consult|law|legal|account|tax|finance|insur|real estate|propert|tech|software|agency|marketing|it services|startup/i,
    primary: '#1e40af', accent: '#f4b740', ink: '#0f172a', bg: '#f5f7fb', surface: '#ffffff', text: '#111827', muted: '#556074',
    head: 'Space Grotesk', headW: '600;700', body: 'Inter', radius: '12px', headCase: 'none'
  }
};
const DEFAULT = {
  label: 'Classic', primary: '#d0461d', accent: '#ffb547', ink: '#131c33', bg: '#f5f6fa', surface: '#ffffff', text: '#141a2b', muted: '#5a6175',
  head: 'Bricolage Grotesque', headW: '600;700', body: 'Inter', radius: '14px', headCase: 'none'
};

function pickTheme(info = {}) {
  const text = [info.industry, info.name, info.description].filter(Boolean).join(' ');
  // Industry decides first; the name/description only when the industry is unknown
  for (const [key, t] of Object.entries(THEMES)) if (t.match.test(info.industry || '')) return { key, ...t };
  for (const [key, t] of Object.entries(THEMES)) if (t.match.test(text)) return { key, ...t };
  return { key: 'classic', ...DEFAULT };
}

const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

function fontLink(t) {
  const fam = f => `family=${f.replace(/ /g, '+')}:wght@`;
  const fams = t.head === t.body ? [`${fam(t.head)}400;500;${t.headW}`] : [`${fam(t.head)}${t.headW}`, `${fam(t.body)}400;500;600`];
  return `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>` +
    `<link href="https://fonts.googleapis.com/css2?${fams.join('&')}&display=swap" rel="stylesheet">`;
}

function buildCSS(t) {
  const r = t.radius;
  return `/* theme:${t.key} */
:root{--p:${t.primary};--a:${t.accent};--ink:${t.ink};--bg:${t.bg};--s:${t.surface};--t:${t.text};--m:${t.muted};--r:${r};--aitk-c:${t.primary}}
*{margin:0;padding:0;box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:80px}
body{font-family:'${t.body}',system-ui,-apple-system,'Segoe UI',sans-serif;background:var(--bg);color:var(--t);line-height:1.65;font-size:17px;-webkit-font-smoothing:antialiased}
h1,h2,h3,.nav-brand{font-family:'${t.head}',Georgia,serif;letter-spacing:-.01em;line-height:1.1;text-transform:${t.headCase}}
img{max-width:100%;display:block}
.container{max-width:1180px;margin:0 auto;padding:0 28px}

.header{position:sticky;top:0;z-index:1000;background:${rgba(t.surface, .92)};backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border-bottom:1px solid ${rgba(t.text, .08)}}
.navbar{max-width:1180px;margin:0 auto;display:flex;justify-content:space-between;align-items:center;padding:14px 28px;gap:20px}
.nav-brand{font-size:1.45rem;font-weight:700;color:var(--p)}
.nav-menu{display:flex;list-style:none;gap:28px;align-items:center}
.nav-menu a{text-decoration:none;color:var(--m);font-weight:500;font-size:.95rem;transition:color .2s}
.nav-menu a:hover{color:var(--p)}
.nav-menu li:last-child a{background:var(--p);color:#fff;padding:9px 18px;border-radius:999px}
.nav-menu li:last-child a:hover{background:var(--ink);color:#fff}

.hero{position:relative;min-height:min(82vh,760px);display:flex;align-items:center;color:#fff;overflow:hidden;isolation:isolate}
.hero-background{position:absolute;inset:0;z-index:-1}
.hero-image{width:100%;height:100%;object-fit:cover}
.hero-background::after{content:'';position:absolute;inset:0;background:linear-gradient(100deg,${rgba(t.ink, .92)} 0%,${rgba(t.ink, .72)} 45%,${rgba(t.ink, .25)} 100%)}
.hero-content{width:100%;max-width:1180px;margin:0 auto;padding:110px 28px}
.hero-content h1{font-size:clamp(2.5rem,5.6vw,4.6rem);font-weight:700;max-width:15ch;margin-bottom:22px}
.hero-content p{font-size:clamp(1.05rem,1.6vw,1.25rem);max-width:560px;margin-bottom:34px;color:${rgba('#ffffff', .86)}}
.cta-button{display:inline-flex;align-items:center;gap:10px;background:var(--a);color:var(--ink);padding:15px 30px;border:0;border-radius:${r === '2px' ? '2px' : '999px'};font:700 1.02rem/1 '${t.body}',sans-serif;cursor:pointer;box-shadow:0 12px 30px -10px ${rgba(t.accent, .7)};transition:transform .2s,box-shadow .2s}
.cta-button::after{content:'→';font-size:1.1em}
.cta-button:hover{transform:translateY(-2px);box-shadow:0 18px 36px -12px ${rgba(t.accent, .8)}}

section{padding:104px 0}
.about h2,.services h2,.contact h2{font-size:clamp(2rem,3.6vw,3rem);font-weight:700;margin-bottom:22px;color:var(--t)}
.about h2::before,.services h2::before,.contact h2::before{display:block;font:700 .78rem/1 '${t.body}',sans-serif;letter-spacing:.16em;text-transform:uppercase;color:var(--p);margin-bottom:16px}
.about h2::before{content:'About us'}
.services h2::before{content:'What we offer'}
.contact h2::before{content:'Get in touch';color:var(--a)}

.about{background:var(--s)}
.about-content{display:grid;grid-template-columns:1.05fr .95fr;gap:64px;align-items:center}
.about-text p{font-size:1.1rem;line-height:1.85;color:var(--m)}
.about-image{position:relative}
.about-image::before{content:'';position:absolute;inset:22px -22px -22px 22px;border-radius:var(--r);background:var(--a);opacity:.35;z-index:0}
.about-image img{position:relative;width:100%;height:460px;object-fit:cover;border-radius:var(--r);box-shadow:0 30px 60px -30px ${rgba(t.ink, .5)}}

.services{background:var(--bg)}
.services .container>h2{max-width:640px}
.services-grid{display:flex;flex-wrap:wrap;justify-content:center;gap:24px;margin-top:44px}
.service-card{flex:1 1 300px;max-width:372px;background:var(--s);border-radius:var(--r);overflow:hidden;border:1px solid ${rgba(t.text, .07)};box-shadow:0 1px 2px ${rgba(t.ink, .05)};transition:transform .25s,box-shadow .25s;display:flex;flex-direction:column;padding-bottom:26px}
.service-card:hover{transform:translateY(-6px);box-shadow:0 26px 50px -24px ${rgba(t.ink, .35)}}
.service-icon{margin-bottom:22px;overflow:hidden}
.service-icon img{width:100%;height:210px;object-fit:cover;transition:transform .5s}
.service-card:hover .service-icon img{transform:scale(1.05)}
.service-card h3{font-size:1.3rem;margin:0 26px 10px;color:var(--t)}
.service-card p{margin:0 26px;color:var(--m);font-size:.98rem}

.contact{background:var(--ink);color:#fff;text-align:center}
.contact h2{color:#fff}
.contact .container>p{color:${rgba('#ffffff', .75)};max-width:560px;margin:0 auto;font-size:1.1rem}
.contact-form{max-width:620px;margin:40px auto 0;background:var(--s);color:var(--t);padding:32px;border-radius:var(--r);display:grid;gap:14px;text-align:left;box-shadow:0 40px 80px -40px rgba(0,0,0,.6)}
.contact-form input,.contact-form textarea{width:100%;padding:14px 16px;border:1px solid ${rgba(t.text, .15)};border-radius:${r === '2px' ? '2px' : '10px'};font:inherit;font-size:1rem;background:var(--bg);color:var(--t);outline:none;transition:border-color .2s,box-shadow .2s}
.contact-form textarea{min-height:130px;resize:vertical}
.contact-form input:focus,.contact-form textarea:focus{border-color:var(--p);box-shadow:0 0 0 3px ${rgba(t.primary, .15)};background:#fff}
.contact-form button{background:var(--p);color:#fff;padding:15px 28px;border:0;border-radius:${r === '2px' ? '2px' : '10px'};font:700 1rem/1 '${t.body}',sans-serif;cursor:pointer;transition:background .2s}
.contact-form button:hover{background:var(--ink)}

.footer{background:${rgba(t.ink, 1)};border-top:1px solid rgba(255,255,255,.08);color:rgba(255,255,255,.6);text-align:center;padding:28px 0;font-size:.92rem}

@media (max-width:860px){
  .about-content{grid-template-columns:1fr;gap:40px}
  .about-image img{height:320px}
  .about-image::before{inset:14px -10px -14px 14px}
  section{padding:72px 0}
}
@media (max-width:640px){
  .nav-menu li:not(:last-child){display:none}
  .navbar{padding:12px 18px}
  .container,.hero-content{padding-left:18px;padding-right:18px}
  .hero-content{padding-top:80px;padding-bottom:80px}
  .contact-form{padding:22px}
}`;
}

// The stylesheet with its fonts imported, so it drops into any <style> tag
function themedCSS(info) {
  const t = pickTheme(info);
  const fam = x => x.replace(/ /g, '+');
  const q = t.head === t.body ? `family=${fam(t.head)}:wght@400;500;${t.headW}` : `family=${fam(t.head)}:wght@${t.headW}&family=${fam(t.body)}:wght@400;500;600`;
  return `@import url('https://fonts.googleapis.com/css2?${q}&display=swap');\n` + buildCSS(t);
}

// Everything the page needs for its look: font links + the theme stylesheet
function styleTags(info) {
  const t = pickTheme(info);
  return { theme: t, tags: `${fontLink(t)}<style>${buildCSS(t)}</style>` };
}

// Put the themed styles into a generated page (replaces the stylesheet link)
function applyTheme(html, info) {
  const { theme, tags } = styleTags(info);
  html = String(html || '');
  html = html.includes('<link rel="stylesheet" href="styles.css">')
    ? html.replace('<link rel="stylesheet" href="styles.css">', () => tags)
    : html.replace('</head>', () => `${tags}</head>`);
  return { html, theme };
}

module.exports = { themedCSS, pickTheme, buildCSS, fontLink, styleTags, applyTheme, THEMES };
