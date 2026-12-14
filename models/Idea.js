const mongoose = require('mongoose');

// A business idea, analysed in the background before anything is built.
// The document is its own job record: status 'queued' is the queue, a worker claims it
// atomically (queued -> analyzing), and a claim older than the lease is taken back after a
// crash or restart. Nothing about the queue lives only in memory.
const ideaSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  text: { type: String, required: true, maxlength: 3000 },
  answers: [{ q: String, a: String }],          // the owner's answers to the analysis questions
  status: { type: String, enum: ['queued', 'analyzing', 'ready', 'failed', 'building', 'built'], default: 'queued', index: true },
  attempts: { type: Number, default: 0 },
  claimedAt: Date,
  error: String,
  round: { type: Number, default: 1 },          // goes up each time the owner answers and re-analyses
  analysis: {
    verdict: { type: String, enum: ['business', 'website-only', 'needs-info', 'rejected'] },
    verdictReason: String,
    title: String,
    summary: String,
    industry: String,
    names: [{ name: String, why: String }],
    recommendations: [String],
    risks: [String],
    questions: [{ q: String, why: String }],
    scores: { clarity: Number, viability: Number },
    profile: {
      description: String, targetAudience: String, keyServices: [String], location: String, tone: String
    },
    modules: { website: Boolean, images: Boolean, marketing: Boolean, campaigns: Boolean, assistant: Boolean, audit: Boolean },
    source: { type: String, enum: ['llm', 'rules'] },
    ms: Number
  },
  chosenName: String,
  websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website' }
}, { timestamps: true });

ideaSchema.index({ status: 1, createdAt: 1 });

module.exports = mongoose.model('Idea', ideaSchema);
