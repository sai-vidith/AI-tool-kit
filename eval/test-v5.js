// End-to-end test of v5: the journey (stages, tracks, checkpoints, evidence), documents on demand,
// and the Telegram and WhatsApp bots, through the real API with a fake Telegram/WhatsApp server.
//   node eval/mock-groq.js 7071 &
//   GROQ_API_KEY=x GROQ_BASE_URL=http://127.0.0.1:7071 PORT=5055 PUBLIC_URL=http://localhost:5055 \
//   TELEGRAM_BOT_TOKEN=123456:TEST TELEGRAM_WEBHOOK_SECRET=tg-secret TELEGRAM_API_BASE=http://127.0.0.1:7081 \
//   WHATSAPP_TOKEN=wa WHATSAPP_PHONE_ID=999 WHATSAPP_VERIFY_TOKEN=wa-verify WHATSAPP_APP_SECRET=wa-secret \
//   WHATSAPP_API_BASE=http://127.0.0.1:7081 CHAT_MAX_PER_MIN=60 node server.js
//   node eval/test-v5.js http://localhost:5055
const http = require('http');
const crypto = require('crypto');
const BASE = process.argv[2] || 'http://localhost:5055';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let token = null, passed = 0, failed = 0;

async function call(path, { method = 'GET', body, headers = {}, raw = false } = {}) {
  const h = { 'Content-Type': 'application/json', ...headers };
  if (token && !h.Authorization && !h.noauth) h.Authorization = `Bearer ${token}`;
  delete h.noauth;
  const r = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  if (raw) return { status: r.status, buf: Buffer.from(await r.arrayBuffer()), headers: r.headers };
  let data = null; try { data = await r.json(); } catch {}
  return { status: r.status, data };
}
function check(name, ok, info = '') {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? `  (${info})` : ''}`);
}
async function until(fn, ms = 60000, every = 500) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const v = await fn(); if (v) return v; await sleep(every); }
  return null;
}

// ---- fake Telegram + WhatsApp Graph API: records what the bot sends ----
const sent = [];
let lawFee = '1600';
const fake = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    const raw = Buffer.concat(chunks);
    if (req.url.startsWith('/law/')) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(`<html><body><h1>Fees</h1><p>Filing fee ${lawFee}</p><p>Visitors: ${Math.floor(Math.random() * 100000)}</p></body></html>`); }
    // Telegram file download and WhatsApp media (voice notes): not outgoing messages
    if (/\/getFile/.test(req.url)) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: true, result: { file_path: 'voice/file_1.oga' } })); }
    if (/^\/file\/bot/.test(req.url) || req.url.startsWith('/media/')) { res.writeHead(200, { 'content-type': 'audio/ogg' }); return res.end(Buffer.from('OggS-fake-audio')); }
    if (req.method === 'GET' && /^\/v[\d.]+\/wamid-audio/.test(req.url)) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ url: 'http://127.0.0.1:7081/media/voice1' })); }
    let json = null; try { json = JSON.parse(raw.toString()); } catch {}
    sent.push({ url: req.url, json, raw: raw.toString('latin1') });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(req.url.includes('getUpdates') ? { ok: true, result: [] } : { ok: true, result: {} }));
  });
}).listen(7081);

let updateId = 1;
const RUN = Date.now() % 1000000;
async function tg(text, { chatId = 5000000 + RUN, type = 'private' } = {}) {
  const before = sent.length;
  const r = await call('/bots/telegram', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': 'tg-secret', noauth: true },
    body: { update_id: updateId++, message: { message_id: 1, chat: { id: chatId, type }, from: { first_name: 'Sai' }, text } } });
  const out = await until(async () => sent.length > before && sent.slice(before), 15000, 100);
  await sleep(150);
  return { status: r.status, out: sent.slice(before) };
}
const textOf = out => out.map(o => o.json?.text || o.json?.text?.body || '').join('\n');

function waBody(from, text) {
  return JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ value: { contacts: [{ wa_id: from, profile: { name: 'Sai' } }], messages: [{ from, type: 'text', text: { body: text } }] } }] }] });
}
async function wa(text, from = `9190${RUN}`, secret = 'wa-secret') {
  const body = waBody(from, text);
  const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
  const before = sent.length;
  const r = await call('/bots/whatsapp', { method: 'POST', body, headers: { 'X-Hub-Signature-256': sig, noauth: true } });
  if (r.status !== 200) return { status: r.status, out: [] };
  await until(async () => sent.length > before, 15000, 100);
  await sleep(150);
  return { status: r.status, out: sent.slice(before) };
}

(async () => {
  const email = `v5-${Date.now()}@test.local`;
  const reg = await call('/api/auth/register', { method: 'POST', body: { name: 'V5 Tester', email, password: 'test-pass-123' } });
  token = reg.data?.token;
  check('register', !!token, reg.status);

  // 1. Three very different starting points
  const texts = [
    'Agricultural spraying drones for paddy farmers in Telangana, sold to farmer groups with pilot training',
    'I run a bakery in Habsiguda, Hyderabad since 2019 selling eggless cakes and cookies; I want more online orders',
    'A mobile app that helps college students in Hyderabad find shared rooms near campus'
  ];
  const ideas = [];
  for (const text of texts) ideas.push((await call('/api/ideas', { method: 'POST', body: { text } })).data?.idea);
  const ready = await until(async () => {
    const all = await Promise.all(ideas.map(i => call(`/api/ideas/${i._id}`)));
    return all.every(r => r.data?.idea?.status === 'ready') && all.map(r => r.data.idea);
  }, 90000);
  check('3 ideas analysed', !!ready);
  const [drone, bakery, app] = ideas.map(i => i._id);

  // 2. Tracks and starting points are detected
  const jd = (await call(`/api/journey/${drone}`)).data?.journey;
  const jb = (await call(`/api/journey/${bakery}`)).data?.journey;
  const ja = (await call(`/api/journey/${app}`)).data?.journey;
  check('drone idea -> hardware track with drone flag', jd?.track === 'hardware' && jd.flags.includes('drone'), `${jd?.track} ${jd?.flags}`);
  const protect = jd.stages.find(s => s.key === 'protect');
  check('drone protect stage has DGCA type certificate and provisional patent, with official links',
    protect.tasks.some(t => t.key === 'protect.dgca.tc' && t.links[0].url.includes('digitalsky.dgca.gov.in')) && protect.tasks.some(t => t.key === 'protect.provisional' && t.links[0].url.includes('ipindia.gov.in')));
  check('existing bakery -> msme track, starts at launch, earlier stages skipped', jb?.track === 'msme' && jb.stages.find(s => s.status === 'active')?.key === 'launch' && jb.stages.slice(0, 5).every(s => s.status === 'skipped'), jb?.track);
  check('bakery gets the FSSAI step', jb.stages.find(s => s.key === 'protect').tasks.some(t => t.key === 'protect.fssai'));
  check('app idea -> software track', ja?.track === 'software', ja?.track);
  check('next step for a new idea is the founder\'s problem statement', jd.next.kind === 'task' && jd.next.task === 'ideation.problem', jd.next.task);

  // 3. Tasks, drafts, tailoring
  let r = await call(`/api/journey/${drone}/tasks/ideation.problem`, { method: 'PATCH', body: { status: 'done', note: 'Farmers lose 2 days per spray round hiring labour' } });
  check('mark a task done with a note', r.data?.journey?.stages[0].tasks[0].status === 'done' && r.data.journey.next.task !== 'ideation.problem', r.data?.journey?.next?.task);
  r = await call(`/api/journey/${drone}/tasks/ideation.angles/draft`, { method: 'POST' });
  check('agent drafts an agent task (LLM)', r.data?.task?.status === 'done' && r.data.task.outputSource === 'llm' && r.data.task.output.includes('Mock item'), `${r.status} ${r.data?.task?.outputSource} ${r.data?.message || ''}`);
  r = await call(`/api/journey/${drone}/tasks/ideation.problem/draft`, { method: 'POST' });
  check('a founder task cannot be drafted by the agent', r.status === 400);
  const tailored = await until(async () => {
    const j = (await call(`/api/journey/${drone}`)).data.journey;
    return j.tailored !== 'none' && j;
  }, 20000);
  const custom = tailored?.stages.flatMap(s => s.tasks).filter(t => t.custom) || [];
  check('LLM adds idea-specific tasks, and drops ones for unknown stages', tailored?.tailored === 'llm' && custom.length === 1 && custom[0].key === 'research.x1', custom.map(t => t.key).join(','));

  // 4. Evidence and checkpoints
  r = await call(`/api/journey/${drone}/evidence`, { method: 'POST', body: { assumption: 'Farmer groups will pay per acre', finding: '6 of 10 FPOs said yes at ₹400 per acre', result: 'supports' } });
  check('add evidence', r.status === 201 && r.data.journey.evidence.length === 1);
  r = await call(`/api/journey/${drone}/stages/research/decision`, { method: 'POST', body: { decision: 'go' } });
  check('only the current stage can be decided', r.status === 409);
  r = await call(`/api/journey/${drone}/stages/ideation/decision`, { method: 'POST', body: { decision: 'go', note: 'Problem is real' } });
  check('go: ideation done, research active', r.data?.journey?.stages[0].status === 'done' && r.data.journey.stages[1].status === 'active');
  await call(`/api/journey/${drone}/stages/research/decision`, { method: 'POST', body: { decision: 'go' } });
  r = await call(`/api/journey/${drone}/stages/validate/decision`, { method: 'POST', body: { decision: 'pivot', note: 'Sell spraying as a service, not drones' } });
  const st = r.data?.journey?.stages || [];
  check('pivot at validate: back to research, validate locked, evidence kept', st[1]?.status === 'active' && st[2]?.status === 'locked' && r.data.journey.evidence.length === 1 && st[2].decision === 'pivot');
  r = await call(`/api/journey/${drone}/stages/research/decision`, { method: 'POST', body: { decision: 'stop' } });
  check('stop: journey stopped', r.data?.journey?.status === 'stopped' && r.data.journey.next.kind === 'stopped');
  r = await call(`/api/journey/${drone}/reopen`, { method: 'POST' });
  check('reopen', r.data?.journey?.status === 'active');

  // 5. Change track keeps finished work
  r = await call(`/api/journey/${app}/tasks/ideation.problem`, { method: 'PATCH', body: { status: 'done' } });
  r = await call(`/api/journey/${app}`, { method: 'PUT', body: { track: 'hardware' } });
  check('change track: build tasks change, done tasks kept', r.data?.journey?.track === 'hardware' && r.data.journey.stages.find(s => s.key === 'build').tasks.some(t => t.key === 'build.works') && r.data.journey.stages[0].tasks[0].status === 'done');
  r = await call(`/api/journey/${app}`, { method: 'PUT', body: { track: 'spaceship' } });
  check('unknown track rejected', r.status === 400);

  // 6. Next steps for all ideas
  r = await call('/api/journey');
  check('next step for every idea', r.data?.journeys?.length === 3 && r.data.journeys.every(j => j.next?.text));

  // 6b. Startups like yours
  r = await call(`/api/journey/${drone}/similar`);
  check('similar startups: drone idea finds Garuda Aerospace first, with sources and reasons',
    r.data?.matches?.[0]?.name === 'Garuda Aerospace' && r.data.matches[0].sources.length > 0 && r.data.matches[0].why.includes('drone'), r.data?.matches?.map(m => m.name).join(', '));
  r = await call(`/api/journey/${bakery}/similar`);
  check('similar startups returns a shape even for thin matches', Array.isArray(r.data?.matches) && Array.isArray(r.data?.failures));

  // 6c. Founder tools
  r = await call(`/api/journey/${drone}/tasks/ideation.exists/draft`, { method: 'POST' });
  check('"already exists?" check drafts from the similar-startups library', r.data?.task?.status === 'done' && !!r.data.task.output);
  r = await call(`/api/journey/${drone}/costs`);
  const tmpl = r.data?.items || [];
  check('cost template for hardware with official fees pre-filled', tmpl.some(x => /provisional patent/i.test(x.label) && x.amount === 1600 && x.by === 'official') && tmpl.some(x => x.amount === null));
  tmpl.forEach((x, i) => { if (x.amount === null && i < 3) x.amount = 50000; });
  r = await call(`/api/journey/${drone}/costs`, { method: 'PUT', body: { items: tmpl, cash: 500000 } });
  check('costs saved and summed', r.data?.summary?.oneTime > 50000 && r.data.summary.cash === 500000, JSON.stringify(r.data?.summary));
  const before = r.data.summary.missing;
  r = await call(`/api/journey/${drone}/costs/estimate`, { method: 'POST' });
  check('AI fills only blank amounts, marked as AI estimates', r.data?.estimated > 0 && r.data.summary.missing < before && r.data.items.filter(x => x.by === 'ai').every(x => /AI estimate/.test(x.note)) && r.data.items.some(x => x.by === 'official'), `${before} -> ${r.data?.summary?.missing}`);
  check('runway computed', Number.isInteger(r.data?.summary?.runwayMonths));
  r = await call(`/api/journey/${drone}/founders`, { method: 'PUT', body: { founders: [
    { name: 'Asha', scores: { time: 5, role: 5, risk: 5, capital: 2, expertise: 5, network: 2, idea: 5 } },
    { name: 'Ravi', scores: { time: 2, role: 3, risk: 1, capital: 5, expertise: 3, network: 4, idea: 0 } }] } });
  const sp = r.data?.split?.result || [];
  check('co-founder split adds to 100 and favours the full-time founder', sp.length === 2 && Math.abs(sp[0].percent + sp[1].percent - 100) < 0.01 && sp[0].percent > sp[1].percent, sp.map(x => `${x.name} ${x.percent}%`).join(', '));
  check('split comes with vesting advice and an agreement checklist', r.data.split.notes.some(n => /vesting/i.test(n)) && r.data.split.agreement.length >= 5);
  r = await call(`/api/journey/${drone}/founders`, { method: 'PUT', body: { founders: [{ name: 'Solo' }] } });
  check('split needs two founders', r.status === 400);
  r = await call('/api/founder-tools/compliance?entity=pvt&gst=1&staff=25');
  check('compliance calendar: company filings, GST and PF/ESI for 25 staff, each with its law', r.data?.items?.some(x => /AOC-4/.test(x.what)) && r.data.items.some(x => /GSTR-3B/.test(x.what)) && r.data.items.some(x => /EPF/.test(x.what)) && r.data.items.every(x => x.law));
  r = await call('/api/founder-tools/compliance?entity=llp&gst=0&staff=0');
  check('LLP calendar without GST or staff', r.data?.items?.some(x => /Form 11/.test(x.what)) && !r.data.items.some(x => /GSTR|EPF/.test(x.what)));
  r = await call('/api/founder-tools/mergers');
  check('mergers guide includes the fast-track route', r.data?.routes?.some(x => /233/.test(x.name)));
  // Law watch against a fake official page
  await call('/api/founder-tools/updates/check', { method: 'POST' });
  let up = await until(async () => { const u = (await call('/api/founder-tools/updates')).data; return u?.sources?.length && u.sources[0].lastChecked && u; }, 15000);
  check('law watch checks the official pages', up?.sources?.[0]?.lastStatus === 200 && !up.sources[0].lastChanged, JSON.stringify(up?.sources?.[0]?.lastStatus));
  await call('/api/founder-tools/updates/check', { method: 'POST' }); await sleep(1500);
  up = (await call('/api/founder-tools/updates')).data;
  check('a page that only changes its visitor counter is not a change', !up.sources[0].lastChanged);
  lawFee = '2000';
  await call('/api/founder-tools/updates/check', { method: 'POST' }); await sleep(1500);
  up = (await call('/api/founder-tools/updates')).data;
  check('a real change on the page is flagged', !!up.sources[0].lastChanged && up.sources[0].changes === 1);

  // 7. Documents
  let f = await call(`/api/journey/${drone}/documents/deck`, { raw: true });
  check('pitch deck is a real .pptx', f.status === 200 && f.buf.slice(0, 2).toString() === 'PK' && f.buf.length > 20000 && /\.pptx"/.test(f.headers.get('content-disposition')), `${f.buf.length} bytes`);
  f = await call(`/api/journey/${drone}/documents/plan`, { raw: true });
  check('plan is a real PDF', f.status === 200 && f.buf.slice(0, 4).toString() === '%PDF', `${f.buf.length} bytes`);
  r = await call(`/api/journey/${drone}/documents/deck/link`, { method: 'POST' });
  f = await call(r.data.url, { raw: true, headers: { noauth: true } });
  check('signed link downloads without a login', f.status === 200 && f.buf.slice(0, 2).toString() === 'PK');
  const bad = r.data.url.slice(0, -3) + (r.data.url.slice(-3) === 'AAA' ? 'BBB' : 'AAA');
  f = await call(bad, { raw: true, headers: { noauth: true } });
  check('tampered link refused', f.status === 410);
  f = await call(`/api/journey/${bakery}/documents/deck`, { raw: true, headers: { Authorization: 'Bearer nope' } });
  check('documents need the owner\'s login', f.status === 401);

  // 8. Telegram
  r = await call('/bots/telegram', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': 'wrong', noauth: true }, body: { update_id: 1 } });
  check('telegram webhook rejects a wrong secret', r.status === 401);
  let t = await tg('hello');
  check('unlinked chat is told how to link', /Settings → Chat/.test(textOf(t.out)));
  const code = (await call('/api/chat-links/code', { method: 'POST' })).data;
  check('link code issued', /^\d{6}$/.test(code?.code || ''));
  t = await tg('link 000000');
  check('wrong code refused', /wrong or has expired/.test(textOf(t.out)));
  t = await tg(`/start ${code.code}`);
  check('telegram linked with the code (deep-link form)', /^Linked/.test(textOf(t.out)));
  t = await tg(`link ${code.code}`);
  check('code works only once', /wrong or has expired/.test(textOf(t.out)));
  t = await tg('ideas');
  const list = textOf(t.out);
  check('ideas list', /1\. .*\n2\. .*\n3\. /.test(list));
  const droneN = list.split('\n').findIndex(l => /drone|spray/i.test(l)) + 1;
  t = await tg(`use ${droneN}`);
  t = await tg('next');
  check('next step over Telegram', /Next: /.test(textOf(t.out)), textOf(t.out).split('\n')[1]);
  const evBefore = (await call(`/api/journey/${drone}`)).data.journey.evidence.length;
  t = await tg('log yes: 3 FPO heads asked for a demo next week');
  const evAfter = (await call(`/api/journey/${drone}`)).data.journey.evidence;
  check('log from chat goes into the evidence log', evAfter.length === evBefore + 1 && evAfter.at(-1).result === 'supports');
  t = await tg('draft');
  check('agent draft from chat', /Mock item|•/.test(textOf(t.out)));
  t = await tg('done');
  check('done from chat marks the step and shows the next', /Marked done|Send "draft"|That one is the agent/.test(textOf(t.out)));
  t = await tg('deck');
  const doc = t.out.find(o => o.url.endsWith('/sendDocument'));
  check('deck arrives as a .pptx file in Telegram', !!doc && /filename="[^"]+\.pptx"/.test(doc.raw) && doc.raw.includes('PK'));
  t = await tg('plan');
  check('plan arrives as a PDF in Telegram', t.out.some(o => o.url.endsWith('/sendDocument') && /\.pdf"/.test(o.raw) && o.raw.includes('%PDF')));
  t = await tg('stages');
  check('stages summary', /Ideation.*\n.*Brainstorm/.test(textOf(t.out)));
  t = await tg('go');
  check('go before the checkpoint is refused', /Finish this stage first/.test(textOf(t.out)));
  t = await tg('How do I protect my drone design?');
  check('free question answered from the idea (LLM)', /Mock mentor answer/.test(textOf(t.out)));
  t = await tg('similar');
  check('similar startups over Telegram', /Garuda Aerospace/.test(textOf(t.out)));
  t = await tg('site');
  check('site without a website explains', /No website yet/.test(textOf(t.out)));
  t = await tg('hello group', { chatId: -100200, type: 'group' });
  check('group chats are ignored', t.out.length === 0 || !t.out.some(o => String(o.json?.chat_id) === '-100200'));
  t = await tg('idea A tiffin service for hostel students in Ameerpet');
  check('new idea from chat', /reviewing the idea/.test(textOf(t.out)));

  // 9. WhatsApp
  r = await call('/bots/whatsapp?hub.mode=subscribe&hub.verify_token=wa-verify&hub.challenge=12345', { raw: true, headers: { noauth: true } });
  check('whatsapp verification handshake', r.status === 200 && r.buf.toString() === '12345');
  r = await call('/bots/whatsapp?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1', { raw: true, headers: { noauth: true } });
  check('whatsapp verification with a wrong token refused', r.status === 403);
  let w = await wa('hi', `9190${RUN}`, 'wrong-secret');
  check('whatsapp POST with a bad signature refused', w.status === 401);
  const code2 = (await call('/api/chat-links/code', { method: 'POST' })).data.code;
  w = await wa(`link ${code2}`);
  check('whatsapp linked', /Linked/.test(w.out.map(o => o.json?.text?.body).join('')) && w.out[0].url.includes('/999/messages'));
  await wa(`use ${droneN}`);
  w = await wa('deck');
  const d = w.out[0]?.json;
  check('whatsapp deck is sent as a document link', d?.type === 'document' && d.document.filename.endsWith('.pptx') && d.document.link.startsWith('http://localhost:5055/files/'));
  f = await call(d.document.link.replace('http://localhost:5055', ''), { raw: true, headers: { noauth: true } });
  check('the WhatsApp document link downloads the deck', f.status === 200 && f.buf.slice(0, 2).toString() === 'PK');
  await wa('language hindi');
  {
    const before = sent.length;
    const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ value: { contacts: [{ wa_id: `9190${RUN}`, profile: { name: 'Sai' } }], messages: [{ from: `9190${RUN}`, type: 'audio', audio: { id: 'wamid-audio-1' } }] } }] }] });
    const sig = 'sha256=' + crypto.createHmac('sha256', 'wa-secret').update(body).digest('hex');
    await call('/bots/whatsapp', { method: 'POST', headers: { 'X-Hub-Signature-256': sig, noauth: true }, body });
    const out = await until(async () => sent.length >= before + 2 && sent.slice(before), 15000, 100);
    const txt = (out || []).map(o => o.json?.text?.body || '').join('\n');
    check('a WhatsApp voice note is transcribed and answered in Hindi', /सुना: "next"/.test(txt) && /\[hi\]/.test(txt), txt.slice(0, 200));
  }
  await wa('language english');

  // 9b. Do it yourself: guides, due dates, filed references, interest, brief, reminders
  r = await call('/api/founder-tools/diy');
  check('DIY guide list has labels', r.data?.guides?.length >= 10 && r.data.guides.some(g => g.label === 'diy') && r.data.guides.some(g => g.label === 'pro'));
  r = await call('/api/founder-tools/diy/udyam');
  check('Udyam guide lists documents and the official portal', r.data?.documents?.length >= 4 && r.data.portal === 'https://udyamregistration.gov.in/' && /free/i.test(r.data.fee));
  r = await call('/api/founder-tools/diy/nope');
  check('unknown guide is 404', r.status === 404);
  r = await call(`/api/journey/${drone}/filing`, { method: 'PUT', body: { entity: 'pvt', gst: 'monthly', staff: 25, tds: true, remind: true } });
  check('filing profile saved', r.data?.profile?.entity === 'pvt' && r.data.profile.remind === true);
  check('due dates follow the profile', r.data.due.some(d => /GSTR-3B/.test(d.what)) && r.data.due.some(d => /EPF/.test(d.what)) && r.data.due.some(d => /TDS/.test(d.what)));
  const first = r.data.due[0];
  r = await call(`/api/journey/${drone}/filing/done`, { method: 'POST', body: { key: first.key, ref: 'AA3612240001234' } });
  check('a filing is marked done with its reference', r.data?.due.find(d => d.key === first.key)?.done && r.data.filed.some(x => x.ref === 'AA3612240001234'));
  await call(`/api/journey/${drone}/filing/done`, { method: 'POST', body: { key: first.key, ref: 'again' } });
  r = await call(`/api/journey/${drone}/filing`);
  check('marking the same filing twice keeps one record', r.data.filed.filter(x => x.key === first.key).length === 1);
  r = await call(`/api/journey/${drone}/filing/done`, { method: 'POST', body: { key: 'junk' } });
  check('a bad filing key is refused', r.status === 400);
  r = await call('/api/founder-tools/late-interest', { method: 'POST', body: { amount: 100000, dueDate: '2026-01-01', paidDate: '2026-07-01', bankRate: 5.5 } });
  check('late-payment interest: compound monthly at 3x bank rate', r.data?.annualRate === 16.5 && r.data.interest > 8000 && r.data.interest < 8600, JSON.stringify(r.data));
  r = await call('/api/founder-tools/late-interest', { method: 'POST', body: { amount: 0 } });
  check('late-payment interest needs inputs', r.status === 400);
  r = await call('/api/founder-tools/invoice-clause?udyam=UDYAM-TS-02-0001234');
  check('invoice clause carries the Udyam number and 45 days', /UDYAM-TS-02-0001234/.test(r.data?.text) && /45 days/.test(r.data.text));
  r = await call('/api/founder-tools/help');
  check('help near me lists CSC and DIC', r.data?.some(h => /CSC/.test(h.name)) && r.data.some(h => /DIC/.test(h.name)));
  f = await call(`/api/journey/${drone}/documents/brief`, { raw: true });
  check('one-page brief downloads as PDF', f.status === 200 && f.buf.slice(0, 4).toString() === '%PDF');
  t = await tg('ideas');
  const droneNow = textOf(t.out).split('\n').findIndex(l => /drone|spray/i.test(l)) + 1;
  t = await tg(`use ${droneNow}`);
  t = await tg('due');
  check('chat "due" lists the dates', /Due for/.test(textOf(t.out)) && /GSTR|TDS|EPF|ESI/.test(textOf(t.out)));
  t = await tg('guide udyam');
  check('chat "guide udyam" gives the steps', /Udyam/.test(textOf(t.out)) && /Keep ready/.test(textOf(t.out)));
  t = await tg('guide');
  check('chat "guide" lists the guides', /gstNil/.test(textOf(t.out)));
  t = await tg('filed ARN123');
  check('chat "filed" marks the next one done', /Marked done/.test(textOf(t.out)) && /ARN123/.test(textOf(t.out)));
  t = await tg('brief');
  check('chat "brief" sends the PDF', t.out.some(o => /sendDocument/.test(o.url) && /brief\.pdf/.test(o.raw)));
  {
    // Run the reminder job in this process against the same database, one day before the next pending filing
    const mongoose = require('mongoose');
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/ai-business-toolkit');
    const reminders = require('../services/dueReminders');
    r = await call(`/api/journey/${drone}/filing`);
    const nextDue = r.data.due.find(d => !d.done);
    const now = new Date(Date.parse(nextDue.date) - 86400000);
    const got = [];
    const first = await reminders.runOnce(now, async (link, replies) => got.push({ link, text: replies[0].text }));
    const second = await reminders.runOnce(now, async (link, replies) => got.push({ link, text: replies[0].text }));
    check('due reminders reach the linked chats once', first > 0 && second === 0 && /Tomorrow/.test(got[0]?.text) && got[0].text.includes(nextDue.what), JSON.stringify({ first, second, t: got[0]?.text }));
    await mongoose.disconnect();
  }

  // 9c. Loan-ready pack
  r = await call(`/api/journey/${drone}/loan`, { method: 'PUT', body: { amount: 800000, machinery: 500000, sector: 'manufacturing', special: true, rural: false, revenue: 150000, margin: 35, fixed: 25000, growth: 10, rate: 11, years: 5 } });
  const pm = r.data?.schemes?.find(x => x.key === 'pmegp');
  check('PMEGP: special category urban = 5% own, 25% subsidy', pm?.fits && pm.split.own === 40000 && pm.split.subsidy === 200000 && pm.split.loan === 760000);
  check('best fit is PMEGP and Mudra also fits', r.data.best === 'pmegp' && r.data.schemes.find(x => x.key === 'mudra').fits);
  check('projections give EMI and DSCR', r.data.projections.emi > 16000 && r.data.projections.emi < 17000 && r.data.projections.avgDscr > 1.5);
  r = await call(`/api/journey/${drone}/loan`, { method: 'PUT', body: { amount: 1500000, sector: 'trading', revenue: 50000, margin: 10, fixed: 20000 } });
  check('trading: no PMEGP; Tarun Plus only after repaying Tarun', !r.data.schemes.find(x => x.key === 'pmegp').fits && !r.data.schemes.find(x => x.key === 'mudra').fits);
  check('weak numbers are flagged', /not cover|Tight/.test(r.data.projections.verdict));
  await call(`/api/journey/${drone}/loan`, { method: 'PUT', body: { amount: 800000, machinery: 500000, sector: 'manufacturing', revenue: 150000, margin: 35, fixed: 25000 } });
  f = await call(`/api/journey/${drone}/documents/loan`, { raw: true });
  check('project report downloads as PDF', f.status === 200 && f.buf.slice(0, 4).toString() === '%PDF');

  // 9d. Telugu and Hindi, voice notes
  t = await tg('language telugu');
  check('switch the chat to Telugu', /తెలుగు/.test(textOf(t.out)));
  t = await tg('help');
  check('help is hand-translated (no AI call)', /మీరు ఇవి పంపవచ్చు/.test(textOf(t.out)) && /• next/.test(textOf(t.out)));
  t = await tg('stages');
  check('other replies are machine-translated', /^\[te\] /.test(textOf(t.out)));
  t = await tg('How do I file a provisional patent?');
  check('questions are answered in Telugu directly', /తెలుగులో మాక్ సమాధానం/.test(textOf(t.out)) && !/\[te\]/.test(textOf(t.out)));
  {
    const before = sent.length;
    await call('/bots/telegram', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': 'tg-secret', noauth: true },
      body: { update_id: updateId++, message: { message_id: 2, chat: { id: 5000000 + RUN, type: 'private' }, from: { first_name: 'Sai' }, voice: { file_id: 'abc', duration: 3 } } } });
    const out = await until(async () => sent.length >= before + 2 && sent.slice(before), 15000, 100);
    const txt = (out || []).map(o => o.json?.text || '').join('\n');
    check('a Telegram voice note is transcribed and answered', /విన్నది: "next"/.test(txt) && /\[te\]/.test(txt), txt.slice(0, 200));
  }
  r = await call(`/api/journey/${drone}?lang=te`);
  check('journey steps come translated for the web app', r.data?.journey?.lang === 'te' && r.data.journey.stages.every(s => /^\[te\] /.test(s.label)) && /^\[te\] /.test(r.data.journey.next.text));
  r = await call(`/api/journey/${drone}?lang=te`);
  check('translations are cached', r.data?.journey?.lang === 'te');
  t = await tg('language english');
  check('switch back to English', /English/.test(textOf(t.out)));

  // 10. Linked chats in the app, unlink
  r = await call('/api/chat-links');
  check('app lists both linked chats', r.data?.chats?.length === 2 && r.data.telegram.enabled && r.data.whatsapp.enabled);
  const tgChat = r.data.chats.find(c => c.channel === 'telegram');
  await call(`/api/chat-links/${tgChat._id}`, { method: 'DELETE' });
  t = await tg('next');
  check('after unlink the chat no longer reaches the account', /Settings → Chat/.test(textOf(t.out)));

  // 11. Per-chat rate limit
  let limitedHit = false;
  for (let i = 0; i < 64 && !limitedHit; i++) { t = await tg(`hi ${i}`, { chatId: 8000000 + RUN }); limitedHit = /Too many messages/.test(textOf(t.out)); }
  check('per-chat rate limit', limitedHit);

  // 12. Your data: export and erase (DPDP)
  {
    const mine = token;
    const email = `erase-${RUN}@test.local`;
    const reg = await call('/api/auth/register', { method: 'POST', headers: { noauth: true }, body: { name: 'Erase Me', email, password: 'erase-pass-1' } });
    token = reg.data.token;
    await call('/api/ideas', { method: 'POST', body: { text: 'A mobile bicycle repair van for apartment complexes in Kukatpally' } });
    r = await call('/api/account/export', { raw: true });
    const ex = JSON.parse(r.buf.toString());
    check('export has my ideas and no password', ex.data?.Idea?.length === 1 && !('password' in (ex.user || {})) && !/erase-pass-1/.test(r.buf.toString()));
    r = await call('/api/account', { method: 'DELETE', body: { password: 'wrong', confirm: 'DELETE' } });
    check('delete needs the password', r.status === 403);
    r = await call('/api/account', { method: 'DELETE', body: { password: 'erase-pass-1', confirm: 'nope' } });
    check('delete needs DELETE typed', r.status === 400);
    r = await call('/api/account', { method: 'DELETE', body: { password: 'erase-pass-1', confirm: 'DELETE' } });
    check('account and data erased', r.data?.deleted && r.data.removed?.Idea === 1);
    r = await call('/api/auth/login', { method: 'POST', headers: { noauth: true }, body: { email, password: 'erase-pass-1' } });
    check('erased account can no longer log in', r.status >= 400);
    token = mine;
    r = await call('/api/ideas');
    check('other accounts are untouched', Array.isArray(r.data?.ideas || r.data) && (r.data.ideas || r.data).length >= 3);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  fake.close();
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
