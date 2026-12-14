// Offline checks for the rule layers (no server, no database, no LLM):
//   node eval/test-rules.js
// The assistant's rules and the idea triage are what keep the product working when the
// AI is rate-limited or down, so they get their own tests.
const assert = require('assert');
const { ruleAnswer, keyOf, jaccard } = require('../services/siteAssistant');
const { analyzeWithRules, detectIndustry } = require('../services/ideaService');

const pack = {
  name: 'MilletBox', industry: 'Restaurant', description: 'Millet bowls for office lunch.', address: 'Plot 12, Kondapur, Hyderabad',
  hours: 'Mon–Sat, 11 am to 4 pm', phone: '+91 90000 12345', whatsapp: '', email: '', delivery: 'Within 5 km, free above ₹399.', booking: '', extra: 'Valet parking available. We accept UPI and cards.',
  offer: { line: '20% off on monthly plans', till: '31 Dec' },
  offerings: [{ name: 'Millet Bowl', price: '₹199', description: 'Ragi base, veg toppings' }, { name: 'Juice Pack', price: '', description: 'Cold-pressed' },
    { name: 'Chicken Dum Biryani', price: '₹320', description: '' }, { name: 'Mutton Dum Biryani', price: '₹420', description: '' }],
  faqs: [{ q: 'Do you have vegan options?', a: 'Yes, all bowls can be vegan.', key: keyOf('Do you have vegan options?'), from: 'owner' },
    { q: 'Is the biryani spicy?', a: 'Medium spicy; we can make it mild.', key: keyOf('Is the biryani spicy?'), from: 'owner' }]
};
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('  ok', name); };

console.log('site assistant rules');
t('greeting', () => assert.equal(ruleAnswer('hello', pack).intent, 'greeting'));
t('hours', () => assert.match(ruleAnswer('what time do you open on saturday', pack).answer, /11 am/));
t('location', () => assert.match(ruleAnswer('where are you located?', pack).answer, /Kondapur/));
t('menu lists items with prices', () => { const r = ruleAnswer('show me the menu', pack); assert.equal(r.intent, 'menu'); assert.match(r.answer, /Millet Bowl — ₹199/); });
t('item price', () => assert.match(ruleAnswer('how much is the millet bowl', pack).answer, /₹199/));
t('item without price never gets an invented one', () => { const r = ruleAnswer('price of juice pack', pack); assert.doesNotMatch(r.answer, /Juice Pack — ₹/); assert.match(r.answer, /90000/); });
t('price of one item picks that item only', () => { const r = ruleAnswer('how much is mutton biryani', pack).answer; assert.match(r, /₹420/); assert.doesNotMatch(r, /₹320/); });
t('FAQ beats item match on a longer question', () => assert.match(ruleAnswer('can you make the biryani less spicy for kids?', pack).answer, /mild/));
t('free-text facts answer by sentence', () => assert.equal(ruleAnswer('is there parking?', pack).answer, 'Valet parking available.'));
t('owner FAQ', () => assert.match(ruleAnswer('any vegan options?', pack).answer, /vegan/));
t('offer', () => assert.match(ruleAnswer('any discount?', pack).answer, /20% off/));
t('delivery', () => assert.match(ruleAnswer('do you deliver?', pack).answer, /5 km/));
t('unknown question goes past the rules', () => assert.equal(ruleAnswer('is the food gluten free', pack), null));
t('missing hours is a gap, not a guess', () => assert.ok(ruleAnswer('when do you open', { ...pack, hours: '' }).gap));
t('question keys ignore word order and filler', () => assert.equal(keyOf('Do you deliver to Gachibowli?'), keyOf('deliver Gachibowli you do')));
t('similar questions match', () => assert.ok(jaccard(keyOf('Is the food gluten free?'), keyOf('is food gluten-free')) >= 0.6));

console.log('idea triage rules');
t('harmful idea is rejected', () => assert.equal(analyzeWithRules('selling fake degree certificates online').verdict, 'rejected'));
t('rejected idea builds nothing', () => assert.equal(analyzeWithRules('weed delivery app').modules.website, false));
t('portfolio is website-only', () => assert.equal(analyzeWithRules('a portfolio site for my photography').verdict, 'website-only'));
t('website-only skips marketing', () => assert.equal(analyzeWithRules('wedding invitation website for our wedding').modules.marketing, false));
t('a real business gets everything', () => { const a = analyzeWithRules('Home bakery in Gachibowli selling custom cakes, cupcakes and cookies'); assert.equal(a.verdict, 'business'); assert.ok(a.modules.campaigns && a.modules.assistant); });
t('too short needs info', () => assert.equal(analyzeWithRules('cake shop').verdict, 'needs-info'));
t('industry detection', () => { assert.equal(detectIndustry('physiotherapy clinic'), 'Healthcare'); assert.equal(detectIndustry('gym and yoga'), 'Fitness'); });
t('location detection', () => assert.match(analyzeWithRules('A tiffin service in Kondapur, Hyderabad for students').profile.location, /Kondapur/));
console.log(`\n${n} checks passed`);
process.exit(0);
