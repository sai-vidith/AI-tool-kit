const mongoose = require('mongoose');

// An official page the toolkit watches for changes (fees, rules, circulars, schemes).
const lawSourceSchema = new mongoose.Schema({
  url: { type: String, required: true, unique: true },
  label: String,
  topic: String,
  hash: String,                 // hash of the page's visible text, to detect changes
  excerpt: String,              // start of the text, to show what the page says now
  lastChecked: Date,
  lastChanged: Date,
  lastStatus: Number,
  lastError: String,
  changes: { type: Number, default: 0 }
}, { timestamps: true });

module.exports = mongoose.model('LawSource', lawSourceSchema);
