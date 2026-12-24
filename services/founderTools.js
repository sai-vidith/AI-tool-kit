/**
 * Founder tools: running the company (compliance calendar, mergers), splitting equity between
 * co-founders, and estimating what it costs to start.
 *
 * Everything legal is reference material with its source and the date we last checked it,
 * never advice. Amounts are only pre-filled where an official fee is known; everything else is
 * left for the founder (or an AI estimate clearly marked as one) to fill.
 */
const CHECKED = '2026-12-24';
const S = {
  companiesAct: 'https://indiacode.gov.in/',
  mca: 'https://www.mca.gov.in/',
  mcaCircular: 'https://www.mca.gov.in/bin/dms/getdocument?mds=5vSiNq59rdjIZwZqMbEIgQ%253D%253D&type=open',
  dirKyc: 'https://www.mca.gov.in/bin/dms/getdocument?mds=5wBuXrnw5F5hFYBugmtq1Q%3D%3D&type=open',
  gst: 'https://tutorial.gst.gov.in/userguide/returns/',
  incomeTax: 'https://incometax.gov.in/',
  epf: 'https://www.epfindia.gov.in/',
  esic: 'https://www.esic.gov.in/',
  msme1: 'https://samadhaan.msme.gov.in/',
  cci: 'https://www.cci.gov.in/',
  ipFees: 'https://ipindia.gov.in/page-content/filing-process-1',
  digitalSky: 'https://digitalsky.dgca.gov.in/',
  udyam: 'https://udyamregistration.gov.in/'
};

// ---- running the company ----
const COMPLIANCE = {
  pvt: {
    label: 'Private limited company',
    items: [
      { when: 'Within 30 days of incorporation, then at least 4 a year (no more than 120 days apart)', what: 'Board meetings, with minutes', law: 'Companies Act s.173(1)', source: S.companiesAct },
      { when: 'By 30 September (within 6 months of the year end)', what: 'Annual general meeting (AGM)', law: 'Companies Act s.96', source: S.companiesAct },
      { when: 'Within 30 days of the AGM', what: 'File financial statements: Form AOC-4', law: 'Companies Act s.137', source: S.mca },
      { when: 'Within 60 days of the AGM', what: 'File annual return: Form MGT-7 (MGT-7A for small companies and OPCs)', law: 'Companies Act s.92(4)', source: S.mca },
      { when: 'Within 15 days of appointing an auditor (usually every 5 years)', what: 'Form ADT-1', law: 'Companies Act s.139(1)', source: S.mca },
      { when: 'Every third year, by 30 June; within 30 days of a change in mobile, email or address', what: 'Director KYC: DIR-3 KYC Web', law: 'MCA amendment, 2026', source: S.dirKyc },
      { when: '30 June', what: 'DPT-3: return of deposits and loans', law: 'Deposit Rules, rule 16', source: S.mca },
      { when: '30 April and 31 October', what: 'MSME Form 1, if you owe micro or small suppliers for more than 45 days', law: 'MSME supplier order, 2019', source: S.msme1 }
    ],
    note: 'For FY 2025-26 the MCA allowed AOC-4 until 31 Dec 2026 and MGT-7 until 31 Jan 2027 without extra fees (General Circular 05/2026).',
    noteSource: S.mcaCircular
  },
  llp: {
    label: 'LLP',
    items: [
      { when: '30 May', what: 'Annual return: Form 11', law: 'LLP Act', source: S.mca },
      { when: '30 October', what: 'Statement of account and solvency: Form 8', law: 'LLP Act', source: S.mca },
      { when: 'Every third year, by 30 June', what: 'Designated partner KYC: DIR-3 KYC Web', law: 'MCA amendment, 2026', source: S.dirKyc }
    ]
  },
  proprietorship: {
    label: 'Sole proprietorship',
    items: [
      { when: 'Once', what: 'Udyam registration (free), and a current account in the business name', law: 'MSMED Act', source: S.udyam },
      { when: 'Each year', what: 'Income tax return in the owner\'s name, with business income', law: 'Income-tax Act', source: S.incomeTax }
    ]
  }
};
const COMMON_COMPLIANCE = [
  { when: '11th of next month (monthly) or 13th after the quarter (QRMP, turnover up to ₹5 crore)', what: 'GSTR-1: sales return', law: 'GST, s.37', source: S.gst, if: 'gst' },
  { when: '20th of next month (monthly) or 22nd/24th after the quarter (QRMP)', what: 'GSTR-3B: summary return and tax payment', law: 'GST, rule 61', source: S.gst, if: 'gst' },
  { when: '31 December', what: 'GSTR-9 annual return, if turnover is above ₹2 crore (GSTR-9C above ₹5 crore)', law: 'GST, rule 80', source: S.gst, if: 'gst' },
  { when: '7th of next month; quarterly statements after each quarter', what: 'TDS: deposit tax deducted from salaries, rent and vendor payments, and file statements', law: 'Income-tax Act', source: S.incomeTax },
  { when: '15 Jun, 15 Sep, 15 Dec, 15 Mar', what: 'Advance tax instalments', law: 'Income-tax Act', source: S.incomeTax },
  { when: 'When you reach 20 employees; then by the 15th of every month', what: 'Provident fund (EPF) registration and monthly contributions', law: 'EPF Act', source: S.epf, if: 'staff' },
  { when: 'When you reach 10 employees (in covered areas); then by the 15th of every month', what: 'ESI registration and monthly contributions', law: 'ESI Act', source: S.esic, if: 'staff' },
  { when: 'Within your state\'s deadline after opening', what: 'Shops and establishments registration; professional tax where your state levies it', law: 'State laws', source: null, if: 'staff' }
];

