// Sticker registry of ตู้คิดถึง (plan Task 5). Pure data plus one art loader; DOM-free at import, so
// Node unit tests import it.
//
// Sticker record: { id, panel, name, svg, w, h, src }
//   id     lowercase letters, digits and '-'
//   panel  one of PANELS
//   name   Thai or English name from copy.js stickerNames (aria-label and tooltip)
//   src    URL of the art file, art/stickers/<id>.svg (stickerArtUrl is the only place that knows the path)
//   svg    the art file's markup; '' until loadStickerArt(id) has read it
//   w, h   the sticker's natural size in sheet pixels at scale 1, read from the art file's width/height
//          (viewBox as fallback). Until the art is loaded they are a 240 x 240 stand-in.
// Overlays on a sheet are {stickerId, x, y, scale, rot}: drawn size = (w, h) * scale (see compose.js).
//
// Look on hold (plan): every sticker's look is its own file in site/art/stickers/. The skin pass
// replaces those files and nothing here changes. Keep in each file: a root <svg> with xmlns, viewBox,
// width and height (Safari needs the size to draw it into a canvas), no <script>, no <foreignObject>,
// no <image>, no links to other files or hosts. Text inside an SVG picture cannot use the page's web
// fonts, so final word stickers should be drawn as outlines (paths). tests/unit/stickers.test.mjs
// checks all of this.
//
// To add a panel: create stickers/<panel>.js exporting {panel, stickers: [ids]}, add it to SOURCES,
// add its name to copy.stickerPanels and the sticker names to copy.stickerNames, and put one art file
// per sticker in art/stickers/.
//
// Drawing stickers on a sheet: importing this module hands compose.js a resolver (setStickerResolver),
// so composeSheet/drawOverlays find the images by stickerId once they are loaded. Before composing,
// `await ensureStickerArt(overlays)` (or use attachStickerImages, which also puts image, w and h on each
// overlay so nothing depends on the shared resolver).

import copy from '../copy.js';
import { setStickerResolver } from '../compose.js';
import christmas from './christmas.js';
import newyear from './newyear.js';
import words from './words.js';
import greetings from './greetings.js';
import gems from './gems.js';
import everyday from './everyday.js';

const SOURCES = [christmas, newyear, words, greetings, gems, everyday];

/** Panel ids in tray order. */
export const PANELS = Object.freeze(SOURCES.map((s) => s.panel));

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STAND_IN_SIZE = 240;

const entries = new Map(); // id -> {id, panel}
const art = new Map(); // id -> {svg, w, h, image}
const pending = new Map(); // id -> Promise of the browser load

for (const source of SOURCES) {
  for (const id of source.stickers) {
    if (!ID_PATTERN.test(id)) throw new Error(`sticker id "${id}" must be lowercase letters, digits and "-"`);
    if (entries.has(id)) throw new Error(`sticker "${id}" is listed twice`);
    entries.set(id, Object.freeze({ id, panel: source.panel }));
  }
}

/** URL of a sticker's art file. The one place that knows where sticker art lives. */
export function stickerArtUrl(id) {
  return new URL(`../../art/stickers/${id}.svg`, import.meta.url).href;
}

function record(entry) {
  const loaded = art.get(entry.id);
  const names = copy.stickerNames || {};
  return {
    id: entry.id,
    panel: entry.panel,
    name: typeof names[entry.id] === 'string' ? names[entry.id] : entry.id,
    svg: loaded ? loaded.svg : '',
    w: loaded ? loaded.w : STAND_IN_SIZE,
    h: loaded ? loaded.h : STAND_IN_SIZE,
    src: stickerArtUrl(entry.id),
  };
}

/** Stickers in tray order, optionally of one panel. Returns fresh objects on every call. */
export function listStickers(panel) {
  return [...entries.values()].filter((e) => !panel || e.panel === panel).map(record);
}

/** The sticker record, or null for an unknown id. */
export function getSticker(id) {
  const entry = entries.get(id);
  return entry ? record(entry) : null;
}

/** True once the art of this sticker is loaded (and decoded, in a browser). */
export function isStickerLoaded(id) {
  return art.has(id);
}

// ---------- reading the art ----------

const SIZE_NUMBER = /^\s*([0-9]*\.?[0-9]+)\s*(px)?\s*$/;

function rootTag(svg) {
  const text = String(svg ?? '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  const m = /<svg\b((?:[^>"']|"[^"]*"|'[^']*')*)>/.exec(text);
  if (!m) throw new Error('sticker art has no <svg> root element');
  const attrs = {};
  for (const a of m[1].matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = a[2] ?? a[3];
  return attrs;
}

