/**
 * Do it yourself: filings a founder can do without a CA, step by step, with every document listed
 * up front (the most common complaint about filing agencies is documents asked for piecemeal).
 *
 * Each guide is labelled:
 *   diy   - safe to do yourself
 *   care  - doable yourself, but read the official guide fully; mistakes cost time or money
 *   pro   - get a professional (legally required, or mistakes are expensive)
 * Guides link the official portal and its own help pages; we summarise, they decide.
 */
const CHECKED = '2026-12-24';
const G = {
  udyam: {
    title: 'Udyam (MSME) registration', label: 'diy', time: '15 minutes', fee: 'Free',
    portal: 'https://udyamregistration.gov.in/',
    documents: ['Aadhaar number of the proprietor, managing partner or authorised signatory (mobile linked for OTP)', 'PAN of the business', 'GSTIN, if you are required to have GST', 'Bank account number and IFSC', 'Main activity (NIC code: the form helps you pick it)', 'Number of employees and investment in plant and machinery'],
    steps: ['Open udyamregistration.gov.in and choose "For New Entrepreneurs who are not Registered yet as MSME"', 'Enter Aadhaar and verify with the OTP', 'Enter PAN; investment and turnover are pulled from tax and GST records', 'Fill the business details, bank account and activity', 'Submit and verify with the final OTP; download the certificate'],
    mistakes: ['Paying a website that looks official: registration is free and only udyamregistration.gov.in is official', 'Registering after you have already supplied to a buyer you may need to claim from: delayed-payment claims check that Udyam came first'],
    save: 'Udyam Registration Number (UDYAM-XX-00-0000000)', source: 'https://udyamregistration.gov.in/'
  },
  gstRegister: {
    title: 'GST registration', label: 'care', time: '1 hour, then a few days for approval', fee: 'Free on the portal',
    portal: 'https://www.gst.gov.in/', guide: 'https://tutorial.gst.gov.in/userguide/registration/',
    documents: ['PAN of the business', 'Aadhaar of the proprietor, partners or directors', 'Photograph of the proprietor or directors', 'Proof of business address (rent agreement or electricity bill, and owner\'s consent if rented)', 'Bank account proof (cancelled cheque or statement)', 'Company or LLP: certificate of incorporation and board resolution for the authorised signatory'],
    steps: ['Check whether you need GST at all: required above the turnover limit, for inter-state supply of goods, and for most online selling', 'On gst.gov.in: Services → Registration → New Registration (Part A gives a TRN by OTP)', 'Log in with the TRN and fill Part B: business, promoters, place of business, goods or services, bank', 'Verify with Aadhaar authentication or EVC', 'Track the ARN; answer any query within the time given'],
    mistakes: ['Address proof that does not match the address typed', 'Missing the owner\'s consent letter for a rented place', 'Not replying to an officer\'s query in time (the application is rejected)'],
    save: 'ARN (application reference number), then your GSTIN', source: 'https://tutorial.gst.gov.in/userguide/registration/'
  },
  gstNil: {
    title: 'Nil GST return by SMS', label: 'diy', time: '2 minutes', fee: 'Free',
    portal: 'SMS to 14409', guide: 'https://tutorial.gst.gov.in/userguide/returns/faq_nilreturngstr3b.htm',
    documents: ['Your GSTIN', 'The phone number of the authorised signatory registered on the GST portal'],
    steps: ['Only if you had no sales, no purchases with reverse charge and no tax due in the period', 'GSTR-1: SMS "NIL R1 <GSTIN> <MMYYYY>" to 14409', 'GSTR-3B: SMS "NIL 3B <GSTIN> <MMYYYY>" to 14409', 'Reply with "CNF R1 <code>" or "CNF 3B <code>" using the code you receive (valid 30 minutes)'],
    mistakes: ['Filing nil when you did have sales: that is a wrong return', 'Missing it because there was no business: nil returns are still due, and late fees add up'],
    save: 'The ARN in the confirmation SMS', source: 'https://tutorial.gst.gov.in/userguide/returns/faq_nilreturngstr3b.htm'
  },
  gstReturn: {
    title: 'Monthly or quarterly GST returns (GSTR-1 and GSTR-3B)', label: 'care', time: '1-2 hours a month', fee: 'Free on the portal',
    portal: 'https://www.gst.gov.in/', guide: 'https://tutorial.gst.gov.in/userguide/returns/',
    documents: ['All sales invoices for the period (B2B with buyer GSTIN, and B2C totals)', 'Purchase invoices, to match input tax credit with GSTR-2B', 'Credit and debit notes'],
    steps: ['GSTR-1: enter or upload invoice details; file by the 11th (monthly) or 13th after the quarter (QRMP)', 'Check GSTR-2B for the credit your suppliers reported', 'GSTR-3B: summary of sales, credit claimed and tax; pay and file by the 20th (monthly) or 22nd/24th (QRMP)'],
    mistakes: ['Claiming credit not shown in GSTR-2B', 'Wrong buyer GSTIN on B2B invoices', 'Filing GSTR-3B before GSTR-1'],
    save: 'ARN of each return', source: 'https://tutorial.gst.gov.in/userguide/returns/'
  },
  provisionalPatent: {
    title: 'Provisional patent application', label: 'care', time: 'A few days to write; 1 hour to file', fee: '₹1,600 official fee for individuals, startups and small entities (e-filing)',
    portal: 'https://ipindia.gov.in/', guide: 'https://ipindia.gov.in/page-content/filing-process-1',
    documents: ['A clear description of the invention: the problem, how it works, drawings', 'Form 1 (application) and Form 2 (provisional specification)', 'Startup: DPIIT recognition and Form 28 to claim the lower fee', 'Digital signature certificate (class 3) for e-filing'],
    steps: ['Search existing patents first (InPASS), and do not show the design in public before filing', 'Write the provisional specification: describe everything the invention does, with drawings', 'File Form 1 and Form 2 online on the IP India portal and pay the fee', 'Within 12 months file the complete specification with claims (no extension); this part is best done with a patent agent'],
    mistakes: ['Showing the product publicly before filing', 'A thin description: the later claims must be supported by what you filed', 'Missing the 12-month deadline: the provisional lapses'],
    save: 'Application number and filing date', source: 'https://ipindia.gov.in/page-content/filing-process-1'
  },
  trademark: {
    title: 'Trademark application', label: 'care', time: '1-2 hours', fee: '₹4,500 per class for individuals, startups and small entities (e-filing)',
    portal: 'https://ipindia.gov.in/', guide: 'https://ipindia.gov.in/',
    documents: ['Brand name and logo (JPG)', 'The class of goods or services (Nice classification)', 'Applicant details; startup or MSME proof for the lower fee', 'Date of first use, or "proposed to be used"', 'Digital signature for e-filing'],
    steps: ['Search the trademark registry for similar marks in your class', 'File TM-A online with the class and description of goods or services', 'Track the examination report and reply within the time given'],
    mistakes: ['Choosing a generic or descriptive word (often refused)', 'Wrong class', 'Not replying to the examination report'],
    save: 'Application number', source: 'https://ipindia.gov.in/'
  },
  fssai: {
    title: 'FSSAI basic registration (small food businesses)', label: 'diy', time: '30 minutes', fee: 'Check the current fee on FoSCoS',
    portal: 'https://foscos.fssai.gov.in/', guide: 'https://foscos.fssai.gov.in/',
    documents: ['Photo ID and photograph of the owner', 'Address proof of the premises', 'List of food products'],
    steps: ['On FoSCoS, use the eligibility check to see whether you need basic registration or a state or central licence (it depends on turnover and activity)', 'Fill the form, upload documents and pay', 'Display the registration number on your premises and packaging'],
    mistakes: ['Applying for registration when your turnover or activity needs a licence', 'Not renewing before it expires'],
    save: 'Application reference, then the FSSAI number', source: 'https://foscos.fssai.gov.in/'
  },
  itr: {
    title: 'Income tax return (proprietor)', label: 'care', time: '1-2 hours', fee: 'Free on the portal',
    portal: 'https://incometax.gov.in/', guide: 'https://incometax.gov.in/iec/foportal/help/all-topics/e-filing-services/income-tax-returns',
    documents: ['PAN and Aadhaar (linked)', 'Bank statements for the year', 'Sales and expense totals (or your books)', 'Form 26AS / AIS to see tax already deducted'],
    steps: ['Check AIS on the portal for income reported about you', 'Pick the right form (business income usually means ITR-3, or ITR-4 under presumptive taxation if eligible)', 'Fill income, deductions and tax paid; pay any balance', 'E-verify within the time limit (Aadhaar OTP)'],
    mistakes: ['Not e-verifying: the return is treated as not filed', 'Ignoring income shown in AIS', 'Choosing presumptive taxation without checking eligibility'],
    save: 'Acknowledgement number', source: 'https://incometax.gov.in/'
  },
  dirKyc: {
    title: 'Director KYC (DIR-3 KYC Web)', label: 'diy', time: '10 minutes', fee: 'Free if on time',
    portal: 'https://www.mca.gov.in/', guide: 'https://www.mca.gov.in/bin/dms/getdocument?mds=5wBuXrnw5F5hFYBugmtq1Q%3D%3D&type=open',
    documents: ['DIN', 'Mobile and email (OTP verification)'],
    steps: ['Every third year by 30 June, or within 30 days of changing your mobile, email or address', 'On the MCA portal, file DIR-3 KYC Web and verify with OTPs'],
    mistakes: ['Missing the date: the DIN is deactivated until you pay the late fee'],
    save: 'SRN', source: 'https://www.mca.gov.in/'
  },
  delayedPayment: {
    title: 'Claim for a delayed payment (MSME ODR portal)', label: 'care', time: '1 hour', fee: 'Check the portal',
    portal: 'https://odr.msme.gov.in/', guide: 'https://samadhaan.msme.gov.in/MyMsme/MSEFC/FAQ.aspx',
    documents: ['Udyam certificate dated BEFORE the supply (claims are rejected otherwise)', 'Purchase order or contract', 'Invoices and delivery proof or acceptance', 'Ledger of payments received', 'Letters or emails asking for payment'],
    steps: ['Buyers must pay micro and small suppliers within the agreed time, at most 45 days from acceptance', 'Calculate the interest owed (compound, monthly, at three times the RBI bank rate)', 'File on the MSME ODR portal; it goes to conciliation, then the State Facilitation Council', 'Keep the claim number and answer notices'],
    mistakes: ['Filing as a trader (only manufacturers and service providers qualify)', 'Udyam registered after the supply', 'Missing documents: about a third of claims on the old portal were rejected'],
    save: 'Claim or application number', source: 'https://odr.msme.gov.in/'
  },
  incorporation: {
    title: 'Private limited company incorporation', label: 'pro', time: '1-3 weeks', fee: 'Government fees plus professional fees',
    portal: 'https://www.mca.gov.in/', guide: 'https://www.mca.gov.in/',
    documents: ['PAN, Aadhaar and photos of directors and shareholders', 'Registered office proof and owner\'s NOC', 'Digital signatures of directors', 'Proposed names'],
    steps: ['Usually done with a CS or CA: name reservation and SPICe+ forms, MoA and AoA'],
    mistakes: ['Choosing a company before you need one: a proprietorship has far fewer filings while you validate'],
    save: 'SRN, then CIN', source: 'https://www.mca.gov.in/', why: 'A company needs a CA audit every year by law; the legal documents set rules you will live with.'
  },
  audit: {
    title: 'Company statutory audit', label: 'pro', time: 'Yearly', fee: 'Professional fees',
    portal: null, guide: 'https://indiacode.gov.in/',
    documents: ['Books of account, bank statements, invoices, board minutes'],
    steps: ['Every company must have its accounts audited by a chartered accountant each year'],
    mistakes: [], save: 'Audit report', source: 'https://indiacode.gov.in/', why: 'Required by the Companies Act: only a CA can do it.'
  }
};
const LABELS = { diy: 'Safe to do yourself', care: 'Do it yourself, carefully', pro: 'Get a professional' };

