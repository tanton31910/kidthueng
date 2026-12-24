// Relay baton of ตู้คิดถึง: the picture people pass on in a chat so the next person can shoot their slots.
//
// Metadata codec (pure, DOM-free, unit-tested in Node):
//   encodeMeta({v: 1, frameId, people, filled: boolean[], labels: string[], looks: Array<{look, smooth}|null>})
//     -> URL-safe string (base64url, /^[A-Za-z0-9_-]+$/). It is the link hash too: batonLink(s) gives
//     https://tanton31910.github.io/kidthueng/#j=<s>. `filled` has one entry per layout slot; `labels` one
//     per person (cut to LABEL_MAX with clampLabel); `looks` any length (one per person or per slot,
//     as the caller likes), each {look: one of FILTER_IDS, smooth: 0..100} or null.
//   decodeMeta(s) -> meta, or throws BatonError code 'format' (not a baton string, or damaged) or
//     'version' (made by a newer booth).
//
// Picture (browser only):
//   buildBatonImage({frame, cells, meta}) -> Promise<Blob> JPEG q 0.92. The relay sheet with the photos
//     taken so far (empty slots show copy.slotWaiting), scaled into a picture BATON_WIDTH px wide, a band
//     under it with the QR code (payload = batonLink) and a short how-to, and four corner marks.
//   readBaton(image) -> Promise<{meta, frame, cells, complete, scale}>. `image` is an ImageBitmap (or an
//     img, canvas, Blob or File). Finds the QR code (jsQR), maps the picture back to the baton layout from
//     the QR position and the corner marks, and crops each filled slot back out at full slot size.
//     `cells` has one entry per slot (ImageBitmap or null), `complete` is true when every slot is filled
//     (the relay flow then goes straight to the editor), `scale` is picture pixels per sheet pixel.
//     Throws BatonError: 'noqr' (no booth QR code, or it is damaged), 'unknownFrame' (this booth has no
//     such frame), 'version' (newer booth), 'geometry' (screenshot cut off, too small or stretched).
//   batonErrorMessage(err) -> the Thai message (copy.js) that says what happened and what to do.
//
// Why the picture survives chat apps (Review Focus 1): LINE and Messenger shrink it and re-save it as
// JPEG, and some people screenshot the chat instead of saving it. The QR code is large (about a sixth
// of the picture's height) with error correction M, and its position gives a first estimate of where
// the sheet sits. Four solid corner marks on a light tile, inside the paper border far enough from the
// edges to survive a 2% cut, then fix the scale and offset precisely (one uniform scale; chat apps and
// screenshots never stretch one way). A picture whose slots fall outside it, or that is too small for
// usable photos, is refused with 'geometry' instead of returning shifted photos.
//
// Look (plan "Look on hold"): colours come from css/theme.css (--baton-*), sheet text goes through
// sheet-text.js (drawSheetText), the sheet itself through compose.js. The code ink and code paper must
// stay dark on light whatever the look, or the next phone cannot read the picture.
//
// This module must not touch the DOM at import time (Node unit tests import it).

import copy from './copy.js';
import { computeLayout } from './layout.js';
import { getFrame, FILTER_IDS } from './packs/index.js';
import { drawSheet, ensureSheetAssets, resolvePalette, resolveToken, sheetTheme } from './compose.js';
import { drawSheetText } from './sheet-text.js';
import qrcode from '../vendor/qrcode-generator.js';

export const BATON_VERSION = 1;
/** Longest label kept in a baton, in encoded units (a Thai or English letter is 1, any other character 4). */
export const LABEL_MAX = 24;

export class BatonError extends Error {
  /** @param {'format'|'version'|'noqr'|'unknownFrame'|'geometry'} code */
  constructor(code, detail = '') {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'BatonError';
    this.code = code;
  }
}

/** The Thai message for a failed read: what happened and what to do next. */
export function batonErrorMessage(err) {
  switch (err && err.code) {
    case 'geometry':
      return copy.batonScreenshot;
    case 'unknownFrame':
      return copy.batonUnknownFrame;
    case 'version':
      return copy.batonNewerVersion;
    default:
      return copy.batonUnreadable;
  }
}

// ---------------------------------------------------------------------------------------------
// Metadata codec
//
// Bytes (then base64url without padding):
//   [version=1] [idLen] [frameId ASCII...] [people] [slots n] [filled bitmask, ceil(n/8) bytes, LSB first]
//   per person: [labelLen] [label bytes...]   (letters: ASCII 0x20-0x7E as is, Thai U+0E01-U+0E5B as
//                                              0xA1-0xFB like TIS-620, anything else 0x01 + 3-byte code point)
//   [looks count] per look: [look index in FILTER_IDS | 0xFF] [smooth 0..100 | 0xFF]
//   [Fletcher-16 checksum of everything before, 2 bytes]
// Contract for every future version: byte 0 is the version and the last two bytes are this checksum,
// so an old booth can tell "made by a newer booth" (version) from "damaged or not a baton" (format).
// FILTER_IDS may only grow at the end (indexes travel inside batons).

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const URL_SAFE = /^[A-Za-z0-9_-]+$/;
const ESCAPE = 0x01;
const NONE = 0xff;
const THAI_FIRST = 0x0e01;
const THAI_LAST = 0x0e5b;
const THAI_BYTE = 0xa1;
const MAX_ID = 48;
const MAX_PEOPLE = 8;
const MAX_SLOTS = 64;
const MAX_STRING = 1200;

