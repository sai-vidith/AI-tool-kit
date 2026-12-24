const crypto = require('crypto');
const PptxGenJS = require('pptxgenjs');
const PDFDocument = require('pdfkit');
const journeyService = require('./journeyService');

/**
 * Documents on demand, built from what the workspace already knows (the idea, its analysis,
 * the journey and the evidence log). Nothing here calls the LLM, so a deck comes back in about
 * a second and never invents traction: empty sections say "[add]" for the founder to fill.
 *
 *   deck  -> pitch deck (.pptx), 9 slides
 *   plan  -> one-page plan (.pdf): stage, next steps, checklist with official links
 *
 * Signed links let the chat bot hand a file over without a login: HMAC over
 * (user, idea, kind, expiry), valid for 24 hours.
 */
const NAVY = '14213D', PERSIMMON = 'E8590C', AMBER = 'F59F00', INK = '212529', DIM = '6C757D';

function facts(idea, journey, website) {
  const a = idea.analysis || {};
  const p = a.profile || {};
  const ev = journey?.evidence || [];
  return {
    name: idea.chosenName || a.names?.[0]?.name || a.title || 'Your business',
    title: a.title || idea.text.slice(0, 60),
    problem: (journey?.stages || []).flatMap(s => s.tasks).find(t => t.key === 'ideation.problem')?.output || a.summary || idea.text,
    solution: p.description || idea.text,
    customers: p.targetAudience || '[add who your customer is]',
    offer: p.keyServices || [],
    location: p.location || '',
    industry: a.industry || '',
    risks: a.risks || [],
    recommendations: a.recommendations || [],
    evidence: ev,
    supports: ev.filter(e => e.result === 'supports').length,
    contradicts: ev.filter(e => e.result === 'contradicts').length,
    alternatives: (journey?.stages || []).flatMap(s => s.tasks).find(t => t.key === 'ideation.alternatives')?.output || '',
    market: (journey?.stages || []).flatMap(s => s.tasks).find(t => t.key === 'research.market')?.output || '',
    siteUrl: website?.status === 'published' && require('./chatBot').baseUrl() ? `${require('./chatBot').baseUrl()}/site/${website._id}` : ''
  };
}

const bullets = (arr, n = 6) => (arr.length ? arr : ['[add]']).slice(0, n).map(t => ({ text: String(t).replace(/^•\s*/, '').slice(0, 160), options: { bullet: true, breakLine: true } }));
const lines = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);

async function deck(idea, journey, website) {
  const f = facts(idea, journey, website);
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = `${f.name} pitch deck`;
  const slide = (heading) => {
    const s = pptx.addSlide();
    s.background = { color: 'FFFFFF' };
    s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.33, h: 0.12, fill: { color: PERSIMMON } });
    s.addText(heading, { x: 0.6, y: 0.4, w: 12, h: 0.8, fontSize: 30, bold: true, color: NAVY, fontFace: 'Calibri' });
    s.addText(f.name, { x: 0.6, y: 7.0, w: 8, h: 0.3, fontSize: 10, color: DIM });
    return s;
  };
  const body = (s, items, opts = {}) => s.addText(items, { x: 0.6, y: 1.4, w: opts.w || 12, h: 5.3, fontSize: 18, color: INK, valign: 'top', paraSpaceAfter: 8, fontFace: 'Calibri' });

  const t = pptx.addSlide();
  t.background = { color: NAVY };
  t.addText(f.name, { x: 0.8, y: 2.3, w: 11.5, h: 1.2, fontSize: 48, bold: true, color: 'FFFFFF', fontFace: 'Calibri' });
  t.addText(f.title, { x: 0.8, y: 3.5, w: 11.5, h: 0.8, fontSize: 22, color: AMBER });
  t.addText([f.industry, f.location].filter(Boolean).join(' · ') || ' ', { x: 0.8, y: 4.4, w: 11.5, h: 0.5, fontSize: 16, color: 'CED4DA' });

  body(slide('The problem'), [{ text: String(f.problem).slice(0, 600), options: { breakLine: true } }]);
  body(slide('Our solution'), [{ text: String(f.solution).slice(0, 500), options: { breakLine: true } }, ...(f.offer.length ? [{ text: ' ', options: { breakLine: true } }, ...bullets(f.offer)] : [])]);
  body(slide('Who it is for'), bullets([f.customers, f.location && `Starting in ${f.location}`].filter(Boolean)));
  body(slide('Market'), f.market ? bullets(lines(f.market), 7) : bullets(['[add] Customers you can reach in your first area', '[add] × what they pay × how often', 'Use the Journey tab: Research → Size the market']));
  body(slide('What customers use today'), bullets(f.alternatives ? lines(f.alternatives) : ['[add] the alternatives: habits, local providers, big brands']));
  body(slide('Evidence so far'), f.evidence.length
    ? [{ text: `${f.evidence.length} findings logged: ${f.supports} support the idea, ${f.contradicts} go against it.`, options: { breakLine: true, bold: true } },
      ...bullets(f.evidence.slice(-5).map(e => `${e.assumption}: ${e.finding}`))]
    : bullets(['[add] interviews, pre-orders or pilot results', 'Log them in the Journey tab and this slide fills itself']));
  const stage = journey?.stages?.find(s => s.status === 'active');
  const nextStages = journeyService.STAGES.slice(journeyService.STAGE_KEYS.indexOf(stage?.key || 'ideation'), journeyService.STAGE_KEYS.indexOf(stage?.key || 'ideation') + 3);
  body(slide('Plan: next 90 days'), bullets(nextStages.map(s => `${s.label}: ${s.goal}`)));
  body(slide('The ask'), bullets(['[add] what you need: money, a partner, pilot customers, mentors', '[add] what it unlocks', f.siteUrl && `Website: ${f.siteUrl}`].filter(Boolean)));
  return pptx.write({ outputType: 'nodebuffer' });
}

