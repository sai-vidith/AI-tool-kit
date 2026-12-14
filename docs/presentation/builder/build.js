// Builds the AI Business Toolkit deck from one slide spec, plus an HTML preview of the same
// spec for visual QA (no LibreOffice/PowerPoint on this machine).
// usage: node build.js <out.pptx> <shotsDir> <previewDir>
const fs = require('fs');
const path = require('path');
const pptxgen = require('pptxgenjs');
const { applyTheme } = require(process.env.SKILL_DIR + '/scripts/apply_theme.js');

const [OUT, SH, PREV] = process.argv.slice(2);
const W = 13.333, H = 7.5;
const HEX = {
  bg: '131C33', surface: '1F2B4A', line: '34426A', text: 'F4F6FB', muted: 'A9B3CE',
  indigo: 'E8633A', violet: '1FA39A', green: '34C77B', amber: 'F5B53F', sky: '4FB3F6', rose: 'F25F7A'
};
const THEME = {
  name: 'AI Business Toolkit', headFontFace: 'Calibri', bodyFontFace: 'Calibri',
  colors: { dk1: HEX.bg, lt1: HEX.text, dk2: HEX.surface, lt2: HEX.muted, accent1: HEX.indigo, accent2: HEX.violet,
    accent3: HEX.green, accent4: HEX.amber, accent5: HEX.sky, accent6: HEX.rose, hlink: 'FFB08F', folHlink: 'F5B53F' }
};

const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE';
pres.theme = { headFontFace: 'Calibri', bodyFontFace: 'Calibri' };
pres.title = 'AI Business Toolkit';
const C = pres.SchemeColor;
const SC = { bg: C.text1, text: C.background1, surface: C.text2, muted: C.background2, indigo: C.accent1, violet: C.accent2, green: C.accent3, amber: C.accent4, sky: C.accent5, rose: C.accent6 };

pres.defineSlideMaster({
  title: 'Title', background: { color: HEX.bg },
  objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: 0.7, y: 2.1, w: 6.4, h: 1.5, fontSize: 48, bold: true, color: SC.text, valign: 'top', margin: 0 }, text: '' } },
    { placeholder: { options: { name: 'body', type: 'body', x: 0.7, y: 3.75, w: 6.0, h: 1.4, fontSize: 18, color: SC.muted, valign: 'top', margin: 0 }, text: '' } }
  ]
});
pres.defineSlideMaster({
  title: 'Content', background: { color: HEX.bg },
  objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: 0.6, y: 0.42, w: 12.1, h: 0.75, fontSize: 36, bold: true, color: SC.text, valign: 'top', margin: 0 }, text: '' } },
    { text: { text: 'AI Business Toolkit', options: { x: 0.6, y: 7.0, w: 4, h: 0.25, fontSize: 10, color: SC.muted, margin: 0 } } }
  ],
  slideNumber: { x: 12.33, y: 7.0, w: 0.4, h: 0.25, fontSize: 10, color: HEX.muted, align: 'right' }
});

// ---------- slide spec ----------
const img = f => path.join(SH, f);
function pngSize(f) { const b = fs.readFileSync(f); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; }
function fit(f, x, y, w, h, align = 'center') {
  const s = pngSize(f); const r = Math.min(w / s.w, h / s.h); const iw = s.w * r, ih = s.h * r;
  const ox = align === 'left' ? 0 : align === 'right' ? w - iw : (w - iw) / 2;
  return { x: x + ox, y: y + (h - ih) / 2, w: iw, h: ih };
}
const T = (x, y, w, h, text, o = {}) => ({ t: 'text', x, y, w, h, text, ...o });
const shotFrame = (file, x, y, w, h, align) => ({ t: 'img', file: img(file), ...fit(img(file), x, y, w, h, align), frame: true });
const bullets = (x, y, w, h, items, size = 16) => ({ t: 'bullets', x, y, w, h, items, size });
const card = (x, y, w, h, fill = 'surface') => ({ t: 'rect', x, y, w, h, fill, line: 'line', radius: 0.12 });
const icon = (name, x, y, s = 0.6, bg = 'indigo') => ({ t: 'icon', name, x, y, s, bg });

const ICONS = {
  website: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18M7 13h6M7 16h4"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-8 9"/>',
  marketing: '<path d="M4 10v4a1 1 0 0 0 1 1h2l6 4V5L7 9H5a1 1 0 0 0-1 1Z"/><path d="M17 9.5a3.5 3.5 0 0 1 0 5M19.5 7a7 7 0 0 1 0 10"/>',
  analytics: '<path d="M4 20V4M4 20h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8L3 12Z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
  server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
  shield: '<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  check: '<path d="m5 12 4.5 4.5L19 7"/>',
  idea: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3Z"/>',
  chat: '<path d="M4 5h16v11H9l-5 4V5Z"/><path d="M8 9h8M8 12h5"/>',
  brain: '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 3 3V4Z"/><path d="M15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-3 3V4Z"/><path d="M9 4h6M9 20h6"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v.01M17 21h4v-4M14 18v3"/>'
};

const slides = [];
const add = s => slides.push(s);

