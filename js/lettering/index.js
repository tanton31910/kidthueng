// The gel hand: lettering option 1 เจลขาววาดเล่น (President's pick, card kidfont, 13 Dec 2569 13.37 น.), the
// white gel pen of the look 5 doodles writing names, captions, dates and the booth name on the sheet.
// Ported from design-refs/fonts/engine (README there) and design-refs/fonts/gel (glyphs, pen, sizes); copied,
// never imported, because design-refs/ is not deployed.
//
//   GEL                         the glyph set (board letters + gel-extra.js)
//   canDraw(text)               true when every character has a letter in the hand (else sheet-text.js uses the font)
//   handLayout(text, seed, w)   one line laid out at body 100 (units; baseline y 0, body top -100), cached
//   inkBox(run, w)              its ink box for a pen w units wide; handOutlines(run, w) its filled outlines
//   handRun(text, {seed, w})    layout + outlines + exact ink box in one call (art made ahead of time)
//   drawRun(ctx, run, x, y, unit, colour, w)   fills a line with its baseline at y, layout origin at x
//   wordAdvance(word)           advance width of a piece of text in units (for wrapping)
//   PEN_W                       the board's pen width in units (11); callers may pass a thicker w
//
// Pure and DOM-free.
import base from './gel-glyphs.js';
import extraGlyphs, { extraMarks } from './gel-extra.js';
import { layout, UPPER, TONE, LOWER } from './layout.js';
import { gelOutline, fillOutlines } from './pen.js';
import { bboxOf } from './util.js';

export const GEL = Object.freeze({
  ...base,
  glyphs: { ...base.glyphs, ...extraGlyphs(base.glyphs) },
  marks: { ...base.marks, ...extraMarks },
});

export const PEN_W = GEL.pen.w;

const SPACE = /\s/u;

/** True when the hand has every character of `text` (spaces always; ำ through ํ and า). */
export function canDraw(text, G = GEL) {
  for (const ch of String(text)) {
    if (SPACE.test(ch)) continue;
    if (ch === 'ำ') {
      if (!G.marks['ํ'] || !G.glyphs['า']) return false;
      continue;
    }
    if (UPPER.has(ch) || TONE.has(ch) || LOWER.has(ch)) {
      if (!G.marks[ch]) return false;
      continue;
    }
    if (!G.glyphs[ch]) return false;
  }
  return true;
}

const cache = new Map();
const CACHE_MAX = 600;

function remember(key, make) {
  let v = cache.get(key);
  if (v) return v;
  v = make();
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, v);
  return v;
}

/** Seed from the text itself, so the same words always wobble the same way on every phone. */
export function seedOf(text) {
  let h = 7;
  for (const ch of String(text)) h = (h * 31 + ch.codePointAt(0)) % 9973;
  return 1 + (h % 97);
}

/**
 * One line of text laid out at body 100 (unit 1): {text, seed, advance, centre, lay, missing}. `centre` is the box
 * of the pen's centre lines; the ink reaches past it by half the pen width. Cached; size-independent.
 */
export function handLayout(text, seed, w = PEN_W) {
  const clean = String(text).replace(/\s+/g, ' ');
  const s = seed ?? seedOf(clean);
  const ink = Math.round(Math.max(PEN_W, w));
  return remember(`L|${s}|${ink}|${clean}`, () => {
    const lay = layout(clean, GEL, { size: 100, seed: s, ink });
    const pts = lay.strokes.flatMap((st) => st.pts);
    const centre = pts.length ? bboxOf(pts) : { x0: 0, y0: -100, x1: 0, y1: 0 };
    return { text: clean, seed: s, ink, advance: lay.width, centre, lay, missing: lay.missing };
  });
}

/** Ink box of a laid-out line drawn with a pen `w` units wide (centre box grown by the pen, a little spare). */
export function inkBox(run, w = PEN_W) {
  const g = w * 0.8 + 1; // pressure swells a stroke to about 0.73 w each side, plus the tremor
  return { x0: run.centre.x0 - g, y0: run.centre.y0 - g, x1: run.centre.x1 + g, y1: run.centre.y1 + g };
}

/** The filled outlines of a laid-out line with a pen `w` units wide. Cached. */
export function handOutlines(run, w = PEN_W) {
  const pw = Math.round(w * 10) / 10;
  return remember(`O|${run.seed}|${run.ink}|${pw}|${run.text}`, () => {
    const p = { ...GEL.pen, w: pw };
    return run.lay.strokes.map((st) => gelOutline(st.pts, p));
  });
}

/** Layout + outlines in one: {text, advance, ink, outlines, missing} at body 100 (used by art made ahead of time). */
export function handRun(text, { seed, w = PEN_W } = {}) {
  const run = handLayout(text, seed, w);
  const outlines = handOutlines(run, w);
  const pts = outlines.flat();
  return { text: run.text, advance: run.advance, ink: pts.length ? bboxOf(pts) : inkBox(run, w), outlines, missing: run.missing };
}

/** Advance width of `text` in units (body 100). */
export function wordAdvance(text, seed) {
  return handLayout(text, seed).advance;
}

/** Fills a run with its baseline at y and its layout origin at x, `unit` px per unit. */
export function drawRun(ctx, run, x, y, unit, colour, w = PEN_W) {
  ctx.save();
  ctx.fillStyle = colour;
  fillOutlines(ctx, run.outlines || handOutlines(run, w), x, y, unit);
  ctx.restore();
}
