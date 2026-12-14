const axios = require('axios');
const UserAsset = require('../models/UserAsset');
const stockImageService = require('./stockImageService');

let stabilityImageService = null;
try { stabilityImageService = require('./stabilityImageService'); } catch (e) { /* optional */ }

const CATEGORY_HINTS = {
  hero: 'interior',
  about: 'team at work',
  services: 'product close up'
};

// Search queries for a stock photo, most specific first. The owner's own services say far
// more than the industry ("Dum Biryani restaurant" vs "Restaurant"); a generic hint like
// "storefront" tends to return another shop's sign.
// Pick the result whose description shares the most words with the query (the first
// result is often off-topic: croissants for "biryani restaurant"). Ties keep search order.
function bestMatch(results, query, text) {
  const words = query.toLowerCase().split(/\W+/).filter(w => w.length > 2);
  let best = null, bestScore = -1;
  for (const r of results || []) {
    const t = text(r).toLowerCase();
    const score = words.filter(w => t.includes(w)).length;
    if (score > bestScore) { best = r; bestScore = score; }
  }
  return best;
}

function photoQueries(ctx, category) {
  const base = ctx.industry || ctx.name || 'small business';
  const svc = (Array.isArray(ctx.keyServices) ? ctx.keyServices : String(ctx.keyServices || '').split(','))
    .map(x => String(x).trim()).filter(Boolean);
  const pick = { hero: svc[0], services: svc[1] || svc[0], about: svc[2] || svc[0] }[category];
  return [...new Set([pick && `${pick} ${base}`, `${base} ${CATEGORY_HINTS[category] || ''}`.trim()].filter(Boolean))];
}

/**
 * Picks one image per website section, in this order of preference:
 *   1. an image the owner uploaded for that section (most authentic)
 *   2. a stock photo search for the business's industry: Pexels (PEXELS_API_KEY) or Unsplash (UNSPLASH_ACCESS_KEY)
 *   3. an AI-generated image (needs STABILITY_API_KEY)
 *   4. the built-in curated stock set (always available)
 * Every image records its `source`, so the metrics and the UI can say where it came from.
 */
class ImageSourceService {
  constructor() {
    this.stats = { 'user-upload': 0, pexels: 0, unsplash: 0, 'ai-generated': 0, 'curated-stock': 0, failed: 0 };
  }

  async fromUserUploads(userId, websiteId, category) {
    if (!userId) return null;
    const asset = await UserAsset.findOne({
      userId,
      category,
      $or: [{ websiteId }, { websiteId: null }]
    }).sort({ websiteId: -1, createdAt: -1 }).lean();
    if (!asset) return null;
    return { url: asset.url, filename: asset.filename, title: asset.altText || `${category} image`, source: 'user-upload' };
  }

  async fromPexels(businessContext, category, queries = photoQueries(businessContext, category), exclude = new Set()) {
    const key = process.env.PEXELS_API_KEY;
    if (!key) return null;
    let photo, query;
    for (query of queries) {
      const res = await axios.get('https://api.pexels.com/v1/search', {
        params: { query, per_page: 10, orientation: category === 'hero' ? 'landscape' : 'square' },
        headers: { Authorization: key },
        timeout: 8000
      });
      photo = bestMatch((res.data?.photos || []).filter(p => !exclude.has(String(p.id))), query, r => r.alt || '');
      if (photo) break;
    }
    if (!photo) return null;
    return {
      url: photo.src.large2x || photo.src.large,
      filename: `pexels-${photo.id}.jpg`,
      title: photo.alt || query,
      credit: `Photo by ${photo.photographer} on Pexels`,
      source: 'pexels',
      query
    };
  }

