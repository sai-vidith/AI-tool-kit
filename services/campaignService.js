const llm = require('./llm');

const TYPE_LABEL = {
  festival: 'festival offer', discount: 'discount', launch: 'new launch',
  weekend: 'weekend special', opening: 'grand opening'
};

/**
 * Writes the copy for one campaign: poster headline, offer line, call to action,
 * Instagram caption + hashtags, best day to post, WhatsApp / Google Business / SMS text.
 * The offer is the owner's own words and is never changed or invented.
 */
async function writeCampaignCopy(businessContext, campaign) {
  const bc = businessContext || {};
  const until = campaign.validTill ? new Date(campaign.validTill).toDateString() : 'no end date given';
  const prompt = `Business: ${bc.name}
Industry: ${bc.industry}
About: ${bc.description}
Customers: ${bc.targetAudience || 'local customers'}
Services: ${(bc.keyServices || []).join(', ')}
Tone: ${bc.tone || 'friendly'}

Campaign type: ${TYPE_LABEL[campaign.type] || campaign.type}${campaign.occasion ? ` (${campaign.occasion})` : ''}
The owner's offer, exactly: "${campaign.offer}"
Valid until: ${until}
Owner's note: ${campaign.note || 'none'}

Write marketing copy for this campaign as JSON with these keys:
- headline: poster headline, at most 7 words, no emoji
- offerLine: the offer restated clearly in at most 12 words, keeping every number exactly as the owner wrote it
- cta: call to action, at most 4 words (e.g. "Order on WhatsApp")
- caption: Instagram caption, 2-3 short sentences, may use up to 2 emoji
- hashtags: 8 hashtags without spaces, mixing local and industry tags
- postDay: best day and time to post, e.g. "Friday 6 pm", with a 6-word reason
- whatsappMessage: a broadcast message to existing customers, under 60 words
- gbpPost: a Google Business Profile post, under 80 words
- smsText: an SMS under 150 characters

Rules: use ONLY the offer the owner gave. Do not invent other discounts, prices, percentages, free items, dates, awards or reviews.`;

  const r = await llm.generateJSON({
    task: 'campaign-copy',
    system: 'You write short, specific marketing copy for small Indian businesses. You return only JSON.',
    prompt,
    requiredKeys: ['headline', 'offerLine', 'cta', 'caption', 'hashtags'],
    temperature: 0.7,
    maxTokens: 900
  });
  if (r.ok && r.data) {
    const d = r.data;
    return {
      source: 'llm',
      copy: {
        headline: String(d.headline || '').slice(0, 80),
        offerLine: String(d.offerLine || campaign.offer).slice(0, 140),
        cta: String(d.cta || 'Visit us').slice(0, 40),
        caption: String(d.caption || ''),
        hashtags: (Array.isArray(d.hashtags) ? d.hashtags : String(d.hashtags || '').split(/[\s,]+/))
          .map(h => '#' + String(h).replace(/^#+/, '').replace(/\s+/g, '')).filter(h => h.length > 1).slice(0, 10),
        postDay: String(d.postDay || ''),
        whatsappMessage: String(d.whatsappMessage || ''),
        gbpPost: String(d.gbpPost || ''),
        smsText: String(d.smsText || '').slice(0, 160)
      }
    };
  }
  return { source: 'fallback', reason: r.reason, copy: fallbackCopy(bc, campaign) };
}

function fallbackCopy(bc, c) {
  const name = bc.name || 'Our shop';
  const tag = s => '#' + String(s || '').replace(/[^a-z0-9]/gi, '');
  const head = { festival: `${c.occasion || 'Festive'} Specials at ${name}`, discount: `Special Offer at ${name}`,
    launch: `Now New at ${name}`, weekend: `This Weekend at ${name}`, opening: `${name} Is Now Open` }[c.type];
  return {
    headline: head, offerLine: c.offer, cta: 'Visit us today',
    caption: `${c.offer}. Visit ${name} and tell your friends.`,
    hashtags: [tag(name), tag(bc.industry), '#SmallBusiness', '#ShopLocal', '#SupportLocal'].filter(h => h.length > 1),
    postDay: 'Friday 6 pm, before weekend plans are made',
    whatsappMessage: `Hello from ${name}! ${c.offer}. Reply to this message to order or ask a question.`,
    gbpPost: `${c.offer} at ${name}. Visit us or message us to know more.`,
    smsText: `${name}: ${c.offer}`.slice(0, 160)
  };
}

module.exports = { writeCampaignCopy, TYPE_LABEL };