function plan(idea, journey) {
  const f = facts(idea, journey);
  const j = journeyService.view(journey);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `${f.name}: plan` } });
    const chunks = [];
    doc.on('data', c => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);
    doc.rect(0, 0, doc.page.width, 6).fill(`#${PERSIMMON}`);
    doc.fillColor(`#${NAVY}`).font('Helvetica-Bold').fontSize(22).text(f.name, 48, 36);
    doc.fillColor(`#${DIM}`).font('Helvetica').fontSize(10).text(`${j.trackLabel} · ${new Date().toISOString().slice(0, 10)}`);
    doc.moveDown(0.8);
    const h = s => { doc.moveDown(0.6); doc.fillColor(`#${NAVY}`).font('Helvetica-Bold').fontSize(13).text(s); doc.moveDown(0.2); doc.fillColor(`#${INK}`).font('Helvetica').fontSize(10); };
    h('Next step');
    doc.text(j.next.text + (j.next.why ? ` (${j.next.why})` : ''));
    h('Where you are');
    for (const s of j.stages) {
      const mark = s.status === 'done' ? '[done]' : s.status === 'active' ? '[now] ' : s.status === 'skipped' ? '[skip]' : '[ ]   ';
      doc.font(s.status === 'active' ? 'Helvetica-Bold' : 'Helvetica').text(`${mark} ${s.label}: ${s.done}/${s.total} tasks`);
    }
    doc.font('Helvetica');
    const active = j.stages.find(s => s.status === 'active');
    if (active) {
      h(`To do in ${active.label}`);
      for (const t of active.tasks.filter(x => x.status === 'todo').slice(0, 8)) {
        doc.text(`• ${t.title}`);
        for (const l of t.links || []) doc.fillColor('#1C7ED6').text(`   ${l.label}: ${l.url}`, { link: l.url }).fillColor(`#${INK}`);
      }
    }
    const protect = j.stages.find(s => s.key === 'protect');
    if (protect && protect !== active) {
      h('Registrations and protection');
      for (const t of protect.tasks.slice(0, 8)) doc.text(`${t.status === 'done' ? '[done]' : '[ ]'} ${t.title}${t.links?.[0] ? `  (${t.links[0].url})` : ''}`);
    }
    if (f.evidence.length) { h('Evidence log (latest)'); for (const e of f.evidence.slice(-5)) doc.text(`• ${e.assumption}: ${e.finding} (${e.result})`); }
    doc.moveDown(1).fillColor(`#${DIM}`).fontSize(8).text('Drafted by AI Business Toolkit from your workspace. Check legal and money steps with a CA or the official site before acting.');
    doc.end();
  });
}

