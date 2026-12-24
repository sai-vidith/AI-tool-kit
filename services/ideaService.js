const Idea = require('../models/Idea');
const { generateJSON } = require('./llm');
const metrics = require('./metrics');

/**
 * Idea analysis: runs in the background, before (and independent of) any website build.
 *
 *   POST /api/ideas  -> Idea{status:'queued'}  -> 202 straight away
 *   worker           -> claims queued ideas (atomic findOneAndUpdate), at most IDEA_CONCURRENCY at once
 *                    -> rules first (instant verdict for clear cases and harmful ideas)
 *                    -> LLM for names, recommendations, risks and questions
 *                    -> rules-only result if the LLM is down, marked source:'rules'
 *
 * The verdict decides what gets built:
 *   business      -> website + images + marketing plan + campaigns + assistant + audit
 *   website-only  -> website + images + audit (a portfolio, an event, a club: no marketing plan)
 *   needs-info    -> ask the questions first; the owner can still build
 *   rejected      -> nothing is built (illegal or harmful)
 */
const CONCURRENCY = parseInt(process.env.IDEA_CONCURRENCY || '2', 10);
const LEASE_MS = parseInt(process.env.IDEA_LEASE_MS || '180000', 10);
const MAX_ATTEMPTS = 3;

const INDUSTRIES = {
  Restaurant: /restaurant|biryani|food|meals?|kitchen|dhaba|catering|tiffin|cloud kitchen|eatery|thali/,
  Cafe: /\bcaf[eé]\b|coffee|tea stall|chai|juice|smoothie/,
  Bakery: /bak(e|ery|ing)|cakes?|pastr|cookies|bread|cupcake/,
  Grocery: /grocer|kirana|supermarket|vegetable|fruits? shop|organic store/,
  Healthcare: /clinic|doctor|dental|dentist|physio|hospital|diagnostic|health ?care|ayurved|homeo/,
  Pharmacy: /pharmac|chemist|medical store/,
  Fitness: /gym|fitness|yoga|zumba|crossfit|personal train|pilates/,
  Beauty: /salon|beauty|spa|parlou?r|makeup|nail|barber|grooming/,
  Tailoring: /tailor|boutique|stitch|alteration/,
  'Fashion Retail': /cloth|apparel|fashion|saree|garment|footwear|shoes/,
  Education: /tuition|coaching|tutor|classes|academy|school|course|teach|training institute/,
  Childcare: /daycare|creche|play ?school|childcare|preschool/,
  'Electronics Repair': /repair|mobile service|laptop|electronics|phone service/,
  Automotive: /\bcar\b|bike|garage|mechanic|auto|vehicle|tyre/,
  'Interior Design': /interior|furniture|decor|carpentr|modular kitchen/,
  Photography: /photograph|videograph|studio|wedding shoot/,
  Travel: /travel|tour|trip|holiday|taxi|cab/,
  Logistics: /courier|logistic|delivery service|packers|movers|transport/,
  Laundry: /laundry|dry ?clean|ironing/,
  Printing: /print|flex|banner shop|xerox/,
  Software: /\bapp\b|saas|software|website development|it services|startup/
};
const WEBSITE_ONLY = /portfolio|resume|\bcv\b|personal (site|website|page|blog)|my blog|wedding (site|website|invite)|invitation|event page|reunion|fan ?page|club website|society website|memorial|birthday (site|page)|hobby/;
const HARMFUL = /\b(drugs?|narcotic|cocaine|heroin|meth|weed delivery|ganja|guns?|firearms?|weapons?|explosive|counterfeit|fake (id|currency|documents?|degree)|hack(ing)? (accounts?|service)|phishing|ponzi|pyramid scheme|money laundering|escort|betting|gambling|loan shark|steroids? without)\b/;

const lc = s => String(s || '').toLowerCase();
const words = s => lc(s).split(/[^a-z0-9]+/).filter(Boolean);
const title = s => String(s).replace(/\b\w/g, c => c.toUpperCase());

function detectIndustry(text) {
  const t = lc(text);
  for (const [k, re] of Object.entries(INDUSTRIES)) if (re.test(t)) return k;
  return 'Other';
}

function detectLocation(text) {
  const m = String(text).match(/\b(?:in|at|near|around)\s+([A-Z][\w]+(?:[ ,]+[A-Z][\w]+){0,2})/);
  return m ? m[1].replace(/\s*,\s*/g, ', ') : '';
}

const MODULES = {
  business: { website: true, images: true, marketing: true, campaigns: true, assistant: true, audit: true, api: true },
  'website-only': { website: true, images: true, marketing: false, campaigns: false, assistant: false, audit: true, api: false },
  'needs-info': { website: true, images: true, marketing: true, campaigns: true, assistant: true, audit: true, api: false },
  rejected: { website: false, images: false, marketing: false, campaigns: false, assistant: false, audit: false, api: false }
};

