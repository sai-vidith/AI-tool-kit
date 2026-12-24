const express = require('express');
const mongoose = require('mongoose');
const { auth } = require('../middleware/auth');
const User = require('../models/User');

// Your data, under India's Digital Personal Data Protection Act, 2023: see everything we hold about
// you (export) and erase it (delete the account). Covers every collection that has a userId or
// createdBy field, so new models are included automatically.
const router = express.Router();
const SECRET = /password|secret|token|apikey|api_key|keyhash|encrypted|cipher|iv$|tag$/i;

function owned() {
  return Object.values(mongoose.models).map(M => {
    const field = M.schema.path('userId') ? 'userId' : M.schema.path('createdBy') ? 'createdBy' : null;
    return field && M.modelName !== 'User' ? { M, field } : null;
  }).filter(Boolean);
}
const scrub = v => {
  if (Array.isArray(v)) return v.map(scrub);
  if (v && typeof v === 'object' && !(v instanceof Date) && !(v instanceof mongoose.Types.ObjectId)) {
    return Object.fromEntries(Object.entries(v).filter(([k]) => !SECRET.test(k)).map(([k, x]) => [k, scrub(x)]));
  }
  return v;
};

router.get('/export', auth, async (req, res) => {
  const uid = new mongoose.Types.ObjectId(req.user.id);
  const out = { exportedAt: new Date().toISOString(), user: scrub(await User.findById(uid).lean()), data: {} };
  for (const { M, field } of owned()) {
    const rows = await M.find({ [field]: uid }).limit(5000).lean();
    if (rows.length) out.data[M.modelName] = scrub(rows);
  }
  res.set('Content-Disposition', 'attachment; filename="my-data.json"').json(out);
});

router.delete('/', auth, async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ message: 'Account not found' });
  if (!req.body?.password || !(await user.comparePassword(req.body.password))) return res.status(403).json({ message: 'Enter your password to delete your account.' });
  if (req.body.confirm !== 'DELETE') return res.status(400).json({ message: 'Type DELETE to confirm.' });
  const removed = {};
  for (const { M, field } of owned()) {
    const r = await M.deleteMany({ [field]: user._id });
    if (r.deletedCount) removed[M.modelName] = r.deletedCount;
  }
  await User.deleteOne({ _id: user._id });
  console.log(`account erased: ${Object.values(removed).reduce((a, b) => a + b, 0)} records`);
  res.json({ deleted: true, removed });
});

module.exports = router;
