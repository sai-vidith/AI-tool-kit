const SiteKit = require('../models/SiteKit');
const Website = require('../models/Website');
const WebsiteContext = require('../models/WebsiteContext');
const PromoCampaign = require('../models/PromoCampaign');
const { generateJSON } = require('./llm');
const metrics = require('./metrics');

/**
 * The assistant on every generated site. Cheapest answer first:
 *
 *   1. rules   - intents (hours, location, contact, menu, prices, offers, booking) and the
 *                owner's FAQs, answered straight from the site's facts. No LLM, ~1 ms.
 *   2. memory  - questions the AI already answered for this site more than once.
 *   3. ai      - the LLM, given only a compact knowledge pack and this chat's short memory.
 *                Skipped when the site is over its per-minute or daily AI budget, the whole
 *                server is over its daily AI budget, or the LLM has been failing (circuit open).
 *   4. fallback- a rules answer that says what it can help with and offers to take details.
 *
 * Memory engineering (three tiers):
 *   working   - per chat: last TURNS_KEPT turns verbatim + a running list of topics (no LLM cost)
 *   episodic  - per site: the last RECENT_MAX questions, with how they were answered
 *   semantic  - per site: answers promoted from episodic memory after LEARN_AFTER repeats
 *               ("learned"), and unanswered questions collected as gaps for the owner.
 *               Learned answers the owner has not approved are dropped when the facts change.
 */
const SITE_RPM = parseInt(process.env.ASSISTANT_SITE_RPM || '40', 10);              // questions/min per site
const SITE_AI_PER_DAY = parseInt(process.env.ASSISTANT_SITE_AI_PER_DAY || '80', 10); // LLM calls/day per site
const GLOBAL_AI_PER_DAY = parseInt(process.env.ASSISTANT_GLOBAL_AI_PER_DAY || '1500', 10);
const TURNS_KEPT = 4, SESSION_TTL_MS = 30 * 60000, MAX_SESSIONS = 5000;
const RECENT_MAX = 100, LEARN_AFTER = 2, LEARNED_MAX = 40, GAPS_MAX = 30;
const PACK_MAX_CHARS = 6000; // ~1500 tokens: the whole site fits, the prompt stays cheap

const today = () => new Date().toISOString().slice(0, 10);
const STOP = new Set('a an the is are am do does did you your we our i me my to of for in on at and or can could would will please tell what whats which how about there any it this that have has with be from'.split(' '));
const tokens = s => String(s || '').toLowerCase().replace(/[^a-z0-9ऀ-ॿ\s]/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w));
const keyOf = q => [...new Set(tokens(q))].sort().join(' ');
const jaccard = (a, b) => {
  const A = new Set(a.split(' ').filter(Boolean)), B = new Set(b.split(' ').filter(Boolean));
  if (!A.size || !B.size) return 0;
  let i = 0; for (const x of A) if (B.has(x)) i++;
  return i / (A.size + B.size - i);
};

// ---------- kit and knowledge pack ----------
async function ensureKit(websiteId, userId, services = []) {
  const ctx = await WebsiteContext.findOne({ websiteId }, { plan: 1 }).lean();
  const enabled = ctx?.plan?.modules?.assistant !== false;
  const offerings = (services || []).slice(0, 12).map(s => ({
    name: String(s.title || s.name || s).slice(0, 60), description: String(s.description || '').slice(0, 200), price: ''
  })).filter(o => o.name);
  const existing = await SiteKit.findOne({ websiteId });
  if (existing) {
    if (!existing.offerings.length && offerings.length) { existing.offerings = offerings; await existing.save(); }
    return existing;
  }
  return SiteKit.create({ websiteId, userId, enabled, offerings, usage: { day: today() } });
}

async function getKit(websiteId) {
  let kit = await SiteKit.findOne({ websiteId });
  if (kit) return kit;
  const ctx = await WebsiteContext.findOne({ websiteId }, { userId: 1, 'websiteAgent.generatedContent.structure.services': 1 }).lean();
  if (!ctx) return null;
  return ensureKit(websiteId, ctx.userId, ctx.websiteAgent?.generatedContent?.structure?.services || []);
}

// Context engineering: build the facts once, cache them, and send the LLM only this.
const packCache = new Map(); // websiteId -> { at, pack }
const PACK_TTL_MS = 60000;
function invalidate(websiteId) { packCache.delete(String(websiteId)); }