const fmt = (detail) => new BatonError('format', detail);

function unitsOf(cp) {
  return (cp >= 0x20 && cp <= 0x7e) || (cp >= THAI_FIRST && cp <= THAI_LAST) ? 1 : 4;
}

function graphemes(text) {
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    return Array.from(new Intl.Segmenter('th', { granularity: 'grapheme' }).segment(text), (s) => s.segment);
  }
  return text.match(/[\s\S][ัิ-ฺ็-๎̀-ͯ‍︎️]*/gu) || [];
}

function normalizeLabel(label) {
  if (typeof label !== 'string') return '';
  return label.replace(/(?!\u200d)\p{Cf}/gu, '').replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, ' ').trim();
}

/** The label as it will travel: spaces tidied, then cut to LABEL_MAX units on a letter boundary. */
export function clampLabel(label) {
  const text = normalizeLabel(label);
  let units = 0;
  let out = '';
  for (const g of graphemes(text)) {
    let u = 0;
    for (const ch of g) u += unitsOf(ch.codePointAt(0));
    if (units + u > LABEL_MAX) break;
    units += u;
    out += g;
  }
  return out.trim();
}

function fletcher16(bytes, end = bytes.length) {
  let a = 0;
  let b = 0;
  for (let i = 0; i < end; i++) {
    a = (a + bytes[i]) % 255;
    b = (b + a) % 255;
  }
  return [b, a];
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64_INDEX = Object.fromEntries([...B64].map((c, i) => [c, i]));

function toBase64Url(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const chars = i + 2 < bytes.length ? 4 : i + 1 < bytes.length ? 3 : 2;
    for (let k = 0; k < chars; k++) out += B64[(n >> (18 - 6 * k)) & 63];
  }
  return out;
}

function fromBase64Url(s) {
  if (s.length % 4 === 1) throw fmt('bad length');
  const bytes = [];
  for (let i = 0; i < s.length; i += 4) {
    const chunk = s.slice(i, i + 4);
    let n = 0;
    for (let k = 0; k < 4; k++) n = (n << 6) | (k < chunk.length ? B64_INDEX[chunk[k]] : 0);
    bytes.push((n >> 16) & 255);
    if (chunk.length > 2) bytes.push((n >> 8) & 255);
    if (chunk.length > 3) bytes.push(n & 255);
  }
  return Uint8Array.from(bytes);
}

/** Encodes baton metadata as a URL-safe string. Bad input is a programming error (TypeError/RangeError). */
export function encodeMeta(meta) {
  if (!meta || typeof meta !== 'object') throw new TypeError('encodeMeta needs a meta object');
  const v = meta.v ?? BATON_VERSION;
  if (!Number.isInteger(v) || v < 1 || v > 254) throw new RangeError(`version must be 1..254, got ${v}`);
  const { frameId, people } = meta;
  if (typeof frameId !== 'string' || !ID_PATTERN.test(frameId) || frameId.length > MAX_ID) {
    throw new TypeError(`frameId must be lowercase letters, digits and "-" (at most ${MAX_ID}), got ${JSON.stringify(frameId)}`);
  }
  if (!Number.isInteger(people) || people < 1 || people > MAX_PEOPLE) throw new RangeError(`people must be 1..${MAX_PEOPLE}, got ${people}`);
  const filled = meta.filled;
  if (!Array.isArray(filled) || filled.length < 1 || filled.length > MAX_SLOTS) throw new RangeError(`filled needs 1..${MAX_SLOTS} entries`);
  const labels = Array.from({ length: people }, (_, p) => clampLabel(Array.isArray(meta.labels) ? meta.labels[p] : ''));
  const looks = Array.isArray(meta.looks) ? meta.looks : [];
  if (looks.length > MAX_SLOTS) throw new RangeError(`looks has more than ${MAX_SLOTS} entries`);

  const bytes = [v, frameId.length];
  for (const ch of frameId) bytes.push(ch.charCodeAt(0));
  bytes.push(people, filled.length);
  for (let i = 0; i < filled.length; i += 8) {
    let mask = 0;
    for (let k = 0; k < 8 && i + k < filled.length; k++) if (filled[i + k]) mask |= 1 << k;
    bytes.push(mask);
  }
  for (const label of labels) {
    const enc = [];
    for (const ch of label) {
      const cp = ch.codePointAt(0);
      if (cp >= 0x20 && cp <= 0x7e) enc.push(cp);
      else if (cp >= THAI_FIRST && cp <= THAI_LAST) enc.push(THAI_BYTE + cp - THAI_FIRST);
      else enc.push(ESCAPE, (cp >> 16) & 255, (cp >> 8) & 255, cp & 255);
    }
    bytes.push(enc.length, ...enc);
  }
  bytes.push(looks.length);
  for (const entry of looks) {
    if (entry == null) {
      bytes.push(NONE, NONE);
      continue;
    }
    const index = FILTER_IDS.indexOf(entry.look);
    if (index < 0) throw new RangeError(`look must be one of ${FILTER_IDS.join(', ')}, got ${JSON.stringify(entry.look)}`);
    const smooth = Math.round(Number(entry.smooth ?? 0));
    if (!(smooth >= 0 && smooth <= 100)) throw new RangeError(`smooth must be 0..100, got ${entry.smooth}`);
    bytes.push(index, smooth);
  }
  bytes.push(...fletcher16(bytes));
  return toBase64Url(Uint8Array.from(bytes));
}

