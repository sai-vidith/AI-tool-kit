const Journey = require('../models/Journey');
const { generateJSON } = require('./llm');

/**
 * The journey: one path from an idea to a running MSME, the same for everyone but adapted by track.
 *
 *   ideation -> research -> validate -> build -> protect -> launch -> grow
 *
 * Each stage holds tasks (yours or an agent's) and ends with a checkpoint: go on, change course
 * (back to research with what you learned) or stop. Someone who already runs a business starts at
 * "launch"; earlier stages are marked skipped, not hidden, so they can still open them.
 *
 * Task lists come from rules (below) so they work with no AI at all, and every legal or money
 * step links to the official source. The LLM only adds a few idea-specific tasks and drafts the
 * agent tasks; anything it writes is marked as an AI draft to check.
 */
const STAGES = [
  { key: 'ideation', label: 'Ideation', goal: 'Say clearly what problem you solve and for whom.' },
  { key: 'research', label: 'Brainstorm and research', goal: 'Find the riskiest assumptions and check them with real people.' },
  { key: 'validate', label: 'Validate', goal: 'Get proof people will pay: pre-orders, deposits or signed interest.' },
  { key: 'build', label: 'Build', goal: 'Make the first version that real customers can use.' },
  { key: 'protect', label: 'Protect and comply', goal: 'Register, protect your idea and get the licences you need.' },
  { key: 'launch', label: 'Launch', goal: 'Reach your first paying customers.' },
  { key: 'grow', label: 'Grow into an MSME', goal: 'Funding, schemes, hiring and the processes to run it well.' }
];
const STAGE_KEYS = STAGES.map(s => s.key);

const L = (label, url) => ({ label, url });
const LINKS = {
  udyam: L('Udyam registration (free)', 'https://udyamregistration.gov.in/'),
  mca: L('Company or LLP registration (MCA)', 'https://www.mca.gov.in/'),
  dpiit: L('DPIIT startup recognition', 'https://www.startupindia.gov.in/'),
  gst: L('GST registration', 'https://www.gst.gov.in/'),
  patentFiling: L('IP India: patent filing process', 'https://ipindia.gov.in/page-content/filing-process-1'),
  patentSearch: L('Indian patent search (InPASS)', 'https://iprsearch.ipindia.gov.in/PublicSearch/'),
  trademark: L('IP India: trademarks', 'https://ipindia.gov.in/'),
  bisCrs: L('BIS compulsory registration (electronics)', 'https://www.crsbis.in/BIS/howtoapply.do'),
  digitalSky: L('DGCA DigitalSky (drone type certificate, registration)', 'https://digitalsky.dgca.gov.in/'),
  droneRules: L('Drone Rules 2021', 'https://egazette.gov.in/WriteReadData/2021/229221.pdf'),
  fssai: L('FSSAI licence (FoSCoS)', 'https://foscos.fssai.gov.in/'),
  dpdp: L('Digital Personal Data Protection Act 2023', 'https://www.meity.gov.in/data-protection-framework'),
  pmegp: L('PMEGP loan subsidy', 'https://www.kviconline.gov.in/pmegpeportal/'),
  cgtmse: L('CGTMSE collateral-free loans', 'https://www.cgtmse.in/'),
  msmeSchemes: L('Ministry of MSME schemes', 'https://www.msme.gov.in/'),
  gbp: L('Google Business Profile', 'https://www.google.com/business/')
};

const T = (key, title, why, extra = {}) => ({ key, title, why, who: 'you', ...extra });
const A = (key, title, why, gen, extra = {}) => ({ key, title, why, who: 'agent', gen, ...extra });

