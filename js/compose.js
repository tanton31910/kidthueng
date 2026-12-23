// Sheet composer of ตู้คิดถึง: draws a frame, its photo cells, relay labels, the footer and stickers.
//
// composeSheet(frame, cells, overlays, opts) -> HTMLCanvasElement at full sheet size (computeLayout(frame.layout)).
//   cells:    one entry per slot: ImageBitmap (or any canvas image source) or null for an empty slot.
//             Photos are center-cropped to the slot (coverCrop), never stretched.
//             Empty slots show the relay invitation: soft fill, dashed edge, camera icon and opts.emptyText
//             (without emptyText an empty slot is just the soft fill, as in frame-picker thumbnails).
//   overlays: stickers [{stickerId, x, y, scale, rot, image?, w?, h?}] in sheet pixels, x/y = sticker
//             centre, rot in radians, drawn size = (w, h) * scale. The image comes from overlay.image or
//             from the resolver set with setStickerResolver(fn(stickerId) -> image | {image, w, h}).
//   opts:     {caption, showDate = true, date = now, era: 'CE'|'BE', labels: string[], emptyText?}
//             caption undefined = the frame's default caption; '' = no caption.
// Draw order: frame background, photos, frame overlay, labels, footer text, stickers.
// All sheet text (caption, date, mark, labels, empty-slot invitation) is measured and drawn by
// sheet-text.js (fitText, drawFitted), the one module the lettering pass (Task 13) swaps.
//
// For many frames of the same sheet (the clip renderer), draw in parts with one normalised opts:
//   const o = normalizeOptions(frame, opts, cells);
//   drawBase(ctx, frame, L, o); drawCells(ctx, frame, L, cells, o); drawTop(ctx, frame, L, overlays, o);
// drawBase and drawTop do not depend on the photos, so they can be rendered once and reused.
// Every draw function works in sheet pixels; scale the context first to draw smaller.
//
// Look (plan "Look on hold"): every colour, font, weight, radius and edge style of the sheet comes from
// custom properties in css/theme.css, and the camera mark in empty relay slots is art/ui/slot-waiting.svg.
// Frame palettes may point at theme.css with "var(--token)"; resolvePalette() turns them into colours.
// Frame draw functions get the resolved colours as opts.palette and the theme values as opts.theme;
// they must not read frame.palette directly. Nothing here hard-codes a look value except plain
// black-on-white stand-ins for when theme.css is not loaded at all.
// Call `await ensureSheetFonts(frame)` (same as ensureSheetAssets) before composing, so the web fonts
// and the sheet art are loaded; otherwise text falls back to another font and the camera mark is skipped.
//
// iPhone note: Safari limits total canvas memory. Set canvas.width = 0 on sheets you no longer need.
// This module must not touch the DOM at import time (Node unit tests import it).

import copy from './copy.js';
import { computeLayout, coverCrop } from './layout.js';
import { formatSheetDate } from './dates.js';
import { FALLBACK_FONT, fitText, drawFitted, drawSheetText, drawTextRuns } from './sheet-text.js';

export { coverCrop, FALLBACK_FONT, fitText, drawFitted, drawSheetText, drawTextRuns };

/** Stand-in colours used only when theme.css is not loaded (a bare test page): plain black on white. */
const UNTHEMED = Object.freeze({ paper: 'white', ink: 'black', soft: 'gainsboro' });

let stickerResolver = null;

/** Lets the sticker module supply decoded images: fn(stickerId, overlay) -> image | {image, w, h} | null. */
export function setStickerResolver(fn) {
  stickerResolver = typeof fn === 'function' ? fn : null;
}

// ---------- look tokens (css/theme.css) ----------

function rootStyle() {
  if (typeof document === 'undefined' || !document.documentElement || typeof getComputedStyle !== 'function') return null;
  return getComputedStyle(document.documentElement);
}

/** Value of a theme.css custom property, e.g. themeToken('--sheet-ink'); '' when missing or outside a browser. */
export function themeToken(name, style = rootStyle()) {
  return style ? style.getPropertyValue(name).trim() : '';
}

const VAR_REF = /^var\(\s*(--[A-Za-z0-9_-]+)\s*(?:,\s*(.*))?\)$/s;

/** Resolves "var(--token)" or "var(--token, fallback)" against theme.css; any other value passes through. */
export function resolveToken(value, style = rootStyle()) {
  if (typeof value !== 'string') return value;
  const m = VAR_REF.exec(value.trim());
  if (!m) return value;
  return themeToken(m[1], style) || (m[2] || '').trim();
}