/** Decodes a baton string. Throws BatonError 'format' or 'version'. */
export function decodeMeta(str) {
  if (typeof str !== 'string' || !str || str.length > MAX_STRING || !URL_SAFE.test(str)) throw fmt('not a baton string');
  const bytes = fromBase64Url(str);
  if (bytes.length < 4) throw fmt('too short');
  const [c1, c2] = fletcher16(bytes, bytes.length - 2);
  if (bytes[bytes.length - 2] !== c1 || bytes[bytes.length - 1] !== c2) throw fmt('checksum');
  const v = bytes[0];
  if (v === 0) throw fmt('version 0');
  if (v > BATON_VERSION) throw new BatonError('version', `made by booth format ${v}, this booth reads ${BATON_VERSION}`);

  const end = bytes.length - 2;
  let i = 1;
  const take = () => {
    if (i >= end) throw fmt('cut short');
    return bytes[i++];
  };
  const idLen = take();
  if (idLen < 1 || idLen > MAX_ID) throw fmt('frame id length');
  let frameId = '';
  for (let k = 0; k < idLen; k++) frameId += String.fromCharCode(take());
  if (!ID_PATTERN.test(frameId)) throw fmt('frame id');
  const people = take();
  if (people < 1 || people > MAX_PEOPLE) throw fmt('people');
  const n = take();
  if (n < 1 || n > MAX_SLOTS) throw fmt('slots');
  const filled = [];
  for (let k = 0; k < n; k += 8) {
    const mask = take();
    for (let j = 0; j < 8 && k + j < n; j++) filled.push(Boolean(mask & (1 << j)));
  }
  const labels = [];
  for (let p = 0; p < people; p++) {
    const len = take();
    const stop = i + len;
    if (stop > end) throw fmt('label length');
    let label = '';
    while (i < stop) {
      const b = take();
      if (b >= 0x20 && b <= 0x7e) label += String.fromCharCode(b);
      else if (b >= THAI_BYTE && b <= THAI_BYTE + THAI_LAST - THAI_FIRST) label += String.fromCharCode(THAI_FIRST + b - THAI_BYTE);
      else if (b === ESCAPE) {
        if (i + 3 > stop) throw fmt('label escape');
        const cp = (take() << 16) | (take() << 8) | take();
        if (cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) throw fmt('label code point');
        label += String.fromCodePoint(cp);
      } else throw fmt('label byte');
    }
    labels.push(clampLabel(label));
  }
  const lookCount = take();
  if (lookCount > MAX_SLOTS) throw fmt('looks');
  const looks = [];
  for (let k = 0; k < lookCount; k++) {
    const index = take();
    const smooth = take();
    if (index === NONE && smooth === NONE) looks.push(null);
    else if (index < FILTER_IDS.length && smooth <= 100) looks.push({ look: FILTER_IDS[index], smooth });
    else throw fmt('look');
  }
  if (i !== end) throw fmt('extra bytes');
  return { v, frameId, people, filled, labels, looks };
}

/** Labels of people with every photo in; '' for everyone else (nobody writes the next person's name for them). */
export function labelsWithPhotos(layout, meta) {
  const done = (p) => layout.slots.some((s) => s.person === p) && layout.slots.every((s, i) => s.person !== p || meta.filled[i]);
  return meta.labels.map((label, p) => (done(p) ? label : ''));
}

/** The booth link that carries a baton string in its hash. */
export function batonLink(metaStr) {
  return `${copy.siteUrl}#j=${metaStr}`;
}