// Tasks every track shares
const COMMON = {
  ideation: [
    T('ideation.problem', 'Write the problem in one sentence: who has it and what it costs them today', 'Everything later is checked against this sentence.'),
    A('ideation.angles', 'Draft 10 different angles on the idea', 'The first version of an idea is rarely the best one.', 'angles'),
    A('ideation.alternatives', 'List what people use today instead', 'Your real competitor is often a habit, a notebook or WhatsApp.', 'alternatives'),
    A('ideation.exists', 'Check whether it already exists, and what happened to those who tried', 'If others did it, learn from them; if they failed, know why before you start.', 'exists')
  ],
  research: [
    A('research.assumptions', 'Rank your riskiest assumptions', 'Test the one that kills the idea first, not the easiest one.', 'assumptions'),
    A('research.script', 'Write an interview script for possible customers', 'Ask about their past behaviour, not whether they like your idea.', 'interviewScript'),
    T('research.interviews', 'Talk to 10 possible customers and log what you learn', 'Ten honest conversations beat any report. Add each one to the evidence log.'),
    A('research.market', 'Size the market from the bottom up', 'Customers you can reach × what they would pay × how often.', 'marketSize'),
    T('research.costs', 'Estimate what it costs to start and how long your money lasts', 'Use Founder tools → Costs. Fill the blanks with real quotes.', { tool: 'costs' })
  ],
  validate: [
    T('validate.page', 'Put up a landing page with one clear offer', 'Visits and enquiries are cheap, honest signals.', { module: 'website' }),
    T('validate.commit', 'Get 5 pre-orders, deposits or signed letters of interest', 'Money or a signature is proof; compliments are not.'),
    T('validate.log', 'Record the results in the evidence log and decide', 'The checkpoint at the end of this stage is the most important one.')
  ],
  protect: [
    T('protect.founders', 'Agree the co-founder split and sign a founders\' agreement', 'Use Founder tools → Co-founders. Settle it before there is money to argue about.', { tool: 'founders' }),
    T('protect.entity', 'Choose and register the business form (proprietorship, LLP or private limited)', 'It decides tax, liability and whether investors can come in.', { links: [LINKS.mca] }),
    T('protect.udyam', 'Get Udyam registration', 'Free, online, and the key to most MSME schemes and loans.', { links: [LINKS.udyam] }),
    T('protect.gst', 'Check whether you need GST registration', 'Needed above the turnover limit, and for most online selling.', { links: [LINKS.gst] }),
    T('protect.trademark', 'Search and file a trademark for your name', 'Do it before you print anything.', { links: [LINKS.trademark] })
  ],
  launch: [
    T('launch.site', 'Publish the website', 'Your address on the internet.', { module: 'website' }),
    T('launch.gbp', 'Create a Google Business Profile', 'Free, and how local customers find you.', { links: [LINKS.gbp] }),
    T('launch.marketing', 'Make the marketing plan', 'Channels, content and a weekly rhythm.', { module: 'marketing' }),
    T('launch.price', 'Set your price and take payments (UPI, cards)', 'Make paying the easiest step.'),
    T('launch.first10', 'Get your first 10 paying customers and ask each for a review', 'Reviews make the next 100 cheaper.')
  ],
  grow: [
    A('grow.schemes', 'Find the schemes and loans you qualify for', 'Many founders never claim support that is theirs.', 'schemes', { links: [LINKS.pmegp, LINKS.cgtmse, LINKS.msmeSchemes] }),
    A('grow.hiring', 'Plan your first 3 hires', 'Hire for the work you do most, not the title.', 'hiring'),
    A('grow.finance', 'Set up a monthly finance view', 'Revenue, costs, cash in the bank and months of runway, every month.', 'finance'),
    T('grow.compliance', 'Set up your compliance calendar (ROC, GST, TDS, PF and ESI)', 'Use Founder tools → Do it yourself: your due dates, step-by-step guides and reminders. Late filings cost fees and block funding.', { tool: 'diy' }),
    T('grow.sops', 'Write down how the repeated work is done (SOPs)', 'So the business runs when you are away.'),
    T('grow.api', 'Connect your other apps (API and alerts)', 'Enquiries reach you on Slack, Discord or Telegram.', { module: 'api' })
  ]
};