/**
 * Natural size of an SVG from its root element: width/height (plain numbers or px), else the viewBox.
 * With one of width/height, the other follows the viewBox shape. Throws when no size can be found.
 * @returns {{w: number, h: number}}
 */
export function parseSvgSize(svg) {
  const attrs = rootTag(svg);
  const num = (v) => {
    const m = typeof v === 'string' ? SIZE_NUMBER.exec(v) : null;
    const n = m ? Number(m[1]) : NaN;
    return n > 0 ? n : null;
  };
  let vb = null;
  if (typeof attrs.viewBox === 'string') {
    const n = attrs.viewBox.trim().split(/[\s,]+/).map(Number);
    if (n.length === 4 && n.every(Number.isFinite) && n[2] > 0 && n[3] > 0) vb = { w: n[2], h: n[3] };
  }
  let w = num(attrs.width);
  let h = num(attrs.height);
  if (w && !h && vb) h = (w * vb.h) / vb.w;
  if (h && !w && vb) w = (h * vb.w) / vb.h;
  if (!w || !h) {
    if (!vb) throw new Error('sticker art needs width/height in pixels or a viewBox (no size found)');
    w = vb.w;
    h = vb.h;
  }
  return { w, h };
}

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`sticker art ${url}: HTTP ${res.status}`);
  return res.text();
}

/** Decodes the art as an <img> from its own same-origin URL (never a data: URL), so it never taints a canvas. */
function decodeImage(url, w, h) {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`sticker art ${url} could not be decoded as an image`));
    // Explicit size: drawImage uses it for SVG pictures on every browser.
    img.width = w;
    img.height = h;
    img.src = url;
  });
}

/**
 * The one loader of sticker art. Reads art/stickers/<id>.svg, checks it has a size, and in a browser
 * decodes it as an image for drawing. Resolves to the sticker record (svg, w and h filled in).
 * Loads once; later calls share the result.
 * @param {string} id
 * @param {{read?: (url: string) => string|Promise<string>}} [opts] read: how to read the file outside a
 *   browser (Node tests pass an fs reader). Without it, fetch() is used.
 */
export function loadStickerArt(id, { read } = {}) {
  const entry = entries.get(id);
  if (!entry) return Promise.reject(new Error(`unknown sticker "${id}"`));
  if (art.has(id)) return Promise.resolve(record(entry));
  if (pending.has(id)) return pending.get(id);
  const job = (async () => {
    const url = stickerArtUrl(id);
    const svg = await (read ? read(url) : fetchText(url));
    const { w, h } = parseSvgSize(svg);
    const image = await decodeImage(url, w, h);
    art.set(id, { svg, w, h, image });
    return record(entry);
  })();
  pending.set(id, job);
  job.then(
    () => pending.delete(id),
    () => pending.delete(id),
  );
  return job;
}

/** Loads the art of every sticker (or of one panel). Rejects if any file fails. */
export function loadAllStickerArt({ panel, read } = {}) {
  return Promise.all(listStickers(panel).map((s) => loadStickerArt(s.id, { read })));
}

/**
 * Loads the art used by these overlays (or sticker ids). Never rejects: a sticker whose art fails is
 * reported with console.warn and then left out of the drawing. Resolves to the ids that failed.
 */
export async function ensureStickerArt(overlaysOrIds = []) {
  const ids = [...new Set(overlaysOrIds.map((o) => (typeof o === 'string' ? o : o && o.stickerId)).filter(Boolean))];
  const failed = [];
  await Promise.all(
    ids.map((id) =>
      loadStickerArt(id).catch((err) => {
        failed.push(id);
        console.warn(`sticker ${id} left out: ${err.message}`);
      }),
    ),
  );
  return failed;
}

/** {image, w, h} to draw a loaded sticker, or null (unknown id, not loaded yet, or outside a browser). */
export function resolveSticker(id) {
  const loaded = art.get(id);
  return loaded && loaded.image ? { image: loaded.image, w: loaded.w, h: loaded.h } : null;
}

/** Overlays with image, w and h attached, after loading their art. Overlays whose art fails are dropped. */
export async function attachStickerImages(overlays = []) {
  await ensureStickerArt(overlays);
  return overlays
    .map((o) => {
      const found = o && resolveSticker(o.stickerId);
      return found ? { ...o, image: found.image, w: found.w, h: found.h } : null;
    })
    .filter(Boolean);
}

setStickerResolver((id) => resolveSticker(id));