/** The baton string from a link or hash ("...#j=<s>"), or null when there is none. */
export function metaFromLink(link) {
  if (typeof link !== 'string') return null;
  const m = /#(?:[^#]*&)?j=([A-Za-z0-9_-]+)/.exec(link);
  return m ? m[1] : null;
}

// ---------------------------------------------------------------------------------------------
// Baton picture geometry (shared by the builder and the reader, so both agree to the pixel)

export const BATON_WIDTH = 1440;
const PAD = 120; // paper around the sheet; the corner marks live in it
const MARK = 40; // side of a corner mark
const MARK_TILE = 68; // light tile under a mark, so it reads on any frame paper
const MARK_INSET = 80; // centre of a mark from the picture's edges (survives a 2% cut)
const BAND_GAP = 24; // between the sheet and the band with the QR code
const QR_BOX = 440; // the QR code with its quiet zone
const QR_QUIET = 2; // modules of light margin around the code inside QR_BOX
const TEXT_GAP = 36; // between the QR box and the how-to text
const QR_ECC = 'M';

/**
 * Where everything sits on a frame's baton picture, in baton pixels:
 * {width, height, k (sheet px -> baton px), sheet: {x, y, w, h}, band: {x, y, w, h}, qrBox, text: {x, y, w, h},
 *  marks: [{x, y, top: boolean}] (centres), mark: side, tile: side}
 */
export function batonGeometry(frameOrLayout) {
  const layoutId = typeof frameOrLayout === 'string' ? frameOrLayout : frameOrLayout.layout;
  const L = computeLayout(layoutId);
  const width = BATON_WIDTH;
  const k = (width - 2 * PAD) / L.width;
  const sheet = { x: PAD, y: PAD, w: width - 2 * PAD, h: L.height * k };
  const bandY = Math.ceil(sheet.y + sheet.h + BAND_GAP);
  const height = bandY + QR_BOX + PAD;
  const band = { x: PAD, y: bandY, w: width - 2 * PAD, h: QR_BOX };
  const qrBox = { x: PAD, y: bandY, w: QR_BOX, h: QR_BOX };
  const text = { x: PAD + QR_BOX + TEXT_GAP, y: bandY, w: width - 2 * PAD - QR_BOX - TEXT_GAP, h: QR_BOX };
  const marks = [
    { x: MARK_INSET, y: MARK_INSET, top: true },
    { x: width - MARK_INSET, y: MARK_INSET, top: true },
    { x: MARK_INSET, y: height - MARK_INSET, top: false },
    { x: width - MARK_INSET, y: height - MARK_INSET, top: false },
  ];
  return { width, height, k, L, sheet, band, qrBox, text, marks, mark: MARK, tile: MARK_TILE };
}

/** Module size and top-left of a QR code of `count` modules inside the QR box (integers, crisp edges). */
function qrPlacement(G, count) {
  const ms = Math.floor(G.qrBox.w / (count + 2 * QR_QUIET));
  const size = ms * count;
  return { ms, x: G.qrBox.x + Math.round((G.qrBox.w - size) / 2), y: G.qrBox.y + Math.round((G.qrBox.h - size) / 2), count };
}

/** Baton-pixel rect of a sheet slot. */
function slotOnBaton(G, slot) {
  return { x: G.sheet.x + slot.x * G.k, y: G.sheet.y + slot.y * G.k, w: slot.w * G.k, h: slot.h * G.k };
}

// ---------------------------------------------------------------------------------------------
// Canvas helpers (HTMLCanvasElement where there is a document: iOS 16.0-16.3 has no OffscreenCanvas 2D)

function makeCanvas(w, h) {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return new OffscreenCanvas(w, h);
}

function toJpeg(canvas, quality) {
  if (typeof canvas.convertToBlob === 'function') return canvas.convertToBlob({ type: 'image/jpeg', quality });
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('could not encode the baton picture'))), 'image/jpeg', quality),
  );
}

function sizeOf(src) {
  if (typeof src.naturalWidth === 'number' && src.naturalWidth > 0) return { w: src.naturalWidth, h: src.naturalHeight };
  if (typeof src.videoWidth === 'number' && src.videoWidth > 0) return { w: src.videoWidth, h: src.videoHeight };
  return { w: src.width || 0, h: src.height || 0 };
}

/** Theme colours of the baton picture (css/theme.css --baton-*), with plain stand-ins when unthemed. */
function batonColours(frame) {
  const p = resolvePalette(frame);
  return {
    paper: resolveToken('var(--baton-paper)') || p.paper,
    ink: resolveToken('var(--baton-ink)') || p.ink,
    muted: resolveToken('var(--baton-muted)') || p.muted,
    codeInk: resolveToken('var(--baton-code-ink)') || 'black',
    codePaper: resolveToken('var(--baton-code-paper)') || 'white',
  };
}

// ---------------------------------------------------------------------------------------------
// Builder