/** The frame's colours with theme references resolved. story defaults to paper, muted to ink, accent to ink. */
export function resolvePalette(frame, style = rootStyle()) {
  const out = {};
  for (const [key, value] of Object.entries((frame && frame.palette) || {})) out[key] = resolveToken(value, style);
  out.paper ||= UNTHEMED.paper;
  out.ink ||= UNTHEMED.ink;
  out.soft ||= UNTHEMED.soft;
  out.accent ||= out.ink;
  out.story ||= out.paper;
  out.muted ||= out.ink;
  return out;
}

/**
 * Sheet look values: fonts (frame.fonts first, then theme.css), weights, the default photo corner
 * radius and the empty-slot style. Returns
 * {fonts: {caption, label, meta}, weights: {caption, label, meta, mark}, slotRadius,
 *  emptyEdge: 'dashed'|'solid'|'none', emptyEdgeAlpha, emptyIconTint: 'accent'|'ink'|'none'}.
 */
export function sheetTheme(frame, style = rootStyle()) {
  const str = (name, fallback) => themeToken(name, style) || fallback;
  const num = (name, fallback) => {
    const v = parseFloat(themeToken(name, style));
    return Number.isFinite(v) ? v : fallback;
  };
  const own = (frame && frame.fonts) || {};
  const caption = resolveToken(own.caption, style) || str('--sheet-font-caption', FALLBACK_FONT);
  return {
    fonts: {
      caption,
      label: resolveToken(own.label, style) || resolveToken(own.caption, style) || str('--sheet-font-label', caption),
      meta: resolveToken(own.meta, style) || str('--sheet-font-meta', caption),
    },
    weights: {
      caption: str('--sheet-weight-caption', 'bold'),
      label: str('--sheet-weight-label', 'bold'),
      meta: str('--sheet-weight-meta', 'normal'),
      mark: str('--sheet-weight-mark', 'bold'),
    },
    slotRadius: Number.isFinite(frame && frame.slotRadius) ? frame.slotRadius : Math.max(0, num('--sheet-slot-radius', 0)),
    emptyEdge: str('--sheet-empty-edge', 'solid'),
    emptyEdgeAlpha: num('--sheet-empty-edge-alpha', 1),
    emptyIconTint: str('--sheet-empty-icon-tint', 'accent'),
    personColours: [1, 2, 3, 4].map((n) => str(`--relay-person-${n}`, '')),
    personInk: str('--relay-person-ink', '#000'),
  };
}

/** Font-family lists for sheet text: {caption, meta, label} (frame.fonts, else theme.css). */
export function sheetFonts(frame) {
  return sheetTheme(frame).fonts;
}

// ---------- sheet art (art/ui) ----------

const ART_FILES = Object.freeze({ slotWaiting: '../art/ui/slot-waiting.svg' });
const sheetArt = {};
let artLoading = null;

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Loads the sheet's own art (the camera mark of empty relay slots) once. Never rejects. */
export function loadSheetArt() {
  if (typeof Image === 'undefined') return Promise.resolve(sheetArt);
  artLoading ??= Promise.all(
    Object.entries(ART_FILES).map(async ([key, rel]) => {
      sheetArt[key] = await loadImage(new URL(rel, import.meta.url).href);
    }),
  ).then(() => sheetArt);
  return artLoading;
}

/** Loads the sheet fonts (Thai and Latin) and the sheet art so drawing does not fall back. Never rejects. */
export async function ensureSheetAssets(frame) {
  const art = loadSheetArt();
  if (typeof document === 'undefined' || !document.fonts || typeof document.fonts.load !== 'function') {
    await art;
    return;
  }
  const { fonts: f, weights: w } = sheetTheme(frame);
  const sample = 'คิดถึงนะ ปีใหม่ 2027 Aa';
  await Promise.all([
    document.fonts.load(`${w.caption} 64px ${f.caption}`, sample),
    document.fonts.load(`${w.label} 40px ${f.label}`, sample),
    document.fonts.load(`${w.meta} 28px ${f.meta}`, sample),
    document.fonts.load(`${w.mark} 28px ${f.meta}`, sample),
    art,
  ]).catch(() => {});
}

/** Same as ensureSheetAssets (kept for callers written before the art loader existed). */
export const ensureSheetFonts = ensureSheetAssets;

