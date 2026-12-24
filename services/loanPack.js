/**
 * Loan-ready pack: which government-backed loan fits, what to bring, and a project report draft
 * (cost of project, means of finance, 3-year projections, repayment and DSCR) that banks ask for.
 * Rules come from the official scheme pages listed in SOURCES (checked CHECKED). The bank decides.
 */
const CHECKED = '2026-12-24';
const SOURCES = {
  mudra: 'https://financialservices.gov.in/pradhan-mantri-mudra-yojana-pmmy',
  pmegp: 'https://www.msme.gov.in/offerings/schemes-and-services/details/prime-minister-employment-generation-programme-and-other-credit-support-schemes-1-MDMzETMtQWa',
  pmegpApply: 'https://www.kviconline.gov.in/pmegpeportal/',
  pmegpFaq: 'https://ia-pmegp.msme.gov.in/Home/FAQ',
  cgtmse: 'https://www.cgtmse.in/Home/VS/96'
};
const L = 100000;

const ID_DOCS = ['Aadhaar and PAN of the owner (and of partners or directors)', 'Two recent photographs', 'Address proof (electricity or phone bill, not older than 2 months)', 'Bank statement for the last 6 months, if you have an account'];
const BIZ_DOCS = ['Udyam registration certificate', 'Proof of business address (rent agreement or ownership papers)', 'Licences your activity needs (FSSAI, trade licence, GST if registered)', 'Quotations for machinery or equipment, with supplier names and prices'];

function input(raw = {}) {
  const n = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : d);
  return {
    amount: Math.max(0, n(raw.amount, 0)),                            // total project cost (₹)
    sector: ['manufacturing', 'service', 'trading'].includes(raw.sector) ? raw.sector : 'service',
    isNew: raw.isNew !== false,
    special: !!raw.special,                                           // SC/ST/OBC/minority/women/ex-servicemen/PwD/NER...
    rural: !!raw.rural,
    repaidTarun: !!raw.repaidTarun,
    revenue: Math.max(0, n(raw.revenue, 0)),                          // expected monthly sales, year 1
    margin: Math.min(95, Math.max(0, n(raw.margin, 30))),             // % of sales left after materials
    fixed: Math.max(0, n(raw.fixed, 0)),                              // monthly rent, salaries, bills
    growth: Math.min(200, Math.max(0, n(raw.growth, 10))),            // % sales growth a year
    rate: Math.min(30, Math.max(0, n(raw.rate, 11))),                 // bank interest % a year
    years: Math.min(10, Math.max(1, Math.round(n(raw.years, 5)))),
    machinery: Math.max(0, n(raw.machinery, 0))                       // part of the cost that is equipment
  };
}

// Which schemes fit, with the money split each implies
function schemes(q) {
  const out = [];
  const tier = q.amount <= 50000 ? 'Shishu' : q.amount <= 5 * L ? 'Kishore' : q.amount <= 10 * L ? 'Tarun' : q.amount <= 20 * L ? 'Tarun Plus' : null;
  const mudraOk = tier && (tier !== 'Tarun Plus' || q.repaidTarun);
  out.push({
    key: 'mudra', name: `PM Mudra Yojana${tier ? ` (${tier})` : ''}`, fits: !!mudraOk,
    why: !tier ? 'Mudra loans go up to ₹20 lakh.' : !mudraOk ? 'Tarun Plus (₹10-20 lakh) is only for people who repaid a Tarun loan.' : 'Loans up to ₹20 lakh for non-farm small businesses, including trading. No collateral.',
    split: mudraOk ? { own: 0, subsidy: 0, loan: q.amount } : null,
    note: 'There are no Mudra agents. Apply directly at any bank, small finance bank, NBFC or MFI.',
    docs: [...ID_DOCS, ...BIZ_DOCS, ...(q.amount > 2 * L ? ['Last 2 years balance sheets and tax returns (existing businesses)', 'Projected balance sheet for the loan period (the project report draft)'] : [])],
    source: SOURCES.mudra
  });
  const cap = q.sector === 'manufacturing' ? 50 * L : 20 * L;
  const pmegpOk = q.isNew && q.sector !== 'trading' && q.amount > 0 && q.amount <= cap;
  const ownPct = q.special ? 5 : 10;
  const subPct = q.special ? (q.rural ? 35 : 25) : (q.rural ? 25 : 15);
  out.push({
    key: 'pmegp', name: 'PMEGP (loan with a government subsidy)', fits: pmegpOk,
    why: !q.isNew ? 'PMEGP first loans are for new units (a second loan exists for upgrading PMEGP/Mudra units).'
      : q.sector === 'trading' ? 'Pure trading is not covered; manufacturing and service units are.'
      : q.amount > cap ? `The project cost limit is ₹${cap / L} lakh for ${q.sector}.`
      : `You put in ${ownPct}%, the subsidy is ${subPct}% of the project cost, the bank lends the rest.`,
    split: pmegpOk ? { own: Math.round(q.amount * ownPct / 100), subsidy: Math.round(q.amount * subPct / 100), loan: Math.round(q.amount * (100 - ownPct) / 100) } : null,
    note: 'The subsidy is paid into a locked account for 3 years, then adjusted against the loan. EDP training is required for projects above ₹2 lakh. Apply on the KVIC PMEGP portal.',
    docs: [...ID_DOCS, 'Detailed project report (this draft, checked and signed)', 'Education certificate', ...(q.special ? ['Caste or special-category certificate'] : []), ...(q.rural ? ['Rural area certificate'] : []), 'EDP training certificate (or do the training after applying)', 'Udyam registration (before physical verification)'],
    source: SOURCES.pmegp
  });
  out.push({
    key: 'cgtmse', name: 'CGTMSE guarantee (no collateral)', fits: q.amount > 0,
    why: 'Not a loan: a government guarantee the bank can use so it does not ask for property as security. Covers loans up to ₹10 crore for micro and small enterprises.',
    split: null, note: 'Ask the bank to cover your loan under CGTMSE. There is a guarantee fee.', docs: [], source: SOURCES.cgtmse
  });
  return out;
}