  // Unsplash: free key (unsplash.com/developers). Its guidelines require hotlinking its URLs,
  // crediting the photographer, and pinging download_location when a photo is used.
  async fromUnsplash(businessContext, category, queries = photoQueries(businessContext, category), exclude = new Set()) {
    const key = process.env.UNSPLASH_ACCESS_KEY;
    if (!key) return null;
    const headers = { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' };
    let photo, query;
    for (query of queries) {
      const res = await axios.get('https://api.unsplash.com/search/photos', {
        params: { query, per_page: 10, orientation: category === 'hero' ? 'landscape' : 'squarish', content_filter: 'high' },
        headers, timeout: 8000
      });
      photo = bestMatch((res.data?.results || []).filter(p => !exclude.has(String(p.id))), query, r => [r.alt_description, r.description, ...(r.tags || []).map(t => t.title)].join(' '));
      if (photo) break;
    }
    if (!photo) return null;
    if (photo.links?.download_location) axios.get(photo.links.download_location, { headers, timeout: 5000 }).catch(() => {});
    return {
      url: `${photo.urls.raw}&w=${category === 'hero' ? 1600 : 900}&q=80&fit=max&auto=format`,
      filename: `unsplash-${photo.id}.jpg`,
      title: photo.alt_description || query,
      credit: `Photo by ${photo.user?.name} on Unsplash`,
      source: 'unsplash',
      query
    };
  }

  async fromAIGeneration(businessContext, category) {
    if (!process.env.STABILITY_API_KEY || !stabilityImageService) return null;
    const prompt = `Professional ${category} photo for a ${businessContext.industry} business called ${businessContext.name}. ${businessContext.description || ''}`.slice(0, 500);
    const result = await stabilityImageService.generateImage(prompt, { aspectRatio: category === 'hero' ? '16:9' : '4:3' });
    const img = result?.images?.[0];
    if (!img) return null;
    return { url: img.url, filename: img.fileName, title: `${category} image`, prompt, source: 'ai-generated' };
  }

  async fromCuratedStock(businessContext) {
    const result = await stockImageService.selectImagesForWebsite(businessContext);
    return result.success ? result.images : {};
  }

  async getImagesForWebsite({ userId, websiteId, businessContext, categories = ['hero', 'about', 'services'] }) {
    const images = {};
    let curated = null;
    for (const category of categories) {
      let picked = null;
      for (const step of ['user', 'pexels', 'unsplash', 'ai']) {
        try {
          if (step === 'user') picked = await this.fromUserUploads(userId, websiteId, category);
          if (step === 'pexels') picked = await this.fromPexels(businessContext, category);
          if (step === 'unsplash') picked = await this.fromUnsplash(businessContext, category);
          if (step === 'ai') picked = await this.fromAIGeneration(businessContext, category);
        } catch (err) {
          console.warn(`[image-source] ${step} failed for ${category}: ${err.message}`);
        }
        if (picked) break;
      }
      if (!picked) {
        curated = curated || await this.fromCuratedStock(businessContext);
        // The curated set has few photos per industry: reuse one from the same industry rather than leave a gap
        const c = curated[category] || curated.hero || Object.values(curated)[0];
        if (c) picked = { url: c.url, filename: c.filename, title: c.title, source: 'curated-stock', stockImageId: c._id };
      }
      if (picked) {
        images[category] = picked;
        this.stats[picked.source] += 1;
      } else {
        this.stats.failed += 1;
      }
    }
    return images;
  }

  // One photo per service card ("Sports injury rehab" gets its own picture), searched by the
  // service's title, never repeating a photo already on the page. Stops at the first failure so a
  // rate-limited stock API costs one request, and the cards then share the services image.
  async getServiceImages(businessContext, titles = [], used = []) {
    const out = [];
    const exclude = new Set(used.map(u => String(u).match(/(?:pexels-|unsplash-)([\w-]+)/)?.[1]).filter(Boolean));
    const base = businessContext.industry || '';
    for (const title of titles.slice(0, 6)) {
      const queries = [`${title} ${base}`.trim(), String(title)];
      let picked = null;
      try { picked = await this.fromPexels(businessContext, 'services', queries, exclude) || await this.fromUnsplash(businessContext, 'services', queries, exclude); }
      catch (e) { console.warn('[image-source] service photo search stopped:', e.message); break; }
      if (!picked) break;
      exclude.add(picked.filename.replace(/^(pexels|unsplash)-|\.jpg$/g, ''));
      out.push(picked);
      this.stats[picked.source] += 1;
    }
    return out;
  }

  getStats() {
    return { ...this.stats };
  }
}

module.exports = new ImageSourceService();