// 1. Title
add({ layout: 'Title', section: 'Introduction', title: 'AI Business Toolkit',
  body: 'Start with an idea. AI agents review it, then build only what it needs: a themed website with its own assistant, a marketing plan, promotions, and a deploy to your own server.',
  els: [
    { t: 'logo', x: 0.7, y: 1.2, s: 0.65 },
    T(0.7, 5.55, 6.2, 0.35, 'Live: ai-business-toolkit.onrender.com', { size: 16, color: 'indigo', bold: true }),
    T(0.7, 5.95, 6.2, 0.35, 'React · Node/Express · MongoDB · Groq LLM · Docker · MCP', { size: 14, color: 'muted' }),
    shotFrame('01-landing.png', 7.4, 1.0, 5.4, 5.5)
  ],
  notes: 'One line: an owner types an idea; the toolkit reviews it, and agents build the website, images, marketing plan and audit, only the parts the idea needs. Every site gets a small backend, and new sites go live on the owner\'s own Docker machine.' });

// 2. Problem
add({ section: 'Problem and solution', title: 'Small businesses need more than a website',
  els: [
    T(0.6, 1.3, 12, 0.5, 'A biryani house or a physio clinic needs all of this, and usually has no one to do it:', { size: 18, color: 'muted' }),
    ...[['website', 'A website that sells', 'Copy written for their customers, real photos, SEO, mobile layout, and someone answering questions.', 'indigo'],
      ['marketing', 'A plan for marketing', 'Who to reach, on which channels, what to post each week, and what to measure.', 'violet'],
      ['tag', 'Timely promotions', 'Festival offers, weekend specials, a new launch: posters, captions, WhatsApp messages.', 'amber']]
      .flatMap(([ic, h, b, col], i) => { const x = 0.6 + i * 4.1; return [card(x, 2.1, 3.8, 3.3), icon(ic, x + 0.35, 2.45, 0.65, col),
        T(x + 0.35, 3.3, 3.1, 0.45, h, { size: 20, bold: true }), T(x + 0.35, 3.8, 3.1, 1.4, b, { size: 15, color: 'muted' })]; }),
    T(0.6, 5.8, 12, 0.8, 'Agencies are slow and costly. Website builders give a template, but still leave the writing, the photos, the questions and the marketing to the owner.', { size: 16 })
  ],
  notes: 'Frame the user: an owner, not a developer. The gap is content, customer questions and marketing, not HTML.' });

// 3. Flow
const flow = [['idea', 'Idea review', 'Verdict, names, questions; decides what to build', 'amber'], ['website', 'Website agent', 'Writes copy, builds the themed page', 'indigo'],
  ['image', 'Image agent', 'Owner photos, Unsplash, Pexels, one per service', 'sky'], ['marketing', 'Marketing agent', 'Audience, channels, weekly plan', 'violet'],
  ['analytics', 'Audit agent', 'SEO and accessibility checks', 'green']];
add({ title: 'One idea in, a complete online presence out',
  els: [
    ...flow.flatMap(([ic, h, b, col], i) => { const x = 0.6 + i * 2.5; return [card(x, 1.55, 2.2, 2.5), icon(ic, x + 0.25, 1.8, 0.6, col),
      T(x + 0.25, 2.55, 1.8, 0.4, h, { size: 17, bold: true }), T(x + 0.25, 2.98, 1.8, 0.95, b, { size: 13, color: 'muted' }),
      ...(i < flow.length - 1 ? [{ t: 'arrow', x1: x + 2.22, y1: 2.8, x2: x + 2.48, y2: 2.8 }] : [])]; }),
    T(0.6, 4.4, 12, 0.4, 'Every site then has:', { size: 16, color: 'muted' }),
    ...[['chat', 'Its own backend', 'An assistant that knows the menu, prices and hours, plus a working enquiry form'], ['tag', 'Campaigns', 'AI copy for every channel, posters, QR codes, a website banner'],
      ['server', 'A home on your server', 'Deployed to the owner\'s Docker machine after every build']]
      .flatMap(([ic, h, b], i) => { const x = 0.6 + i * 4.1; return [icon(ic, x, 4.95, 0.5, 'indigo'), T(x + 0.7, 4.93, 3.2, 0.4, h, { size: 17, bold: true }), T(x + 0.7, 5.35, 3.2, 0.9, b, { size: 14, color: 'muted' })]; })
  ],
  notes: 'A portfolio idea skips the marketing agent; a harmful idea builds nothing. A coordinator runs the stages over one shared, versioned context document.' });

