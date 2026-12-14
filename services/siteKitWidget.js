const fs = require('fs');
const path = require('path');

// Adds the site kit (assistant, menu, real contact form) to a generated page.
// The script is inlined, so it works on the toolkit's /site/:id page and on a copy
// deployed to any other host (a runner's nginx container), as long as `api` is reachable.
const KIT_JS = fs.readFileSync(path.join(__dirname, '..', 'templates', 'site-kit.js'), 'utf8');
const safeJSON = o => JSON.stringify(o).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, '');

function addKit(html, { api, site, name, assistant = true }) {
  const tag = `<script>window.AITK=${safeJSON({ api, site: String(site), name, assistant })};</script><script>${KIT_JS}</script>`;
  const year = new Date().getFullYear();
  html = String(html).replace(/&copy;\s*20\d\d/g, `&copy; ${year}`);
  return html.includes('</body>') ? html.replace('</body>', () => `${tag}</body>`) : html + tag;
}

module.exports = { addKit };