/**
 * Fills in defaults. `cells` (optional) adds `filled: boolean[]` for the frame's draw functions.
 * Also resolves the look once: `palette` (colours from resolvePalette) and `theme` (from sheetTheme).
 */
export function normalizeOptions(frame, opts = {}, cells) {
  const L = computeLayout(frame.layout);
  const era = opts.era === 'BE' ? 'BE' : 'CE';
  const date = opts.date instanceof Date && !Number.isNaN(opts.date.getTime()) ? opts.date : new Date();
  let caption = opts.caption;
  if (typeof caption !== 'string') caption = era === 'BE' && frame.defaultCaption.be ? frame.defaultCaption.be : frame.defaultCaption.ce;
  const style = rootStyle();
  return {
    caption,
    showDate: opts.showDate !== false,
    date,
    era,
    labels: Array.from({ length: L.people }, (_, p) => (Array.isArray(opts.labels) && typeof opts.labels[p] === 'string' ? opts.labels[p] : '')),
    emptyText: typeof opts.emptyText === 'string' ? opts.emptyText : '',
    filled: L.slots.map((_, i) => Boolean(cells ? cells[i] : true)),
    palette: resolvePalette(frame, style),
    theme: sheetTheme(frame, style),
  };
}

/** The resolved look for a draw call: o.palette/o.theme from normalizeOptions, or worked out now. */
function lookOf(frame, o) {
  return { p: (o && o.palette) || resolvePalette(frame), th: (o && o.theme) || sheetTheme(frame) };
}

/** Composes the whole sheet on a new canvas of the layout's size. */
export function composeSheet(frame, cells = [], overlays = [], opts = {}) {
  const L = computeLayout(frame.layout);
  const canvas = document.createElement('canvas');
  canvas.width = L.width;
  canvas.height = L.height;
  drawSheet(canvas.getContext('2d'), frame, cells, overlays, opts);
  return canvas;
}

/** Draws the whole sheet on an existing 2D context, in sheet pixels. */
export function drawSheet(ctx, frame, cells = [], overlays = [], opts = {}) {
  const L = computeLayout(frame.layout);
  const o = normalizeOptions(frame, opts, cells);
  drawBase(ctx, frame, L, o);
  drawCells(ctx, frame, L, cells, o);
  drawTop(ctx, frame, L, overlays, o);
}

/** Frame background (under the photos). */
export function drawBase(ctx, frame, L, o) {
  ctx.save();
  ctx.fillStyle = lookOf(frame, o).p.paper;
  ctx.fillRect(0, 0, L.width, L.height);
  frame.drawBackground(ctx, L, o);
  ctx.restore();
}

/** Photos, or the empty-slot state where a cell is null. */
export function drawCells(ctx, frame, L, cells, o) {
  const radius = lookOf(frame, o).th.slotRadius;
  L.slots.forEach((slot, i) => {
    const src = cells ? cells[i] : null;
    const size = sourceSize(src);
    if (src && size.w > 0 && size.h > 0) drawPhoto(ctx, src, slot, radius);
    else drawEmptySlot(ctx, frame, slot, o);
  });
}

/** Everything above the photos: frame overlay, relay labels, footer, stickers. */
export function drawTop(ctx, frame, L, overlays, o) {
  ctx.save();
  frame.drawOverlay(ctx, L, o);
  ctx.restore();
  drawLabels(ctx, frame, L, o);
  drawTurnTags(ctx, frame, L, o);
  drawFooter(ctx, frame, L, o);
  drawOverlays(ctx, overlays);
}

/** Pixel size of any canvas image source (ImageBitmap, video, img, canvas, VideoFrame). */
export function sourceSize(src) {
  if (!src) return { w: 0, h: 0 };
  if (typeof src.videoWidth === 'number' && src.videoWidth > 0) return { w: src.videoWidth, h: src.videoHeight };
  if (typeof src.naturalWidth === 'number' && src.naturalWidth > 0) return { w: src.naturalWidth, h: src.naturalHeight };
  if (typeof src.displayWidth === 'number') return { w: src.displayWidth, h: src.displayHeight };
  return { w: src.width || 0, h: src.height || 0 };
}