async function getPack(websiteId) {
  const key = String(websiteId);
  const hit = packCache.get(key);
  if (hit && Date.now() - hit.at < PACK_TTL_MS) return hit.pack;
  const [site, kit, ctx, promo] = await Promise.all([
    Website.findById(websiteId, { businessInfo: 1, status: 1 }).lean(),
    getKit(websiteId),
    WebsiteContext.findOne({ websiteId }, { businessContext: 1 }).lean(),
    PromoCampaign.findOne({ websiteId, bannerOn: true }).lean()
  ]);
  if (!site || !kit) return null;
  const bc = ctx?.businessContext || {};
  const desc = String(bc.description || site.businessInfo?.description || '');
  const located = (desc.match(/Located in ([^.]+)/i) || [])[1] || '';
  const f = kit.facts || {};
  const offerValid = promo && (!promo.validTill || new Date(promo.validTill).getTime() + 86400000 > Date.now());
  const pack = {
    websiteId: key,
    enabled: kit.enabled !== false,
    name: bc.name || site.businessInfo?.name || 'this business',
    industry: bc.industry || site.businessInfo?.industry || '',
    description: desc.replace(/Located in [^.]+\.?/i, '').trim().slice(0, 400),
    address: f.address || located,
    hours: f.hours || '', phone: f.phone || '', whatsapp: f.whatsapp || '', email: f.email || '',
    delivery: f.delivery || '', booking: f.booking || '', extra: f.extra || '',
    offer: offerValid ? {
      line: String(promo.copy?.offerLine || promo.offer).trim(),
      till: promo.validTill ? new Date(promo.validTill).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''
    } : null,
    offerings: (kit.offerings || []).map(o => ({ name: o.name, price: o.price || '', description: o.description || '', category: o.category || '' })),
    faqs: [
      ...(kit.faqs || []).map(x => ({ q: x.q, a: x.a, key: keyOf(x.q), from: 'owner' })),
      ...(kit.learned || []).map(x => ({ q: x.q, a: x.a, key: x.key, from: 'learned', approved: x.approved }))
    ]
  };
  pack.text = packText(pack);
  pack.tokens = Math.ceil(pack.text.length / 4);
  packCache.set(key, { at: Date.now(), pack });
  if (packCache.size > 2000) packCache.delete(packCache.keys().next().value);
  return pack;
}

function packText(p) {
  const lines = [
    `BUSINESS: ${p.name}${p.industry ? ` (${p.industry})` : ''}. ${p.description}`,
    p.address && `LOCATION: ${p.address}`,
    p.hours && `HOURS: ${p.hours}`,
    [p.phone && `phone ${p.phone}`, p.whatsapp && `WhatsApp ${p.whatsapp}`, p.email && `email ${p.email}`].filter(Boolean).length &&
      `CONTACT: ${[p.phone && `phone ${p.phone}`, p.whatsapp && `WhatsApp ${p.whatsapp}`, p.email && `email ${p.email}`].filter(Boolean).join(', ')}`,
    p.delivery && `DELIVERY: ${p.delivery}`,
    p.booking && `BOOKING/ORDERS: ${p.booking}`,
    p.offer && `CURRENT OFFER: ${p.offer.line}${p.offer.till ? ` (till ${p.offer.till})` : ''}`,
    p.extra && `OTHER: ${p.extra}`
  ].filter(Boolean);
  let menu = p.offerings.map(o => `- ${o.name}${o.price ? ` — ${o.price}` : ' — price on request'}${o.description ? `: ${o.description.slice(0, 90)}` : ''}`);
  const faqs = p.faqs.filter(x => x.from === 'owner' || x.approved).slice(0, 15).map(x => `Q: ${x.q}\nA: ${x.a}`);
  let text = [...lines, menu.length && `MENU / SERVICES:\n${menu.join('\n')}`, faqs.length && `FAQ:\n${faqs.join('\n')}`].filter(Boolean).join('\n');
  // Over budget: drop item descriptions first, then the tail of the menu
  if (text.length > PACK_MAX_CHARS) {
    menu = p.offerings.map(o => `- ${o.name}${o.price ? ` — ${o.price}` : ''}`);
    text = [...lines, `MENU / SERVICES:\n${menu.join('\n')}`, faqs.length && `FAQ:\n${faqs.join('\n')}`].filter(Boolean).join('\n');
  }
  return text.slice(0, PACK_MAX_CHARS);
}

