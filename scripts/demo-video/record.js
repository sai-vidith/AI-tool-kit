#!/usr/bin/env node
/**
 * Records the product demo video by driving the real app in Microsoft Edge.
 *
 *   1. start the app:  npm start   (from the repo root, with MongoDB running)
 *   2. create the demo account once through the sign-up page (DEMO_USER_* in .env.example)
 *   3. cd scripts/demo-video && npm install && npx playwright-core install ffmpeg && npm run record
 *
 * Output: client/public/demo.mp4 and demo-poster.jpg (rebuild the client to ship them).
 * Options via env: APP_URL (default http://localhost:5001), BROWSER_CHANNEL (default msedge).
 */
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright-core');
const ffmpeg = require('ffmpeg-static');

const ROOT = path.join(__dirname, '..', '..');
const APP = process.env.APP_URL || 'http://localhost:5001';
const OUT_DIR = path.join(ROOT, 'client', 'public');
const TMP = path.join(__dirname, 'tmp');
const W = 1440, H = 810;

function envFromExample(key) {
  const line = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8').split(/\r?\n/).find(l => l.startsWith(`${key}=`));
  return process.env[key] || (line ? line.slice(key.length + 1) : '');
}

const BUSINESS = {
  name: 'Royal Biryani House',
  industry: 'Restaurant',
  description: 'Family restaurant in Hyderabad serving slow-cooked dum biryani, kebabs and haleem. Dine-in, takeaway and party orders for 20 to 500 guests.',
  targetAudience: 'Families, office teams and wedding planners in Hyderabad',
  location: 'Banjara Hills, Hyderabad',
  keyServices: 'Dum biryani, Kebabs, Party orders, Home delivery',
  tone: 'Warm and local'
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function caption(page, text) {
  await page.evaluate(t => {
    let el = document.getElementById('__demo_caption');
    if (!el) {
      el = document.createElement('div');
      el.id = '__demo_caption';
      Object.assign(el.style, {
        position: 'fixed', left: '50%', bottom: '34px', transform: 'translateX(-50%)', zIndex: 99999,
        padding: '14px 26px', borderRadius: '999px', background: 'rgba(10,10,18,.88)', color: '#fff',
        font: '600 22px/1.3 "Inter Variable", Inter, system-ui, sans-serif', letterSpacing: '-0.01em',
        border: '1px solid rgba(255,255,255,.18)', boxShadow: '0 12px 40px rgba(0,0,0,.45)',
        backdropFilter: 'blur(10px)', transition: 'opacity .35s', whiteSpace: 'nowrap', pointerEvents: 'none'
      });
      document.body.appendChild(el);
    }
    el.style.opacity = t ? '1' : '0';
    if (t) el.textContent = t;
  }, text);
}

async function smoothScroll(page, y, ms = 1200) {
  await page.evaluate(([y]) => window.scrollTo({ top: y, behavior: 'smooth' }), [y]);
  await sleep(ms);
}

async function main() {
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.mkdirSync(TMP, { recursive: true });

  // Log in through the API and hand the token to the app, so the video starts on the landing page.
  const login = await fetch(`${APP}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: envFromExample('DEMO_USER_EMAIL'), password: envFromExample('DEMO_USER_PASSWORD') })
  });
  if (!login.ok) throw new Error(`Demo login failed (${login.status}). Create the demo account first (see DEMO_USER_* in .env.example).`);
  const { token, user } = await login.json();

  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true,
    // A brand-new quick-tunnel hostname may not be in this PC's DNS yet: send all
    // trycloudflare.com names to Cloudflare's edge, which routes them by name.
    args: ['--host-resolver-rules=MAP *.trycloudflare.com 104.16.230.132'] });
  const context = await browser.newContext({
    viewport: { width: W, height: H }, deviceScaleFactor: 1, bypassCSP: true,
    recordVideo: { dir: TMP, size: { width: W, height: H } }
  });
  const t0 = Date.now();
  const marks = {};
  const mark = k => { marks[k] = (Date.now() - t0) / 1000; };
  await context.addInitScript(([t, u]) => { localStorage.setItem('aitk_token', t); localStorage.setItem('aitk_user', u); }, [token, JSON.stringify(user)]);

  const page = await context.newPage();
  await page.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await sleep(600);
  mark('start');

  // 1. Landing
  await caption(page, 'Describe your business. Four AI agents build the rest.');
  await sleep(3000);
  await smoothScroll(page, 640, 2000);
  await caption(page, 'Website, images, marketing and analytics: one workflow');
  await smoothScroll(page, 1050, 1800);

  // 2. New website form
  await page.goto(`${APP}/#/app/new`);
  await page.waitForSelector('#n');
  await caption(page, 'Tell the agents about your business');
  await page.locator('#n').pressSequentially(BUSINESS.name, { delay: 35 });
  await page.selectOption('#i', BUSINESS.industry);
  await page.locator('#d').pressSequentially(BUSINESS.description, { delay: 9 });
  await page.locator('#a').fill(BUSINESS.targetAudience);
  await page.locator('#l').fill(BUSINESS.location);
  await page.locator('#s').pressSequentially(BUSINESS.keyServices, { delay: 14 });
  await page.selectOption('#t', BUSINESS.tone);
  await sleep(700);

  // 3. Live workflow
  await page.getByRole('button', { name: 'Build my website' }).click();
  await page.waitForURL(/#\/app\/sites\//);
  await caption(page, 'Watch each agent work, live  ·  sped up');
  mark('pipeline');
  await page.getByText('All four agents finished.').waitFor({ timeout: 300000 });
  await sleep(900);
  mark('done');
  await caption(page, 'AI-written copy, audited, ready in seconds');
  await sleep(2000);

  // 4. Preview the generated site
  await caption(page, 'Your website, written for your business');
  const frame = await (await page.waitForSelector('iframe.preview-frame')).contentFrame();
  await sleep(1200);
  for (const y of [520, 1100, 1700]) {
    await frame.evaluate(y => window.scrollTo({ top: y, behavior: 'smooth' }), y);
    await sleep(1300);
  }

  // 5. Marketing plan and audit
  await page.getByRole('button', { name: 'Marketing plan' }).click();
  await caption(page, 'A marketing plan: audience, channels, weekly tasks');
  await sleep(1800);
  await smoothScroll(page, 600, 1800);
  await smoothScroll(page, 0, 600);
  await page.getByRole('button', { name: 'Audit', exact: true }).click();
  await caption(page, 'An automatic SEO and accessibility audit');
  await sleep(2300);

  // 6. Publish and share
  await page.getByRole('button', { name: 'Website', exact: true }).click();
  await page.getByRole('button', { name: 'Publish and get link' }).click();
  await caption(page, 'One click to publish. Share the link anywhere.');
  await sleep(2200);
  const siteUrl = await page.locator('a', { hasText: 'Open live site' }).getAttribute('href');
  await page.goto(siteUrl, { waitUntil: 'load' });
  await sleep(800);
  await caption(page, 'Live, on its own public link');
  await sleep(1800);
  await smoothScroll(page, 700, 1700);
  const siteView = page.url().replace(/\/site\/([a-f0-9]+).*/, '/#/app/sites/$1');

  // 7. Campaigns: the owner's real offer, AI copy for every channel, posters
  await page.goto(siteView, { waitUntil: 'load' });
  await page.getByRole('button', { name: 'Campaigns' }).click();
  await caption(page, 'Campaigns: give a real offer, get posters and posts');
  await page.locator('#co').fill('');
  await page.locator('#co').pressSequentially('Sankranti', { delay: 40 });
  await page.locator('#cf').pressSequentially('15% off all orders above Rs 999', { delay: 30 });
  await page.locator('#cv2').fill('2027-01-16');
  await sleep(500);
  await page.getByRole('button', { name: 'Create campaign' }).click();
  await caption(page, 'The marketing agent writes the copy  ·  sped up');
  mark('camp');
  await page.locator('.campaign .poster canvas').first().waitFor({ timeout: 120000 });
  mark('campDone');
  await sleep(1500);
  await page.evaluate(() => { const el = document.querySelector('.campaign'); window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 80, behavior: 'smooth' }); });
  await caption(page, 'Instagram post, story, A4 counter poster with QR, web banner');
  await sleep(2600);
  await smoothScroll(page, (await page.evaluate(() => window.scrollY)) + 520, 1600);
  await sleep(1200);
  await page.evaluate(() => { const el = document.querySelector('.copy-grid'); window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 120, behavior: 'smooth' }); });
  await caption(page, 'Caption, hashtags, WhatsApp, Google Business and SMS text');
  await sleep(2800);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await sleep(600);
  await page.getByRole('button', { name: 'Show on website' }).first().click();
  await caption(page, 'One click puts the offer on the live website');
  await sleep(1200);
  await page.goto(siteUrl, { waitUntil: 'load' });
  await sleep(2600);

  // 8. Deploy to a self-hosted Docker machine
  await page.goto(siteView, { waitUntil: 'load' });
  await page.getByRole('button', { name: 'Deploy', exact: true }).click();
  await caption(page, 'Or run it on your own server: a spare PC with Docker');
  await sleep(2400);
  await page.getByRole('button', { name: 'Deploy now' }).click();
  await caption(page, 'Container + Cloudflare tunnel, switches off on time  ·  sped up');
  mark('dep');
  await page.locator('.deploy-url').waitFor({ timeout: 120000 });
  mark('depDone');
  await caption(page, 'Public HTTPS link from a home PC, no port forwarding');
  await sleep(2800);
  const pub = await page.locator('.deploy-url').getAttribute('href');
  await page.goto(pub, { waitUntil: 'load' }).catch(() => {});
  await sleep(500);
  await caption(page, 'Served from a 64 MB read-only container');
  await sleep(2600);
  await page.goto(siteView, { waitUntil: 'load' });
  await page.getByRole('button', { name: 'Deploy', exact: true }).click();
  await page.getByRole('button', { name: 'Stop now' }).click();
  await caption(page, 'Stop now, or it stops itself when the time is up');
  await sleep(2600);

  // 9. Metrics
  await page.goto(`${APP}/#/app/metrics`, { waitUntil: 'load' });
  await sleep(800);
  await page.evaluate(() => {
    const el = [...document.querySelectorAll('.h-sm')].find(e => e.textContent.startsWith('Evaluation'));
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 90, behavior: 'instant' });
  });
  await caption(page, 'Measured on 30 businesses: 100% completed, 93% AI-written');
  await sleep(3400);
  await caption(page, 'AI Business Toolkit');
  await sleep(1800);
  mark('end');

  const video = page.video();
  await context.close();
  await browser.close();
  const webm = await video.path();

  // Encode to MP4 (H.264, 1280x720, no audio, fast start), trimming the blank first load.
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const mp4 = path.join(OUT_DIR, 'demo.mp4');
  // The agents' run is real but mostly waiting on the free-tier rate limit: speed up only
  // that segment to about 8s (the caption says so; the page's own timer shows real seconds).
  const S = Math.max(0, marks.start - 0.2), P = marks.pipeline + 1.5, D = marks.done;
  const k = Math.max(1, (D - P) / 8);
  // Segments: [from, to, speed]. Waiting segments are sped up; captions there say so.
  const fast = [[P, D, 8], [marks.camp + 1, marks.campDone, 3], [marks.dep + 1, marks.depDone, 4]];
  const segs = [];
  let at = S;
  for (const [a, b, target] of fast) {
    if (b - a < 0.5) continue;
    segs.push([at, a, 1]);
    segs.push([a, b, Math.max(1, (b - a) / target)]);
    at = b;
  }
  segs.push([at, null, 1]);
  const graph = segs.map(([a, b, sp], i) =>
    `[0:v]trim=start=${a.toFixed(3)}${b ? `:end=${b.toFixed(3)}` : ''},setpts=(PTS-STARTPTS)/${sp.toFixed(3)}[s${i}]`)
    .concat(`${segs.map((_, i) => `[s${i}]`).join('')}concat=n=${segs.length}:v=1:a=0,scale=1280:720:flags=lanczos,fps=30[v]`).join(';');
  const cut = segs.reduce((t, [a, b, sp]) => t + ((b ?? marks.end) - a) / sp, 0);
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', webm, '-an', '-filter_complex', graph, '-map', '[v]',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4], { stdio: ['ignore', 'ignore', 'inherit'] });
  const posterAt = ((P - S) + (D - P) / k + 1.5).toFixed(2);
  marks.end = cut + marks.start; // length of the final cut
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-ss', posterAt, '-i', mp4, '-frames:v', '1', '-q:v', '3', path.join(OUT_DIR, 'demo-poster.jpg')], { stdio: ['ignore', 'ignore', 'inherit'] });
  fs.rmSync(TMP, { recursive: true, force: true });

  const mb = (fs.statSync(mp4).size / 1048576).toFixed(1);
  console.log(`\nSaved ${mp4} (${mb} MB, ~${(marks.end - marks.start).toFixed(0)}s; agents took ${(marks.done - marks.pipeline).toFixed(0)}s real, sped up ${k.toFixed(1)}x)`);
}

main().catch(err => { console.error(err); process.exit(1); });