const emi = (p, ratePct, years) => {
  const r = ratePct / 1200, n = years * 12;
  return r === 0 ? p / n : (p * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
};

// 3-year projection and debt service coverage for the loan amount given
function projections(q, loan) {
  const monthly = emi(loan, q.rate, q.years);
  let bal = loan, rows = [];
  for (let y = 1; y <= 3; y++) {
    const dep = q.machinery * 0.15 * Math.pow(0.85, y - 1);          // 15% written-down value, the usual rate for plant
    const sales = q.revenue * 12 * Math.pow(1 + q.growth / 100, y - 1);
    const gross = sales * q.margin / 100;
    let interest = 0, principal = 0;
    for (let m = 0; m < 12 && bal > 0.5; m++) { const i = bal * q.rate / 1200; interest += i; principal += Math.min(bal, monthly - i); bal -= Math.min(bal, monthly - i); }
    const profit = gross - q.fixed * 12 - interest - dep;
    const dscr = interest + principal > 0 ? (profit + dep + interest) / (interest + principal) : null;
    rows.push({ year: y, sales: Math.round(sales), gross: Math.round(gross), fixed: q.fixed * 12, interest: Math.round(interest), depreciation: Math.round(dep), profit: Math.round(profit), repayment: Math.round(principal), dscr: dscr == null ? null : Math.round(dscr * 100) / 100 });
  }
  const avg = rows.filter(r => r.dscr != null);
  const avgDscr = avg.length ? Math.round(avg.reduce((s, r) => s + r.dscr, 0) / avg.length * 100) / 100 : null;
  return {
    emi: Math.round(monthly), rows, avgDscr,
    verdict: avgDscr == null ? 'Enter the loan amount and expected sales.'
      : avgDscr >= 1.5 ? 'Comfortable: profits cover the repayments about 1.5 times or more.'
      : avgDscr >= 1.25 ? 'Acceptable to many banks (they often look for at least 1.25 to 1.5).'
      : avgDscr >= 1 ? 'Tight: profits barely cover repayments. Lower the loan, cut fixed costs or plan for more sales.'
      : 'Profits do not cover the repayments. Banks are unlikely to lend on these numbers.'
  };
}

function view(raw, costs) {
  const q = input(raw);
  if (!q.amount && costs?.items?.length) q.amount = costs.items.filter(x => x.kind === 'one-time').reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const list = schemes(q);
  const best = list.find(s => s.key === 'pmegp' && s.fits) || list.find(s => s.key === 'mudra' && s.fits);
  const loan = best?.split?.loan ?? q.amount;
  return { input: q, schemes: list, best: best ? best.key : null, loan, projections: projections(q, loan), checked: CHECKED,
    disclaimer: 'A first draft from the official scheme rules and your numbers. The bank decides; check the scheme page before applying.' };
}

module.exports = { input, schemes, projections, view, emi, SOURCES, CHECKED };