function list() {
  return Object.entries(G).map(([key, g]) => ({ key, title: g.title, label: g.label, labelText: LABELS[g.label], time: g.time, fee: g.fee }));
}
function get(key) { const g = G[key]; return g ? { key, ...g, labelText: LABELS[g.label], checked: CHECKED } : null; }

// ---- due dates from the business profile ----
// profile: { entity: pvt|llp|proprietorship, gst: monthly|qrmp|none, staff: n, tds: bool }
function dueDates(profile = {}, from = new Date(), days = 90) {
  const out = [];
  const end = new Date(from.getTime() + days * 86400000);
  const add = (d, what, guide) => { if (d >= startOfDay(from) && d <= end) out.push({ date: d.toISOString().slice(0, 10), what, guide: guide || null }); };
  const y0 = from.getFullYear();
  for (let m = from.getMonth() - 1; m <= from.getMonth() + Math.ceil(days / 28) + 1; m++) {
    const at = (day, mm = m) => new Date(Date.UTC(y0, mm, day));
    const period = new Date(Date.UTC(y0, m - 1, 1)).toLocaleString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    if (profile.gst === 'monthly') { add(at(11), `GSTR-1 for ${period}`, 'gstReturn'); add(at(20), `GSTR-3B for ${period}`, 'gstReturn'); }
    const mon = ((m % 12) + 12) % 12;
    if (profile.gst === 'qrmp') {
      if ([0, 3, 6, 9].includes(mon)) { add(at(13), 'GSTR-1 for the last quarter (QRMP)', 'gstReturn'); add(at(22), 'GSTR-3B for the last quarter (22nd or 24th by state)', 'gstReturn'); }
      else add(at(25), `PMT-06 tax payment for ${period}`, 'gstReturn');
    }
    if (profile.tds) add(at(7), `Deposit TDS deducted in ${period}`);
    if (profile.staff >= 20) add(at(15), `EPF contribution for ${period}`);
    if (profile.staff >= 10) add(at(15), `ESI contribution for ${period}`);
  }
  for (const y of [y0, y0 + 1]) {
    const d = (mm, dd) => new Date(Date.UTC(y, mm - 1, dd));
    [[6, 15], [9, 15], [12, 15], [3, 15]].forEach(([mm, dd]) => add(d(mm, dd), 'Advance tax instalment (if your tax for the year is above the limit)'));
    if (profile.entity === 'pvt') {
      add(d(9, 30), 'AGM for the last financial year');
      add(d(10, 30), 'AOC-4: financial statements (30 days after a 30 Sep AGM)');
      add(d(11, 29), 'MGT-7 / MGT-7A: annual return (60 days after a 30 Sep AGM)');
      add(d(6, 30), 'DPT-3: return of deposits');
      add(d(4, 30), 'MSME Form 1 (if you owe MSME suppliers beyond 45 days)');
      add(d(10, 31), 'MSME Form 1 (if you owe MSME suppliers beyond 45 days)');
    }
    if (profile.entity === 'llp') { add(d(5, 30), 'LLP Form 11: annual return'); add(d(10, 30), 'LLP Form 8: accounts and solvency'); }
    if (profile.entity !== 'pvt') add(d(7, 31), 'Income tax return (if no tax audit applies)', 'itr');
    if (profile.gst && profile.gst !== 'none') add(d(12, 31), 'GSTR-9 annual return (if turnover is above ₹2 crore)');
  }
  const seen = new Set();
  return out.filter(x => { const k = x.date + x.what; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => a.date.localeCompare(b.date));
}
const startOfDay = d => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

// ---- getting paid: interest under MSMED Act s.16 ----
// Compound interest with monthly rests at three times the RBI bank rate, from the day after the due date.
function lateInterest({ amount, dueDate, paidDate, bankRate }) {
  const a = Number(amount), r = Number(bankRate);
  if (!(a > 0) || !(r > 0)) throw Object.assign(new Error('Enter the amount and the current RBI bank rate.'), { status: 400 });
  const due = new Date(dueDate), paid = paidDate ? new Date(paidDate) : new Date();
  if (isNaN(due) || isNaN(paid)) throw Object.assign(new Error('Enter valid dates.'), { status: 400 });
  const days = Math.max(0, Math.floor((paid - due) / 86400000));
  const monthly = (3 * r) / 100 / 12;
  const months = days / 30.4375;
  const owed = a * Math.pow(1 + monthly, months);
  return { amount: a, daysLate: days, annualRate: 3 * r, interest: Math.round(owed - a), total: Math.round(owed),
    note: 'Compound interest with monthly rests at three times the bank rate notified by the RBI (MSMED Act, section 16). Check the current bank rate on rbi.org.in.',
    source: 'https://www.indiacode.nic.in/show-data?actid=AC_CEN_46_77_00002_200627_1517807324919&orderno=16' };
}
const INVOICE_CLAUSE = (udyam) => `Supplier is a micro/small enterprise registered under Udyam No. ${udyam || '[your Udyam number]'}. Payment is due within the agreed period, not exceeding 45 days from acceptance, as required by section 15 of the MSMED Act, 2006. Delayed payments attract compound interest with monthly rests at three times the RBI bank rate (section 16).`;

// ---- help near me ----
const HELP = [
  { name: 'Common Service Centre (CSC)', for: 'Help with Udyam, GST registration and other government forms for a small fee', find: 'https://locator.csccloud.in/' },
  { name: 'District Industries Centre (DIC)', for: 'MSME schemes, PMEGP loans, state incentives; free', find: 'https://www.msme.gov.in/' },
  { name: 'MSME Champions control rooms', for: 'Free help with Udyam and MSME questions', find: 'https://udyamregistration.gov.in/' },
  { name: 'Startup India hub', for: 'DPIIT recognition, incubators, schemes; free', find: 'https://www.startupindia.gov.in/' },
  { name: 'College incubators and E-Cells', for: 'Mentors, often including CAs and lawyers who give free hours', find: 'https://www.startupindia.gov.in/' },
  { name: 'TReDS platforms (RXIL, M1xchange, Invoicemart)', for: 'Get invoices on large buyers paid early, without collateral', find: 'http://www.sidbi.in/en/treds' }
];

module.exports = { list, get, dueDates, lateInterest, INVOICE_CLAUSE, HELP, LABELS, CHECKED };
