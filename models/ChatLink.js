const mongoose = require('mongoose');

// A Telegram or WhatsApp chat linked to a toolkit account, so the founder can work from the chat:
// ask for the next step, log what they learned, get the pitch deck or plan as a file.
const chatLinkSchema = new mongoose.Schema({
  channel: { type: String, enum: ['telegram', 'whatsapp'], required: true },
  externalId: { type: String, required: true },          // Telegram chat id or WhatsApp number
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  displayName: String,
  activeIdeaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Idea' },
  lang: { type: String, enum: ['en', 'hi', 'te'], default: 'en' },   // replies in English, Hindi or Telugu
  messages: { type: Number, default: 0 },
  lastAt: Date
}, { timestamps: true });
chatLinkSchema.index({ channel: 1, externalId: 1 }, { unique: true });

// One-time code shown in the web app and sent in the chat ("link 123456"). Only its hash is
// stored, and MongoDB removes it after 10 minutes.
const linkCodeSchema = new mongoose.Schema({
  codeHash: { type: String, required: true, unique: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  expiresAt: { type: Date, required: true }
});
linkCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = {
  ChatLink: mongoose.model('ChatLink', chatLinkSchema),
  LinkCode: mongoose.model('LinkCode', linkCodeSchema)
};