// What changes by track
const TRACK = {
  hardware: {
    label: 'Hardware product',
    build: [
      T('build.works', 'Make a works-like prototype', 'Prove the core function before the looks.'),
      T('build.looks', 'Make a looks-like prototype', 'What customers see and hold.'),
      A('build.bom', 'Write the bill of materials and cost per unit at 100 and 1,000 units', 'Hardware margins are decided here.', 'bom'),
      T('build.vendors', 'Shortlist 2 contract manufacturers or assemblers and get quotes', 'Never depend on one supplier.'),
      T('build.pilot', 'Run a pilot with 3 customers and record the results', 'Field use finds what the bench misses.')
    ],
    protect: [
      T('protect.priorart', 'Search for existing patents before you show the design in public', 'Public disclosure before filing can cost you the patent.', { links: [LINKS.patentSearch] }),
      T('protect.provisional', 'File a provisional patent application', 'It holds your filing date for 12 months (no extension) while you finish the design. Recognised startups pay reduced official fees.', { links: [LINKS.patentFiling, LINKS.dpiit] }),
      T('protect.complete', 'File the complete specification within 12 months', 'A provisional that is not followed up lapses.', { links: [LINKS.patentFiling] })
    ]
  },
  software: {
    label: 'Software or app',
    build: [
      T('build.mvp', 'Build the smallest version that solves the problem', 'One job done well beats ten done badly.'),
      T('build.beta', 'Get 10 beta users using it every week', 'Weekly use is the signal; sign-ups are not.'),
      T('build.charge', 'Ask for payment, even a small one', 'Paying users tell you the truth.'),
      A('build.metrics', 'Pick 3 numbers to watch every week', 'Activation, retention and revenue.', 'metrics')
    ],
    protect: [
      T('protect.privacy', 'Write a privacy policy and collect only the data you need', 'Required when you handle personal data.', { links: [LINKS.dpdp] }),
      T('protect.dpiit', 'Apply for DPIIT startup recognition', 'Tax benefits and lower patent and trademark fees.', { links: [LINKS.dpiit] })
    ]
  },
  local: {
    label: 'Local shop or service',
    build: [
      T('build.location', 'Choose the location and check footfall at the hours you will open', 'Rent is your biggest fixed cost.'),
      T('build.suppliers', 'Line up 2 suppliers for each key item', 'So one late delivery does not close you for a day.'),
      A('build.opening', 'Make an opening checklist and first-month budget', 'Fewer surprises in week one.', 'opening'),
      T('build.staff', 'Hire and train the first staff', 'Write down how you want customers treated.')
    ],
    protect: [
      T('protect.shop', 'Get the shop and establishment licence from your state', 'Needed for most premises with staff.')
    ]
  },
  msme: {
    label: 'Existing business',
    build: [
      A('build.audit', 'Map where customers come from today and what each channel costs', 'Grow what already works first.', 'channels'),
      T('build.channel', 'Add one new channel and run it for 4 weeks', 'One at a time, so you can tell what worked.'),
      T('build.digitise', 'Move orders, stock or bookings off paper', 'You cannot improve what you cannot see.')
    ],
    protect: []
  }
};

// Extra tasks by flag
const FLAG_TASKS = {
  drone: { protect: [
    T('protect.dgca.tc', 'Get a DGCA type certificate for each drone model (Form D-1 on DigitalSky)', 'Drones flown commercially must conform to a type certificate; nano and model drones are exempt.', { links: [LINKS.digitalSky, LINKS.droneRules] }),
    T('protect.dgca.reg', 'Register each drone and get its unique number (Form D-2)', 'Every drone needs one before it flies.', { links: [LINKS.digitalSky] }),
    T('protect.dgca.pilot', 'Get remote pilot certificates through a DGCA-approved training school', 'Operators need certified pilots.', { links: [LINKS.digitalSky] }),
    T('protect.dgca.import', 'Plan parts sourcing: assembled drones cannot be imported, parts can', 'The import ban since February 2022 shapes your supply chain.', { links: [LINKS.droneRules] })
  ] },
  electronics: { protect: [
    T('protect.bis', 'Check whether your product needs BIS registration, and test at a BIS-recognised lab', 'Many electronic products cannot be sold without it.', { links: [LINKS.bisCrs] })
  ] },
  food: { protect: [
    T('protect.fssai', 'Get FSSAI registration or licence', 'Required for anyone who makes, stores or sells food.', { links: [LINKS.fssai] })
  ] }
};