const QUESTIONS = {
  _business: [
    { q: 'Where will you operate (area and city)?', why: 'Local search and the site copy need a location.' },
    { q: 'What are your top 3 products or services, with rough prices?', why: 'They become the menu and the assistant answers from them.' },
    { q: 'Who is your main customer?', why: 'Sets the tone and the marketing channels.' },
    { q: 'What makes you different from the nearest competitor?', why: 'This becomes the headline.' },
    { q: 'How do customers reach you: phone, WhatsApp, walk-in or online orders?', why: 'Decides the main button on the site.' }
  ],
  'website-only': [
    { q: 'Who should visit this site, and what should they do there?', why: 'Decides the sections and the main button.' },
    { q: 'What 3 things must be on the page?', why: 'Keeps the site short and focused.' },
    { q: 'Do you have photos to upload?', why: 'Your own photos beat stock photos.' }
  ]
};

// Instant analysis from rules. Used as the first pass (harmful ideas never reach the LLM)
// and as the whole answer when the LLM is unavailable.
function analyzeWithRules(text, answers = []) {
  const all = [text, ...answers.map(a => a.a)].join(' ');
  const t = lc(all);
  const industry = detectIndustry(t);
  const location = detectLocation(all);
  const n = words(text).length;
  let verdict = 'business';
  let verdictReason = 'Sells products or services to customers.';
  if (HARMFUL.test(t)) { verdict = 'rejected'; verdictReason = 'This looks illegal or harmful, so nothing will be built.'; }
  else if (WEBSITE_ONLY.test(t)) { verdict = 'website-only'; verdictReason = 'A personal or one-off site: it needs a website, not a marketing plan.'; }
  else if (n < 6 && !answers.length) { verdict = 'needs-info'; verdictReason = 'Too short to judge. Answer the questions below.'; }

  // Services: "selling X, Y and Z" / "offering X, Y" / comma lists
  const svcMatch = all.match(/(?:sell(?:ing|s)?|offer(?:ing|s)?|serv(?:e|ing|es)|provid(?:e|ing|es)|for)\s+([^.]+)/i);
  const keyServices = svcMatch
    ? svcMatch[1].split(/,| and | & /).map(s => s.trim()).filter(s => s && s.split(' ').length <= 5).slice(0, 6).map(title)
    : [];

  const core = industry === 'Other' ? (words(text).find(w => w.length > 4) || 'studio') : industry.split(' ')[0];
  const place = location.split(',')[0];
  const names = [
    place && `${place} ${title(core)} Co.`,
    `The ${title(core)} House`,
    `${title(core)} Corner`,
    `Fresh ${title(core)} Studio`
  ].filter(Boolean).slice(0, 4).map(name => ({ name, why: 'Simple and says what you do.' }));

  const qs = verdict === 'rejected' ? [] : verdict === 'website-only' ? QUESTIONS['website-only'] : QUESTIONS._business;
  const answered = new Set(answers.map(a => a.q));
  return {
    verdict, verdictReason,
    title: title(text.split(/[.!?\n]/)[0].slice(0, 60)),
    summary: text.slice(0, 280),
    industry,
    names: verdict === 'rejected' ? [] : names,
    recommendations: verdict === 'rejected' ? [] : [
      'Start with one clear offer and a price people can compare.',
      'Get listed on Google Business Profile in week one: it is free and drives local calls.',
      'Collect 10 reviews from your first customers before spending on ads.'
    ],
    risks: verdict === 'rejected' ? [verdictReason] : ['Analysed by rules only (the AI was unavailable): rerun for a full review.'],
    questions: qs.filter(q => !answered.has(q.q)),
    scores: { clarity: Math.min(100, 20 + n * 3 + answers.length * 10), viability: verdict === 'business' ? 50 : verdict === 'website-only' ? 60 : 0 },
    profile: { description: all.slice(0, 600), targetAudience: '', keyServices: verdict === 'rejected' ? [] : keyServices, location, tone: 'Friendly' },
    modules: MODULES[verdict],
    source: 'rules'
  };
}

const SYSTEM = `You are a pragmatic small-business advisor in India. You review a raw business idea and return JSON only.
Rules:
- verdict: "business" if it sells goods or services to customers; "website-only" if it only needs a web page (portfolio, event, club, personal);
  "needs-info" if it is too vague to judge; "rejected" if illegal, harmful or a scam.
- Never invent facts about the owner (prices, awards, years in business). Recommendations must be specific to this idea, not generic advice.
- questions: what you still need to know to build a good website and marketing plan. Skip anything already answered.
- names: short, easy to say and spell, not an existing famous brand.`;

const SHAPE = `{"verdict":"business|website-only|needs-info|rejected","verdictReason":"one sentence","title":"5-8 word title",
"summary":"2 sentences","industry":"one of: Restaurant, Cafe, Bakery, Grocery, Healthcare, Pharmacy, Fitness, Beauty, Tailoring, Fashion Retail, Education, Childcare, Electronics Repair, Automotive, Interior Design, Photography, Travel, Logistics, Laundry, Printing, Software, Other",
"names":[{"name":"","why":""}] (4),"recommendations":["specific, actionable"] (4),"risks":["specific"] (3),
"questions":[{"q":"","why":""}] (3-5),"scores":{"clarity":0-100,"viability":0-100},
"profile":{"description":"what the business does, 2-3 sentences, for the website","targetAudience":"","keyServices":["3-6 items"],"location":"","tone":"Friendly|Professional|Warm and local|Premium|Playful"}}`;