// 4. Architecture
const box = (x, y, w, h, title, sub, col = 'surface') => [card(x, y, w, h, col), T(x + 0.2, y + 0.15, w - 0.4, 0.35, title, { size: 15, bold: true }), T(x + 0.2, y + 0.52, w - 0.4, h - 0.6, sub, { size: 12, color: 'muted' })];
add({ title: 'Architecture',
  els: [
    ...box(0.6, 1.5, 2.6, 1.3, 'React app (Vite)', 'Ideas, sites, assistant, campaigns, deploy'),
    { t: 'arrow', x1: 3.25, y1: 2.15, x2: 3.85, y2: 2.15 },
    ...box(3.9, 1.5, 2.8, 1.3, 'Express API', 'JWT, rate limits, public /api/kit for sites'),
    { t: 'arrow', x1: 6.75, y1: 2.15, x2: 7.35, y2: 2.15 },
    ...box(7.4, 1.5, 5.3, 1.3, 'Idea worker + build coordinator', 'Idea queue with leases; 2 builds at once, rest queued; skips stages the idea doesn\'t need; resumes after a restart'),
    ...['Website', 'Image', 'Marketing', 'Audit'].flatMap((n, i) => [card(7.4 + i * 1.35, 3.1, 1.25, 0.6, 'surface'), T(7.4 + i * 1.35, 3.27, 1.25, 0.3, n, { size: 13, bold: true, align: 'center' })]),
    { t: 'arrow', x1: 10.05, y1: 3.75, x2: 10.05, y2: 4.25 },
    ...box(7.4, 4.3, 5.3, 1.25, 'Shared context (MongoDB)', 'One versioned document per site: business details, copy, images, plan, what to build'),
    ...box(3.9, 3.1, 2.8, 1.25, 'Groq LLM', 'JSON mode, schema check, retry, budgets, circuit breaker'),
    ...box(3.9, 4.6, 2.8, 1.2, 'Site kit', 'Assistant, menu and form inlined into every page'),
    { t: 'arrow', x1: 7.35, y1: 3.4, x2: 6.75, y2: 3.6 },
    ...box(0.6, 3.1, 2.6, 2.7, 'Hosting', 'Render (free) + MongoDB Atlas M0\nRunner: a Docker container on the spare PC\nMCP server for Claude'),
    T(0.6, 6.1, 12, 0.5, 'MongoDB is also the job queue for idea reviews and deploys: work is claimed atomically, so it survives restarts.', { size: 14, color: 'muted' })
  ],
  notes: 'Agents never call each other. They read and write one shared context, so any stage can be retried or skipped. The runner never sees the database password.' });

// 5. Ideas
add({ section: 'Product walkthrough', title: 'Ideas first: reviewed before anything is built',
  els: [shotFrame('v-idea.png', 0.6, 1.4, 7.6, 5.3, 'left'),
    bullets(8.7, 1.5, 4.0, 5.0, ['Reviewed in the background (a MongoDB queue); the owner can leave the page',
      'Verdict: business, website only, needs info or rejected; harmful ideas never reach the AI',
      'Name ideas, recommendations, risks, and questions whose answers re-run the review',
      'Builds only what the verdict needs: this portfolio skips the marketing plan'])],
  notes: 'The review is one LLM call with a small prompt: the idea, the owner\'s answers and the output shape. If the AI is down, a rules-only review is shown and labelled.' });

// 6. Pipeline
add({ title: 'Every agent works in the open',
  els: [shotFrame('04-site-pipeline.png', 0.6, 1.4, 7.6, 5.3, 'left'),
    bullets(8.7, 1.5, 4.0, 4.8, ['Live status per agent, with real timings',
      'Badges show whether copy is AI-written or a labelled template fallback',
      'Two builds run at once; the rest wait in a queue that shows their place',
      'An interrupted build resumes after a restart'])],
  notes: 'Honesty in the UI: when the free LLM tier rate-limits, we show "template" rather than pretending.' });

// 7. Themes
add({ title: 'Each industry gets its own look',
  els: [shotFrame('th-gym.png', 0.6, 1.45, 3.95, 2.6), shotFrame('th-bakery.png', 4.7, 1.45, 3.95, 2.6), shotFrame('th-clinic.png', 8.8, 1.45, 3.95, 2.6),
    T(0.6, 4.2, 3.95, 0.3, 'Gym: bold, orange and lime', { size: 13, color: 'muted' }),
    T(4.7, 4.2, 3.95, 0.3, 'Bakery: berry, serif headings', { size: 13, color: 'muted' }),
    T(8.8, 4.2, 3.95, 0.3, 'Clinic: calm teal', { size: 13, color: 'muted' }),
    bullets(0.6, 4.85, 12.1, 1.9, ['10 themes (food, bakery, health, fitness, education, photography, beauty, trades, retail, professional): fonts, colours, shapes and layout',
      'Built when the page is served, so sites made earlier get the new design too; the chat button and offer banner use the site\'s colour',
      'Each service card gets its own photo, searched by the service\'s name'], 15)],
  notes: 'Same HTML structure for every site, so the image agent, the audit and the site kit keep working; only the stylesheet changes.' });

// 8. Assistant (visitor)
add({ title: 'Each site has its own assistant',
  els: [shotFrame('v-chat.png', 0.6, 1.4, 7.6, 5.3, 'left'),
    ...[['check', 'Rules first', 'Hours, location, menu, prices, offers, FAQs: about 1 ms, no AI'],
      ['brain', 'Then memory', 'An AI answer asked twice is reused for free'],
      ['chat', 'Then the AI', 'Only with the site\'s facts (about 300 tokens); never invents prices'],
      ['shield', 'Then a safe fallback', 'Offers the call-back form; the enquiry reaches the owner']]
      .flatMap(([ic, h, b], i) => { const y = 1.5 + i * 1.25; return [icon(ic, 8.7, y, 0.5, i === 2 ? 'violet' : 'indigo'), T(9.4, y - 0.03, 3.4, 0.38, h, { size: 16, bold: true }), T(9.4, y + 0.38, 3.4, 0.75, b, { size: 13, color: 'muted' })]; }),
    T(8.7, 6.45, 4.1, 0.4, 'Live test: 7 of 8 questions answered by rules', { size: 13, color: 'amber', bold: true })],
  notes: 'The rules are deliberately narrow: "refund if delivery is late" mentions delivery but has words the rules don\'t know, so it goes to the AI first.' });

