const Journey = require('../models/Journey');
const Idea = require('../models/Idea');
const { ChatLink } = require('../models/ChatLink');
const diy = require('./diyGuides');

// Due-date reminders: once a day, for journeys that turned reminders on, push filings due in
// 3 days or tomorrow to every chat the owner linked. Each (filing, lead time) is sent once.
const LEADS = [3, 1];

function pending(journey, now = new Date()) {
  const f = journey.filing || {};
  const done = new Set((f.done || []).map(d => d.key));
  return diy.dueDates(f, now, 31).filter(d => !done.has(`${d.date}|${d.what}`));
}

async function runOnce(now = new Date(), send) {
  send = send || defaultSend;
  const journeys = await Journey.find({ 'filing.remind': true });
  let pushed = 0;
  for (const j of journeys) {
    const links = await ChatLink.find({ userId: j.userId }).lean();
    if (!links.length) continue;
    const idea = await Idea.findById(j.ideaId).lean();
    const name = idea ? (idea.chosenName || idea.analysis?.title || 'your business') : 'your business';
    const msgs = [], keys = [];
    for (const d of pending(j, now)) {
      const days = Math.round((Date.parse(d.date) - Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) / 86400000);
      if (!LEADS.includes(days)) continue;
      const key = `${d.date}|${d.what}|${days}`;
      if ((j.filing.sent || []).includes(key)) continue;
      keys.push(key);
      msgs.push(`${days === 1 ? 'Tomorrow' : `In ${days} days`} (${d.date}): ${d.what}${d.guide ? ` — send "guide ${d.guide}" for the steps` : ''}`);
    }
    if (!msgs.length) continue;
    const text = `Reminder for ${name}:\n${msgs.join('\n')}\n\nSend "filed <reference number>" after filing the first one, or "due" for the full list.`;
    for (const l of links) { try { await send(l, [{ text }]); pushed++; } catch (e) { console.error('reminder send failed:', e.message); } }
    await Journey.updateOne({ _id: j._id }, { $push: { 'filing.sent': { $each: keys, $slice: -200 } } });
  }
  return pushed;
}

function defaultSend(link, replies) {
  const bots = require('../routes/bots');
  return link.channel === 'telegram' ? bots.tgSend(link.externalId, replies) : bots.waSend(link.externalId, replies);
}

let timer = null;
function start() {
  if (process.env.DUE_REMINDERS !== '1' || timer) return;
  const tick = () => runOnce().catch(e => console.error('due reminders:', e.message));
  setTimeout(tick, 60 * 1000);
  timer = setInterval(tick, 24 * 3600 * 1000);
}
function stop() { if (timer) clearInterval(timer); timer = null; }

module.exports = { runOnce, pending, start, stop };
