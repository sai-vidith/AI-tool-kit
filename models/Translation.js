const mongoose = require('mongoose');

// Cache of machine translations: each English string is translated once per language.
const translationSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },   // sha1(lang + '|' + text)
  lang: { type: String, required: true },
  out: { type: String, required: true },
  by: { type: String, enum: ['llm', 'service', 'human'], default: 'llm' }
}, { timestamps: true });

module.exports = mongoose.model('Translation', translationSchema);