/**
 * Draws the baton picture: the relay sheet with the photos so far, the QR band and the corner marks.
 * @param {{frame: object, cells: Array<CanvasImageSource|null>, meta: object}} o meta.frameId defaults to frame.id
 * @returns {Promise<Blob>} JPEG, quality 0.92
 */
export async function buildBatonImage({ frame, cells = [], meta }) {
  if (!frame || !frame.layout) throw new TypeError('buildBatonImage needs a frame');
  const L = computeLayout(frame.layout);
  const full = {
    v: BATON_VERSION,
    frameId: frame.id,
    people: L.people,
    filled: L.slots.map((_, i) => Boolean(cells[i])),
    labels: [],
    looks: [],
    ...meta,
  };
  const link = batonLink(encodeMeta(full));
  const qr = qrcode(0, QR_ECC);
  qr.addData(link, 'Byte');
  qr.make();

  await ensureSheetAssets(frame);
  const G = batonGeometry(frame);
  const colours = batonColours(frame);
  const canvas = makeCanvas(G.width, G.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = colours.paper;
  ctx.fillRect(0, 0, G.width, G.height);

  // The sheet: photos so far, the invitation in empty slots, the labels typed so far, no caption or date yet.
  ctx.save();
  ctx.translate(G.sheet.x, G.sheet.y);
  ctx.scale(G.k, G.k);
  drawSheet(ctx, frame, L.slots.map((_, i) => cells[i] || null), [], {
    caption: '',
    showDate: false,
    labels: full.labels.map(clampLabel),
    emptyText: copy.slotWaiting,
  });
  ctx.restore();

  // QR code on its own light square.
  const q = qrPlacement(G, qr.getModuleCount());
  ctx.fillStyle = colours.codePaper;
  ctx.fillRect(G.qrBox.x, G.qrBox.y, G.qrBox.w, G.qrBox.h);
  ctx.fillStyle = colours.codeInk;
  for (let r = 0; r < q.count; r++) {
    for (let c = 0; c < q.count; c++) if (qr.isDark(r, c)) ctx.fillRect(q.x + c * q.ms, q.y + r * q.ms, q.ms, q.ms);
  }

  // Corner marks: a dark square on a light tile.
  for (const m of G.marks) {
    ctx.fillStyle = colours.codePaper;
    ctx.fillRect(m.x - G.tile / 2, m.y - G.tile / 2, G.tile, G.tile);
    ctx.fillStyle = colours.codeInk;
    ctx.fillRect(m.x - G.mark / 2, m.y - G.mark / 2, G.mark, G.mark);
  }

  // How-to beside the QR code (sheet-text.js draws every letter).
  const th = sheetTheme(frame);
  const t = G.text;
  const titleBox = { x: t.x, y: t.y + 8, w: t.w, h: 150 };
  drawSheetText(ctx, copy.batonCardTitle, titleBox, {
    font: th.fonts.caption, weight: th.weights.caption, maxPx: 60, minPx: 24, lineHeight: 1.45, maxLines: 2, align: 'left', valign: 'top', color: colours.ink,
  });
  // One step per line, shrunk to fit rather than wrapped, so a button name never breaks in two.
  const steps = [].concat(copy.batonCardSteps);
  const stepH = 64;
  steps.forEach((step, i) => {
    drawSheetText(ctx, step, { x: t.x, y: titleBox.y + titleBox.h + 8 + i * stepH, w: t.w, h: stepH }, {
      font: th.fonts.meta, weight: th.weights.meta, maxPx: 38, minPx: 16, lineHeight: 1.6, maxLines: 1, align: 'left', valign: 'top', color: colours.ink,
    });
  });
  const linkY = titleBox.y + titleBox.h + 8 + steps.length * stepH + 12;
  drawSheetText(ctx, copy.siteLink, { x: t.x, y: linkY, w: t.w, h: Math.max(40, t.y + t.h - linkY) }, {
    font: th.fonts.meta, weight: th.weights.mark, maxPx: 34, minPx: 16, lineHeight: 1.5, maxLines: 1, align: 'left', valign: 'top', color: colours.muted,
  });

  const blob = await toJpeg(canvas, 0.92);
  canvas.width = 0;
  canvas.height = 0;
  return blob;
}

// ---------------------------------------------------------------------------------------------
// Reader

const QR_TRY_LONG_SIDE = 1600; // first QR search on a copy at most this long (fast); a longer picture is then searched at up to QR_RETRY_PIXELS
// A slot narrower than this in the picture is too small to give usable photos. 100 lets every frame
// through when a chat app has shrunk the picture to 800 px on its long side, the booth's acceptance
// size: the narrowest slot, four people with two photos each, is then 107 px wide. It was 110, which
// turned those frames down at 800 (Codex review, 24 Dec 2569; tests/unit/baton-shrink.test.mjs).
export const MIN_CELL_PX = 100;
const MAX_RESIDUAL = 0.45; // of a mark's side: worst allowed misfit of the corner marks
// Second search. Capped by pixels, so a tall scrolling screenshot keeps its width and a huge picture
// cannot freeze the page; the long side is capped too, for strips longer than a canvas can be.
const QR_RETRY_PIXELS = 16e6;
const QR_RETRY_LONG_SIDE = 16000;
// Extra looks, in this order, at enlarged copies of a picture in which no code was found: one that a
// chat app has shrunk, or a phone screenshot of the chat. At some sizes jsQR does not find a code as
// it lies and does find it on a copy at another scale (measured 24 Dec 2569, notes/launch/STATUS.md,
// "The reader's blind spots": a few pictures in every thousand between 750 and 1600 px on the long
// side, with squares of the code from two to six pixels wide). No enlarged copy is larger than
// QR_ENLARGE_PIXELS, so a small picture gets both looks, a phone screenshot one or two, and a
// full-size photo from a recent phone none; no picture then has more pixels searched in all than the
// largest photo already had (a copy 1600 px long and one of 16 million pixels).
const QR_ENLARGE = [1.5, 1.75];
const QR_ENLARGE_PIXELS = 7e6;
let jsQRLoading = null;

function loadJsQR() {
  jsQRLoading ??= import('../vendor/jsQR.js').then((m) => m.default);
  return jsQRLoading;
}

/** Pixels of a region of the source at a given scale: {data, w, h}. */
function pixels(src, sx, sy, sw, sh, scale = 1) {
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));
  const c = makeCanvas(w, h);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = 'high';
  x.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
  const data = x.getImageData(0, 0, w, h).data;
  c.width = 0;
  c.height = 0;
  return { data, w, h };
}

