const mongoose = require('mongoose');

// The small backend every generated site gets: the facts its assistant answers from,
// the menu / price list, FAQs, and the assistant's memory and daily usage.
// Kept apart from WebsiteContext so a visitor's chat never touches the agents' record.
const siteKitSchema = new mongoose.Schema({
  websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', required: true, unique: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  enabled: { type: Boolean, default: true },
  facts: {
    hours: String, phone: String, whatsapp: String, email: String, address: String,
    delivery: String, booking: String, extra: String
  },
  offerings: [{ name: String, price: String, description: String, category: String }],
  faqs: [{ q: String, a: String }],                       // written by the owner
  // Semantic memory: questions the AI answered more than once, promoted so the next
  // visitor gets the answer without an LLM call. The owner can keep, edit or delete them.
  learned: [{ q: String, key: String, a: String, hits: { type: Number, default: 1 }, approved: { type: Boolean, default: false }, at: Date }],
  // Episodic memory: recent questions (capped), used to find repeats and gaps
  recent: [{ key: String, q: String, source: String, answered: Boolean, at: Date }],
  // Questions nobody could answer: shown to the owner as "add this to your FAQs"
  gaps: [{ q: String, count: { type: Number, default: 1 }, at: Date }],
  usage: {
    day: String,               // YYYY-MM-DD, counters reset when the day changes
    rules: { type: Number, default: 0 }, memory: { type: Number, default: 0 }, llm: { type: Number, default: 0 },
    fallback: { type: Number, default: 0 }, limited: { type: Number, default: 0 }, enquiries: { type: Number, default: 0 }
  },
  totals: { questions: { type: Number, default: 0 }, enquiries: { type: Number, default: 0 } }
}, { timestamps: true });

module.exports = mongoose.model('SiteKit', siteKitSchema);
