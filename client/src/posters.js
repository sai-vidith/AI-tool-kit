// Renders campaign creatives on a <canvas>: templates + AI-written copy.
// (Image models garble text and prices, so the words are always drawn as real text.)
import QRCode from 'qrcode';

export const FORMATS = {
  post: { w: 1080, h: 1080, label: 'Instagram post', file: 'instagram-post' },
  story: { w: 1080, h: 1920, label: 'Instagram story', file: 'instagram-story' },
  banner: { w: 1600, h: 500, label: 'Website banner', file: 'website-banner' },
  a4: { w: 1240, h: 1754, label: 'Counter poster (A4)', file: 'a4-poster' }
};

export const THEMES = {
  festival: { from: '#7c2d12', to: '#c2410c', accent: '#fbbf24', ink: '#1c1917', label: 'Festival offer' },
  discount: { from: '#7f1d1d', to: '#dc2626', accent: '#fde047', ink: '#1c1917', label: 'Discount' },
  launch: { from: '#0b1437', to: '#1d4ed8', accent: '#67e8f9', ink: '#082f49', label: 'New launch' },
  weekend: { from: '#2e1065', to: '#7e22ce', accent: '#f0abfc', ink: '#3b0764', label: 'Weekend special' },
  opening: { from: '#022c22', to: '#047857', accent: '#fcd34d', ink: '#1c1917', label: 'Grand opening' }
};

const FONT = '"Inter Variable", "Inter", system-ui, sans-serif';
const imgCache = new Map();

function loadImage(src) {
  if (!src) return Promise.resolve(null);
  if (!imgCache.has(src)) {
    imgCache.set(src, new Promise(resolve => {
      const img = new Image();
      img.crossOrigin = 'anonymous';      // Unsplash serves CORS headers, so the canvas stays exportable
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);  // no photo: the template still works on its gradient
      img.src = src;
    }));
  }
  return imgCache.get(src);
}

function cover(ctx, img, x, y, w, h) {
  const s = Math.max(w / img.width, h / img.height);
  const sw = w / s, sh = h / s;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

function lines(ctx, text, maxW) {
  const out = [];
  let cur = '';
  for (const word of String(text || '').split(/\s+/).filter(Boolean)) {
    const t = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(t).width > maxW && cur) { out.push(cur); cur = word; } else cur = t;
  }
  if (cur) out.push(cur);
  return out;
}

// Largest font size (down to min) at which the text fits in maxLines
function fit(ctx, text, maxW, maxLines, size, min, weight = 800) {
  for (let s = size; s >= min; s -= 2) {
    ctx.font = `${weight} ${s}px ${FONT}`;
    const l = lines(ctx, text, maxW);
    if (l.length <= maxLines) return { size: s, lines: l };
  }
  ctx.font = `${weight} ${min}px ${FONT}`;
  return { size: min, lines: lines(ctx, text, maxW).slice(0, maxLines) };
}

function fitSize(ctx, text, maxW, size, min) {
  for (let sz = size; sz > min; sz--) { ctx.font = `500 ${sz}px ${FONT}`; if (ctx.measureText(text || '').width <= maxW) return sz; }
  return min;
}

function drawLines(ctx, l, x, y, lh) { l.forEach((t, i) => ctx.fillText(t, x, y + i * lh)); return y + l.length * lh; }

