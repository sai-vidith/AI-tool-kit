// Takes the app screenshots used in the presentation.
// usage: node screenshots.js <outDir> <websiteId>   (APP_URL defaults to http://localhost:5001)
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');

const APP = process.env.APP_URL || 'http://localhost:5001';
const env = Object.fromEntries(fs.readFileSync(path.join(__dirname, '../../.env.example'), 'utf8')
  .split(/\r?\n/).filter(l => l.startsWith('DEMO_')).map(l => l.split('=')));
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const [out, id] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const login = await (await fetch(`${APP}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: env.DEMO_USER_EMAIL, password: env.DEMO_USER_PASSWORD }) })).json();
  const H = { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` };
  const browser = await chromium.launch({ channel: 'msedge' });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(([t, u]) => { localStorage.setItem('aitk_token', t); localStorage.setItem('aitk_user', u); }, [login.token, JSON.stringify(login.user)]);
  const page = await ctx.newPage();
  const shot = async (name, opts = {}) => { await sleep(opts.wait ?? 900); await page.screenshot({ path: path.join(out, `${name}.png`), ...opts.shot }); console.log(name); };
  const tab = async name => { await page.getByRole('button', { name, exact: true }).click(); };
  const scrollTo = async sel => page.evaluate(s => { const el = document.querySelector(s); if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 90, behavior: 'instant' }); }, sel);

  await page.goto(`${APP}/`, { waitUntil: 'networkidle' }); await shot('01-landing', { wait: 1500 });
  await page.goto(`${APP}/#/app`, { waitUntil: 'networkidle' }); await shot('02-dashboard');
  await page.goto(`${APP}/#/app/new`); await page.waitForSelector('#n');
  await page.fill('#n', 'Sunrise Physiotherapy Clinic'); await page.selectOption('#i', { index: 3 }).catch(() => {});
  await page.fill('#d', 'Physiotherapy clinic for sports injuries, back pain and post-surgery rehab, with home visits.');
  await page.fill('#a', 'Office workers, athletes and seniors in Gachibowli'); await page.fill('#l', 'Gachibowli, Hyderabad');
  await page.fill('#s', 'Sports injury rehab, Back and neck pain, Post-surgery rehab, Home visits');
  await shot('03-new-site');

  const site = `${APP}/#/app/sites/${id}`;
  await page.goto(site, { waitUntil: 'networkidle' }); await shot('04-site-pipeline', { wait: 2000 });
  await tab('Marketing plan'); await shot('05-marketing');
  await tab('Campaigns'); await page.waitForSelector('.poster canvas'); await sleep(2500);
  // The campaign card from its badges down to the banner poster, without the sticky header
  await scrollTo('.campaign'); await sleep(600);
  const box = await page.locator('.campaign').first().boundingBox();
  const sy = await page.evaluate(() => window.scrollY);
  await page.screenshot({ path: path.join(out, '06-campaigns.png'), fullPage: true, clip: { x: box.x - 16, y: box.y + sy - 16, width: box.width + 32, height: 760 } });
  console.log('06-campaigns');
  await scrollTo('.copy-grid'); await shot('07-campaign-copy', { wait: 400 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await tab('Audit'); await shot('08-audit');
  await tab('Business details'); await shot('09-business-details');

  // Deploy: start one, wait for it to go live, capture, then stop it
  const dep = await fetch(`${APP}/api/deployments/${id}`, { method: 'POST', headers: H, body: JSON.stringify({ ttlMinutes: 30 }) });
  console.log('deploy', dep.status);
  await page.goto(site, { waitUntil: 'networkidle' }); await tab('Deploy');
  await page.locator('.deploy-url').waitFor({ timeout: 120000 }); await shot('10-deploy-live', { wait: 2500 });
  const d = (await (await fetch(`${APP}/api/deployments/${id}`, { headers: H })).json()).deployments[0];
  await fetch(`${APP}/api/deployments/${id}/${d._id}/stop`, { method: 'POST', headers: H });

  await page.goto(`${APP}/#/app/metrics`, { waitUntil: 'networkidle' }); await shot('11-metrics');
  await page.evaluate(() => { const el = [...document.querySelectorAll('.h-sm')].find(e => e.textContent.startsWith('Evaluation')); if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 90 }); });
  await shot('12-metrics-eval');
  await page.goto(`${APP}/site/${id}`, { waitUntil: 'networkidle' }); await shot('13-public-site-banner', { wait: 1500 });
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