// 9. Assistant (owner)
add({ title: 'The owner sees what customers ask',
  els: [shotFrame('v-assistant.png', 0.6, 1.4, 7.6, 5.3, 'left'),
    bullets(8.7, 1.5, 4.0, 5.0, ['Today\'s questions and how many were answered without the AI',
      'Questions nobody could answer: one click turns them into an FAQ',
      'Answers the assistant learned: approve or delete them',
      'Enquiries from the form and the chat, with a "mark done"',
      'Facts, menu and prices in one place; changing them drops stale learned answers'])],
  notes: 'This turns the assistant into a feedback loop: the gaps list tells the owner what to add to the site.' });

// 10. Marketing
add({ title: 'A marketing plan the owner can act on',
  els: [shotFrame('05-marketing.png', 0.6, 1.4, 7.6, 5.3, 'left'),
    bullets(8.7, 1.5, 4.0, 4.8, ['Target audience and the channels that fit it',
      'Content ideas and a week-by-week plan',
      'Metrics to watch, tied to the audit',
      'Edit the business details and rebuild: every agent re-runs on the new context'])],
  notes: 'The plan comes from the same shared context as the site, so it talks about the same services and area.' });

// 11. Campaigns
add({ section: 'Promotions', title: 'Campaigns: the owner\'s real offer, on every channel',
  els: [shotFrame('06-campaigns.png', 0.6, 1.4, 7.6, 5.3, 'left'),
    bullets(8.7, 1.5, 4.0, 5.0, ['Pick a type: festival, discount, launch, weekend special, grand opening',
      'The owner gives the offer; the AI never invents discounts or prices',
      'One click: headline, Instagram caption and hashtags, WhatsApp, Google Business post, SMS, best time to post',
      'Show it as a banner on the live site until the end date'])],
  notes: 'This is where the product goes past "a website": recurring marketing work, done in a minute.' });

// 12. Posters
add({ title: 'Posters designed for each format, ready to post',
  els: [
    shotFrame('poster-post.png', 0.6, 1.4, 3.6, 3.6),
    shotFrame('poster-story.png', 4.45, 1.4, 2.05, 3.6),
    shotFrame('poster-a4.png', 6.75, 1.4, 2.55, 3.6),
    T(0.6, 5.1, 3.6, 0.3, 'Instagram post 1080 × 1080', { size: 13, color: 'muted' }),
    T(4.45, 5.1, 2.1, 0.3, 'Story 1080 × 1920', { size: 13, color: 'muted' }),
    T(6.75, 5.1, 2.6, 0.3, 'A4 counter poster with QR', { size: 13, color: 'muted' }),
    bullets(9.7, 1.5, 3.1, 4.2, ['Drawn from templates in the browser, so prices and dates are always spelt right',
      'The owner picks the photo; colours follow the campaign type',
      'QR code links to the site and counts visits per campaign'], 15),
    shotFrame('poster-banner.png', 0.6, 5.55, 4.6, 1.3, 'left'),
    T(5.4, 5.9, 4, 0.5, 'Website banner 1600 × 500', { size: 13, color: 'muted' })
  ],
  notes: 'Why not an image model? They garble text and numbers. A wrong price on a poster is worse than no poster.' });

// 13. Deploy
add({ section: 'Self-hosting', title: 'New sites go live on the owner\'s own Docker server',
  els: [shotFrame('c10-deploy.png', 0.6, 1.4, 7.6, 5.3, 'left'),
    ...[['server', 'Automatic after every build', 'If the owner\'s server is online and has room; a rebuild replaces the running copy'],
      ['shield', 'The runner is a container too', 'Restarts with Docker; sites on a private network, no host ports, 64 MB, read-only'],
      ['link', 'Public HTTPS, no port forwarding', 'Cloudflare quick tunnel gives a link in about 20 seconds'],
      ['clock', 'Switches itself off', 'Time limit enforced by the API and the runner, plus an orphan sweep']]
      .flatMap(([ic, h, b], i) => { const y = 1.5 + i * 1.3; return [icon(ic, 8.7, y, 0.5, 'indigo'), T(9.4, y - 0.03, 3.4, 0.38, h, { size: 16, bold: true }), T(9.4, y + 0.38, 3.4, 0.8, b, { size: 13, color: 'muted' })]; })],
  notes: 'Shown live from my spare PC. The deployed copy keeps its backend: its chat and form call the toolkit API, which is rate-limited.' });

// 14. Limits
add({ section: 'Quality and engineering', title: 'One busy site can\'t take the server down',
  els: [{ t: 'table', x: 0.6, y: 1.45, w: 12.1, colW: [3.6, 4.6, 3.9], rows: [['Where', 'Limit', 'Over the limit'],
    ['Each visitor, per site', '30 questions / 5 min, 5 enquiries / hour', '429 "wait a minute"'],
    ['Each site', '40 questions / min, 80 AI answers / day', 'Rules and memory only'],
    ['Whole server', '1,500 AI answers / day', 'Rules and memory only'],
    ['AI failing', '3 failures in a row', 'AI skipped for 60 s'],
    ['Public pages', '120 / min per visitor, 15 s cache', 'Most visits served from cache'],
    ['Ideas and builds', '3 open ideas per user, 2 builds at once', 'Queued, place shown'],
    ['Self-hosted sites', '4 per runner, 64 MB, ¼ CPU, time limit', 'Queued or stopped']] },
    T(0.6, 5.85, 12.1, 0.8, 'Bottlenecks in the order they bite: the LLM rate limit, one Node process, Render\'s free tier sleeping, the M0 database, stock photo APIs. Each has a mitigation in docs/ARCHITECTURE-v3.md.', { size: 14, color: 'muted' })],
  notes: 'Also found a real bug here: behind Render\'s proxy every visitor looked like the same IP, so they shared one limit. Fixed with trust proxy.' });