/** Rounded-rectangle path (works where ctx.roundRect is missing). */
export function roundRectPath(ctx, r, radius = 0) {
  const rad = Math.max(0, Math.min(radius, r.w / 2, r.h / 2));
  ctx.beginPath();
  if (rad === 0) {
    ctx.rect(r.x, r.y, r.w, r.h);
    return;
  }
  ctx.moveTo(r.x + rad, r.y);
  ctx.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, rad);
  ctx.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, rad);
  ctx.arcTo(r.x, r.y + r.h, r.x, r.y, rad);
  ctx.arcTo(r.x, r.y, r.x + r.w, r.y, rad);
  ctx.closePath();
}

/** One photo, center-cropped into its slot. */
export function drawPhoto(ctx, src, slot, radius = 0) {
  const { w, h } = sourceSize(src);
  const c = coverCrop(w, h, slot.w, slot.h);
  ctx.save();
  if (radius > 0) {
    roundRectPath(ctx, slot, radius);
    ctx.clip();
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, c.sx, c.sy, c.sw, c.sh, slot.x, slot.y, slot.w, slot.h);
  ctx.restore();
}

/** Draws a piece of art into box; with `tint`, the art's shape is filled with that one colour. */
function drawArt(ctx, image, box, tint) {
  if (!tint) {
    ctx.drawImage(image, box.x, box.y, box.w, box.h);
    return;
  }
  const w = Math.max(1, Math.round(box.w));
  const h = Math.max(1, Math.round(box.h));
  const layer = document.createElement('canvas');
  layer.width = w;
  layer.height = h;
  const lc = layer.getContext('2d');
  lc.drawImage(image, 0, 0, w, h);
  lc.globalCompositeOperation = 'source-in';
  lc.fillStyle = tint;
  lc.fillRect(0, 0, w, h);
  ctx.drawImage(layer, box.x, box.y, box.w, box.h);
  layer.width = 0;
}

/**
 * Empty slot: soft fill; with o.emptyText also the invitation: an edge (theme --sheet-empty-edge),
 * the camera mark from art/ui/slot-waiting.svg (once loadSheetArt has finished) and the text.
 */
export function drawEmptySlot(ctx, frame, slot, o) {
  const { p, th } = lookOf(frame, o);
  const radius = th.slotRadius;
  ctx.save();
  roundRectPath(ctx, slot, radius);
  ctx.fillStyle = p.soft;
  ctx.fill();
  if (o.emptyText) {
    const s = Math.min(slot.w, slot.h);
    const inset = Math.round(s * 0.05);
    const edge = { x: slot.x + inset, y: slot.y + inset, w: slot.w - 2 * inset, h: slot.h - 2 * inset };
    if (th.emptyEdge !== 'none') {
      ctx.save();
      const own = personColour(th, slot);
      ctx.globalAlpha = own ? 1 : th.emptyEdgeAlpha;
      ctx.strokeStyle = own || p.ink;
      ctx.lineWidth = Math.max(3, Math.round(s * (own ? 0.014 : 0.008)));
      if (th.emptyEdge === 'dashed') ctx.setLineDash([ctx.lineWidth * 4, ctx.lineWidth * 3]);
      roundRectPath(ctx, edge, Math.max(radius - inset, s * 0.04));
      ctx.stroke();
      ctx.restore();
    }

    const art = sheetArt.slotWaiting;
    const artSize = sourceSize(art);
    const iconW = Math.round(s * 0.22);
    const iconH = art && artSize.w ? Math.round((iconW * artSize.h) / artSize.w) : 0;
    const textH = Math.round(Math.min(slot.h * 0.32, s * 0.4));
    const gap = iconH ? Math.round(s * 0.06) : 0;
    const top = slot.y + (slot.h - (iconH + gap + textH)) / 2;
    if (iconH) {
      const tint = th.emptyIconTint === 'none' ? null : th.emptyIconTint === 'ink' ? p.ink : p.accent;
      drawArt(ctx, art, { x: slot.x + (slot.w - iconW) / 2, y: top, w: iconW, h: iconH }, tint);
    }
    const box = { x: edge.x + inset, y: top + iconH + gap, w: edge.w - 2 * inset, h: textH };
    const fit = fitText(ctx, o.emptyText, box, {
      font: th.fonts.caption,
      weight: th.weights.caption,
      maxPx: clamp(Math.round(s * 0.11), 24, 72),
      minPx: 14,
      lineHeight: 1.5,
      maxLines: 2,
    });
    drawFitted(ctx, fit, { color: p.ink });
  }
  ctx.restore();
}