// One page to carry to a CA, CSC or DIC: who you are, what is filed, what is due, what to ask.
function brief(idea, journey) {
  const f = facts(idea, journey);
  const diy = require('./diyGuides');
  const fl = journey.filing || {};
  const ENT = { proprietorship: 'Proprietorship', llp: 'LLP', pvt: 'Private limited company' };
  const GST = { none: 'Not registered', monthly: 'Monthly returns', qrmp: 'Quarterly (QRMP)' };
  const due = require('./dueReminders').pending(journey).slice(0, 8);
  const tasks = (journey.stages || []).flatMap(s => s.tasks);
  const open = tasks.filter(t => t.status !== 'done' && ['protect', 'launch', 'grow'].includes(t.key.split('.')[0])).slice(0, 6);
  const cost = journey.costs?.items?.length ? require('./founderTools').costSummary(journey.costs.items, journey.costs.cash) : null;
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `${f.name}: brief` } });
    const chunks = [];
    doc.on('data', c => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);
    doc.rect(0, 0, doc.page.width, 6).fill(`#${PERSIMMON}`);
    doc.fillColor(`#${NAVY}`).font('Helvetica-Bold').fontSize(20).text(`${f.name}: brief for an adviser`, 48, 36);
    doc.fillColor(`#${DIM}`).font('Helvetica').fontSize(10).text(new Date().toISOString().slice(0, 10));
    const h = s => { doc.moveDown(0.6); doc.fillColor(`#${NAVY}`).font('Helvetica-Bold').fontSize(12).text(s); doc.moveDown(0.2); doc.fillColor(`#${INK}`).font('Helvetica').fontSize(10); };
    h('The business');
    doc.text(`${f.solution}`.slice(0, 400));
    if (f.location) doc.text(`Location: ${f.location}`);
    doc.text(`Form: ${ENT[fl.entity] || ENT.proprietorship} · GST: ${GST[fl.gst] || GST.none} · Staff: ${fl.staff || 0}${fl.tds ? ' · Deducts TDS' : ''}`);
    h('Filed so far');
    const done = fl.done || [];
    if (!done.length) doc.text('Nothing recorded yet.');
    for (const d of done.slice(-8)) doc.text(`• ${d.key.split('|')[1] || d.key} (${d.key.split('|')[0]})${d.ref ? `: ref ${d.ref}` : ''}`);
    h('Due next');
    if (!due.length) doc.text('Nothing in the next month.');
    for (const d of due) doc.text(`• ${d.date}: ${d.what}`);
    h('Still to do');
    for (const t of open) doc.text(`• ${t.title}`);
    if (cost) { h('Money'); doc.text(`One-time ₹${cost.oneTime.toLocaleString('en-IN')} · Monthly ₹${cost.monthly.toLocaleString('en-IN')}${cost.runwayMonths != null ? ` · Runway ${cost.runwayMonths} months` : ''}`); }
    h('Questions for you');
    doc.text('1. Is my business form right for the next year?\n2. Which of the due filings above can I keep doing myself?\n3. Anything I have missed for my sector or state?\n4. ________________________________________');
    doc.moveDown(1).fillColor(`#${DIM}`).fontSize(8).text(`From AI Business Toolkit. Due dates are worked out from the profile above and the official sources the app lists (checked ${diy.CHECKED}); confirm before relying on them.`);
    doc.end();
  });
}