// 15. Context and memory
add({ title: 'Context and memory engineering',
  els: [
    T(0.6, 1.35, 5.95, 0.45, 'Context: the least the model needs to be right', { size: 18, bold: true, color: 'indigo' }),
    bullets(0.6, 1.95, 5.95, 4.6, ['Each call gets only its slice: the idea review sees the idea and the answers; the assistant sees the site\'s facts',
      'A compact knowledge pack per site: about 300 tokens, capped at 1,500, cached 60 s',
      'JSON output with required keys checked; a missing key is a failure, not a guess',
      'Chat context: last 4 exchanges plus a topic list, so a long chat costs the same as a short one',
      'Different budgets: a build may wait 30 s for a rate limit, a chat answer gives up after 12 s'], 15),
    T(6.75, 1.35, 5.95, 0.45, 'Memory: cheaper the more it is used', { size: 18, bold: true, color: 'violet' }),
    bullets(6.75, 1.95, 5.95, 4.6, ['Working: the current chat, 30 min, in memory',
      'Episodic: the last 100 questions and how each was answered',
      'Semantic: AI answers promoted after the same question comes twice (word-set match, no embeddings yet)',
      'Gaps: unanswered questions for the owner to fill',
      'Invalidation: when facts change, unapproved learned answers are dropped'], 15)],
  notes: 'Promotion means cost and latency fall as a site gets more traffic. Next step: embeddings for paraphrases.' });

// 16. MCP
add({ title: 'MCP: drive the toolkit from Claude',
  els: [
    ...[['idea', 'analyze_idea', 'Review an idea and wait for the verdict'], ['check', 'answer_idea_questions', 'Answer the review\'s questions'],
      ['website', 'build_from_idea', 'Build only the parts the idea needs'], ['link', 'publish_site', 'Publish and return the public link'],
      ['edit', 'update_site_facts', 'Hours, menu, prices, FAQs'], ['tag', 'create_campaign', 'Campaign copy, optional site banner'],
      ['chat', 'ask_site_assistant', 'Ask as a visitor would'], ['analytics', 'site_insights', 'Questions, gaps, enquiries']]
      .flatMap(([ic, h, b], i) => { const x = 0.6 + (i % 2) * 3.55, y = 1.45 + Math.floor(i / 2) * 1.25; return [icon(ic, x, y, 0.45, 'indigo'), T(x + 0.6, y - 0.02, 2.9, 0.35, h, { size: 14, bold: true }), T(x + 0.6, y + 0.36, 2.9, 0.7, b, { size: 12, color: 'muted' })]; }),
    card(8.0, 1.45, 4.7, 3.7), T(8.3, 1.7, 4.1, 0.4, 'Example in Claude Desktop', { size: 16, bold: true }),
    T(8.3, 2.25, 4.1, 2.3, '"Review this idea: a tiffin service for students near JNTU, Hyderabad. Pick the best name, build it, set lunch hours 12 to 3, and tell me what visitors asked today."', { size: 14, color: 'muted' }),
    T(8.3, 4.05, 4.1, 0.9, '12 tools over stdio. It calls the same REST API, so every limit and ownership check still applies.', { size: 13 })],
  notes: 'The MCP server is a thin client: no extra permissions, no database access. Tested with an MCP client: tools list, a real idea review, and the error path.' });

// 17. Control
add({ title: 'The owner stays in control',
  els: [shotFrame('c09-business.png', 0.6, 1.4, 5.9, 4.6), shotFrame('c08-audit.png', 6.8, 1.4, 5.9, 4.6),
    T(0.6, 6.15, 5.9, 0.6, 'Edit the business details any time; save rebuilds the site and plan, and a published site stays published.', { size: 14, color: 'muted' }),
    T(6.8, 6.15, 5.9, 0.6, 'Every site gets an automatic SEO and accessibility audit with concrete fixes.', { size: 14, color: 'muted' })],
  notes: 'Context editing bumps the context version and resets the workflow; stale stage results from the previous run are ignored.' });

// 18. Results
add({ title: 'Measured on 30 real businesses, not just demoed',
  els: [
    ...[['100%', 'workflows completed, all 4 agents'], ['93%', 'websites with AI-written copy'], ['90%', 'passed every quality check'], ['$0.0001', 'LLM cost per website']]
      .flatMap(([n, l], i) => { const y = 1.45 + i * 1.3; return [T(0.6, y, 2.9, 0.75, n, { size: 44, bold: true, color: i === 3 ? 'green' : 'indigo' }), T(3.55, y + 0.18, 2.6, 0.7, l, { size: 15, color: 'muted' })]; }),
    { t: 'chart', x: 6.5, y: 1.35, w: 6.2, h: 4.6, title: 'Quality checks passed (%)',
      labels: ['Specific headline', '3+ services', 'SEO description', 'SEO keywords', 'Names the business', 'No placeholders', 'No fake testimonials'],
      values: [93.3, 100, 96.7, 100, 100, 100, 100] },
    T(0.6, 6.4, 12.1, 0.4, 'Real run on the Groq free tier: 156 LLM calls, 38 recovered by retry, 12 fell back to a labelled template. Plus 24 offline tests for the assistant rules and idea triage.', { size: 13, color: 'muted' })
  ],
  notes: 'Be honest about the 67% marketing-plan rate on the free tier: the rest got the labelled starter plan because of rate limits, which a paid key removes.' });