/**
 * The scales at which a picture of W x H is searched for the QR code, in order: a copy at most
 * QR_TRY_LONG_SIDE long; then, for a longer picture, the picture itself or as much of it as
 * QR_RETRY_PIXELS allows; then enlarged copies, as far as QR_ENLARGE_PIXELS allows.
 */
export function qrSearchScales(W, H) {
  const long = Math.max(W, H);
  const fits = (pixels) => Math.min(Math.sqrt(pixels / (W * H)), QR_RETRY_LONG_SIDE / long);
  const first = Math.min(1, QR_TRY_LONG_SIDE / long);
  const tries = [first];
  const second = Math.min(1, fits(QR_RETRY_PIXELS));
  if (second > first) tries.push(second);
  const most = fits(QR_ENLARGE_PIXELS);
  for (const k of QR_ENLARGE) {
    const scale = Math.min(k, most);
    // A copy hardly larger than the last one searched would only repeat it.
    if (scale > tries[tries.length - 1] * 1.1) tries.push(scale);
  }
  return tries;
}

async function findQr(src, W, H) {
  const jsQR = await loadJsQR();
  let looked = false;
  for (const scale of qrSearchScales(W, H)) {
    // Each look holds the page for its whole length: let it draw and take a tap between two looks.
    if (looked) await new Promise((resolve) => setTimeout(resolve, 0));
    looked = true;
    const { data, w, h } = pixels(src, 0, 0, W, H, scale);
    const found = jsQR(data, w, h, { inversionAttempts: 'dontInvert' });
    if (found && found.data) {
      const sx = W / w;
      const sy = H / h;
      const pt = (p) => ({ x: p.x * sx, y: p.y * sy });
      const loc = found.location;
      return {
        data: found.data,
        version: found.version,
        points: {
          topLeft: pt(loc.topLeftFinderPattern),
          topRight: pt(loc.topRightFinderPattern),
          bottomLeft: pt(loc.bottomLeftFinderPattern),
        },
      };
    }
  }
  return null;
}

/** Weighted least squares for one uniform scale a and offset (bx, by): image = a * baton + b. */
function fitUniform(pairs) {
  let sw = 0;
  let mx = 0;
  let my = 0;
  let mX = 0;
  let mY = 0;
  for (const p of pairs) {
    sw += p.w;
    mx += p.w * p.x;
    my += p.w * p.y;
    mX += p.w * p.X;
    mY += p.w * p.Y;
  }
  mx /= sw;
  my /= sw;
  mX /= sw;
  mY /= sw;
  let num = 0;
  let den = 0;
  for (const p of pairs) {
    num += p.w * ((p.x - mx) * (p.X - mX) + (p.y - my) * (p.Y - mY));
    den += p.w * ((p.x - mx) ** 2 + (p.y - my) ** 2);
  }
  const a = num / den;
  return { a, bx: mX - a * mx, by: mY - a * my };
}

const apply = (T, x, y) => ({ x: T.a * x + T.bx, y: T.a * y + T.by });

