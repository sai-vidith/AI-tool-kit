const fs=require('fs');const src=fs.readFileSync(__dirname + '/build.js','utf8');
const m=src.match(/const ICONS = (\{[\s\S]*?\n\});/);const ICONS=eval('('+m[1]+')');
const { chromium } = require('playwright-core');
(async()=>{const b=await chromium.launch({channel:'msedge'});const p=await b.newPage();const out={};
const svg=(vb,inner,extra='')=>`<body style="margin:0;background:transparent"><svg id="s" width="256" height="256" viewBox="${vb}" ${extra}>${inner}</svg></body>`;
for(const [k,v] of Object.entries(ICONS)){await p.setContent(svg('0 0 24 24',v,'fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"'));
out[k]=(await p.locator('#s').screenshot({omitBackground:true})).toString('base64');}
await p.setContent(svg('0 0 32 32',`<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f6bff"/><stop offset="1" stop-color="#a855f7"/></linearGradient></defs><rect width="32" height="32" rx="8" fill="url(#g)"/><g stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".9"><path d="M16 16 9.5 9.5M16 16l6.5-6.5M16 16l-6.5 6.5M16 16l6.5 6.5"/></g><g fill="#fff"><circle cx="9.5" cy="9.5" r="2.4"/><circle cx="22.5" cy="9.5" r="2.4"/><circle cx="9.5" cy="22.5" r="2.4"/><circle cx="22.5" cy="22.5" r="2.4"/></g><circle cx="16" cy="16" r="3.6" fill="#fff"/><circle cx="16" cy="16" r="1.6" fill="url(#g)"/>`));
out.__logo=(await p.locator('#s').screenshot({omitBackground:true})).toString('base64');
fs.mkdirSync('preview',{recursive:true});fs.writeFileSync('preview/icons.json',JSON.stringify(out));console.log(Object.keys(out).length,'icons');await b.close();})();