// 19. Reliability
add({ title: 'Built to fail gracefully',
  els: [...[['check', 'Structured output', 'JSON mode, required keys checked, retry with backoff, then a clearly labelled fallback'],
    ['clock', 'Resumable work', 'Builds resume after a restart; idea reviews are re-claimed when their lease runs out'],
    ['chat', 'Keeps answering', 'If the AI is down or over budget, the assistant answers from rules and memory'],
    ['website', 'No made-up facts', 'Prompts forbid invented prices and testimonials; an item without a price gets "please call"'],
    ['analytics', 'Measured', 'Eval harness with a mock LLM for CI and a real run for numbers; live /api/metrics'],
    ['shield', 'Safe by default', 'Ownership checks, rate limits, honeypot on forms, harmful ideas rejected by rules, runner tokens hashed']]
    .flatMap(([ic, h, b], i) => { const x = 0.6 + (i % 3) * 4.1, y = 1.5 + Math.floor(i / 3) * 2.55; return [card(x, y, 3.8, 2.25), icon(ic, x + 0.3, y + 0.3, 0.5, 'indigo'), T(x + 0.3, y + 0.95, 3.2, 0.4, h, { size: 17, bold: true }), T(x + 0.3, y + 1.38, 3.2, 0.8, b, { size: 13, color: 'muted' })]; })],
  notes: 'Story to tell: two runners on one PC cleaned up each other\'s containers; fixed by tagging containers with a per-runner id.' });

// 20. Stack and cost
add({ title: 'Runs on free tiers',
  els: [{ t: 'table', x: 0.6, y: 1.45, w: 7.4, colW: [1.9, 5.5], rows: [['Layer', 'Choice'], ['Frontend', 'React 19 + Vite, served by Express'], ['API', 'Node.js, Express, JWT'],
    ['Database', 'MongoDB Atlas M0 (also the job queue)'], ['LLM', 'Groq, qwen3.8-27b, JSON mode'], ['Assistant', 'Rules, then memory, then the LLM'], ['Images', 'Owner uploads, Unsplash, Pexels, stock'],
    ['Hosting', 'Render free web service, auto-deploy from Git'], ['Self-hosting', 'Docker runner + Cloudflare quick tunnel'], ['Integrations', 'MCP server, 12 tools']] },
    card(8.5, 1.45, 4.2, 4.85), T(8.85, 1.8, 3.5, 1.0, '₹0', { size: 60, bold: true, color: 'green' }),
    T(8.85, 2.95, 3.5, 0.5, 'per month to run the demo', { size: 17, bold: true }),
    T(8.85, 3.5, 3.5, 2.6, 'About $0.0001 of LLM tokens per website. Most assistant answers cost nothing at all (rules and memory). The free tiers cost time, not money.', { size: 14, color: 'muted' })],
  notes: 'If asked about scale: Redis-backed queues and rate limits for more than one server, a paid LLM key, cached images.' });

// 21. Next
add({ section: 'Close', title: 'What I would build next',
  els: [...[['Booking and orders', 'Table bookings, appointment slots and orders straight from the site and the assistant'],
    ['WhatsApp channel', 'The same rules, memory and AI pipeline answering on WhatsApp'],
    ['Embeddings for memory', 'Match paraphrased questions, and search longer menus and FAQs'],
    ['Owner notifications', 'New enquiries and a weekly "questions you should answer" digest'],
    ['Local languages', 'Telugu and Hindi versions of the site, the assistant and campaigns'],
    ['Scale out', 'Redis queues and rate limits for several server instances']]
    .flatMap(([h, b], i) => { const x = 0.6 + (i % 2) * 6.15, y = 1.5 + Math.floor(i / 2) * 1.6; return [card(x, y, 5.95, 1.35), T(x + 0.3, y + 0.22, 5.3, 0.4, h, { size: 18, bold: true }), T(x + 0.3, y + 0.67, 5.3, 0.6, b, { size: 14, color: 'muted' })]; })],
  notes: 'Pick the next step by what owners ask for: the assistant\'s gaps list already shows it.' });

// 22. Close
add({ layout: 'Title', title: 'Try it',
  body: 'ai-business-toolkit.onrender.com\nDemo login: demo@aitoolkit.test\nCode: github.com/sai-vidith/AI-tool-kit',
  els: [{ t: 'logo', x: 0.7, y: 1.2, s: 0.65 }, shotFrame('poster-a4.png', 8.6, 0.8, 4.1, 5.9)],
  notes: 'Leave the live site open on the demo account: Royal Biryani House (assistant with menu and prices), MoveWell (deployed on the spare PC), GachiBakes (bakery theme).' });

