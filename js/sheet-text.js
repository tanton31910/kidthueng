// Sheet text of ตู้คิดถึง: the one place that measures, wraps and draws text on a sheet (caption,
// date, booth mark, relay labels, the invitation in empty relay slots). compose.js and the editor
// only call fitText and drawFitted from here; no other module calls ctx.fillText on a sheet.
//
// Task 13 (the chosen lettering) swaps this module: a lettering engine can replace fitText (measure
// and wrap) and drawFitted (draw) as long as it keeps the contract below, so every piece of sheet
// text changes at once and Review Focus 4 keeps holding (long Thai text with stacked marks shrinks
// to fit its box; no glyph, tone marks included, leaves the box).
//
//   fitText(ctx, text, box, opts) -> {lines, px, font, items: [{text, x, y, font?, color?}], width, height, fits}
//     items hold baseline positions for textAlign 'left' and textBaseline 'alphabetic'.
//   drawFitted(ctx, fit, {color, alpha}) draws a fitText result (or any object with items and font;
//     an item may carry its own font and colour, as the booth mark does).
//   drawSheetText(ctx, text, box, opts) = fitText then drawFitted; returns the fit.
//   drawTextRuns(ctx, runs, box, {align, maxPx, minPx}) draws runs of different fonts and colours on
//     one line, shrunk together until they fit (the booth mark: name + short link).
//
// Task 13 (16 Dec 2569): the gel hand is in. A font list whose first family is `gel-hand` (theme.css
// --sheet-font-*) draws with the lettering engine in js/lettering/ (lettering pick 1 เจลขาววาดเล่น); the
// families after it are the fallback for text with a character the hand has no letter for (an emoji, a rare
// symbol): such text is drawn whole in that font, never half and half. Sizes stay "font px": the hand's
// consonant body is px / 1.8 (engine metrics.em, measured on IBM Plex Sans Thai Looped), so the hand and its
// fallback come out the same size. Options for the hand: penMinPx (the pen never gets thinner than this many
// px, so small dates and times stay bold enough on a phone) and weight (bold = a 12% wider pen).
//
// DOM-free at import (Node unit tests import compose.js, which imports this).

import { GEL, PEN_W, canDraw, handLayout, inkBox, drawRun, seedOf } from './lettering/index.js';

/** Generic family used only when neither the frame nor theme.css names a font. */
export const FALLBACK_FONT = 'sans-serif';


const THAI_MARKS = '\\u0E31\\u0E34-\\u0E3A\\u0E47-\\u0E4E';
const CLUSTER = new RegExp(`[\\s\\S][${THAI_MARKS}\\u0300-\\u036F\\u200D\\uFE0E\\uFE0F]*`, 'gu');
let wordSegmenter = null;
let graphemeSegmenter = null;

function hasSegmenter() {
  return typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function';
}

/** Word pieces (Thai has no spaces between words; Intl.Segmenter finds the breaks). */
function words(text) {
  if (hasSegmenter()) {
    wordSegmenter ??= new Intl.Segmenter('th', { granularity: 'word' });
    return Array.from(wordSegmenter.segment(text), (s) => s.segment);
  }
  return text.split(/(\s+)/).filter(Boolean);
}

/** Letters with their vowel and tone marks kept together. */
function graphemes(text) {
  if (hasSegmenter()) {
    graphemeSegmenter ??= new Intl.Segmenter('th', { granularity: 'grapheme' });
    return Array.from(graphemeSegmenter.segment(text), (s) => s.segment);
  }
  return text.match(CLUSTER) || [];
}

const HAND_FAMILY = 'gel-hand';
const HAND_EM = GEL.metrics.em ?? 1.8;
const HAND_LEADING_MIN = 1.4; // Thai line-height floor (plan Global Constraints), in font-equivalent em

