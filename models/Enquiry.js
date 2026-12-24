const mongoose = require('mongoose');

// A message a visitor left on a generated site (contact form or the assistant's
// "leave your details"). The owner sees these in the dashboard.
const enquirySchema = new mongoose.Schema({
  websiteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Website', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, maxlength: 100 },
  contact: { type: String, maxlength: 120 },   // email or phone
  message: { type: String, maxlength: 1500 },
  via: { type: String, enum: ['form', 'assistant', 'api'], default: 'form' },
  status: { type: String, enum: ['new', 'done'], default: 'new' }
}, { timestamps: true });

module.exports = mongoose.model('Enquiry', enquirySchema);
