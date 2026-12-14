const mongoose = require('mongoose');

// A self-hosted runner: a machine the owner connected (e.g. a spare PC with Docker).
// It authenticates with a token; only the token's SHA-256 hash is stored.
const runnerSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, default: 'My server' },
  tokenHash: { type: String, required: true, unique: true },
  lastSeen: Date,
  info: { hostname: String, docker: String, running: Number, maxSites: Number },
  createdAt: { type: Date, default: Date.now }
});

// One deployment of a website onto a runner, with a time limit.
// queued -> building -> running -> (stop-requested) -> stopped | expired | failed
const deploymentSchema = new mongoose.Schema({
  websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  runnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Runner' },
  status: { type: String, enum: ['queued', 'building', 'running', 'stop-requested', 'stopped', 'expired', 'failed'], default: 'queued', index: true },
  ttlMinutes: { type: Number, default: 60 },
  auto: { type: Boolean, default: false },   // started by the toolkit after a build
  url: String,
  container: String,
  image: String,
  error: String,
  log: [{ at: { type: Date, default: Date.now }, msg: String }],
  startedAt: Date,
  expiresAt: Date,
  endedAt: Date,
  createdAt: { type: Date, default: Date.now }
});

module.exports = {
  Runner: mongoose.model('Runner', runnerSchema),
  Deployment: mongoose.model('Deployment', deploymentSchema)
};