const lc = s => String(s || '').toLowerCase();
function detect(idea) {
  const a = idea.analysis || {};
  const text = lc([idea.text, ...(idea.answers || []).map(x => x.a), a.summary, a.industry].join(' '));
  const flags = [];
  if (/\bdrones?\b|\buav\b|quadcopter/.test(text)) flags.push('drone');
  if (/drone|device|gadget|sensor|\biot\b|wearable|electronic|pcb|battery|charger|robot|smart (lock|meter|plug)/.test(text)) flags.push('electronics');
  if (/food|bak(e|ery)|cake|restaurant|cafe|kitchen|tiffin|catering|sweets|snack|pickle/.test(text) || ['Restaurant', 'Cafe', 'Bakery'].includes(a.industry)) flags.push('food');
  let track = 'local';
  if (/already (run|have|own)|existing (business|shop|store)|we run|i run|my (shop|store|business) (is|has)|since (19|20)\d\d|\d+ years? (in business|old business)|our customers/.test(text)) track = 'msme';
  else if (flags.includes('drone') || flags.includes('electronics') || /hardware|manufactur|machine|3d print|product design|prototype/.test(text)) track = 'hardware';
  else if (a.industry === 'Software' || /\bapp\b|saas|software|platform|marketplace|web app|startup/.test(text)) track = 'software';
  return { track, flags: [...new Set(flags)] };
}

function stageTasks(stage, track, flags) {
  const t = TRACK[track];
  let tasks = stage === 'build' ? t.build : [...(COMMON[stage] || []), ...(stage === 'protect' ? t.protect : [])];
  if (stage === 'protect' && track === 'msme') tasks = tasks.filter(x => x.key !== 'protect.entity');
  for (const f of flags) tasks = [...tasks, ...(FLAG_TASKS[f]?.[stage] || [])];
  // A drone covers electronics compliance through DGCA; keep BIS too, it may still apply to chargers and parts
  return tasks.map(x => ({ ...x, links: x.links || [] }));
}

function newStages(track, flags, startAt) {
  const start = STAGE_KEYS.indexOf(startAt);
  return STAGES.map((s, i) => ({
    key: s.key,
    status: i < start ? 'skipped' : i === start ? 'active' : 'locked',
    tasks: stageTasks(s.key, track, flags)
  }));
}

async function getOrCreate(idea) {
  const found = await Journey.findOne({ ideaId: idea._id });
  if (found) return found;
  const { track, flags } = detect(idea);
  const startAt = track === 'msme' ? 'launch' : 'ideation';
  try {
    return await Journey.create({ ideaId: idea._id, userId: idea.userId, track, flags, stages: newStages(track, flags, startAt) });
  } catch (e) {
    if (e.code === 11000) return Journey.findOne({ ideaId: idea._id }); // two requests raced: use the winner
    throw e;
  }
}

// Change track or the starting stage. Tasks already done are kept when they still exist.
async function reshape(journey, { track, startAt }) {
  const t = track && TRACK[track] ? track : journey.track;
  const done = new Map(journey.stages.flatMap(s => s.tasks).filter(x => x.status !== 'todo').map(x => [x.key, x]));
  const custom = journey.stages.map(s => s.tasks.filter(x => x.custom));
  const start = STAGE_KEYS.includes(startAt) ? startAt : (journey.stages.find(s => s.status === 'active')?.key || 'ideation');
  const stages = newStages(t, journey.flags, start).map((s, i) => ({
    ...s, tasks: [...s.tasks, ...custom[i]].map(x => done.get(x.key) || x)
  }));
  journey.track = t; journey.stages = stages; journey.status = 'active'; journey.version += 1;
  return journey.save();
}

// Workspace modules finish tasks on their own (the website task is done when the website is built)
function syncModules(journey, modules = {}) {
  let changed = false;
  for (const s of journey.stages) for (const task of s.tasks) {
    if (task.module && task.status === 'todo' && modules[task.module]?.state === 'done') {
      task.status = 'done'; task.doneAt = new Date(); task.outputSource = 'rules'; task.output = `Done in the ${task.module} tab.`; changed = true;
    }
  }
  return changed;
}

// The one thing to do next
function nextStep(journey) {
  if (journey.status === 'stopped') return { kind: 'stopped', text: 'You stopped this idea. Reopen it from the Journey tab if things change.' };
  const stage = journey.stages.find(s => s.status === 'active');
  if (!stage) return { kind: 'finished', text: 'Every stage is done. Keep the monthly finance view and SOPs up to date.' };
  const meta = STAGES.find(s => s.key === stage.key);
  const todo = stage.tasks.filter(t => t.status === 'todo');
  const pick = todo.find(t => t.who === 'you' && !t.module) || todo[0];
  if (!pick) return { kind: 'checkpoint', stage: stage.key, stageLabel: meta.label,
    text: `${meta.label} is done. Decide: go on, change course, or stop.` };
  return { kind: 'task', stage: stage.key, stageLabel: meta.label, task: pick.key, who: pick.who, module: pick.module || null,
    text: pick.title, why: pick.why, links: pick.links, left: todo.length };
}