function compliance({ entity = 'pvt', gst = true, staff = 0 } = {}) {
  const e = COMPLIANCE[entity] || COMPLIANCE.pvt;
  const common = COMMON_COMPLIANCE.filter(x => !x.if || (x.if === 'gst' && gst) || (x.if === 'staff' && staff > 0));
  return { entity, label: e.label, items: [...e.items, ...common], note: e.note || null, noteSource: e.noteSource || null, checked: CHECKED,
    disclaimer: 'Reference only, checked on the date shown. Dates change by circular: confirm on the official site or with a CA or CS before you file.' };
}

const MERGERS = {
  checked: CHECKED,
  routes: [
    { name: 'Fast-track merger (Companies Act s.233)', who: 'Two or more small companies (paid-up capital up to ₹10 crore and turnover up to ₹100 crore, from 1 Dec 2025); DPIIT-recognised startups with each other or with small companies; a holding company and its wholly owned subsidiary; and some unlisted and group companies since Sep 2025.',
      how: 'Approved by the Regional Director instead of the tribunal (NCLT): usually faster and cheaper.', source: 'https://cskhushbujoshi.in/fast-track-merger-section-233' },
    { name: 'Regular merger (Companies Act s.230-232)', who: 'Any companies that do not fit the fast track.', how: 'Scheme approved by shareholders and creditors, then the NCLT.', source: S.companiesAct },
    { name: 'Share purchase (acquisition)', who: 'A buyer acquires your shares; the company itself continues.', how: 'Share purchase agreement, valuation report, board and shareholder approvals, filings with the MCA.', source: S.mca },
    { name: 'Asset or business transfer', who: 'A buyer takes a product, brand or business line, not the company.', how: 'Business transfer agreement; check GST and stamp duty on the transfer.', source: null }
  ],
  checklist: [
    'Clean cap table: every share issue filed, every founder and ESOP grant documented',
    'IP owned by the company, not by founders or freelancers (signed assignments)',
    'Contracts with customers and vendors that allow a change of control',
    'Compliance filings up to date (ROC, GST, TDS, EPF): buyers check these first',
    'A registered valuer\'s report for share pricing',
    'Large deals may need Competition Commission (CCI) approval: check the thresholds',
    'Founder lock-in and earn-out terms: read them as carefully as the price'
  ],
  cciSource: S.cci,
  disclaimer: 'A merger or sale is a legal transaction: use a company secretary or lawyer. This page helps you prepare and ask the right questions.'
};

// ---- co-founder split ----
// Each founder scores 0-5 on each factor; weights reflect what usually matters most early on.
const FACTORS = [
  { key: 'time', label: 'Time commitment (full-time = 5)', weight: 3 },
  { key: 'role', label: 'How critical their role is now (CEO/CTO for the core product = 5)', weight: 2.5 },
  { key: 'risk', label: 'Risk taken (salary given up, no other income = 5)', weight: 2 },
  { key: 'capital', label: 'Money put in (largest contributor = 5)', weight: 1.5 },
  { key: 'expertise', label: 'Domain or technical expertise the business depends on', weight: 1.5 },
  { key: 'network', label: 'Customers, partners or investors they bring', weight: 1 },
  { key: 'idea', label: 'Came up with the idea (counts least: execution matters more)', weight: 0.5 }
];
function split(founders = []) {
  const fs = founders.slice(0, 6).map(f => ({ name: String(f.name || 'Founder').slice(0, 40),
    scores: Object.fromEntries(FACTORS.map(x => [x.key, Math.max(0, Math.min(5, Number(f[x.key] ?? f.scores?.[x.key] ?? 0)))])) }));
  if (fs.length < 2) throw Object.assign(new Error('Add at least two founders.'), { status: 400 });
  const points = fs.map(f => FACTORS.reduce((s, x) => s + f.scores[x.key] * x.weight, 0));
  const total = points.reduce((a, b) => a + b, 0) || 1;
  let shares = points.map(p => Math.round((p / total) * 1000) / 10);
  const diff = Math.round((100 - shares.reduce((a, b) => a + b, 0)) * 10) / 10;
  shares[shares.indexOf(Math.max(...shares))] = Math.round((Math.max(...shares) + diff) * 10) / 10;
  const spread = Math.max(...shares) - Math.min(...shares);
  return {
    factors: FACTORS,
    result: fs.map((f, i) => ({ name: f.name, points: Math.round(points[i] * 10) / 10, percent: shares[i] })),
    notes: [
      spread < 5 && 'The split is near-equal. That works when both are full-time and committed; agree how deadlocks are broken.',
      fs.some(f => f.scores.time < 5) && 'A part-time founder usually earns more equity only when they go full-time: write that trigger down.',
      'Keep 10-15% aside for an employee stock option pool before the first investor asks for it.',
      'Use vesting: commonly 4 years with a 1-year cliff, so someone who leaves early does not keep a large stake.'
    ].filter(Boolean),
    agreement: [
      'Who owns what percentage, and the vesting schedule (with the cliff)',
      'Roles, responsibilities and who decides what; how deadlocks are broken',
      'All IP created for the business is assigned to the company',
      'What happens when a founder leaves (good leaver and bad leaver terms, buy-back price)',
      'Salaries, and when they start',
      'Confidentiality and non-solicitation of staff and customers',
      'How new founders or investors are brought in (dilution, approvals)'
    ],
    disclaimer: 'A starting point for an honest conversation, not a legal or valuation opinion. Get the founders\' agreement drafted by a lawyer.'
  };
}