function pill(ctx, text, x, y, size, bg, fg, padX = size * 0.8, padY = size * 0.45, align = 'left') {
  ctx.font = `700 ${size}px ${FONT}`;
  const w = ctx.measureText(text).width + padX * 2, h = size + padY * 2;
  const left = align === 'center' ? x - w / 2 : x;
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.roundRect(left, y, w, h, h / 2); ctx.fill();
  ctx.fillStyle = fg; ctx.textBaseline = 'middle';
  ctx.fillText(text, left + padX, y + h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
  return { w, h };
}

function gradient(ctx, t, x, y, w, h, vertical = true) {
  const g = vertical ? ctx.createLinearGradient(x, y, x, y + h) : ctx.createLinearGradient(x, y, x + w, y);
  g.addColorStop(0, t.from); g.addColorStop(1, t.to);
  return g;
}

function until(d) {
  if (!d) return '';
  return 'Valid till ' + new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export async function renderPoster(canvas, fmt, c) {
  const { w, h } = FORMATS[fmt];
  const t = THEMES[c.type] || THEMES.discount;
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  try { await document.fonts.load(`800 40px "Inter Variable"`); } catch { /* system font */ }
  const img = await loadImage(c.photo);
  const copy = c.copy || {};
  const name = c.business || '';
  const tag = c.occasion ? `${c.occasion} · ${t.label}` : t.label;
  const validity = until(c.validTill);
  ctx.textAlign = 'left';

  if (fmt === 'banner') {
    ctx.fillStyle = gradient(ctx, t, 0, 0, w, h, false); ctx.fillRect(0, 0, w, h);
    const photoX = w * 0.58;
    if (img) {
      ctx.save(); ctx.beginPath(); ctx.moveTo(photoX + 90, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h); ctx.lineTo(photoX, h); ctx.closePath(); ctx.clip();
      cover(ctx, img, photoX, 0, w - photoX, h); ctx.restore();
    }
    const pad = 70, maxW = photoX - pad - 40;
    pill(ctx, tag.toUpperCase(), pad, 56, 22, 'rgba(255,255,255,.16)', '#fff');
    ctx.fillStyle = '#fff';
    const hd = fit(ctx, copy.headline || name, maxW, 2, 64, 40);
    let y = drawLines(ctx, hd.lines, pad, 160 + hd.size * 0.4, hd.size * 1.08);
    const of = fit(ctx, copy.offerLine || c.offer, maxW, 2, 32, 22, 600);
    ctx.fillStyle = t.accent;
    y = drawLines(ctx, of.lines, pad, y + 18, of.size * 1.25);
    pill(ctx, copy.cta || 'Visit us', pad, Math.min(y + 18, h - 110), 26, '#fff', t.ink);
    ctx.font = `500 22px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,.8)';
    ctx.fillText([name, validity].filter(Boolean).join('  ·  '), pad, h - 34);
    return canvas;
  }

  // post, story and a4 share one vertical layout: photo on top, colour panel below
  const photoH = { post: h * 0.46, story: h * 0.5, a4: h * 0.38 }[fmt];
  ctx.fillStyle = gradient(ctx, t, 0, 0, w, h); ctx.fillRect(0, 0, w, h);
  if (img) cover(ctx, img, 0, 0, w, photoH);
  const fade = ctx.createLinearGradient(0, photoH * 0.45, 0, photoH);
  fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, t.from);
  ctx.fillStyle = fade; ctx.fillRect(0, 0, w, photoH + 2);
  const top = ctx.createLinearGradient(0, 0, 0, 180);
  top.addColorStop(0, 'rgba(0,0,0,.55)'); top.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = top; ctx.fillRect(0, 0, w, 180);

  const pad = fmt === 'a4' ? 90 : 72, maxW = w - pad * 2, k = fmt === 'story' ? 1.15 : fmt === 'a4' ? 1.1 : 1;
  ctx.font = `800 ${34 * k}px ${FONT}`; ctx.fillStyle = '#fff';
  ctx.fillText(name, pad, 70 * k + 10);
  pill(ctx, tag.toUpperCase(), pad, photoH - 40 * k, 24 * k, t.accent, t.ink);

  const footerY = h - (fmt === 'story' ? 210 : fmt === 'a4' ? 120 : 64);
  const hasQr = fmt === 'a4' && c.qrLink;
  const qrSize = 340;
  const textTop = photoH + 46 * k;
  const textBottom = (hasQr ? footerY - qrSize - 110 : footerY - 56 * k);

  // Measure headline + offer + button at a scale, shrinking until the block fits its area
  const measure = sc => {
    const hd = fit(ctx, copy.headline || name, maxW, 3, (fmt === 'post' ? 84 : 96) * sc, 40);
    const of = fit(ctx, copy.offerLine || c.offer, maxW, 3, 42 * k * sc, 24, 600);
    const btn = hasQr ? 0 : 34 * k * sc;
    const height = hd.size * 0.8 + (hd.lines.length - 1) * hd.size * 1.06 + hd.size * 0.42 + of.size * 0.8 +
      (of.lines.length - 1) * of.size * 1.25 + (btn ? 40 * sc + btn * 1.9 : 0);
    return { hd, of, btn, sc, height };
  };
  let m = measure(1);
  for (let sc = 0.95; m.height > textBottom - textTop && sc >= 0.6; sc -= 0.05) m = measure(sc);

  let y = textTop + m.hd.size * 0.8;
  ctx.fillStyle = '#fff'; ctx.font = `800 ${m.hd.size}px ${FONT}`;
  m.hd.lines.forEach((t, i) => ctx.fillText(t, pad, y + i * m.hd.size * 1.06));
  y += (m.hd.lines.length - 1) * m.hd.size * 1.06 + m.hd.size * 0.42 + m.of.size * 0.8;
  ctx.fillStyle = t.accent; ctx.font = `600 ${m.of.size}px ${FONT}`;
  m.of.lines.forEach((t2, i) => ctx.fillText(t2, pad, y + i * m.of.size * 1.25));
  y += (m.of.lines.length - 1) * m.of.size * 1.25 + m.of.size * 0.3;

  if (hasQr) {
    const qr = await loadImage(await QRCode.toDataURL(c.qrLink, { margin: 1, width: 420, color: { dark: '#111111', light: '#ffffff' } }));
    const qx = w - pad - qrSize, qy = footerY - qrSize - 70;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(qx - 18, qy - 18, qrSize + 36, qrSize + 36, 24); ctx.fill();
    if (qr) ctx.drawImage(qr, qx, qy, qrSize, qrSize);
    ctx.font = `700 30px ${FONT}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
    ctx.fillText('Scan to visit our website', qx + qrSize / 2, qy + qrSize + 64);
    ctx.textAlign = 'left';
    pill(ctx, copy.cta || 'Visit us', pad, qy + qrSize / 2 - 40, 40, '#fff', t.ink);
  } else {
    pill(ctx, copy.cta || 'Visit us', pad, y + 40 * m.sc, m.btn, '#fff', t.ink);
  }
  ctx.font = `500 ${26 * k}px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,.85)';
  const oneLine = [validity, c.siteLabel].filter(Boolean).join('   ·   ');
  if (fmt === 'post' && ctx.measureText(oneLine).width <= maxW) {
    ctx.fillText(oneLine, pad, footerY);
  } else if (fmt === 'post') {
    ctx.fillText(validity, pad, footerY - 34);
    ctx.fillStyle = 'rgba(255,255,255,.65)';
    ctx.font = `500 ${fitSize(ctx, c.siteLabel, maxW, 24, 16)}px ${FONT}`;
    ctx.fillText(c.siteLabel || '', pad, footerY + 6);
  } else {
    ctx.fillText(validity, pad, footerY);
    if (c.siteLabel) { ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.font = `500 ${fitSize(ctx, c.siteLabel, hasQr ? w - pad * 2 - 360 : maxW, 26 * k, 16)}px ${FONT}`; ctx.fillText(c.siteLabel, pad, footerY + 40 * k); }
  }
  return canvas;
}

export function downloadCanvas(canvas, filename) {
  canvas.toBlob(b => {
    if (!b) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = `${filename}.png`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/png');
}
