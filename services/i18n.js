const crypto = require('crypto');
const axios = require('axios');
const Translation = require('../models/Translation');
const { generateJSON } = require('./llm');

/**
 * Telugu and Hindi.
 *  - Fixed bot text (help, language switch) is translated by hand below.
 *  - Everything else (task titles, guides, answers) is machine-translated once and cached in MongoDB.
 *    Translator: TRANSLATE_URL if set (your own server, e.g. AI4Bharat IndicTrans2, MIT licence:
 *    POST {source:'en', target:'te', texts:[...]} -> {translations:[...]}), else the LLM.
 *  - Commands, links, numbers and amounts stay as they are, so "deck" works in every language.
 * If translation fails, the English text is shown: never a blank.
 */
const LANGS = { en: 'English', hi: 'हिन्दी', te: 'తెలుగు' };
const NAMES = { en: 'English', hi: 'Hindi', te: 'Telugu' };
const ALIASES = { english: 'en', en: 'en', hindi: 'hi', hi: 'hi', 'हिंदी': 'hi', 'हिन्दी': 'hi', telugu: 'te', te: 'te', 'తెలుగు': 'te' };

const HELP = {
  hi: `आप ये भेज सकते हैं (कमांड अंग्रेज़ी में ही लिखें):
• next: आपका अगला कदम
• done: वह कदम पूरा हुआ
• draft: एजेंट अगला काम तैयार करेगा
• log <आपने क्या सीखा>: सबूत की सूची में जोड़ें (समर्थन में हो तो yes:, खिलाफ हो तो no: से शुरू करें)
• deck: आपका पिच डेक (PowerPoint)
• plan: एक पेज का प्लान (PDF)
• loan: कौन-सा लोन सही है और बैंक के लिए प्रोजेक्ट रिपोर्ट (PDF)
• due: अगले महीने की फाइलिंग
• guide <नाम>: खुद फाइल कैसे करें
• filed <रेफरेंस नंबर>: अगली फाइलिंग पूरी हुई
• brief: CA, CSC या DIC के पास ले जाने के लिए एक पेज (PDF)
• similar: आपके जैसे स्टार्टअप
• stages: आप सफर में कहाँ हैं
• go / pivot / stop: चेकपॉइंट पर फैसला
• ideas, फिर "use 2": दूसरा आइडिया चुनें
• idea <आपका आइडिया>: नया आइडिया शुरू करें
• language english / telugu / hindi: भाषा बदलें
या अपने बिज़नेस के बारे में कुछ भी पूछें। आप वॉइस नोट भी भेज सकते हैं।`,
  te: `మీరు ఇవి పంపవచ్చు (కమాండ్‌లు ఇంగ్లీష్‌లోనే రాయండి):
• next: మీ తదుపరి అడుగు
• done: ఆ అడుగు పూర్తయింది
• draft: ఏజెంట్ తదుపరి పనిని సిద్ధం చేస్తుంది
• log <మీరు తెలుసుకున్నది>: ఆధారాల జాబితాలో చేర్చండి (అనుకూలమైతే yes:, వ్యతిరేకమైతే no: తో మొదలుపెట్టండి)
• deck: మీ పిచ్ డెక్ (PowerPoint)
• plan: ఒక పేజీ ప్లాన్ (PDF)
• loan: ఏ లోన్ సరిపోతుంది, బ్యాంక్ కోసం ప్రాజెక్ట్ రిపోర్ట్ (PDF)
• due: వచ్చే నెల చేయాల్సిన ఫైలింగ్‌లు
• guide <పేరు>: మీరే ఎలా ఫైల్ చేయాలి
• filed <రిఫరెన్స్ నంబర్>: తదుపరి ఫైలింగ్ పూర్తయింది
• brief: CA, CSC లేదా DIC దగ్గరకు తీసుకెళ్లడానికి ఒక పేజీ (PDF)
• similar: మీలాంటి స్టార్టప్‌లు
• stages: మీ ప్రయాణంలో మీరు ఎక్కడ ఉన్నారు
• go / pivot / stop: చెక్‌పాయింట్ వద్ద నిర్ణయం
• ideas, తర్వాత "use 2": వేరే ఐడియా ఎంచుకోండి
• idea <మీ ఐడియా>: కొత్త ఐడియా మొదలుపెట్టండి
• language english / telugu / hindi: భాష మార్చండి
లేదా మీ వ్యాపారం గురించి ఏదైనా అడగండి. వాయిస్ నోట్ కూడా పంపవచ్చు.`
};
const SWITCHED = {
  en: 'Language set to English.',
  hi: 'भाषा हिन्दी कर दी गई है। कमांड अंग्रेज़ी में ही भेजें, जैसे next या deck। "help" भेजें सब देखने के लिए।',
  te: 'భాష తెలుగుకి మార్చబడింది. కమాండ్‌లు ఇంగ్లీష్‌లోనే పంపండి, ఉదా. next లేదా deck. అన్నీ చూడడానికి "help" పంపండి.'
};
const HEARD = { en: 'Heard', hi: 'सुना', te: 'విన్నది' };

