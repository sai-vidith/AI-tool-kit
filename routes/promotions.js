const express = require('express');
const { auth } = require('../middleware/auth');
const PromoCampaign = require('../models/PromoCampaign');
const WebsiteContext = require('../models/WebsiteContext');
const { writeCampaignCopy } = require('../services/campaignService');

// Promotions (festival offers, discounts, launches...) for one website.
// The marketing agent writes the copy; the dashboard renders the posters from it.
const router = express.Router();
const isId = s => /^[a-f0-9]{24}$/i.test(String(s));

async function ownedContext(req, res) {
  if (!isId(req.params.websiteId)) { res.status(404).json({ message: 'Website not found' }); return null; }
  const ctx = await WebsiteContext.findOne({ websiteId: req.params.websiteId, userId: req.user.id }).lean();
  if (!ctx) res.status(404).json({ message: 'Website not found' });
  return ctx;
}

router.get('/:websiteId', auth, async (req, res) => {
  try {
    if (!await ownedContext(req, res)) return;
    const list = await PromoCampaign.find({ websiteId: req.params.websiteId }).sort({ createdAt: -1 }).lean();
    res.json({ campaigns: list });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

router.post('/:websiteId', auth, async (req, res) => {
  try {
    const ctx = await ownedContext(req, res);
    if (!ctx) return;
    const { type, offer, occasion, validTill, note } = req.body || {};
    if (!['festival', 'discount', 'launch', 'weekend', 'opening'].includes(type)) return res.status(400).json({ message: 'Pick a campaign type' });
    if (!offer || String(offer).trim().length < 3) return res.status(400).json({ message: 'Describe the offer in a few words' });
    const campaign = {
      type, offer: String(offer).trim().slice(0, 200), occasion: occasion ? String(occasion).trim().slice(0, 40) : undefined,
      validTill: validTill ? new Date(validTill) : undefined, note: note ? String(note).trim().slice(0, 300) : undefined
    };
    if (campaign.validTill && isNaN(campaign.validTill)) delete campaign.validTill;
    const written = await writeCampaignCopy(ctx.businessContext, campaign);
    const doc = await PromoCampaign.create({ ...campaign, websiteId: ctx.websiteId, userId: req.user.id, copy: written.copy, source: written.source });
    res.status(201).json({ campaign: doc });
  } catch (e) { console.error('[promotions] create failed:', e); res.status(500).json({ message: e.message }); }
});

// Show / hide this campaign as a banner on the live website (one banner at a time)
router.post('/:websiteId/:campaignId/banner', auth, async (req, res) => {
  try {
    if (!await ownedContext(req, res)) return;
    if (!isId(req.params.campaignId)) return res.status(404).json({ message: 'Campaign not found' });
    const on = !!req.body?.on;
    if (on) await PromoCampaign.updateMany({ websiteId: req.params.websiteId }, { $set: { bannerOn: false } });
    const doc = await PromoCampaign.findOneAndUpdate({ _id: req.params.campaignId, websiteId: req.params.websiteId }, { $set: { bannerOn: on } }, { new: true });
    if (!doc) return res.status(404).json({ message: 'Campaign not found' });
    res.json({ campaign: doc });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

router.delete('/:websiteId/:campaignId', auth, async (req, res) => {
  try {
    if (!await ownedContext(req, res)) return;
    await PromoCampaign.deleteOne({ _id: req.params.campaignId, websiteId: req.params.websiteId });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

module.exports = router;
