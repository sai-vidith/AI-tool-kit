const crypto = require('crypto');
const Idea = require('../models/Idea');
const Website = require('../models/Website');
const Enquiry = require('../models/Enquiry');
const { ChatLink, LinkCode } = require('../models/ChatLink');
const journeyService = require('./journeyService');
const documents = require('./documents');
const ideaService = require('./ideaService');
const { generateJSON } = require('./llm');
const similar = require('./similarStartups');
const diy = require('./diyGuides');
const dueReminders = require('./dueReminders');
const i18n = require('./i18n');

/**
 * The founder's workspace in a chat (Telegram or WhatsApp): no laptop, no files to carry.
 * Ask "next", log what you learned, say "deck" and the pitch deck arrives as a file.
 *
 * Channel-agnostic: handle() takes { channel, from, name, text } and returns replies:
 *   { text } | { document: { buffer, filename, type }, caption, url }
 * The adapters (routes/bots.js) turn those into Telegram or WhatsApp API calls.
 *
 * Commands are matched by rules first (instant, free, work with no AI). Anything else is a
 * question, answered by the LLM from this idea's facts and journey, with a rules fallback.
 */
const baseUrl = () => (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
const hash = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const RATE = { windowMs: 60000, max: parseInt(process.env.CHAT_MAX_PER_MIN || '20', 10) };
const recent = new Map();

function limited(key) {
  const now = Date.now();
  const arr = (recent.get(key) || []).filter(t => now - t < RATE.windowMs);
  arr.push(now); recent.set(key, arr);
  if (recent.size > 5000) for (const [k, v] of recent) if (!v.some(t => now - t < RATE.windowMs)) recent.delete(k);
  return arr.length > RATE.max;
}

async function newCode(userId) {
  const code = String(crypto.randomInt(100000, 1000000));
  await LinkCode.create({ codeHash: hash(code), userId, expiresAt: new Date(Date.now() + 10 * 60000) });
  return code;
}

const HELP = `Here is what you can send:
• next: your next step
• done: mark that step done
• draft: let the agent draft the next agent task
• log <what you learned>: add it to the evidence log (start with yes: or no: if it supports or goes against the idea)
• deck: your pitch deck (PowerPoint)
• plan: your one-page plan (PDF)
• site: your website link
• posters: where to get your posters
• enquiries: the latest customer enquiries
• stages: where you are in the journey
• similar: startups like yours, and what they did
• due: filings due in the next month
• guide <name>: how to file it yourself (send "guide" for the list)
• filed <reference>: mark the next due filing done
• brief: one page to take to a CA, CSC or DIC (PDF)
• loan: which loan fits and a project report draft for the bank (PDF)
• go / pivot / stop: decide at a checkpoint
• ideas: list your ideas, then "use 2" to switch
• idea <text>: start a new idea
• language telugu / hindi / english: change the language
Or just ask a question about your business. Voice notes work too.`;

const title = i => i.chosenName || i.analysis?.title || i.text.slice(0, 40);

async function activeIdea(link) {
  if (link.activeIdeaId) {
    const i = await Idea.findOne({ _id: link.activeIdeaId, userId: link.userId });
    if (i) return i;
  }
  const i = await Idea.findOne({ userId: link.userId, 'analysis.verdict': { $ne: 'rejected' } }).sort({ updatedAt: -1 });
  if (i) await ChatLink.updateOne({ _id: link._id }, { $set: { activeIdeaId: i._id } });
  return i;
}

function stepText(n, ideaName) {
  if (n.kind !== 'task') return `${ideaName}: ${n.text}`;
  const links = (n.links || []).map(l => `\n${l.label}: ${l.url}`).join('');
  return `${ideaName} · ${n.stageLabel}\nNext: ${n.text}\n${n.why || ''}${links}\n\n${n.who === 'agent' ? 'Send "draft" and the agent will do it.' : 'Send "done" when finished.'}${n.left > 1 ? ` (${n.left - 1} more in this stage)` : ''}`;
}

async function answerQuestion(idea, journey, question, lang = 'en') {
  const inLang = lang !== 'en' ? ` Reply in simple ${i18n.NAMES[lang]} (in ${i18n.NAMES[lang]} script), keeping URLs, amounts and form names as they are.` : '';
  const r = await generateJSON({
    task: 'chat-answer', temperature: 0.5, maxTokens: 600, requiredKeys: ['answer'], maxAttempts: 2, timeoutMs: 20000, max429WaitMs: 5000,
    system: `You are a practical business mentor in India, replying in a chat. Answer in under 120 words, plain text, specific to this founder.${inLang} Never invent laws, fees or statistics; point to the official source when legal or money steps come up. If you do not know, say so. Return JSON only.`,
    prompt: `${journeyService.ideaBrief(idea, journey)}\nCurrent next step: ${journeyService.nextStep(journey).text}\n\nFounder asks: ${question.slice(0, 800)}\n\nReturn {"answer":"..."}`
  });
  if (r.ok) return { text: String(r.data.answer).slice(0, 1500), lang };
  return { text: `I couldn't reach the AI just now. Your next step is: ${journeyService.nextStep(journey).text}\nSend "help" for everything I can do.` };
}

async function handleOnce({ channel, from, name, text }) {
  const msg = String(text || '').trim();
  if (!msg) return [];
  if (limited(`${channel}:${from}`)) return [{ text: 'Too many messages. Wait a minute and try again.' }];

  let link = await ChatLink.findOne({ channel, externalId: String(from) });
  const m = msg.match(/^\/?(link|start)\s+(\d{6})\b/i);
  if (m) {
    const code = await LinkCode.findOneAndDelete({ codeHash: hash(m[2]), expiresAt: { $gt: new Date() } });
    if (!code) return [{ text: 'That code is wrong or has expired. Make a new one in the app: Settings → Chat.' }];
    link = await ChatLink.findOneAndUpdate({ channel, externalId: String(from) },
      { $set: { userId: code.userId, displayName: name, activeIdeaId: null } }, { upsert: true, new: true });
    const idea = await activeIdea(link);
    return [{ text: `Linked. ${idea ? `You are working on "${title(idea)}".` : 'Send "idea <your idea>" to start one.'}\n\n${HELP}` }];
  }
  if (!link) return [{ text: 'Hi! To use your workspace here, open the app, go to Settings → Chat and send the 6-digit code you see there, like: link 123456' }];
  await ChatLink.updateOne({ _id: link._id }, { $inc: { messages: 1 }, $set: { lastAt: new Date() } });

  const wantLang = i18n.parseLanguage(msg);
  if (wantLang === 'ask') return [{ text: 'Send "language telugu", "language hindi" or "language english".\nతెలుగు కోసం: language telugu\nहिन्दी के लिए: language hindi', lang: link.lang }];
  if (wantLang) {
    await ChatLink.updateOne({ _id: link._id }, { $set: { lang: wantLang } });
    return [{ text: i18n.SWITCHED[wantLang], lang: wantLang }];
  }

  const cmd = msg.toLowerCase().replace(/^\//, '');
  const word = cmd.split(/\s+/)[0];
  if (['help', 'start', 'menu', 'hi', 'hello', 'hey'].includes(word) && cmd.split(/\s+/).length <= 2) return [{ text: HELP }];
  if (word === 'unlink') { await ChatLink.deleteOne({ _id: link._id }); return [{ text: 'Unlinked. This chat no longer reaches your account.' }]; }

  if (word === 'ideas') {
    const ideas = await Idea.find({ userId: link.userId }).sort({ updatedAt: -1 }).limit(9).lean();
    if (!ideas.length) return [{ text: 'No ideas yet. Send "idea <your idea>" to start one.' }];
    return [{ text: ideas.map((i, n) => `${n + 1}. ${title(i)}${String(i._id) === String(link.activeIdeaId) ? '  ← current' : ''}`).join('\n') + '\n\nSend "use 2" to switch.' }];
  }
  const use = cmd.match(/^(use|switch)\s+(\d)$/);
  if (use) {
    const ideas = await Idea.find({ userId: link.userId }).sort({ updatedAt: -1 }).limit(9).lean();
    const pick = ideas[Number(use[2]) - 1];
    if (!pick) return [{ text: 'No idea with that number. Send "ideas" to see the list.' }];
    await ChatLink.updateOne({ _id: link._id }, { $set: { activeIdeaId: pick._id } });
    return [{ text: `Now working on "${title(pick)}". Send "next" for your next step.` }];
  }
  const newIdea = msg.match(/^\/?idea[:\s]+([\s\S]{5,3000})$/i);
  if (newIdea) {
    const open = await Idea.countDocuments({ userId: link.userId, status: { $in: ['queued', 'analyzing'] } });
    if (open >= 3) return [{ text: 'Three ideas are already being reviewed. Wait for one to finish.' }];
    const idea = await Idea.create({ userId: link.userId, text: newIdea[1].trim() });
    ideaService.kick();
    await ChatLink.updateOne({ _id: link._id }, { $set: { activeIdeaId: idea._id } });
    return [{ text: 'Got it. I am reviewing the idea now. Send "next" in a minute for your first step.' }];
  }

  const idea = await activeIdea(link);
  if (!idea) return [{ text: 'You have no ideas yet. Send "idea <your idea>" to start one.' }];
  if (['queued', 'analyzing'].includes(idea.status)) return [{ text: `Still reviewing "${title(idea)}". Try again in a minute.` }];
  if (idea.analysis?.verdict === 'rejected') return [{ text: `"${title(idea)}" was rejected: ${idea.analysis.verdictReason}` }];
  const journey = await journeyService.getOrCreate(idea);
  const name_ = title(idea);
  const next = journeyService.nextStep(journey);

  if (['next', 'step', 'todo'].includes(word)) return [{ text: stepText(next, name_) }];

  if (word === 'done') {
    if (next.kind !== 'task') return [{ text: stepText(next, name_) }];
    if (next.who === 'agent') return [{ text: 'That one is the agent\'s. Send "draft" and it will do it.' }];
    const task = journey.stages.flatMap(s => s.tasks).find(t => t.key === next.task);
    const note = msg.slice(4).trim();
    task.status = 'done'; task.doneAt = new Date(); if (note) { task.output = note.slice(0, 2000); task.outputSource = 'you'; }
    journey.version += 1; await journey.save();
    return [{ text: `Marked done: ${task.title}\n\n${stepText(journeyService.nextStep(journey), name_)}` }];
  }

  if (word === 'draft') {
    const stage = journey.stages.find(s => s.status === 'active');
    const t = stage?.tasks.find(x => x.status === 'todo' && x.gen);
    if (!t) return [{ text: 'No agent task is waiting in this stage. Send "next".' }];
    const done = await journeyService.draft(idea, journey, t.key);
    await journey.save();
    return [{ text: `${done.title}${done.outputSource === 'llm' ? ' (AI draft: check it)' : ''}\n\n${done.output}`.slice(0, 3900) }];
  }

  const logm = msg.match(/^\/?(log|note|learned)[:\s]+(?:(yes|no)[:\s]+)?([\s\S]+)$/i);
  if (logm) {
    const result = logm[2]?.toLowerCase() === 'yes' ? 'supports' : logm[2]?.toLowerCase() === 'no' ? 'contradicts' : 'unclear';
    journey.evidence.push({ stage: next.stage || 'research', assumption: 'From chat', finding: logm[3].trim().slice(0, 1000), result });
    journey.version += 1; await journey.save();
    return [{ text: `Logged (${result}). ${journey.evidence.length} findings so far. They go into your pitch deck's evidence slide.` }];
  }

  if (word === 'due') {
    const due = dueReminders.pending(journey).slice(0, 8);
    if (!due.length) return [{ text: 'Nothing due in the next month for your profile. Set your business form, GST and staff in the app (Founder tools → Do it yourself) so I can work out your dates.' }];
    return [{ text: `Due for ${name_}:\n${due.map(d => `• ${d.date}: ${d.what}${d.guide ? ` (guide ${d.guide})` : ''}`).join('\n')}\n\nAfter filing, send "filed <reference number>".` }];
  }
  if (word === 'filed') {
    const next = dueReminders.pending(journey)[0];
    if (!next) return [{ text: 'Nothing is due right now.' }];
    const ref = msg.replace(/^\/?filed\s*/i, '').trim().slice(0, 60);
    const key = `${next.date}|${next.what}`;
    await journey.constructor.updateOne({ _id: journey._id, 'filing.done.key': { $ne: key } }, { $push: { 'filing.done': { key, ref, at: new Date() } } });
    return [{ text: `Marked done: ${next.what} (${next.date})${ref ? `, reference ${ref}` : ''}. Keep the reference to track it on the portal.` }];
  }

  if (['deck', 'ppt', 'pptx', 'pitch', 'slides', 'presentation', 'brief', 'loan'].includes(word) || ['plan', 'pdf'].includes(word)) {
    const kind = ['plan', 'pdf'].includes(word) ? 'plan' : ['brief', 'loan'].includes(word) ? word : 'deck';
    const website = idea.websiteId ? await Website.findById(idea.websiteId, { status: 1 }).lean() : null;
    const doc = await documents.build(kind, idea, journey, website);
    const url = baseUrl() ? `${baseUrl()}/files/${documents.sign(link.userId, idea._id, kind)}` : null;
    return [{ document: doc, url, caption: kind === 'deck' ? `${name_}: pitch deck. Fill the [add] parts, then ask again any time; it updates from your journey.` : kind === 'brief' ? `${name_}: one-page brief to take to a CA, CSC or DIC` : kind === 'loan' ? `${name_}: project report draft for a bank loan. Set your numbers in the app (Founder tools → Loan-ready) for a better draft.` : `${name_}: one-page plan` }];
  }

  if (['site', 'website', 'link'].includes(word)) {
    const w = idea.websiteId ? await Website.findById(idea.websiteId, { status: 1 }).lean() : null;
    if (!w) return [{ text: 'No website yet. Build it from the Website tab in the app.' }];
    if (w.status !== 'published') return [{ text: 'Your website is built but not published. Publish it from the app to get a public link.' }];
    return [{ text: baseUrl() ? `${baseUrl()}/site/${w._id}` : `Your site id is ${w._id}; open it from the app.` }];
  }
  if (['poster', 'posters', 'campaign', 'campaigns'].includes(word)) {
    return [{ text: `Posters are made in the Campaigns tab, in 4 sizes with a QR code.${baseUrl() ? `\n${baseUrl()}/#/app/ideas/${idea._id}` : ''}` }];
  }
  if (word === 'enquiries' || word === 'leads') {
    if (!idea.websiteId) return [{ text: 'Enquiries come from your website. Build it first.' }];
    const list = await Enquiry.find({ websiteId: idea.websiteId }).sort({ createdAt: -1 }).limit(5).lean();
    if (!list.length) return [{ text: 'No enquiries yet.' }];
    return [{ text: list.map(e => `• ${e.name || 'Someone'} (${e.contact}): ${String(e.message || '').slice(0, 120)}`).join('\n') }];
  }
  if (['stages', 'stage', 'status', 'journey'].includes(word)) {
    const v = journeyService.view(journey);
    return [{ text: `${name_} · ${v.trackLabel}\n` + v.stages.map(s => `${s.status === 'done' ? '✓' : s.status === 'active' ? '▶' : s.status === 'skipped' ? '–' : '○'} ${s.label} (${s.done}/${s.total})`).join('\n') }];
  }
  if (word === 'guide' || word === 'guides') {
    const key = cmd.split(/\s+/)[1];
    const g = key && (diy.get(key) || diy.list().map(x => diy.get(x.key)).find(x => x.title.toLowerCase().includes(cmd.slice(6).trim())));
    if (!g) return [{ text: 'Guides:\n' + diy.list().map(x => `• ${x.key}: ${x.title} (${x.labelText})`).join('\n') + '\n\nSend "guide udyam", for example.' }];
    return [{ text: [`${g.title}`, `${g.labelText} · ${g.time} · ${g.fee}`, g.why ? `Why: ${g.why}` : null,
      `Keep ready:\n${g.documents.map(d => `• ${d}`).join('\n')}`,
      `Steps:\n${g.steps.map((x, n) => `${n + 1}. ${x}`).join('\n')}`,
      g.mistakes.length ? `Avoid:\n${g.mistakes.map(d => `• ${d}`).join('\n')}` : null,
      `Save: ${g.save}`, `Official: ${g.portal && g.portal.startsWith('http') ? g.portal : g.source}`].filter(Boolean).join('\n\n') }];
  }
  if (['similar', 'like', 'examples', 'startups'].includes(word)) {
    const r = similar.forIdea(idea, journey);
    if (!r.matches.length && !r.failures.length) return [{ text: 'No close matches in our cited stories yet. The library grows as people add stories.' }];
    const fmt = m => `• ${m.name} (${[m.sector, m.city, m.founded].filter(Boolean).join(', ')})${m.started ? `\n  Started: ${m.started}` : m.summary ? `\n  ${m.summary}` : ''}${m.lessons[0] ? `\n  Lesson: ${m.lessons[0]}` : ''}\n  ${m.sources[0] || ''}`;
    return [{ text: [r.matches.length && `Startups like yours:\n${r.matches.slice(0, 3).map(fmt).join('\n')}`,
      r.failures.length && `Ones that failed, to learn from:\n${r.failures.map(fmt).join('\n')}`].filter(Boolean).join('\n\n').slice(0, 3900) }];
  }
  if (['go', 'pivot', 'stop'].includes(word)) {
    if (next.kind !== 'checkpoint') return [{ text: `Finish this stage first. ${stepText(next, name_)}` }];
    journeyService.decide(journey, next.stage, word, msg.slice(word.length).trim());
    await journey.save();
    const after = journeyService.nextStep(journey);
    return [{ text: word === 'stop' ? 'Stopped. Everything stays saved; you can reopen it in the app.' : `${word === 'go' ? 'On to the next stage.' : 'Back to research with what you learned.'}\n\n${stepText(after, name_)}` }];
  }

  return [await answerQuestion(idea, journey, msg, link.lang || 'en')];
}

// A journey changed by the web app at the same moment raises a VersionError: read again and retry once
async function handle(m) {
  let replies;
  try { replies = await handleOnce(m); } catch (e) { if (e.name === 'VersionError') replies = await handleOnce({ ...m, retry: true }); else throw e; }
  const link = await ChatLink.findOne({ channel: m.channel, externalId: String(m.from) }, { lang: 1 }).lean();
  const lang = link?.lang || 'en';
  const out = await i18n.localizeReplies(replies, lang, HELP);
  if (m.heard) out.unshift({ text: `${i18n.HEARD[lang]}: "${m.text.slice(0, 300)}"`, lang });
  return out;
}

// Language of a linked chat (for picking the speech-recognition language)
async function chatLang(channel, from) {
  const l = await ChatLink.findOne({ channel, externalId: String(from) }, { lang: 1 }).lean();
  return l?.lang || 'en';
}

module.exports = { handle, newCode, HELP, baseUrl, chatLang };