// Project report draft for a bank (PMEGP and Mudra ask for one)
function loanReport(idea, journey) {
  const f = facts(idea, journey);
  const v = require('./loanPack').view(journey.loan || {}, journey.costs);
  const q = v.input, best = v.schemes.find(s => s.key === v.best);
  const r = n => `Rs ${Math.round(n || 0).toLocaleString('en-IN')}`;
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `${f.name}: project report` } });
    const chunks = [];
    doc.on('data', c => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);
    doc.rect(0, 0, doc.page.width, 6).fill(`#${PERSIMMON}`);
    doc.fillColor(`#${NAVY}`).font('Helvetica-Bold').fontSize(20).text(`${f.name}: project report`, 48, 36);
    doc.fillColor(`#${DIM}`).font('Helvetica').fontSize(10).text(`Draft for a bank loan${best ? ` under ${best.name}` : ''} · ${new Date().toISOString().slice(0, 10)}`);
    const h = s => { doc.moveDown(0.6); doc.fillColor(`#${NAVY}`).font('Helvetica-Bold').fontSize(12).text(s); doc.moveDown(0.2); doc.fillColor(`#${INK}`).font('Helvetica').fontSize(10); };
    h('1. The business');
    doc.text(String(f.solution).slice(0, 500));
    doc.text(`Activity: ${q.sector}${f.location ? ` · Location: ${f.location}` : ''} · ${q.rural ? 'Rural' : 'Urban'} · ${q.isNew ? 'New unit' : 'Existing unit'}`);
    doc.text(`Customers: ${f.customers}`);
    h('2. Cost of the project');
    const items = (journey.costs?.items || []).filter(x => x.kind === 'one-time' && Number(x.amount) > 0);
    if (items.length) for (const x of items) doc.text(`${x.label}: ${r(x.amount)}`);
    if (q.machinery) doc.text(`of which machinery and equipment: ${r(q.machinery)}`);
    doc.font('Helvetica-Bold').text(`Total project cost: ${r(q.amount)}`).font('Helvetica');
    h('3. Means of finance');
    if (best?.split) { doc.text(`Own contribution: ${r(best.split.own)}`); if (best.split.subsidy) doc.text(`Margin money subsidy (back-ended, adjusted against the loan): ${r(best.split.subsidy)}`); doc.text(`Bank loan: ${r(best.split.loan)}`); }
    else doc.text(`Bank loan: ${r(v.loan)}`);
    doc.text(`Repayment: ${q.years} years at ${q.rate}% a year, EMI about ${r(v.projections.emi)} a month`);
    h('4. Projected profit and repayment');
    const cols = [48, 100, 175, 250, 320, 390, 460];
    const head = ['Year', 'Sales', 'Gross margin', 'Fixed costs', 'Interest', 'Net profit', 'DSCR'];
    let y = doc.y; head.forEach((t, i) => doc.font('Helvetica-Bold').text(t, cols[i], y, { width: 70 })); doc.font('Helvetica');
    for (const row of v.projections.rows) { y = doc.y + 4; [String(row.year), r(row.sales), r(row.gross), r(row.fixed), r(row.interest), r(row.profit), row.dscr == null ? '-' : String(row.dscr)].forEach((t, i) => doc.text(t, cols[i], y, { width: 70 })); }
    doc.x = 48; doc.moveDown(0.5);
    doc.text(`Average DSCR: ${v.projections.avgDscr ?? '-'}. ${v.projections.verdict}`, 48);
    doc.text(`Assumptions: sales ${r(q.revenue)} a month in year 1, growing ${q.growth}% a year; ${q.margin}% left after materials; fixed costs ${r(q.fixed)} a month; depreciation 15% on machinery.`, 48);
    if (best) { h('5. Documents to bring'); for (const d of best.docs) doc.text(`[ ] ${d}`); }
    doc.moveDown(1).fillColor(`#${DIM}`).fontSize(8).text(`${v.disclaimer} Scheme rules checked ${v.checked}. ${best ? best.source : ''}`, 48);
    doc.end();
  });
}

// ---- signed download links ----
const secret = () => process.env.FILE_LINK_SECRET || process.env.JWT_SECRET || 'dev-only-key';
function sign(userId, ideaId, kind, ttlMs = 86400000) {
  const exp = Date.now() + ttlMs;
  const payload = `${userId}.${ideaId}.${kind}.${exp}`;
  const mac = crypto.createHmac('sha256', secret()).update(payload).digest('base64url').slice(0, 32);
  return Buffer.from(`${payload}.${mac}`).toString('base64url');
}
function verify(token) {
  try {
    const [userId, ideaId, kind, exp, mac] = Buffer.from(String(token), 'base64url').toString().split('.');
    const want = crypto.createHmac('sha256', secret()).update(`${userId}.${ideaId}.${kind}.${exp}`).digest('base64url').slice(0, 32);
    if (!mac || mac.length !== want.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want))) return null;
    if (Date.now() > Number(exp)) return null;
    return { userId, ideaId, kind };
  } catch { return null; }
}

const KINDS = {
  deck: { ext: 'pptx', type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', make: deck },
  plan: { ext: 'pdf', type: 'application/pdf', make: plan },
  brief: { ext: 'pdf', type: 'application/pdf', make: brief },
  loan: { ext: 'pdf', type: 'application/pdf', make: loanReport }
};
const fileName = (name, kind) => `${String(name).replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'business'}-${kind === 'deck' ? 'pitch-deck' : kind === 'loan' ? 'project-report' : kind}.${KINDS[kind].ext}`;

async function build(kind, idea, journey, website) {
  const k = KINDS[kind];
  if (!k) throw Object.assign(new Error('Unknown document'), { status: 400 });
  const buffer = await k.make(idea, journey, website);
  return { buffer, filename: fileName(facts(idea, journey).name, kind), type: k.type };
}

module.exports = { deck, plan, brief, build, sign, verify, KINDS, facts };
