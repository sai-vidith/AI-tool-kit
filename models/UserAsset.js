const mongoose = require('mongoose');

// An image the business owner uploaded themselves (logo, shop photo, product photo).
// The image agent always prefers these over stock or AI-generated images.
const userAssetSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', default: null },
  category: { type: String, enum: ['hero', 'about', 'services', 'gallery', 'logo'], default: 'gallery' },
  url: { type: String, required: true },
  filename: { type: String, required: true },
  mimeType: String,
  size: Number,
  altText: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('UserAsset', userAssetSchema);