// ---------- rules ----------
const R = {
  greet: /^(hi+|hello|hey|namaste|hola|good (morning|afternoon|evening)|yo)\b/,
  thanks: /\b(thanks|thank you|thx|ok thanks|great|cool)\b/,
  hours: /\b(open|opens|opening|close|closes|closing|timings?|time|hours|working days|(mon|tues|wednes|thurs|fri|satur|sun)day|weekends?|holiday|today|now)\b/,
  location: /\b(where|address|location|located|direction|directions|map|reach|landmark|branch)\b/,
  contact: /\b(phone|call|number|contact|whatsapp|email|mail|mobile)\b/,
  delivery: /\b(deliver|delivery|home delivery|ship|shipping|swiggy|zomato|takeaway|take away|pickup|parcel)\b/,
  booking: /\b(book|booking|reserve|reservation|appointment|slot|table|order|enquire|enquiry|quote)\b/,
  offer: /\b(offer|offers|discount|deal|deals|promo|coupon|sale|festival|cashback)\b/,
  price: /\b(price|prices|cost|costs|how much|rate|rates|charges?|fee|fees|rs|inr|rupees|budget|cheap|expensive)\b|₹/,
  menu: /\b(menu|services|service list|what do you (sell|offer|have|do|serve)|items|dishes|products|catalog|options|specials?)\b/,
  human: /\b(talk to|speak to|human|real person|owner|manager|complain|complaint)\b/
};

function money(p) {
  const priced = p.offerings.filter(o => o.price);
  return priced;
}
function contactLine(p) {
  const bits = [p.phone && `call ${p.phone}`, p.whatsapp && `WhatsApp ${p.whatsapp}`, p.email && `email ${p.email}`].filter(Boolean);
  return bits.length ? bits.join(', ') : 'leave your name and number here and we will get back to you';
}
function matchItems(q, p) {
  const t = String(q).toLowerCase();
  const qt = new Set(tokens(q));
  const hit = w => qt.has(w) || qt.has(w.replace(/s$/, '')) || qt.has(w + 's');
  // Score each item by how many of its name words the question uses, keep only the best:
  // "how much is mutton biryani" -> Mutton Dum Biryani, not every biryani on the menu
  const scored = p.offerings.map(o => {
    const name = o.name.toLowerCase();
    const nt = tokens(name).filter(w => w.length >= 3 && !/^\d+$/.test(w));
    return { o, s: t.includes(name) ? 100 : nt.filter(hit).length };
  }).filter(x => x.s > 0);
  const best = Math.max(0, ...scored.map(x => x.s));
  return scored.filter(x => x.s === best).map(x => x.o).slice(0, 4);
}
// Answer from a sentence of the owner's free-text facts that shares a real word with the question
// ("is there parking" -> "Valet parking available.")
function factSentence(q, p) {
  const qt = tokens(q).filter(w => w.length > 3 && !INTENT_WORDS.has(w));
  if (!qt.length) return null;
  const sentences = [p.extra, p.delivery, p.booking].filter(Boolean).flatMap(x => x.split(/(?<=[.!?])\s+/));
  // at least half of the question's real words must appear in the sentence
  return sentences.find(sn => { const st = new Set(tokens(sn)); return qt.filter(w => st.has(w) || st.has(w.replace(/s$/, ''))).length / qt.length >= 0.5; }) || null;
}
// Owner FAQ match: Jaccard, or the FAQ's words almost all present in the question (at least 2)
function faqScore(k, fk) {
  const A = new Set(k.split(' ').filter(Boolean)), B = fk.split(' ').filter(Boolean);
  const shared = B.filter(w => A.has(w)).length;
  return Math.max(jaccard(k, fk), shared >= 2 ? shared / B.length : 0);
}
const itemLine = o => `${o.name}${o.price ? ` — ${o.price}` : ''}${o.description ? `: ${o.description}` : ''}`;

