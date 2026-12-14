// Exports the poster canvases of a site's campaigns as PNG files (for checking and slides).
// usage: node posters-export.js <baseUrl> <websiteId> <outDir> [photoIndex]
const path = require('path'); const fs = require('fs');
const { chromium } = require('playwright-core');
const env = Object.fromEntries(fs.readFileSync(path.join(__dirname, '../../.env.example'), 'utf8').split(/\r?\n/).filter(l => l.startsWith('DEMO_')).map(l => l.split('=')));
(async () => {
  const [base, id, out, photo] = process.argv.slice(2);
  const login = await (await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: env.DEMO_USER_EMAIL, password: env.DEMO_USER_PASSWORD }) })).json();
  const browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript(([t, u]) => { localStorage.setItem('aitk_token', t); localStorage.setItem('aitk_user', u); }, [login.token, JSON.stringify(login.user)]);
  await page.goto(`${base}/#/app/sites/${id}`);
  await page.getByRole('button', { name: 'Campaigns' }).click();
  await page.waitForSelector('.poster canvas');
  if (photo) await page.locator('.campaign').first().locator('.photo-pick button').nth(+photo).click();
  await page.waitForTimeout(3000);
  const shots = await page.$$eval('.campaign', cards => cards.map(card => [...card.querySelectorAll('.poster')].map(p => ({ cls: p.className, url: p.querySelector('canvas').toDataURL('image/png') }))));
  shots.forEach((list, i) => list.forEach(s => {
    const f = path.join(out, `campaign${i}-${s.cls.replace('poster poster-', '')}.png`);
    fs.writeFileSync(f, Buffer.from(s.url.split(',')[1], 'base64')); console.log(f);
  }));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