function decide(journey, stageKey, decision, note) {
  const i = journey.stages.findIndex(s => s.key === stageKey);
  const stage = journey.stages[i];
  if (!stage || stage.status !== 'active') throw Object.assign(new Error('Only the current stage can be decided.'), { status: 409 });
  if (!['go', 'pivot', 'stop'].includes(decision)) throw Object.assign(new Error('Decision must be go, pivot or stop.'), { status: 400 });
  stage.decision = decision; stage.decisionNote = String(note || '').slice(0, 1000); stage.decidedAt = new Date();
  if (decision === 'go') {
    stage.status = 'done';
    const next = journey.stages.slice(i + 1).find(s => s.status === 'locked');
    if (next) next.status = 'active';
  } else if (decision === 'pivot') {
    // Change course: go back to research with what you learned. Earlier answers stay in the evidence log.
    const back = Math.max(1, Math.min(i, STAGE_KEYS.indexOf('research')));
    journey.stages.forEach((s, j) => {
      if (j < back) return;
      s.status = j === back ? 'active' : 'locked';
      if (j >= back && j <= i) s.tasks.forEach(t => { if (t.who === 'you' && !t.module && t.key !== 'research.interviews') t.status = 'todo'; });
    });
  } else {
    journey.status = 'stopped';
  }
  journey.version += 1;
  return journey;
}

function reopen(journey) { journey.status = 'active'; journey.version += 1; return journey; }

// ---- agent drafts ----
function ideaBrief(idea, journey) {
  const a = idea.analysis || {};
  const ev = (journey.evidence || []).slice(-8).map(e => `- ${e.assumption}: ${e.finding} (${e.result})`).join('\n');
  return [`Idea: ${idea.text.slice(0, 1200)}`, a.industry && `Industry: ${a.industry}`, a.profile?.location && `Location: ${a.profile.location}`,
    a.profile?.targetAudience && `Customers: ${a.profile.targetAudience}`, a.profile?.keyServices?.length && `Offer: ${a.profile.keyServices.join(', ')}`,
    `Track: ${TRACK[journey.track].label}`, ev && `Evidence so far:\n${ev}`].filter(Boolean).join('\n');
}

