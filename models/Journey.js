const mongoose = require('mongoose');

// The journey of one idea, from the first sketch to a running MSME.
// Seven stages; each ends with a checkpoint where the founder decides: go on, change course, or stop.
// Tasks are either the founder's (talk to customers, file a form) or an agent's (draft, list, plan).
// The evidence log keeps every interview, test and number against the assumption it checks.
const taskSchema = new mongoose.Schema({
  key: { type: String, required: true },            // stable id inside the journey, e.g. "research.interviews"
  title: { type: String, required: true },
  why: String,
  who: { type: String, enum: ['you', 'agent'], default: 'you' },
  gen: String,                                       // for agent tasks: which generator drafts it
  tool: String,                                      // opens this founder tool (costs, founders, company)
  module: String,                                    // done automatically when this workspace module is done
  links: [{ label: String, url: String }],          // official sources (IP India, DGCA, MSME...)
  status: { type: String, enum: ['todo', 'done', 'skipped'], default: 'todo' },
  output: String,                                    // the agent's draft, or the founder's note
  outputSource: { type: String, enum: ['llm', 'rules', 'you'] },
  doneAt: Date,
  custom: Boolean                                    // tailored to this idea (not from the track template)
}, { _id: false });

const stageSchema = new mongoose.Schema({
  key: { type: String, required: true },
  status: { type: String, enum: ['locked', 'active', 'done', 'skipped'], default: 'locked' },
  tasks: [taskSchema],
  decision: { type: String, enum: ['go', 'pivot', 'stop'] },
  decisionNote: String,
  decidedAt: Date
}, { _id: false });

const journeySchema = new mongoose.Schema({
  ideaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Idea', required: true, unique: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  track: { type: String, enum: ['hardware', 'software', 'local', 'msme'], required: true },
  flags: [String],                                   // e.g. drone, food, electronics: add extra compliance tasks
  status: { type: String, enum: ['active', 'stopped'], default: 'active' },
  stages: [stageSchema],
  evidence: [{
    stage: String, assumption: String, finding: String,
    result: { type: String, enum: ['supports', 'contradicts', 'unclear'], default: 'unclear' },
    at: { type: Date, default: Date.now }
  }],
  tailored: { type: String, enum: ['none', 'llm', 'rules'], default: 'none' },
  // Founder tools: cost estimate and co-founder split (shapes in services/founderTools.js)
  costs: {
    items: [{ id: String, label: String, kind: { type: String, enum: ['one-time', 'monthly'] }, amount: Number, note: String, source: String,
      by: { type: String, enum: ['official', 'you', 'ai'] } }],
    cash: Number,
    updatedAt: Date
  },
  founders: [{ name: String, scores: mongoose.Schema.Types.Mixed }],
  // Do it yourself: the business profile that decides which filings are due, and what was filed
  filing: {
    entity: { type: String, enum: ['proprietorship', 'llp', 'pvt'], default: 'proprietorship' },
    gst: { type: String, enum: ['none', 'monthly', 'qrmp'], default: 'none' },
    staff: { type: Number, default: 0 },
    tds: { type: Boolean, default: false },
    remind: { type: Boolean, default: false },              // push due dates to linked Telegram/WhatsApp chats
    done: [{ key: String, ref: String, at: Date }],         // key = date|what; ref = ARN/SRN the founder saved
    sent: [String]                                          // reminder keys already pushed (date|what|days)
  },
  loan: mongoose.Schema.Types.Mixed,                        // loan-ready pack inputs (services/loanPack.js)
  version: { type: Number, default: 1 }
}, { timestamps: true });

module.exports = mongoose.model('Journey', journeySchema);