function parseLanguage(msg) {
  const m = String(msg).trim().toLowerCase().match(/^\/?(?:language|lang|bhasha|भाषा|భాష)\s*(\S*)$/);
  const word = m ? m[1] : String(msg).trim().toLowerCase();
  if (m && !m[1]) return 'ask';
  return ALIASES[word] || (m ? 'ask' : null);
}

const key = (lang, text) => crypto.createHash('sha1').update(`${lang}|${text}`).digest('hex');

async function viaService(texts, lang) {
  const r = await axios.post(process.env.TRANSLATE_URL, { source: 'en', target: lang, texts }, { timeout: 30000 });
  const out = r.data?.translations;
  return Array.isArray(out) && out.length === texts.length ? out.map(String) : null;
}
async function viaLLM(texts, lang) {
  const r = await generateJSON({
    task: 'translate', temperature: 0.2, maxTokens: 3000, requiredKeys: ['translations'], maxAttempts: 3, timeoutMs: 30000, max429WaitMs: 8000,
    system: `Translate each string from English to ${NAMES[lang]} for a small-business owner in India. Use simple everyday ${NAMES[lang]} (common English business words like GST, loan, PDF may stay in English). Keep these exactly as they are: URLs, numbers, amounts with ₹ or Rs, form names (GSTR-3B, AOC-4), and any word in double quotes or at the start of a bullet that is a command (next, done, draft, log, deck, plan, loan, due, guide, filed, brief, similar, stages, go, pivot, stop, ideas, use, idea, help, language). Keep line breaks and bullets. Return JSON only.`,
    prompt: `Return {"translations":[...]} with exactly ${texts.length} strings, in order:\n${JSON.stringify(texts)}`
  });
  const out = r.ok ? r.data.translations : null;
  return Array.isArray(out) && out.length === texts.length ? out.map(String) : null;
}

// Translate many strings; cached; falls back to English per string
async function translate(texts, lang) {
  if (!lang || lang === 'en' || !LANGS[lang]) return texts;
  const want = texts.map(t => String(t ?? ''));
  const keys = want.map(t => key(lang, t));
  const cached = new Map((await Translation.find({ key: { $in: keys } }).lean()).map(c => [c.key, c.out]));
  const missing = [...new Set(want.filter((t, i) => t.trim() && !cached.has(keys[i])))];
  for (let i = 0; i < missing.length; i += 20) {
    const batch = missing.slice(i, i + 20);
    let out = null, by = 'llm';
    try { if (process.env.TRANSLATE_URL) { out = await viaService(batch, lang); by = 'service'; } } catch (e) { console.error('translate service:', e.message); }
    if (!out) { out = await viaLLM(batch, lang).catch(() => null); by = 'llm'; }
    if (!out) continue;
    const ops = batch.map((t, j) => ({ updateOne: { filter: { key: key(lang, t) }, update: { $setOnInsert: { key: key(lang, t), lang, out: out[j], by } }, upsert: true } }));
    await Translation.bulkWrite(ops, { ordered: false }).catch(() => {});
    batch.forEach((t, j) => cached.set(key(lang, t), out[j]));
  }
  return want.map((t, i) => cached.get(keys[i]) ?? t);
}

// Chat replies: hand-translated help, machine translation for the rest, files untouched
async function localizeReplies(replies, lang, englishHelp) {
  if (!lang || lang === 'en') return replies;
  const out = replies.map(r => ({ ...r }));
  const todo = [];
  out.forEach((r, i) => {
    if (r.lang === lang) return;                               // already written in this language
    if (r.text && r.text === englishHelp && HELP[lang]) { r.text = HELP[lang]; return; }
    if (r.text) todo.push([i, 'text']);
    if (r.caption) todo.push([i, 'caption']);
  });
  const done = await translate(todo.map(([i, f]) => out[i][f]), lang);
  todo.forEach(([i, f], n) => { out[i][f] = done[n]; });
  return out;
}

module.exports = { LANGS, NAMES, HELP, SWITCHED, HEARD, parseLanguage, translate, localizeReplies };
