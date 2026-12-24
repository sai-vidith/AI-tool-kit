const fs = require('fs');
const path = require('path');

/**
 * "Startups like yours": finds the closest companies in a cited corpus and says why.
 *
 * Corpus: data/companies.json (hand-written summaries, every claim linked to a source) plus,
 * if present, data/companies-wikidata.json (imported by scripts/import-wikidata.js; CC0 facts:
 * name, industry, city, year, description, Wikidata link).
 *
 * Ranking is TF-IDF with cosine similarity, plus small boosts for the same track and sector.
 * No model, no API call: it runs in milliseconds on the free tier and every match can be
 * explained by the words it shares. Failures are returned in their own list, so founders see
 * what went wrong as well as what went right (survivorship bias is the trap here).
 *
 * This is retrieval, not prediction: it never says an idea will succeed.
 */
const DATA = path.join(__dirname, '..', 'data');
const STOP = new Set('a an the and or of for to in on at by with from as is are was were be been it its this that these those we our you your they their i my me he she his her them us will can could would should may might not no yes do does did done have has had into over under than then so such also only just more most very about after before while who what which when where why how all any each other some same own per via up down out off new old first one two three four five'.split(' '));
// A few Indian-English and domain synonyms, so "kirana" finds "grocery" and "UAV" finds "drone"
const SYN = { uav: 'drone', uavs: 'drone', drones: 'drone', quadcopter: 'drone', kirana: 'grocery', groceries: 'grocery', dairy: 'milk',
  doctors: 'doctor', clinics: 'clinic', hospital: 'clinic', farmers: 'farmer', farming: 'agriculture', farm: 'agriculture', agri: 'agriculture', agritech: 'agriculture',
  restaurants: 'restaurant', eatery: 'restaurant', cafe: 'restaurant', tiffin: 'food', meals: 'food', snacks: 'snack', momos: 'momo',
  apps: 'app', mobile: 'app', saas: 'software', ev: 'electric', evs: 'electric', scooters: 'scooter', earphones: 'audio', headphones: 'audio',
  deliveries: 'delivery', delivering: 'delivery', subscriptions: 'subscription', spraying: 'spray', sprays: 'spray', pesticide: 'spray',
  students: 'student', colleges: 'college', campus: 'college', buses: 'bus', commuters: 'commute', commuting: 'commute' };

// Places say where, not what: a match on "hyderabad" alone is not a similar startup
const PLACES = new Set('india indian hyderabad telangana bengaluru bangalore karnataka mumbai maharashtra delhi ncr gurugram gurgaon noida chennai tamil nadu kolkata bengal pune ahmedabad gujarat kerala kochi jaipur rajasthan lucknow pradesh uttar andhra vizag visakhapatnam bihar patna odisha bhubaneswar punjab chandigarh indore bhopal madhya goa assam guwahati secunderabad'.split(' '));
// Words too broad to make two businesses alike on their own
const GENERIC = new Set('home software app company business service industry selling sell product online platform private limited based people help'.split(' '));
const stem = w => SYN[w] || (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? (SYN[w.slice(0, -1)] || w.slice(0, -1)) : w);
function tokens(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/)
    .filter(w => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w)).map(stem);
}

let index = null;
function docText(c) {
  // Tags and sector count three times: they are the most deliberate words in an entry
  const strong = [c.sector, ...(c.tags || [])].join(' ');
  return [strong, strong, strong, c.summary, c.started, c.firstCustomers, (c.lessons || []).join(' '), c.description].join(' ');
}
function load() {
  const read = f => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')).companies || []; } catch { return []; } };
  const curated = read('companies.json').map(c => ({ ...c, curated: true }));
  // The same company in both files: keep the cited story ("Zoho (started as AdventNet)" = "Zoho Corporation")
  const first = n => n.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ')[0];
  const seen = new Set(curated.map(c => first(c.name)));
  const imported = read('companies-wikidata.json').filter(c => !seen.has(first(c.name)));
  const companies = [...curated, ...imported];
  const docs = companies.map(c => tokens(docText(c)));
  const df = new Map();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) || 0) + 1);
  const N = docs.length;
  const idf = t => Math.log((N + 1) / ((df.get(t) || 0) + 1)) + 1;
  const vec = d => {
    const tf = new Map();
    for (const t of d) tf.set(t, (tf.get(t) || 0) + 1);
    const v = new Map();
    let norm = 0;
    for (const [t, n] of tf) { const w = (1 + Math.log(n)) * idf(t); v.set(t, w); norm += w * w; }
    norm = Math.sqrt(norm) || 1;
    for (const [t, w] of v) v.set(t, w / norm);
    return v;
  };
  index = { companies, vectors: docs.map(vec), vec, idf, curated: curated.length, imported: imported.length };
  return index;
}

function cosine(a, b) {
  let s = 0;
  const shared = [];
  const [small, big] = a.size < b.size ? [a, b] : [b, a];
  for (const [t, w] of small) { const x = big.get(t); if (x) { s += w * x; shared.push([t, w * x]); } }
  return { s, shared: shared.sort((p, q) => q[1] - p[1]).map(p => p[0]) };
}

// query: { text, track, sector }
function find({ text, track, sector } = {}, { limit = 5, failures = 2 } = {}) {
  const ix = index || load();
  const q = ix.vec(tokens([text, sector, sector].join(' ')));
  if (!q.size) return { matches: [], failures: [], corpus: { curated: ix.curated, imported: ix.imported } };
  const scored = ix.companies.map((c, i) => {
    const { s, shared } = cosine(q, ix.vectors[i]);
    let score = s;
    if (track && c.track === track) score += 0.05;
    if (sector && c.sector && tokens(c.sector).some(t => tokens(sector).includes(t))) score += 0.08;
    if (c.curated) score += 0.02; // a cited story is worth more than a one-line import
    return { c, score, shared };
  }).filter(x => x.shared.some(t => !PLACES.has(t) && !GENERIC.has(t)) && x.score > 0.06).sort((a, b) => b.score - a.score);
  const out = x => ({
    id: x.c.id, name: x.c.name, sector: x.c.sector, city: x.c.city, founded: x.c.founded, outcome: x.c.outcome || 'unknown',
    summary: x.c.summary || x.c.description, started: x.c.started || null, firstCustomers: x.c.firstCustomers || null,
    lessons: x.c.lessons || [], sources: x.c.sources || [], curated: !!x.c.curated,
    score: Math.round(x.score * 100) / 100, why: x.shared.slice(0, 5)
  });
  const isFail = x => /shut|closed|fail|dissolved/i.test(x.c.outcome || '');
  return {
    matches: scored.filter(x => !isFail(x)).slice(0, limit).map(out),
    failures: scored.filter(isFail).slice(0, failures).map(out),
    corpus: { curated: ix.curated, imported: ix.imported }
  };
}

function forIdea(idea, journey) {
  const a = idea.analysis || {};
  const p = a.profile || {};
  return find({ text: [idea.text, a.summary, p.description, (p.keyServices || []).join(' '), p.targetAudience, ...(journey?.flags || [])].join(' '),
    track: journey?.track, sector: a.industry !== 'Other' ? a.industry : '' });
}

const reload = () => { index = null; return load(); };
module.exports = { find, forIdea, tokens, reload };