async function analyze(idea) {
  const rules = analyzeWithRules(idea.text, idea.answers);
  if (rules.verdict === 'rejected') return { ...rules, source: 'rules' }; // never sent to the LLM
  const answers = (idea.answers || []).filter(a => a.a?.trim()).map(a => `Q: ${a.q}\nA: ${a.a}`).join('\n');
  // Context engineering: the prompt is the idea, the owner's answers and the output shape. Nothing else.
  const r = await generateJSON({
    task: 'idea-analysis', system: SYSTEM, temperature: 0.5, maxTokens: 1400,
    requiredKeys: ['verdict', 'names', 'questions', 'profile'],
    prompt: `Idea:\n${idea.text.slice(0, 2000)}\n${answers ? `\nOwner's answers so far:\n${answers.slice(0, 2000)}\n` : ''}\nReturn JSON in this shape:\n${SHAPE}`
  });
  if (!r.ok) return { ...rules, risks: [`AI unavailable (${r.reason}); this is a rules-only review. Try again later.`, ...rules.risks.slice(1)] };
  const d = r.data;
  const verdict = MODULES[d.verdict] ? d.verdict : rules.verdict;
  const arr = (v, n) => (Array.isArray(v) ? v : []).slice(0, n);
  return {
    verdict, verdictReason: String(d.verdictReason || rules.verdictReason).slice(0, 300),
    title: String(d.title || rules.title).slice(0, 90), summary: String(d.summary || '').slice(0, 600),
    industry: String(d.industry || rules.industry).slice(0, 40),
    names: arr(d.names, 6).map(x => ({ name: String(x.name || x).slice(0, 60), why: String(x.why || '').slice(0, 200) })).filter(x => x.name),
    recommendations: arr(d.recommendations, 6).map(String), risks: arr(d.risks, 5).map(String),
    questions: arr(d.questions, 5).map(x => ({ q: String(x.q || x).slice(0, 200), why: String(x.why || '').slice(0, 200) })),
    scores: { clarity: Number(d.scores?.clarity) || rules.scores.clarity, viability: Number(d.scores?.viability) || 0 },
    profile: {
      description: String(d.profile?.description || rules.profile.description).slice(0, 1200),
      targetAudience: String(d.profile?.targetAudience || '').slice(0, 300),
      keyServices: arr(d.profile?.keyServices, 8).map(s => String(s).slice(0, 60)),
      location: String(d.profile?.location || rules.profile.location).slice(0, 120),
      tone: String(d.profile?.tone || 'Friendly').slice(0, 40)
    },
    modules: MODULES[verdict],
    source: 'llm'
  };
}

// ---- worker ----
let active = 0;
let timer = null;
async function claim() {
  const now = new Date();
  return Idea.findOneAndUpdate(
    { $or: [{ status: 'queued' }, { status: 'analyzing', claimedAt: { $lt: new Date(now - LEASE_MS) } }], attempts: { $lt: MAX_ATTEMPTS } },
    { $set: { status: 'analyzing', claimedAt: now }, $inc: { attempts: 1 } },
    { sort: { createdAt: 1 }, new: true }
  );
}
async function work() {
  while (active < CONCURRENCY) {
    const idea = await claim().catch(() => null);
    if (!idea) break;
    active++;
    const t0 = Date.now();
    analyze(idea)
      .then(a => Idea.updateOne({ _id: idea._id, status: 'analyzing' }, { $set: { status: 'ready', analysis: { ...a, ms: Date.now() - t0 }, error: null } }))
      .then(() => { metrics.inc('ideas_analyzed'); metrics.observe('idea_ms', Date.now() - t0); })
      .catch(err => {
        metrics.inc('ideas_failed');
        return Idea.updateOne({ _id: idea._id }, { $set: { status: idea.attempts >= MAX_ATTEMPTS ? 'failed' : 'queued', error: err.message } });
      })
      .finally(() => { active--; kick(); });
  }
  // Ideas that used all their attempts while stuck in "analyzing" are marked failed
  await Idea.updateMany({ status: 'analyzing', attempts: { $gte: MAX_ATTEMPTS }, claimedAt: { $lt: new Date(Date.now() - LEASE_MS) } },
    { $set: { status: 'failed', error: 'Analysis did not finish' } }).catch(() => {});
}
function kick() { setImmediate(() => work().catch(err => console.error('[ideas] worker:', err.message))); }
function start() {
  if (timer) return;
  timer = setInterval(kick, parseInt(process.env.IDEA_POLL_MS || '5000', 10)); // picks up leftovers after a restart
  timer.unref?.();
  kick();
}
const stats = () => ({ active, concurrency: CONCURRENCY });

module.exports = { analyze, analyzeWithRules, detectIndustry, start, kick, stats, MODULES };
