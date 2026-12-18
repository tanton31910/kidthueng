// Frame registry of ตู้คิดถึง. Frames are data: a branded edition later is just another pack file.
//
// Frame object shape (checked by validateFrame when a pack is registered):
//   {
//     id: 'xmas-strip4',            // unique; lowercase letters, digits and '-' (it travels inside the baton link)
//     pack: 'christmas',            // pack id; main packs are 'christmas', 'newyear', 'everyday'; 'basic' is the fallback
//     name: 'แถบไฟคริสต์มาส',         // Thai name shown in the frame picker
//     layout: 'strip4',             // one of LAYOUT_IDS in layout.js
//     forcedFilter?: 'bw',          // optional: locks the colour look ('natural'|'warm'|'cool'|'film'|'bw')
//     defaultCaption: { ce: 'Merry Christmas', be?: 'สุขสันต์วันคริสต์มาส 2569' }, // caption the editor starts with
//     palette: {                    // colours used by the composer and the export screen. While the look is
//                                   // on hold (plan), write "var(--token)" pointing at css/theme.css, never a raw colour
//       paper: 'var(--sheet-paper)', //   sheet background
//       ink: 'var(--sheet-ink)',     //   caption, date and label text
//       accent: 'var(--sheet-accent)', // booth mark and the camera mark in empty relay slots (defaults to ink)
//       soft: 'var(--sheet-soft)',   //   fill of an empty slot (relay invitation)
//       story?: 'var(--sheet-story)', //  background of the 9:16 story image (defaults to paper)
//       muted?: 'var(--sheet-muted)', //  date and link text (defaults to ink)
//     },
//     drawBackground(ctx, L, opts), // paints under the photos, in sheet pixels (L = computeLayout(layout))
//     drawOverlay(ctx, L, opts),    // paints over the photos, under the text and stickers; keep faces clear
//     slotRadius?: 0,               // optional rounded photo corners in sheet pixels (default: theme --sheet-slot-radius)
//     firstPanel?: 'gems',          // optional sticker panel the editor opens first
//     fonts?: { caption?, meta?, label? }, // optional font-family lists or "var(--token)" for text on this frame
//   }
// `opts` given to the draw functions: {caption, showDate, date, era, labels, emptyText, filled,
// palette, theme}. Use opts.palette (colours already resolved from theme.css) and opts.theme
// (compose.js sheetTheme) inside draw functions, never frame.palette, whose values may be var() references.
// Decoration art belongs in site/art/frames/<id>.svg, loaded by the frame art loader (Task 10).
//
// To add a pack: create packs/<pack>.js whose default export is an array of frames, import it below
// and add it to SOURCES. Nothing else changes.

import { layoutInfo, LAYOUT_IDS } from '../layout.js';
import { seasonOf } from '../dates.js';
import basic from './basic.js';
import christmas from './christmas.js';
import newyear from './newyear.js';
import everyday from './everyday.js';

const SOURCES = [basic, christmas, newyear, everyday];

export const MAIN_PACKS = Object.freeze(['christmas', 'newyear', 'everyday']);
export const FILTER_IDS = Object.freeze(['natural', 'warm', 'cool', 'film', 'bw']);
const PALETTE_KEYS = ['paper', 'ink', 'accent', 'soft'];
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const SEASON_ORDER = {
  christmas: ['christmas', 'newyear', 'everyday'],
  newyear: ['newyear', 'everyday', 'christmas'],
  everyday: ['everyday', 'newyear', 'christmas'],
};

const frames = new Map();

