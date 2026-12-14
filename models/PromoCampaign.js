const mongoose = require('mongoose');

// A promotion for one website (festival offer, discount, launch...): the owner's real
// offer plus the copy the marketing agent wrote for it. Posters are rendered from this.
// (models/Campaign.js is the older email/SMS campaign model used by routes/marketing.js.)
const promoCampaignSchema = new mongoose.Schema({
  websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: ['festival', 'discount', 'launch', 'weekend', 'opening'], required: true },
  occasion: String,                            // e.g. "Sankranti" for festival offers
  offer: { type: String, required: true },     // the owner's own words; never invented
  validTill: Date,
  note: String,
  copy: {
    headline: String, offerLine: String, cta: String, caption: String, hashtags: [String],
    postDay: String, whatsappMessage: String, gbpPost: String, smsText: String
  },
  source: { type: String, enum: ['llm', 'fallback'], default: 'llm' },
  bannerOn: { type: Boolean, default: false }, // show the offer as a banner on the live site
  visits: { type: Number, default: 0 },        // visits through this campaign's QR code and links
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('PromoCampaign', promoCampaignSchema);