const GEN = {
  exists: { ask: 'Using the similar companies listed above (from our cited library) and your own knowledge of types of businesses, say whether this idea already exists, in what forms, and what this founder must do differently. Do not invent company names that are not in the list above; describe types instead.',
    context: (idea, journey) => {
      const r = require('./similarStartups').forIdea(idea, journey);
      return [...r.matches.slice(0, 3), ...r.failures.slice(0, 2)].map(m => `${m.name} (${m.sector}, ${m.outcome}): ${m.started || m.summary || ''} Lesson: ${m.lessons[0] || '-'}`);
    },
    rules: ctx => ctx?.length ? [...ctx, 'Open "Startups like yours" below for the full stories and sources.'] : ['No close match in our cited library yet. Search Google, Play Store and IndiaMART for your idea in your city, and note who does it today.'] },
  angles: { ask: 'Give 10 genuinely different angles on this idea (different customer, channel, pricing model or format). One line each.',
    rules: () => ['Sell to businesses instead of consumers (or the reverse)', 'A subscription instead of one-off sales', 'Start online only, then open a physical spot',
      'A premium version for a small group', 'A budget version for many', 'Rent or lease instead of selling', 'Serve one neighbourhood or niche first',
      'Partner with an existing business that already has your customers', 'Sell the know-how (training, kits) as well as the product', 'Bundle with a related service'] },
  alternatives: { ask: 'List 5-8 things people use today instead of this idea (habits, tools, competitors, doing nothing). Do not invent company names you are not sure exist; describe the type instead.',
    rules: () => ['Doing it themselves', 'Asking friends or family', 'A local shop or informal provider', 'A large national brand or app', 'Doing nothing and living with the problem'] },
  assumptions: { ask: 'List the 6 riskiest assumptions behind this idea, most dangerous first. For each: the assumption, and the cheapest way to test it this week.',
    rules: () => ['Customers have this problem often enough to pay - test: 10 interviews about the last time it happened',
      'They will pay your price - test: ask for a pre-order or deposit', 'You can reach them cheaply - test: one week of one channel, count enquiries',
      'You can deliver at a profit - test: cost one real order end to end', 'No rule or licence blocks you - test: check the official links in Protect',
      'You can make it again and again - test: deliver to 5 customers in a row'] },
  interviewScript: { ask: 'Write a customer interview script of 8 questions about past behaviour (not opinions about the idea), plus 3 things to watch for. Mom-test style.',
    rules: () => ['Tell me about the last time you had this problem.', 'What did you do about it?', 'What did that cost you, in money or time?',
      'What have you tried that did not work?', 'How often does it happen?', 'Who else is involved when it happens?', 'If you could fix one part of it, which?',
      'Can I show you something next week and ask you to try it?', 'Watch for: specific past stories (good), compliments (ignore), offers to pay or introduce (strong)'] },
  marketSize: { ask: 'Explain how to size this market bottom-up: who exactly, how many can be reached in the first city, price, frequency. Show the formula with placeholders for numbers the founder must find. Do not invent statistics.',
    rules: () => ['Customers in your first area you can actually reach: ____', '× share you can win in year one (be modest, 1-5%): ____',
      '× price per purchase: ₹____', '× purchases per year: ____', '= first-year revenue you can aim for. Check each number with your interviews.'] },
  bom: { ask: 'Draft a bill-of-materials outline for this hardware product: main parts grouped by subsystem, what drives cost, and what changes between 100 and 1,000 units. No prices unless clearly marked as a guess to verify.',
    rules: () => ['Electronics: controller, sensors, power, connectors', 'Mechanical: frame or enclosure, fasteners', 'Firmware and testing time',
      'Packaging and manuals', 'Certification and lab tests', 'At 1,000 units: tooling replaces 3D printing, parts are bought in bulk, testing is per batch'] },
  metrics: { ask: 'Suggest the 3 numbers this product should watch weekly, with how to measure each simply.',
    rules: () => ['Activation: share of new users who complete the main task in week one', 'Retention: share still active after 4 weeks', 'Revenue: paying customers and monthly revenue'] },
  opening: { ask: 'Make an opening checklist (licences, setup, stock, staff, launch day) and a first-month budget outline with categories only.',
    rules: () => ['Licences in hand and displayed', 'Fit-out and equipment tested', 'Opening stock for 2 weeks', 'Staff trained on the menu or services',
      'Payment (UPI QR, card) working', 'Google Business Profile live', 'Budget: rent, salaries, stock, utilities, marketing, a 20% buffer'] },
  channels: { ask: 'List the customer channels this kind of business usually has, and for each the one number to track (cost per customer, repeat rate).',
    rules: () => ['Walk-in and word of mouth: repeat rate', 'Phone and WhatsApp: enquiries per week', 'Google Maps: calls and direction requests',
      'Instagram: messages per post', 'Aggregators: commission per order'] },
  schemes: { ask: 'List Indian central schemes this business could look at (for example PMEGP, CGTMSE, Mudra, Stand-Up India, Startup India Seed Fund, MSME schemes), one line each on who it suits. Say the founder must check eligibility on the official site. Do not state amounts you are unsure of.',
    rules: () => ['PMEGP: subsidy on a bank loan for a new micro enterprise (manufacturing projects up to ₹50 lakh, services up to ₹20 lakh)',
      'CGTMSE: guarantee so banks lend without collateral', 'Mudra loans through banks for small units',
      'Startup India Seed Fund (DPIIT-recognised startups)', 'State industrial policy incentives: check your state portal',
      'Check eligibility on each official site before applying.'] },
  hiring: { ask: 'Plan the first 3 hires for this business: role, what they own, when to hire (trigger), and whether part-time or contract works first.',
    rules: () => ['1. The role that takes most of your time today - hire when you are turning work away', '2. Sales or customer support - hire when enquiries go unanswered',
      '3. Operations or finance help (part-time CA first) - hire when monthly filings and payments pile up'] },
  finance: { ask: 'Lay out a simple monthly finance view for this business: rows to fill, and the 3 warning signs to watch.',
    rules: () => ['Revenue this month', 'Direct costs (materials, delivery)', 'Fixed costs (rent, salaries, software)', 'Profit or loss', 'Cash in the bank',
      'Runway: cash ÷ monthly loss', 'Warning signs: runway under 6 months, unpaid invoices over 60 days, costs growing faster than revenue'] }
};