/** Throws an Error naming the frame and the bad field; returns the frame when it is valid. */
export function validateFrame(frame) {
  const where = `frame "${frame && frame.id}"`;
  const fail = (msg) => {
    throw new Error(`${where}: ${msg}`);
  };
  if (!frame || typeof frame !== 'object') throw new Error('frame must be an object');
  if (typeof frame.id !== 'string' || !ID_PATTERN.test(frame.id)) fail('id must be lowercase letters, digits and "-"');
  if (typeof frame.pack !== 'string' || !ID_PATTERN.test(frame.pack)) fail('pack must be lowercase letters, digits and "-"');
  if (typeof frame.name !== 'string' || !frame.name.trim()) fail('name must be a non-empty string');
  if (!LAYOUT_IDS.includes(frame.layout)) fail(`layout must be one of ${LAYOUT_IDS.join(', ')}`);
  if (frame.forcedFilter !== undefined && !FILTER_IDS.includes(frame.forcedFilter)) {
    fail(`forcedFilter must be one of ${FILTER_IDS.join(', ')}`);
  }
  const caption = frame.defaultCaption;
  if (!caption || typeof caption.ce !== 'string' || !caption.ce.trim()) fail('defaultCaption.ce must be a non-empty string');
  if (caption.be !== undefined && (typeof caption.be !== 'string' || !caption.be.trim())) fail('defaultCaption.be must be a non-empty string when given');
  const palette = frame.palette;
  if (!palette || PALETTE_KEYS.some((k) => typeof palette[k] !== 'string' || !palette[k])) {
    fail(`palette needs colour strings for ${PALETTE_KEYS.join(', ')}`);
  }
  if (typeof frame.drawBackground !== 'function') fail('drawBackground must be a function');
  if (typeof frame.drawOverlay !== 'function') fail('drawOverlay must be a function');
  if (frame.slotRadius !== undefined && !(Number.isFinite(frame.slotRadius) && frame.slotRadius >= 0)) {
    fail('slotRadius must be a number >= 0');
  }
  return frame;
}

/** Adds frames to the registry. Ids must be unique across all packs. */
export function registerFrames(list) {
  for (const frame of list) {
    validateFrame(frame);
    if (frames.has(frame.id)) throw new Error(`frame "${frame.id}" is registered twice`);
    frames.set(frame.id, Object.freeze(frame));
  }
}

/** The frame with this id, or null. */
export function getFrame(id) {
  return frames.get(id) ?? null;
}

/**
 * Registered frames in registration order.
 * @param {string|{pack?: string, layout?: string, kind?: 'together'|'relay'}} [filter] a pack id or a filter object
 */
export function listFrames(filter) {
  const f = typeof filter === 'string' ? { pack: filter } : filter || {};
  return [...frames.values()].filter(
    (frame) =>
      (!f.pack || frame.pack === f.pack) &&
      (!f.layout || frame.layout === f.layout) &&
      (!f.kind || layoutInfo(frame.layout).kind === f.kind),
  );
}

/**
 * Pack ids in display order for a date: the season's pack first (christmas to 25 Dec, newyear
 * 26 Dec to 15 Jan, everyday otherwise), then the other main packs, then any other registered pack
 * (a future brand pack). The 'basic' fallback pack is never listed. A pack may have no frames yet;
 * pickers skip empty packs.
 */
export function orderPacks(today = new Date()) {
  const main = SEASON_ORDER[seasonOf(today)];
  const others = [...new Set([...frames.values()].map((f) => f.pack))].filter((p) => p !== 'basic' && !main.includes(p));
  return [...main, ...others];
}

/**
 * What the frame picker shows for a mode, grouped by pack in season order (orderPacks); packs with no
 * frame of that kind are skipped. The plain frames of the 'basic' pack (เรียบ ๆ) are not offered to
 * people: every layout has a designed frame (tests/unit/packs.test.mjs), and ten undecorated cards
 * would only make the list longer for older users (Task 11, 17 Dec 2569). They stay registered as the
 * fallback, shown only when no designed pack has a frame of that kind, and so batons that name them
 * still read.
 * @param {'together'|'relay'} mode
 * @returns {Array<{pack: string, frames: object[]}>}
 */
export function pickerGroups(mode, today = new Date()) {
  const kind = mode === 'relay' ? 'relay' : 'together';
  const groups = orderPacks(today)
    .map((pack) => ({ pack, frames: listFrames({ pack, kind }) }))
    .filter((g) => g.frames.length);
  if (!groups.length) groups.push({ pack: 'basic', frames: listFrames({ pack: 'basic', kind }) });
  return groups;
}

/** Caption the editor starts with: the Buddhist-era version when era is 'BE' and the frame has one. */
export function defaultCaption(frame, era = 'CE') {
  const caption = frame.defaultCaption;
  return era === 'BE' && caption.be ? caption.be : caption.ce;
}

export const PACKS = Object.freeze({ getFrame, listFrames, orderPacks, pickerGroups, defaultCaption, registerFrames, validateFrame });

for (const source of SOURCES) registerFrames(source);