// ---------- render to pptx ----------
const iconPngs = JSON.parse(fs.readFileSync(path.join(PREV, 'icons.json'), 'utf8'));
function color(k) { return SC[k] || SC.text; }
let sectionSeen = null;
for (const s of slides) {
  if (s.section) { pres.addSection({ title: s.section }); sectionSeen = s.section; }
  const sl = pres.addSlide({ masterName: s.layout || 'Content', sectionTitle: sectionSeen });
  sl.addText(s.title, { placeholder: 'title' });
  if (s.body) sl.addText(s.body, { placeholder: 'body' });
  s.els.forEach((e, i) => {
    const name = `${e.t}-${i}`;
    if (e.t === 'text') sl.addText(e.text, { x: e.x, y: e.y, w: e.w, h: e.h, fontSize: e.size, bold: !!e.bold, color: color(e.color || 'text'), align: e.align || 'left', valign: 'top', margin: 0, isTextBox: true, objectName: name, fit: 'none' });
    else if (e.t === 'bullets') sl.addText(e.items.map((it, j) => ({ text: it, options: { bullet: { indent: 16 }, breakLine: j < e.items.length - 1, paraSpaceAfter: 12 } })),
      { x: e.x, y: e.y, w: e.w, h: e.h, fontSize: e.size, color: SC.text, valign: 'top', margin: 0, isTextBox: true, objectName: name });
    else if (e.t === 'rect') sl.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: e.x, y: e.y, w: e.w, h: e.h, rectRadius: e.radius, fill: { color: color(e.fill) }, line: { color: color(e.line), width: 0.75 }, objectName: name });
    else if (e.t === 'img') {
      if (e.frame) sl.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: e.x - 0.04, y: e.y - 0.04, w: e.w + 0.08, h: e.h + 0.08, rectRadius: 0.08, fill: { color: SC.surface }, line: { color: SC.surface, width: 0.75 }, objectName: name + '-frame' });
      sl.addImage({ path: e.file, x: e.x, y: e.y, w: e.w, h: e.h, objectName: name, altText: path.basename(e.file, '.png').replace(/^\d+-/, '').replace(/-/g, ' ') });
    } else if (e.t === 'icon') {
      sl.addShape(pres.shapes.OVAL, { x: e.x, y: e.y, w: e.s, h: e.s, fill: { color: color(e.bg) }, line: { color: color(e.bg), width: 0 }, objectName: name + '-bg' });
      const p = e.s * 0.2; sl.addImage({ data: 'image/png;base64,' + iconPngs[e.name], x: e.x + p, y: e.y + p, w: e.s - 2 * p, h: e.s - 2 * p, objectName: name, altText: e.name + ' icon' });
    } else if (e.t === 'logo') sl.addImage({ data: 'image/png;base64,' + iconPngs.__logo, x: e.x, y: e.y, w: e.s, h: e.s, objectName: name, altText: 'AI Business Toolkit logo' });
    else if (e.t === 'arrow') sl.addShape(pres.shapes.LINE, { x: Math.min(e.x1, e.x2), y: Math.min(e.y1, e.y2), w: Math.abs(e.x2 - e.x1) || 0.001, h: Math.abs(e.y2 - e.y1) || 0.001, flipV: e.y2 < e.y1, line: { color: HEX.muted, width: 1.5, endArrowType: 'triangle' }, objectName: name });
    else if (e.t === 'chart') sl.addChart(pres.charts.BAR, [{ name: 'Pass rate', labels: e.labels, values: e.values }], {
      x: e.x, y: e.y, w: e.w, h: e.h, barDir: 'bar', showTitle: true, title: e.title, titleColor: HEX.text, titleFontSize: 14, titleFontFace: '+mn-lt',
      chartColors: [HEX.indigo], showValue: true, dataLabelPosition: 'outEnd', dataLabelColor: HEX.text, dataLabelFontSize: 11, dataLabelFontFace: '+mn-lt', dataLabelFormatCode: '0.0',
      catAxisLabelColor: HEX.muted, valAxisLabelColor: HEX.muted, catAxisLabelFontSize: 12, valAxisLabelFontSize: 10, catAxisLabelFontFace: '+mn-lt', valAxisLabelFontFace: '+mn-lt',
      valAxisMinVal: 0, valAxisMaxVal: 100, valGridLine: { color: HEX.line, size: 0.5 }, catGridLine: { style: 'none' }, showLegend: false, catAxisOrientation: 'maxMin', barGapWidthPct: 60, objectName: name });
    else if (e.t === 'table') sl.addTable(e.rows.map((r, ri) => r.map(c => ({ text: c, options: { bold: ri === 0 || undefined, color: ri === 0 ? SC.text : SC.text, fill: { color: ri === 0 ? SC.indigo : (ri % 2 ? SC.surface : SC.bg) } } }))),
      { x: e.x, y: e.y, w: e.w, colW: e.colW || [1.9, e.w - 1.9], fontSize: 14, rowH: 0.46, border: { type: 'solid', pt: 0.5, color: HEX.line }, valign: 'middle', margin: [0, 8, 0, 8], objectName: name });
  });
  if (s.notes) sl.addNotes(s.notes);
}

