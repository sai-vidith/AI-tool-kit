const mongoose = require('mongoose');

// The REST API of one generated business (v4, REST agent).
// Only a SHA-256 hash of the secret key is stored; the key is shown to the owner once.
const siteApiSchema = new mongoose.Schema({
  websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', required: true, unique: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  keyHash: { type: String, index: true, sparse: true },
  keyPrefix: String,                 // first characters, so the owner can tell keys apart
  keyCreatedAt: Date,
  lastUsedAt: Date,
  webhook: {
    url: String,
    secret: String,                  // HMAC secret for X-Toolkit-Signature (shown to the owner)
    events: { type: [String], default: ['enquiry.created'] },
    lastStatus: Number,              // HTTP status of the last delivery (0 = network error)
    lastError: String,
    lastAt: Date,
    delivered: { type: Number, default: 0 },
    failed: { type: Number, default: 0 }
  },
  // Outbound connectors (v4): push events into tools the owner already uses
  connectors: [{
    type: { type: String, enum: ['slack', 'discord', 'telegram'] },
    label: String,
    config: String,                  // AES-256-GCM encrypted JSON (webhook URL or bot token + chat id)
    enabled: { type: Boolean, default: true },
    lastStatus: Number, lastError: String, lastAt: Date,
    delivered: { type: Number, default: 0 }, failed: { type: Number, default: 0 }
  }],
  usage: { day: String, requests: { type: Number, default: 0 } }
}, { timestamps: true });

module.exports = mongoose.model('SiteApi', siteApiSchema);