function ruleAnswer(q, p) {
  const t = String(q).toLowerCase().trim();
  const n = tokens(q).length;
  const has = k => R[k].test(t);
  const out = (intent, answer, extra = {}) => ({ intent, answer, ...extra });

  if (has('greet') && n <= 4) return out('greeting', `Hi! I'm the assistant for ${p.name}. Ask me about our menu and prices, opening hours, location or current offers.`);
  if (has('thanks') && n <= 4) return out('thanks', 'You are welcome! Anything else I can help with?');

  // The owner's own FAQs win over everything else
  const k = keyOf(q);
  const faq = p.faqs.filter(x => x.from === 'owner').map(x => ({ x, s: faqScore(k, x.key) })).sort((a, b) => b.s - a.s)[0];
  if (faq && faq.s >= 0.6) return out('faq', faq.x.a);

  const items = matchItems(q, p);
  if (items.length && (has('price') || n <= 3 || /do you (have|sell|serve|make|do)|what is in|what's in|tell me about/.test(t))) {
    const missing = items.filter(o => !o.price);
    return out('item', items.map(itemLine).join('\n') + (missing.length ? `\nFor the price of ${missing.map(o => o.name).join(', ')}, ${contactLine(p)}.` : ''));
  }
  const fact = factSentence(q, p);
  if (fact) return out('fact', fact);

  if (has('offer')) return out('offer', p.offer ? `Current offer: ${p.offer.line}${p.offer.till ? ` (till ${p.offer.till})` : ''}.` : `There is no special offer running right now. ${p.offerings.length ? 'Ask me for the menu and prices.' : ''}`.trim());
  if (has('price') || has('menu')) {
    if (!p.offerings.length) return null;
    const priced = money(p);
    const list = p.offerings.slice(0, 12).map(o => `• ${o.name}${o.price ? ` — ${o.price}` : ''}`).join('\n');
    return out('menu', `Here is what ${p.name} offers:\n${list}${priced.length < p.offerings.length ? `\nFor prices not listed, ${contactLine(p)}.` : ''}`, { showMenu: true });
  }
  if (has('hours')) return p.hours ? out('hours', `We are open ${p.hours}.`) : out('hours', `I don't have the opening hours yet. Please ${contactLine(p)}.`, { gap: true });
  if (has('delivery')) return p.delivery ? out('delivery', p.delivery) : null;
  if (has('location')) return p.address ? out('location', `You can find us at ${p.address}.${p.phone ? ` Call ${p.phone} for directions.` : ''}`) : null;
  if (has('contact') || has('human')) return out('contact', `You can reach ${p.name}: ${contactLine(p)}.`, { suggestEnquiry: true });
  if (has('booking')) return out('booking', p.booking ? `${p.booking}` : `To book or order, ${contactLine(p)}.`, { suggestEnquiry: true });
  return null;
}

// A keyword intent is only trusted when the question is mostly about that intent.
// "Can I get a refund if delivery is late?" mentions delivery but is about refunds: two or more
// words that are neither intent words nor anywhere in the site's facts make the rule answer weak,
// so memory and the AI get the first try and the rule answer is kept as the fallback.
var INTENT_WORDS = new Set(Object.values(R).flatMap(re => re.source.replace(/\\b|[()?^|\\\\]/g, ' ').split(/\s+/)).filter(Boolean)
  .concat('get want need know like much many show see give send'.split(' ')));
function isWeak(q, p, rule) {
  if (['greeting', 'thanks', 'item', 'faq', 'menu', 'fact'].includes(rule.intent)) return false;
  const vocab = p._vocab || (p._vocab = new Set(tokens(p.text)));
  const unknown = tokens(q).filter(w => !INTENT_WORDS.has(w) && !vocab.has(w) && !vocab.has(w.replace(/s$/, '')) && w.length > 2);
  return unknown.length >= 2;
}

function fallback(p, reason) {
  return {
    intent: 'fallback', reason,
    answer: `I can't answer that one right now. I can help with ${[p.offerings.length && 'the menu and prices', 'opening hours', 'our location', 'current offers'].filter(Boolean).join(', ')}. Or leave your name and number and ${p.name} will get back to you.`,
    suggestEnquiry: true
  };
}

// ---------- limits ----------
const siteWindows = new Map(); // websiteId -> { start, n }
function overSiteRate(id) {
  const now = Date.now();
  const w = siteWindows.get(id);
  if (!w || now - w.start > 60000) { siteWindows.set(id, { start: now, n: 1 }); return false; }
  w.n++;
  return w.n > SITE_RPM;
}
const globalAI = { day: today(), n: 0 };
const breaker = { fails: 0, openUntil: 0 }; // 3 failures in a row -> no LLM for 60 s
function aiAllowed(kit) {
  if (globalAI.day !== today()) { globalAI.day = today(); globalAI.n = 0; }
  if (Date.now() < breaker.openUntil) return 'ai-circuit-open';
  if (!process.env.GROQ_API_KEY) return 'ai-not-configured';
  if (globalAI.n >= GLOBAL_AI_PER_DAY) return 'server-daily-ai-budget';
  const used = kit.usage?.day === today() ? kit.usage.llm || 0 : 0;
  if (used >= SITE_AI_PER_DAY) return 'site-daily-ai-budget';
  return null;
}

async function bump(websiteId, field) {
  const d = today();
  const r = await SiteKit.updateOne({ websiteId, 'usage.day': d }, { $inc: { [`usage.${field}`]: 1, 'totals.questions': field === 'enquiries' ? 0 : 1 } });
  if (!r.matchedCount) {
    await SiteKit.updateOne({ websiteId }, { $set: { usage: { day: d, rules: 0, memory: 0, llm: 0, fallback: 0, limited: 0, enquiries: 0, [field]: 1 } }, $inc: { 'totals.questions': field === 'enquiries' ? 0 : 1 } });
  }
  metrics.inc(`assistant_${field}`);
}

// ---------- working memory ----------
const sessions = new Map(); // `${websiteId}:${sessionId}` -> { at, turns:[{role,content}], topics:Set }
function session(websiteId, sessionId) {
  const k = `${websiteId}:${String(sessionId || 'anon').slice(0, 64)}`;
  let s = sessions.get(k);
  if (!s || Date.now() - s.at > SESSION_TTL_MS) { s = { turns: [], topics: new Set() }; sessions.set(k, s); }
  s.at = Date.now();
  if (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value); // oldest first
  return s;
}
function remember(s, q, a, intent, items = []) {
  s.turns.push({ role: 'user', content: q.slice(0, 300) }, { role: 'assistant', content: a.slice(0, 400) });
  if (intent && !['greeting', 'thanks', 'fallback', 'ai'].includes(intent)) s.topics.add(intent);
  for (const i of items) s.topics.add(i.name);
  // Compress: keep the last TURNS_KEPT exchanges verbatim; older ones survive only as topics
  while (s.turns.length > TURNS_KEPT * 2) s.turns.shift();
}

// ---------- episodic + semantic memory ----------
async function recordQuestion(kit, q, source, answered, aiAnswer) {
  const key = keyOf(q);
  if (!key) return;
  const recent = (kit.recent || []).filter(r => r.key === key || jaccard(r.key, key) >= 0.8);
  const update = { $push: { recent: { $each: [{ key, q: q.slice(0, 200), source, answered, at: new Date() }], $slice: -RECENT_MAX } } };
  await SiteKit.updateOne({ _id: kit._id }, update);
  if (aiAnswer && answered && recent.length + 1 >= LEARN_AFTER) {
    const exists = (kit.learned || []).find(l => l.key === key);
    if (exists) await SiteKit.updateOne({ _id: kit._id, 'learned.key': key }, { $inc: { 'learned.$.hits': 1 } });
    else await SiteKit.updateOne({ _id: kit._id }, { $push: { learned: { $each: [{ q: q.slice(0, 200), key, a: aiAnswer.slice(0, 600), hits: recent.length + 1, at: new Date() }], $slice: -LEARNED_MAX } } });
    invalidate(kit.websiteId);
    metrics.inc('assistant_learned');
  }
  if (!answered) {
    const gap = (kit.gaps || []).find(g => jaccard(keyOf(g.q), key) >= 0.6);
    if (gap) await SiteKit.updateOne({ _id: kit._id, 'gaps._id': gap._id }, { $inc: { 'gaps.$.count': 1 }, $set: { 'gaps.$.at': new Date() } });
    else await SiteKit.updateOne({ _id: kit._id }, { $push: { gaps: { $each: [{ q: q.slice(0, 200), count: 1, at: new Date() }], $slice: -GAPS_MAX } } });
  }
}

// ---------- the LLM step ----------
async function aiAnswer(p, s, q) {
  const contact = contactLine(p);
  const system = `You are the website assistant for ${p.name}. Answer the visitor using ONLY the FACTS below.
- If the FACTS do not contain the answer, set "answerable": false and say you are not sure, then suggest: ${contact}.
- Never invent prices, timings, offers, addresses or policies. Keep it under 3 short sentences. Reply in the visitor's language.
- Return JSON: {"answer": "...", "answerable": true|false}
FACTS:
${p.text}${s.topics.size ? `\nEARLIER IN THIS CHAT the visitor asked about: ${[...s.topics].slice(-8).join(', ')}` : ''}`;
  return generateJSON({
    task: 'site-assistant', system, prompt: q.slice(0, 500), messages: s.turns.slice(-TURNS_KEPT * 2),
    requiredKeys: ['answer'], temperature: 0.2, maxTokens: 300, maxAttempts: 2, timeoutMs: 12000, max429WaitMs: 1500
  });
}

async function ask({ websiteId, sessionId, message, owner = false }) {
  const q = String(message || '').trim().slice(0, 500);
  const pack = await getPack(websiteId);
  if (!pack) return { status: 404, body: { message: 'Site not found' } };
  if (!pack.enabled && !owner) return { status: 403, body: { message: 'The assistant is switched off for this site.' } };
  if (!q) return { status: 400, body: { message: 'Ask a question.' } };
  const kit = await getKit(websiteId);
  const s = session(websiteId, sessionId);
  const t0 = Date.now();
  const reply = (source, r, extra = {}) => {
    remember(s, q, r.answer, r.intent || source, matchItems(q, pack));
    metrics.observe('assistant_ms', Date.now() - t0);
    return { status: 200, body: { answer: r.answer, source, intent: r.intent || source, showMenu: !!r.showMenu, suggestEnquiry: !!r.suggestEnquiry, ms: Date.now() - t0, ...extra } };
  };

  // 1. rules
  const rule = ruleAnswer(q, pack);
  if (rule && !rule.gap && isWeak(q, pack, rule)) rule.weak = true;
  if (rule && !rule.gap && !rule.weak) {
    bump(websiteId, 'rules').catch(() => {});
    recordQuestion(kit, q, 'rules', true).catch(() => {});
    return reply('rules', rule);
  }
  // 2. memory (answers the AI gave before, promoted after repeats)
  const k = keyOf(q);
  const mem = pack.faqs.filter(x => x.from === 'learned').map(x => ({ x, s: x.key === k ? 1 : jaccard(k, x.key) })).sort((a, b) => b.s - a.s)[0];
  if (mem && mem.s >= 0.6) {
    bump(websiteId, 'memory').catch(() => {});
    SiteKit.updateOne({ _id: kit._id, 'learned.key': mem.x.key }, { $inc: { 'learned.$.hits': 1 } }).catch(() => {});
    return reply('memory', { answer: mem.x.a, intent: 'learned' });
  }
  // 3. AI, if the budgets and the circuit breaker allow
  const busy = overSiteRate(String(websiteId));
  const blocked = busy ? 'site-busy' : aiAllowed(kit);
  if (!blocked) {
    globalAI.n++;
    bump(websiteId, 'llm').catch(() => {});
    const r = await aiAnswer(pack, s, q);
    if (r.ok) {
      breaker.fails = 0;
      const answerable = r.data.answerable !== false;
      recordQuestion(kit, q, 'ai', answerable, String(r.data.answer)).catch(() => {});
      return reply('ai', { answer: String(r.data.answer).slice(0, 800), intent: 'ai', suggestEnquiry: !answerable });
    }
    if (++breaker.fails >= 3) { breaker.openUntil = Date.now() + 60000; breaker.fails = 0; metrics.inc('assistant_circuit_open'); }
  } else if (busy) bump(websiteId, 'limited').catch(() => {});
  // 4. fallback
  bump(websiteId, 'fallback').catch(() => {});
  recordQuestion(kit, q, 'fallback', false).catch(() => {});
  if (rule?.weak) { // the AI could not help, so the closest rule answer is better than nothing
    bump(websiteId, 'rules').catch(() => {});
    return reply('rules', rule, { degraded: blocked || 'ai-failed' });
  }
  return reply('fallback', rule?.gap ? { ...rule, suggestEnquiry: true } : fallback(pack, blocked || 'ai-failed'), { degraded: blocked || 'ai-failed' });
}

const stats = () => ({ sessions: sessions.size, globalAIToday: globalAI.n, globalAIBudget: GLOBAL_AI_PER_DAY, siteAIBudget: SITE_AI_PER_DAY, siteRPM: SITE_RPM, circuitOpen: Date.now() < breaker.openUntil });

module.exports = { ask, ensureKit, getKit, getPack, invalidate, ruleAnswer, keyOf, jaccard, bump, stats, LIMITS: { SITE_RPM, SITE_AI_PER_DAY, GLOBAL_AI_PER_DAY } };