async function draft(idea, journey, taskKey) {
  const task = journey.stages.flatMap(s => s.tasks).find(t => t.key === taskKey);
  if (!task) throw Object.assign(new Error('Task not found'), { status: 404 });
  const g = GEN[task.gen];
  if (!g) throw Object.assign(new Error('This task is yours to do; mark it done when it is.'), { status: 400 });
  const ctx = g.context ? g.context(idea, journey) : null;
  const r = await generateJSON({
    task: `journey-${task.gen}`, temperature: 0.6, maxTokens: 900, requiredKeys: ['items'],
    system: 'You help founders in India take the next step on an idea. Be specific to this idea. Never invent statistics, prices, laws or company names; if a number is needed, leave a blank for the founder. Return JSON only.',
    prompt: `${ideaBrief(idea, journey)}${ctx?.length ? `\n\nSimilar companies from our library:\n${ctx.join('\n')}` : ''}\n\nTask: ${task.title}\n${g.ask}\n\nReturn {"items":["..."]}`
  });
  const items = r.ok && Array.isArray(r.data.items) ? r.data.items.map(x => String(typeof x === 'string' ? x : Object.values(x).join(' - ')).slice(0, 400)).slice(0, 12) : g.rules(ctx);
  task.output = items.map(x => `• ${x}`).join('\n');
  task.outputSource = r.ok ? 'llm' : 'rules';
  task.status = 'done'; task.doneAt = new Date();
  journey.version += 1;
  return task;
}

// One LLM call per journey: up to 2 tasks per stage that only make sense for this idea
async function tailor(idea, journey) {
  if (journey.tailored !== 'none') return journey;
  const r = await generateJSON({
    task: 'journey-tailor', temperature: 0.5, maxTokens: 1000, requiredKeys: ['tasks'],
    system: 'You add idea-specific steps to a founder journey in India. Only add steps that are clearly needed for THIS idea and are not generic. Never invent laws or fees. Return JSON only.',
    prompt: `${ideaBrief(idea, journey)}\n\nStages: ${STAGE_KEYS.join(', ')}.\nReturn {"tasks":[{"stage":"one of the stages","title":"short imperative","why":"one sentence"}]} with at most 8 tasks, at most 2 per stage.`
  });
  // Written with atomic updates, not journey.save(): the founder may be ticking tasks off while
  // this call runs, and a whole-document save would clash with (or undo) their changes.
  const Journey = require('../models/Journey');
  let tailored = 'rules';
  if (r.ok && Array.isArray(r.data.tasks)) {
    const per = {};
    for (const t of r.data.tasks) {
      if (!STAGE_KEYS.includes(t.stage) || !t.title || (per[t.stage] = (per[t.stage] || 0) + 1) > 2) continue;
      const task = { key: `${t.stage}.x${per[t.stage]}`, title: String(t.title).slice(0, 160), why: String(t.why || '').slice(0, 300), who: 'you', custom: true, links: [], status: 'todo' };
      await Journey.updateOne({ _id: journey._id, 'stages.key': t.stage, 'stages.tasks.key': { $ne: task.key } },
        { $push: { 'stages.$.tasks': task } });
    }
    tailored = 'llm';
  }
  await Journey.updateOne({ _id: journey._id }, { $set: { tailored }, $inc: { version: 1 } });
  return Journey.findById(journey._id);
}

function view(journey) {
  const j = journey.toObject ? journey.toObject() : journey;
  return {
    ...j, trackLabel: TRACK[j.track].label,
    stages: j.stages.map(s => {
      const meta = STAGES.find(x => x.key === s.key);
      return { ...s, label: meta.label, goal: meta.goal, done: s.tasks.filter(t => t.status !== 'todo').length, total: s.tasks.length };
    }),
    next: nextStep(j)
  };
}

module.exports = { STAGES, STAGE_KEYS, TRACK, LINKS, detect, stageTasks, getOrCreate, reshape, syncModules, nextStep, decide, reopen, draft, tailor, view, ideaBrief };