/**
 * Looks for a corner mark (a dark square of side ~e on a light tile) near (cx, cy) in the picture.
 * Returns its centre (sub-pixel) or null.
 */
function findMark(src, W, H, cx, cy, e) {
  const half = Math.max(3 * e, 0.03 * Math.max(W, H));
  const x0 = Math.max(0, Math.floor(cx - half));
  const y0 = Math.max(0, Math.floor(cy - half));
  const x1 = Math.min(W, Math.ceil(cx + half));
  const y1 = Math.min(H, Math.ceil(cy + half));
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < e || h < e) return null;
  const { data } = pixels(src, x0, y0, w, h);
  const lum = new Float32Array(w * h);
  const hist = new Uint32Array(256);
  for (let i = 0, j = 0; i < lum.length; i++, j += 4) {
    const v = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
    lum[i] = v;
    hist[Math.min(255, Math.round(v))]++;
  }
  const pct = (q) => {
    let acc = 0;
    const target = q * lum.length;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= target) return v;
    }
    return 255;
  };
  const dark = pct(0.03);
  const light = pct(0.95);
  if (light - dark < 60) return null;
  const t = (dark + light) / 2;

  // Dark connected parts (4-neighbour flood fill), each described by its box and pixel count.
  const seen = new Uint8Array(w * h);
  const stack = [];
  let best = null;
  for (let start = 0; start < lum.length; start++) {
    if (seen[start] || lum[start] >= t) continue;
    let area = 0;
    let bx0 = w;
    let by0 = h;
    let bx1 = -1;
    let by1 = -1;
    let edge = false;
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop();
      const x = i % w;
      const y = (i - x) / w;
      area++;
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
      if (y < by0) by0 = y;
      if (y > by1) by1 = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
      if (x > 0 && !seen[i - 1] && lum[i - 1] < t) (seen[i - 1] = 1), stack.push(i - 1);
      if (x < w - 1 && !seen[i + 1] && lum[i + 1] < t) (seen[i + 1] = 1), stack.push(i + 1);
      if (y > 0 && !seen[i - w] && lum[i - w] < t) (seen[i - w] = 1), stack.push(i - w);
      if (y < h - 1 && !seen[i + w] && lum[i + w] < t) (seen[i + w] = 1), stack.push(i + w);
    }
    if (edge) continue;
    const bw = bx1 - bx0 + 1;
    const bh = by1 - by0 + 1;
    if (bw < 0.6 * e - 1 || bw > 1.5 * e + 2 || bh < 0.6 * e - 1 || bh > 1.5 * e + 2) continue;
    if (Math.abs(bw - bh) > 0.3 * e + 2) continue;
    if (area < 0.7 * bw * bh) continue;
    // A light ring around it (the tile), unlike dark bits of a photo.
    const ring = Math.max(2, Math.round(0.25 * e));
    let ringN = 0;
    let ringLight = 0;
    for (let y = by0 - ring; y <= by1 + ring; y++) {
      for (let x = bx0 - ring; x <= bx1 + ring; x++) {
        if (x >= bx0 - 1 && x <= bx1 + 1 && y >= by0 - 1 && y <= by1 + 1) continue;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        ringN++;
        if (lum[y * w + x] >= t) ringLight++;
      }
    }
    if (ringN === 0 || ringLight / ringN < 0.9) continue;
    // Sub-pixel centre: darkness-weighted over the box grown by 2 px (anti-aliased edges count partly).
    let sw = 0;
    let sx = 0;
    let sy = 0;
    for (let y = Math.max(0, by0 - 2); y <= Math.min(h - 1, by1 + 2); y++) {
      for (let x = Math.max(0, bx0 - 2); x <= Math.min(w - 1, bx1 + 2); x++) {
        const wgt = Math.min(1, Math.max(0, (light - lum[y * w + x]) / (light - dark)));
        sw += wgt;
        sx += wgt * (x + 0.5);
        sy += wgt * (y + 0.5);
      }
    }
    const centre = { x: x0 + sx / sw, y: y0 + sy / sw };
    const d = Math.hypot(centre.x - cx, centre.y - cy);
    if (!best || d < best.d) best = { ...centre, d };
  }
  return best ? { x: best.x, y: best.y } : null;
}

async function toSource(image) {
  if (typeof Blob !== 'undefined' && image instanceof Blob) return { src: await createImageBitmap(image), own: true };
  return { src: image, own: false };
}

/**
 * Reads a baton picture back. See the header for the result and the BatonError codes.
 * @param {ImageBitmap|HTMLImageElement|HTMLCanvasElement|Blob} image
 */