// ---- cost estimator ----
const F = (label, kind, amount, note, source) => ({ label, kind, amount, note, source: source || null, known: amount != null });
const COSTS = {
  common: [
    F('Udyam registration', 'one-time', 0, 'Free on the official portal', S.udyam),
    F('Company or LLP registration (government fees + professional fees)', 'one-time', null, 'Get 2 quotes from a CA or CS'),
    F('Trademark application (startup or individual, per class, e-filing)', 'one-time', 4500, 'Official fee; professional fees extra', S.ipFees),
    F('Website and domain', 'one-time', null, 'This toolkit builds the website; domain only'),
    F('Accountant or CA (monthly retainer)', 'monthly', null, 'Bookkeeping, GST and TDS filings'),
    F('Marketing for the first 3 months', 'monthly', null, 'Start small; measure cost per customer'),
    F('Your own salary (even a small one)', 'monthly', null, 'Runway is only honest if it includes this'),
    F('Buffer for surprises (10-20% of the total)', 'one-time', null, '')
  ],
  hardware: [
    F('Prototype parts and tools', 'one-time', null, 'Works-like and looks-like prototypes'),
    F('Provisional patent filing (startup or individual, e-filing)', 'one-time', 1600, 'Official fee; patent agent fees extra', S.ipFees),
    F('Request for examination (startup), or ₹8,000 for expedited', 'one-time', 4000, 'Official fee', S.ipFees),
    F('Testing and certification (BIS lab, DGCA type certificate)', 'one-time', null, 'Get quotes from recognised labs'),
    F('DGCA type certificate application (Form D-1), drones only', 'one-time', 100, 'Application fee on DigitalSky; testing costs extra', S.digitalSky),
    F('First production batch (units × cost per unit)', 'one-time', null, 'From your bill of materials'),
    F('Workshop or lab rent', 'monthly', null, '')
  ],
  software: [
    F('Cloud hosting and tools', 'monthly', null, 'Free tiers cover most MVPs'),
    F('Developer (if you are not building it yourself)', 'monthly', null, ''),
    F('Payment gateway fees', 'monthly', null, 'A percentage of each payment')
  ],
  local: [
    F('Shop rent deposit', 'one-time', null, 'Often several months of rent'),
    F('Fit-out and equipment', 'one-time', null, ''),
    F('Opening stock', 'one-time', null, 'Two weeks of stock'),
    F('Licences (FSSAI, shop and establishment, trade licence)', 'one-time', null, 'Fees vary by state and size'),
    F('Rent', 'monthly', null, ''),
    F('Staff salaries', 'monthly', null, ''),
    F('Electricity, water, internet', 'monthly', null, '')
  ],
  msme: [
    F('New channel trial (ads, aggregator commission, events)', 'monthly', null, 'Run one channel for 4 weeks'),
    F('Software to move orders and stock off paper', 'monthly', null, '')
  ]
};
function costTemplate(track) {
  return [...(COSTS[track] || []), ...COSTS.common].map((x, i) => ({ id: `c${i}`, ...x }));
}
function costSummary(items = [], cash = 0) {
  const n = v => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : 0);
  const oneTime = items.filter(x => x.kind === 'one-time').reduce((s, x) => s + n(x.amount), 0);
  const monthly = items.filter(x => x.kind === 'monthly').reduce((s, x) => s + n(x.amount), 0);
  const missing = items.filter(x => x.amount === null || x.amount === undefined || x.amount === '').length;
  const afterSetup = n(cash) - oneTime;
  return { oneTime, monthly, missing, sixMonths: oneTime + monthly * 6, twelveMonths: oneTime + monthly * 12,
    runwayMonths: monthly > 0 ? Math.max(0, Math.floor(afterSetup / monthly)) : null, cash: n(cash) };
}

module.exports = { compliance, MERGERS, split, FACTORS, costTemplate, costSummary, CHECKED };