/** The person's colour for a relay slot (theme --relay-person-1..4), or '' when the slot has no person. */
function personColour(th, slot) {
  return Number.isInteger(slot.person) && th.personColours ? th.personColours[slot.person] || '' : '';
}

/** คนที่ 3: the person's number (1 to 4). */
export function personTagText(person) {
  return copy.personTag.replace('{n}', String(person + 1));
}

/**
 * Turn marks on a waiting relay sheet (borrowed from look 1, the stamp value turned into the person number):
 * a tag คนที่ 1 to 4 in each person's colour at the top left of each person's first slot, so everyone sees
 * which slots are theirs; the waiting slots also get a dashed edge in that colour (drawEmptySlot). The tag is
 * a little tilted pill coloured in by hand, the words in the gel hand. Only while the sheet is still waiting
 * (o.emptyText), and only on a slot with no photo yet: a tag drawn over a photo travels inside the baton
 * picture's crop and would stay on the finished sheet, which has names, not numbers.
 */
export function drawTurnTags(ctx, frame, L, o) {
  if (!o.emptyText || L.kind !== 'relay') return;
  const { th } = lookOf(frame, o);
  const seen = new Set();
  L.slots.forEach((slot, i) => {
    if (seen.has(slot.person)) return;
    seen.add(slot.person);
    const colour = personColour(th, slot);
    if (!colour) return;
    const s = Math.min(slot.w, slot.h);
    if (o.filled && o.filled[i] !== false) return;
    const h = Math.round(s * 0.16);
    const w = Math.round(h * 3.3);
    const x = slot.x + Math.round(s * 0.05);
    const y = slot.y + Math.round(s * 0.05);
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(((slot.person % 2 ? 2.5 : -3) * Math.PI) / 180);
    ctx.fillStyle = colour;
    ctx.beginPath();
    const r = h / 2;
    // a pill drawn round by hand: the right end a touch fuller than the left
    ctx.moveTo(-w / 2 + r, -h / 2);
    ctx.quadraticCurveTo(0, -h / 2 - h * 0.06, w / 2 - r, -h / 2 + h * 0.02);
    ctx.arc(w / 2 - r, 0, r * 1.04, -Math.PI / 2, Math.PI / 2);
    ctx.quadraticCurveTo(0, h / 2 + h * 0.05, -w / 2 + r, h / 2);
    ctx.arc(-w / 2 + r, 0, r, Math.PI / 2, (3 * Math.PI) / 2);
    ctx.closePath();
    ctx.fill();
    const fit = fitText(ctx, personTagText(slot.person), { x: -w / 2 + h * 0.3, y: -h / 2 + h * 0.08, w: w - h * 0.6, h: h * 0.84 }, {
      font: th.fonts.label,
      weight: th.weights.label,
      maxPx: Math.round(h * 0.62),
      minPx: 10,
      lineHeight: 1.4,
      maxLines: 1,
    });
    drawFitted(ctx, fit, { color: th.personInk });
    ctx.restore();
  });
}

/** Relay labels (name or place) under each person's photos. Empty labels draw nothing. */
export function drawLabels(ctx, frame, L, o) {
  if (!L.labels.length) return;
  const { p, th } = lookOf(frame, o);
  for (const box of L.labels) {
    const text = (o.labels[box.person] || '').trim();
    if (!text) continue;
    const fit = fitText(ctx, text, box, {
      font: th.fonts.label,
      weight: th.weights.label,
      maxPx: Math.round(box.h * 0.56),
      minPx: 14,
      lineHeight: 1.45,
      maxLines: 2,
    });
    drawFitted(ctx, fit, { color: p.ink });
  }
}

/**
 * Footer: caption (up to two lines, shrinks to fit), then the date and the booth mark
 * (ตู้คิดถึง + short link). Narrow sheets stack date and mark; wide sheets put them on one row.
 * Every glyph stays inside L.footer.
 */