export async function readBaton(image) {
  const { src, own } = await toSource(image);
  try {
    const { w: W, h: H } = sizeOf(src);
    if (!W || !H) throw new BatonError('noqr', 'empty picture');

    const qr = await findQr(src, W, H);
    if (!qr) throw new BatonError('noqr', 'no QR code found');
    const metaStr = metaFromLink(qr.data);
    if (!metaStr) throw new BatonError('noqr', 'the QR code is not a booth baton');
    let meta;
    try {
      meta = decodeMeta(metaStr);
    } catch (err) {
      if (err instanceof BatonError && err.code === 'format') throw new BatonError('noqr', `damaged baton data (${err.message})`);
      throw err;
    }
    const frame = getFrame(meta.frameId);
    if (!frame) throw new BatonError('unknownFrame', meta.frameId);
    const G = batonGeometry(frame);
    const { L } = G;
    if (L.kind !== 'relay' || L.people !== meta.people || L.slots.length !== meta.filled.length) {
      throw new BatonError('unknownFrame', `${meta.frameId} does not match this booth's layout ${L.id}`);
    }
    meta.labels = labelsWithPhotos(L, meta);

    // First estimate from the QR finder patterns (centres 3.5 modules in from the code's corners).
    const count = Number.isInteger(qr.version) && qr.version > 0 ? 17 + 4 * qr.version : null;
    if (!count) throw new BatonError('noqr', 'unknown QR size');
    const q = qrPlacement(G, count);
    const at = (mx, my) => ({ x: q.x + mx * q.ms, y: q.y + my * q.ms });
    const qrPairs = [
      [at(3.5, 3.5), qr.points.topLeft],
      [at(count - 3.5, 3.5), qr.points.topRight],
      [at(3.5, count - 3.5), qr.points.bottomLeft],
    ].map(([b, img]) => ({ x: b.x, y: b.y, X: img.x, Y: img.y, w: 1 }));
    let T = fitUniform(qrPairs);
    if (!(T.a > 0)) throw new BatonError('geometry', 'QR code upside down or mirrored');

    // Then the corner marks fix scale and offset precisely.
    const e = G.mark * T.a;
    let found = [];
    for (const m of G.marks) {
      const p = apply(T, m.x, m.y);
      const hit = findMark(src, W, H, p.x, p.y, e);
      if (hit) found.push({ x: m.x, y: m.y, X: hit.x, Y: hit.y, w: 1, top: m.top });
    }
    const qrLight = qrPairs.map((p) => ({ ...p, w: 0.25 }));
    for (;;) {
      if (!found.some((f) => f.top)) throw new BatonError('geometry', `corner marks not found (${found.length} of 4)`);
      T = fitUniform([...found, ...qrLight]);
      const res = found.map((f) => Math.hypot(T.a * f.x + T.bx - f.X, T.a * f.y + T.by - f.Y));
      const worst = Math.max(...res);
      if (worst <= MAX_RESIDUAL * G.mark * T.a) break;
      found = found.filter((_, i) => res[i] !== worst);
    }

    // Every filled slot must be inside the picture and big enough to give a usable photo.
    const scale = T.a * G.k;
    const cellRects = L.slots.map((slot) => {
      const b = slotOnBaton(G, slot);
      return { x: T.a * b.x + T.bx, y: T.a * b.y + T.by, w: T.a * b.w, h: T.a * b.h };
    });
    const slop = 1.5;
    L.slots.forEach((slot, i) => {
      if (!meta.filled[i]) return;
      const r = cellRects[i];
      if (r.x < -slop || r.y < -slop || r.x + r.w > W + slop || r.y + r.h > H + slop) {
        throw new BatonError('geometry', `slot ${i} is outside the picture`);
      }
    });
    if (Math.min(...L.slots.map((s) => s.w)) * scale < MIN_CELL_PX) {
      throw new BatonError('geometry', `picture too small (${scale.toFixed(3)} picture px per sheet px)`);
    }

    // Crop the filled slots back out at full slot size.
    const cells = [];
    for (let i = 0; i < L.slots.length; i++) {
      if (!meta.filled[i]) {
        cells.push(null);
        continue;
      }
      const slot = L.slots[i];
      const r = cellRects[i];
      const sx = Math.max(0, r.x);
      const sy = Math.max(0, r.y);
      const sw = Math.min(W, r.x + r.w) - sx;
      const sh = Math.min(H, r.y + r.h) - sy;
      const c = makeCanvas(slot.w, slot.h);
      const x = c.getContext('2d');
      x.imageSmoothingEnabled = true;
      x.imageSmoothingQuality = 'high';
      x.drawImage(src, sx, sy, sw, sh, ((sx - r.x) / r.w) * slot.w, ((sy - r.y) / r.h) * slot.h, (sw / r.w) * slot.w, (sh / r.h) * slot.h);
      cells.push(await createImageBitmap(c));
      c.width = 0;
      c.height = 0;
    }
    return { meta, frame, cells, complete: meta.filled.every(Boolean), scale };
  } finally {
    if (own && typeof src.close === 'function') src.close();
  }
}