/** For a font spec whose first family is gel-hand: {fallback} (the rest of the list); otherwise null. */
export function handSpec(spec) {
  let str = spec;
  if (typeof spec === 'function') str = spec(10);
  if (typeof str !== 'string') return null;
  const fam = str.includes('{px}') || /\d+px\s/.test(str) ? str.replace(/^.*?\d+px\s+/, '') : str;
  const parts = fam.split(',').map((f) => f.trim());
  if (parts[0].replace(/["']/g, '') !== HAND_FAMILY) return null;
  return { fallback: parts.slice(1).join(', ') || FALLBACK_FONT };
}

/**
 * The pen width in units for the hand at `unit` px per unit: bold is a wider pen, small text (dates, times, the
 * booth mark) gets up to 55% more, and the pen is never thinner than penMinPx. The kidfont reviewer found the
 * board's white dates thin at phone size (13 Dec 2569), so bold and small text are thicker than the board.
 */
export function handPen(unit, weight, penMinPx = 0) {
  const bold = typeof weight === 'number' ? weight >= 600 : /bold|[6-9]00/.test(String(weight));
  const px = unit * 100 * HAND_EM; // font-equivalent size
  let w = PEN_W * (bold ? 1.28 : 1);
  // Small text (dates, times, the booth mark and link, 20 to 40 px on a 1600 px sheet) is seen at a quarter
  // of that on a phone: its pen grows up to 55% so the white strokes stay solid (17 Dec 2569).
  if (px < 56) w *= 1 + 0.55 * Math.min(1, (56 - px) / 26);
  if (penMinPx > 0) w = Math.max(w, penMinPx / unit);
  return Math.min(w, PEN_W * 2);
}

function fontString(spec, px, weight) {
  if (typeof spec === 'function') return spec(px);
  if (spec.includes('{px}')) return spec.replaceAll('{px}', String(px));
  return `${weight} ${px}px ${spec}`;
}

function wrapLines(ctx, text, maxW) {
  const lines = [];
  let line = '';
  const width = (s) => ctx.measureText(s).width;
  const push = () => {
    const t = line.trim();
    if (t) lines.push(t);
    line = '';
  };
  for (const seg of words(text)) {
    const blank = /^\s+$/.test(seg);
    if (!line.trim() && blank) continue;
    if (width(line + seg) <= maxW) {
      line += seg;
      continue;
    }
    if (blank) {
      push();
      continue;
    }
    push();
    if (width(seg) <= maxW) {
      line = seg;
      continue;
    }
    for (const g of graphemes(seg)) {
      if (!line || width(line + g) <= maxW) line += g;
      else {
        push();
        line = g;
      }
    }
  }
  push();
  return lines;
}

function measureBlock(ctx, lines, px, lineHeight) {
  const metrics = lines.map((s) => {
    const m = ctx.measureText(s);
    const left = m.actualBoundingBoxLeft || 0;
    const right = m.actualBoundingBoxRight ?? m.width;
    return {
      asc: Math.max(m.actualBoundingBoxAscent || 0, px * 0.72),
      desc: Math.max(m.actualBoundingBoxDescent || 0, px * 0.22),
      left,
      right,
      inkW: Math.max(m.width, left + right),
    };
  });
  const pitches = [];
  for (let i = 0; i < metrics.length - 1; i++) {
    pitches.push(Math.max(px * lineHeight, metrics[i].desc + metrics[i + 1].asc + px * 0.08));
  }
  const height = metrics.length ? metrics[0].asc + pitches.reduce((a, b) => a + b, 0) + metrics[metrics.length - 1].desc : 0;
  const width = metrics.reduce((a, m) => Math.max(a, m.inkW), 0);
  return { metrics, pitches, height, width };
}

function ellipsize(ctx, line, maxW) {
  const parts = graphemes(line);
  while (parts.length && ctx.measureText(`${parts.join('').trimEnd()}…`).width > maxW) parts.pop();
  return `${parts.join('').trimEnd()}…`;
}

// ---------- the gel hand ----------

function handInkW(text, seed, w) {
  const b = inkBox(handLayout(text, seed, w), w);
  return b.x1 - b.x0;
}

/** Greedy wrap in hand units: Thai word breaks from Intl.Segmenter, letter breaks only for an over-long word. */
function wrapHand(clean, maxW, seed, w) {
  const lines = [];
  let line = '';
  const fits = (t) => handInkW(t.trim(), seed, w) <= maxW;
  const push = () => {
    const t = line.trim();
    if (t) lines.push(t);
    line = '';
  };
  for (const seg of words(clean)) {
    const blank = /^\s+$/.test(seg);
    if (!line.trim() && blank) continue;
    if (fits(line + seg)) {
      line += seg;
      continue;
    }
    if (blank) {
      push();
      continue;
    }
    push();
    if (fits(seg)) {
      line = seg;
      continue;
    }
    for (const g of graphemes(seg)) {
      if (!line || fits(line + g)) line += g;
      else {
        push();
        line = g;
      }
    }
  }
  push();
  return lines;
}

/** Height (units) and line pitches (units) of hand lines, so no two lines' ink touch and Thai leading holds. */
function handBlock(runs, w, lineHeight) {
  const inks = runs.map((r) => inkBox(r, w));
  const minPitch = Math.max(HAND_LEADING_MIN, Math.min(lineHeight, 1.5)) * HAND_EM * 100;
  const pitches = [];
  for (let i = 0; i < inks.length - 1; i++) pitches.push(Math.max(minPitch, inks[i].y1 - inks[i + 1].y0 + 14));
  const height = inks.length ? -inks[0].y0 + pitches.reduce((a, b) => a + b, 0) + inks[inks.length - 1].y1 : 0;
  const width = inks.reduce((a, b) => Math.max(a, b.x1 - b.x0), 0);
  return { inks, pitches, height, width };
}

function fitHand(clean, box, o) {
  const seed = seedOf(clean);
  let chosen = null;
  const tryLines = (px, lines) => {
    const unit = px / HAND_EM / 100;
    const w = handPen(unit, o.weight, o.penMinPx);
    const runs = lines.map((l) => handLayout(l, seed, w));
    const b = handBlock(runs, w, o.lineHeight);
    return { px, unit, w, lines, runs, b, fits: b.width * unit <= box.w && b.height * unit <= box.h };
  };
  for (let px = Math.floor(o.maxPx); px >= o.minPx; px -= Math.max(1, Math.round(px * 0.04))) {
    const unit = px / HAND_EM / 100;
    const w = handPen(unit, o.weight, o.penMinPx);
    const lines = wrapHand(clean, box.w / unit, seed, w);
    if (lines.length > o.maxLines) continue;
    const t = tryLines(px, lines);
    if (t.fits) {
      chosen = t;
      break;
    }
  }
  if (!chosen) {
    const px = Math.max(1, Math.floor(o.minPx));
    const unit = px / HAND_EM / 100;
    const w = handPen(unit, o.weight, o.penMinPx);
    const all = wrapHand(clean, box.w / unit, seed, w);
    for (let n = Math.min(o.maxLines, all.length); n >= 1; n--) {
      const lines = all.slice(0, n);
      if (n < all.length) {
        const parts = graphemes(lines[n - 1]);
        while (parts.length && handInkW(`${parts.join('').trimEnd()}…`, seed, w) > box.w / unit) parts.pop();
        lines[n - 1] = `${parts.join('').trimEnd()}…`;
      }
      const t = tryLines(px, lines);
      if (t.fits || n === 1) {
        chosen = t;
        break;
      }
    }
  }
  const { px, unit, w, lines, runs, b } = chosen;
  const height = b.height * unit;
  const top = o.valign === 'top' || height > box.h ? box.y : box.y + (box.h - height) / 2;
  let y = top - b.inks[0].y0 * unit;
  const items = runs.map((run, i) => {
    const ink = b.inks[i];
    const inkW = (ink.x1 - ink.x0) * unit;
    let x = box.x - ink.x0 * unit;
    if (o.align === 'center') x = box.x + (box.w - inkW) / 2 - ink.x0 * unit;
    else if (o.align === 'right') x = box.x + box.w - ink.x1 * unit;
    const item = { text: lines[i], x, y, run, unit, w };
    if (i < b.pitches.length) y += b.pitches[i] * unit;
    return item;
  });
  return { lines, px, font: HAND_FAMILY, hand: true, items, width: b.width * unit, height, fits: chosen.fits };
}

/**
 * Finds the largest font size (maxPx down to minPx) at which `text` wraps into at most `maxLines`
 * lines whose ink, tone marks included, fits inside `box`. If even minPx does not fit, the text is
 * cut with "…". Returns {lines, px, font, items: [{text, x, y}], width, height, fits}; draw it with
 * drawFitted (textAlign left, textBaseline alphabetic, items hold baseline positions).
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {{x: number, y: number, w: number, h: number}} box
 * @param {{font?: string|((px: number) => string), weight?: number|string, minPx?: number, maxPx?: number,
 *   lineHeight?: number, maxLines?: number, align?: 'center'|'left'|'right', valign?: 'middle'|'top', penMinPx?: number}} [opts]
 *   font: a font-family list (weight and size are added), a full font string with "{px}", or px => font.
 */
export function fitText(ctx, text, box, opts = {}) {
  const {
    weight = 600,
    minPx = 14,
    maxPx = 96,
    lineHeight = 1.6,
    maxLines = 2,
    align = 'center',
    valign = 'middle',
    penMinPx = 0,
  } = opts;
  let { font } = opts;
  font ??= FALLBACK_FONT;
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  const hand = handSpec(font);
  if (hand && clean && box.w > 0 && box.h > 0) {
    if (canDraw(clean)) return fitHand(clean, box, { weight, minPx, maxPx, lineHeight, maxLines, align, valign, penMinPx });
    font = hand.fallback;
  }
  const empty = { lines: [], px: maxPx, font: fontString(font, maxPx, weight), items: [], width: 0, height: 0, fits: true };
  if (!clean || box.w <= 0 || box.h <= 0) return empty;

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  let chosen = null;
  for (let px = Math.floor(maxPx); px >= minPx; px -= Math.max(1, Math.round(px * 0.04))) {
    ctx.font = fontString(font, px, weight);
    const lines = wrapLines(ctx, clean, box.w);
    if (lines.length > maxLines) continue;
    const block = measureBlock(ctx, lines, px, lineHeight);
    if (block.width <= box.w && block.height <= box.h) {
      chosen = { px, lines, block, fits: true };
      break;
    }
  }
  if (!chosen) {
    // Too long even at minPx: keep as many lines as fit and end the last one with "…".
    const px = Math.max(1, Math.floor(minPx));
    ctx.font = fontString(font, px, weight);
    const all = wrapLines(ctx, clean, box.w);
    for (let n = Math.min(maxLines, all.length); n >= 1; n--) {
      const lines = all.slice(0, n);
      if (n < all.length) lines[n - 1] = ellipsize(ctx, lines[n - 1], box.w);
      const block = measureBlock(ctx, lines, px, lineHeight);
      if ((block.width <= box.w && block.height <= box.h) || n === 1) {
        chosen = { px, lines, block, fits: block.width <= box.w && block.height <= box.h };
        break;
      }
    }
  }
  ctx.restore();

  const { px, lines, block, fits } = chosen;
  const top = valign === 'top' || block.height > box.h ? box.y : box.y + (box.h - block.height) / 2;
  let y = top + (block.metrics[0] ? block.metrics[0].asc : 0);
  const items = lines.map((line, i) => {
    const m = block.metrics[i];
    let x = box.x + m.left;
    if (align === 'center') x = box.x + (box.w - m.inkW) / 2 + Math.max(0, m.left);
    else if (align === 'right') x = box.x + box.w - Math.max(m.right, m.inkW - m.left);
    const item = { text: line, x, y };
    if (i < block.pitches.length) y += block.pitches[i];
    return item;
  });
  return { lines, px, font: fontString(font, px, weight), items, width: block.width, height: block.height, fits };
}

/**
 * Draws a fitText result: the only fillText on a sheet. Items may carry their own font and colour.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{font: string, items: Array<{text: string, x: number, y: number, font?: string, color?: string}>}} fit
 * @param {{color?: string, alpha?: number}} [style]
 */
export function drawFitted(ctx, fit, { color = '#000', alpha = 1 } = {}) {
  if (!fit || !fit.items || !fit.items.length) return;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha *= alpha;
  for (const item of fit.items) {
    if (item.run) {
      drawRun(ctx, item.run, item.x, item.y, item.unit, item.color || color, item.w);
      continue;
    }
    ctx.font = item.font || fit.font;
    ctx.fillStyle = item.color || color;
    ctx.fillText(item.text, item.x, item.y);
  }
  ctx.restore();
}

/** Fits `text` into `box` (fitText options) and draws it in `color`. Returns the fit. */
export function drawSheetText(ctx, text, box, opts = {}) {
  const fit = fitText(ctx, text, box, opts);
  drawFitted(ctx, fit, { color: opts.color, alpha: opts.alpha });
  return fit;
}

/**
 * Runs of text in their own font and colour on one line, shrunk together from maxPx until the line
 * fits the box. Each run: {text, font: (px) => font string, color}. Returns the drawn fit.
 */
export function drawTextRuns(ctx, runs, box, { align = 'center', maxPx = 32, minPx = 10, gapEm = 0.7 } = {}) {
  if (runs.length && runs.every((r) => handSpec(r.font(10)) && canDraw(r.text))) return drawHandRuns(ctx, runs, box, { align, maxPx, minPx, gapEm });
  let size = Math.max(1, Math.floor(maxPx));
  let m;
  ctx.save();
  for (;;) {
    let asc = size * 0.72;
    let desc = size * 0.22;
    const widths = runs.map((r) => {
      ctx.font = r.font(size);
      const t = ctx.measureText(r.text);
      asc = Math.max(asc, t.actualBoundingBoxAscent || 0);
      desc = Math.max(desc, t.actualBoundingBoxDescent || 0);
      return t.width;
    });
    const gap = size * gapEm;
    const total = widths.reduce((a, w) => a + w, 0) + gap * Math.max(0, runs.length - 1);
    m = { widths, gap, asc, desc, total };
    if ((total <= box.w && asc + desc <= box.h) || size <= minPx) break;
    size -= 1;
  }
  ctx.restore();
  let x = box.x;
  if (align === 'center') x = box.x + (box.w - m.total) / 2;
  else if (align === 'right') x = box.x + box.w - m.total;
  const y = box.y + (box.h - (m.asc + m.desc)) / 2 + m.asc;
  const items = runs.map((r, i) => {
    const item = { text: r.text, x, y, font: r.font(size), color: r.color };
    x += m.widths[i] + m.gap;
    return item;
  });
  const fit = { lines: [runs.map((r) => r.text).join(' ')], px: size, font: items[0] ? items[0].font : '', items, width: m.total, height: m.asc + m.desc, fits: m.total <= box.w };
  drawFitted(ctx, fit);
  return fit;
}

/** drawTextRuns in the gel hand: every run laid out by the lettering engine, shrunk together until the row fits. */
function drawHandRuns(ctx, runs, box, { align, maxPx, minPx, gapEm }) {
  const weightOf = (r) => (String(r.font(10)).match(/^\s*(bold|\d{3})/) || [])[1] || 400;
  let m;
  for (let size = Math.max(1, Math.floor(maxPx)); ; size -= 1) {
    const unit = size / HAND_EM / 100;
    const parts = runs.map((r) => {
      const w = handPen(unit, weightOf(r));
      const run = handLayout(r.text, seedOf(r.text), w);
      return { r, w, run, ink: inkBox(run, w) };
    });
    const gap = size * gapEm;
    const total = parts.reduce((a, q) => a + (q.ink.x1 - q.ink.x0) * unit, 0) + gap * Math.max(0, parts.length - 1);
    const y0 = Math.min(...parts.map((q) => q.ink.y0));
    const y1 = Math.max(...parts.map((q) => q.ink.y1));
    m = { size, unit, parts, gap, total, y0, y1, height: (y1 - y0) * unit };
    if ((total <= box.w && m.height <= box.h) || size <= minPx) break;
  }
  let x = box.x;
  if (align === 'center') x = box.x + (box.w - m.total) / 2;
  else if (align === 'right') x = box.x + box.w - m.total;
  const y = box.y + (box.h - m.height) / 2 - m.y0 * m.unit;
  const items = m.parts.map((q) => {
    const item = { text: q.r.text, x: x - q.ink.x0 * m.unit, y, run: q.run, unit: m.unit, w: q.w, color: q.r.color };
    x += (q.ink.x1 - q.ink.x0) * m.unit + m.gap;
    return item;
  });
  const fit = { lines: [runs.map((r) => r.text).join(' ')], px: m.size, font: HAND_FAMILY, hand: true, items, width: m.total, height: m.height, fits: m.total <= box.w && m.height <= box.h };
  drawFitted(ctx, fit);
  return fit;
}