// ---------- render to HTML preview ----------
const px = v => (v * 96).toFixed(1) + 'px';
const hex = k => '#' + (HEX[k] || HEX.text);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>');
const pages = slides.map((s, n) => {
  const L = s.layout === 'Title';
  const parts = [];
  const tx = (x, y, w, h, html, st) => parts.push(`<div class="t" style="left:${px(x)};top:${px(y)};width:${px(w)};height:${px(h)};${st}">${html}</div>`);
  if (L) { tx(0.7, 2.1, 6.4, 1.5, esc(s.title), 'font-size:48pt;font-weight:700'); tx(0.7, 3.75, 6.0, 1.4, esc(s.body), `font-size:18pt;color:${hex('muted')}`); }
  else { tx(0.6, 0.42, 12.1, 0.75, esc(s.title), 'font-size:36pt;font-weight:700'); tx(0.6, 7.0, 4, 0.25, 'AI Business Toolkit', `font-size:10pt;color:${hex('muted')}`); tx(12.33, 7.0, 0.4, 0.25, String(n + 1), `font-size:10pt;color:${hex('muted')};text-align:right`); }
  for (const e of s.els) {
    if (e.t === 'text') tx(e.x, e.y, e.w, e.h, esc(e.text), `font-size:${e.size}pt;color:${hex(e.color || 'text')};font-weight:${e.bold ? 700 : 400};text-align:${e.align || 'left'}`);
    else if (e.t === 'bullets') tx(e.x, e.y, e.w, e.h, e.items.map(i => `<p style="margin:0 0 12pt;padding-left:16pt;text-indent:-16pt">•&nbsp;&nbsp;${esc(i)}</p>`).join(''), `font-size:${e.size}pt`);
    else if (e.t === 'rect') parts.push(`<div style="position:absolute;left:${px(e.x)};top:${px(e.y)};width:${px(e.w)};height:${px(e.h)};background:${hex(e.fill)};border:1px solid ${hex(e.line)};border-radius:${px(e.radius)}"></div>`);
    else if (e.t === 'img') parts.push(`<img src="file:///${e.file.replace(/\\/g, '/')}" style="position:absolute;left:${px(e.x)};top:${px(e.y)};width:${px(e.w)};height:${px(e.h)};${e.frame ? `outline:4px solid ${hex('surface')}` : ''}">`);
    else if (e.t === 'icon') parts.push(`<div style="position:absolute;left:${px(e.x)};top:${px(e.y)};width:${px(e.s)};height:${px(e.s)};border-radius:50%;background:${hex(e.bg)}"><img src="data:image/png;base64,${iconPngs[e.name]}" style="position:absolute;inset:20%;width:60%;height:60%"></div>`);
    else if (e.t === 'logo') parts.push(`<img src="data:image/png;base64,${iconPngs.__logo}" style="position:absolute;left:${px(e.x)};top:${px(e.y)};width:${px(e.s)};height:${px(e.s)}">`);
    else if (e.t === 'arrow') parts.push(`<svg style="position:absolute;left:0;top:0" width="1280" height="720"><defs><marker id="m${n}" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8z" fill="${hex('muted')}"/></marker></defs><line x1="${e.x1 * 96}" y1="${e.y1 * 96}" x2="${e.x2 * 96}" y2="${e.y2 * 96}" stroke="${hex('muted')}" stroke-width="2" marker-end="url(#m${n})"/></svg>`);
    else if (e.t === 'chart') { const rh = (e.h - 0.7) / e.labels.length; parts.push(`<div class="t" style="left:${px(e.x)};top:${px(e.y)};width:${px(e.w)};font-size:14pt;text-align:center">${e.title}</div>`);
      e.labels.forEach((l, i) => { const y = e.y + 0.5 + i * rh; tx(e.x, y + rh * 0.25, 1.9, rh, l, `font-size:12pt;color:${hex('muted')};text-align:right`);
        parts.push(`<div style="position:absolute;left:${px(e.x + 2.0)};top:${px(y + rh * 0.2)};width:${px((e.w - 2.6) * e.values[i] / 100)};height:${px(rh * 0.6)};background:${hex('indigo')}"></div>`);
        tx(e.x + 2.05 + (e.w - 2.6) * e.values[i] / 100, y + rh * 0.25, 0.6, rh, e.values[i].toFixed(1), 'font-size:11pt'); }); }
    else if (e.t === 'table') e.rows.forEach((r, ri) => r.forEach((c, ci) => { const cw = e.colW || [1.9, e.w - 1.9]; const x = e.x + cw.slice(0, ci).reduce((m, v) => m + v, 0), w = cw[ci];
      parts.push(`<div class="t" style="left:${px(x)};top:${px(e.y + ri * 0.46)};width:${px(w)};height:${px(0.46)};box-sizing:border-box;padding:0 8pt;display:flex;align-items:center;font-size:14pt;font-weight:${ri ? 400 : 700};background:${ri === 0 ? hex('indigo') : ri % 2 ? hex('surface') : hex('bg')};border:0.5pt solid ${hex('line')}">${esc(c)}</div>`); }));
  }
  return `<section style="position:relative;width:1280px;height:720px;background:${hex('bg')};overflow:hidden">${parts.join('')}</section>`;
});
fs.writeFileSync(path.join(PREV, 'preview.html'), `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#333;font-family:Calibri,sans-serif;color:${hex('text')}}section{margin:0 0 20px}.t{position:absolute;line-height:1.2;outline:1px dashed rgba(255,0,0,.0)}</style>${pages.join('\n')}`);

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log('wrote', OUT, slides.length, 'slides');
})();