export function drawFooter(ctx, frame, L, o) {
  const f = L.footer;
  const { p, th } = lookOf(frame, o);
  const { fonts, weights } = th;
  const narrow = f.w < 1000;
  const metaPx = clamp(Math.round(L.width * (narrow ? 0.034 : 0.019)), 20, 36);
  const metaLine = Math.round(metaPx * 1.7);
  // A frame whose art already prints the date in a photo (the film strip's orange camera stamp) says
  // dateInPhoto, and the footer leaves it out, so the date shows once.
  const date = o.showDate && !(frame && frame.dateInPhoto) ? formatSheetDate(o.date, o.era) : '';
  const rows = narrow && date ? 2 : 1;
  const metaH = rows * metaLine;
  const caption = o.caption.replace(/\s+/g, ' ').trim();
  const muted = p.muted || p.ink;

  let metaTop = Math.round(f.y + (f.h - metaH) / 2);
  if (caption) {
    metaTop = f.y + f.h - metaH;
    const box = { x: f.x, y: f.y, w: f.w, h: f.h - metaH - Math.round(metaPx * 0.3) };
    const fit = fitText(ctx, caption, box, {
      font: fonts.caption,
      weight: weights.caption,
      maxPx: clamp(Math.round(L.width * (narrow ? 0.08 : 0.05)), 36, 88),
      minPx: 16,
      lineHeight: 1.6,
      maxLines: 2,
    });
    drawFitted(ctx, fit, { color: p.ink });
  }

  const metaFit = (text, box, align) =>
    fitText(ctx, text, box, { font: fonts.meta, weight: weights.meta, maxPx: metaPx, minPx: 12, lineHeight: 1.5, maxLines: 1, align });
  if (narrow) {
    let y = metaTop;
    if (date) {
      drawFitted(ctx, metaFit(date, { x: f.x, y, w: f.w, h: metaLine }, 'center'), { color: muted });
      y += metaLine;
    }
    drawMark(ctx, { x: f.x, y, w: f.w, h: metaLine }, 'center', metaPx, th, p);
  } else if (date) {
    const split = Math.round(f.w * 0.36);
    drawFitted(ctx, metaFit(date, { x: f.x, y: metaTop, w: split, h: metaLine }, 'left'), { color: muted });
    drawMark(ctx, { x: f.x + split, y: metaTop, w: f.w - split, h: metaLine }, 'right', metaPx, th, p);
  } else {
    drawMark(ctx, { x: f.x, y: metaTop, w: f.w, h: metaLine }, 'center', metaPx, th, p);
  }
}

/** "ตู้คิดถึง  tanton31910.github.io/kidthueng" on one line, shrunk to fit the box (sheet-text.js). */
function drawMark(ctx, box, align, px, theme, palette) {
  const family = theme.fonts.meta;
  drawTextRuns(
    ctx,
    [
      { text: copy.sheetMark, font: (size) => `${theme.weights.mark} ${size}px ${family}`, color: palette.accent },
      { text: copy.siteLink, font: (size) => `${theme.weights.meta} ${size}px ${family}`, color: palette.muted },
    ],
    box,
    { align, maxPx: px },
  );
}

/** Stickers on top of everything. Overlays without an image (and no resolver) are skipped. */
export function drawOverlays(ctx, overlays) {
  for (const ov of overlays || []) {
    if (!ov) continue;
    let image = ov.image;
    let w = ov.w;
    let h = ov.h;
    if (!image && stickerResolver) {
      const found = stickerResolver(ov.stickerId, ov);
      if (found && found.image) {
        image = found.image;
        w = w ?? found.w;
        h = h ?? found.h;
      } else {
        image = found;
      }
    }
    if (!image) continue;
    const natural = sourceSize(image);
    w = w ?? natural.w;
    h = h ?? natural.h;
    if (!w || !h) continue;
    const scale = Number.isFinite(ov.scale) ? ov.scale : 1;
    ctx.save();
    ctx.translate(ov.x, ov.y);
    if (ov.rot) ctx.rotate(ov.rot);
    ctx.scale(scale, scale);
    ctx.drawImage(image, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
}

/**
 * A small preview of a frame (frame picker): `width` CSS pixels wide, or `height` CSS pixels tall,
 * drawn at devicePixelRatio. Empty slots show the soft fill unless opts.emptyText is set.
 */
export function renderThumbnail(frame, { width, height, pixelRatio, cells = [], overlays = [], opts = {} } = {}) {
  const L = computeLayout(frame.layout);
  const ratio = pixelRatio || (typeof devicePixelRatio === 'number' ? Math.min(devicePixelRatio, 3) : 1);
  const cssWidth = width ?? (height ? (height * L.width) / L.height : 120);
  const scale = (cssWidth * ratio) / L.width;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(L.width * scale);
  canvas.height = Math.round(L.height * scale);
  canvas.style.aspectRatio = `${L.width} / ${L.height}`;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  drawSheet(ctx, frame, cells, overlays, opts);
  return canvas;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
