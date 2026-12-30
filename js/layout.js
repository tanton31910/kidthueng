// Sheet geometry for every layout of ตู้คิดถึง. Pure and DOM-free (unit-tested in Node).
//
// computeLayout(id) returns, in sheet pixels (long side 1800 to 2400):
//   { id, kind: 'together'|'relay', people, perPerson, width, height,
//     slots:  [{x, y, w, h, person}],  // photo cells, listed person by person, top to bottom, left to right
//     footer: {x, y, w, h},            // date + caption + booth mark, always below every photo
//     labels: [{x, y, w, h, person}] } // relay only: one name/place label under each person's photos
// `person` is 0-based. Together layouts put person 0 in every slot and have no labels.
// A slot index is the global index into `slots`; person p shoots slots.filter(s => s.person === p) in order.
//
// Relay layouts give each person their own column (a strip of their shots with their label under it),
// except relay4x1, which is a 2x2 grid with one photo and one label per person.
// Margins on relay sheets are 56 px so the baton image (Task 7) has room for corner marks.

export const TOGETHER_LAYOUTS = Object.freeze(['strip4', 'grid2x2', 'strip3', 'grid2x3', 'polaroid']);
export const RELAY_LAYOUTS = Object.freeze([
  'relay2x4', 'relay2x2', 'relay3x2', 'relay4x2', 'relay4x1',
  'relay2x1', 'relay2x3', 'relay3x1', 'relay3x3',
]);
export const LAYOUT_IDS = Object.freeze([...TOGETHER_LAYOUTS, ...RELAY_LAYOUTS]);

const LABEL_GAP = 12; // between a person's last photo and their label
const LABEL_H = 88;

const rect = (x, y, w, h) => ({ x, y, w, h });

/** n cells stacked top to bottom. */
function stack(x, y, w, h, n, gap, person) {
  return Array.from({ length: n }, (_, i) => ({ ...rect(x, y + i * (h + gap), w, h), person }));
}

/** Footer from `top` to `height - bottom`, spanning the inner width. */
function footerBand(width, height, side, top, bottom) {
  return rect(side, top, width - 2 * side, height - bottom - top);
}

/** Together strip: one column of n cells. */
function strip(n, cellH) {
  const width = 800;
  const height = 2400;
  const side = 44;
  const gap = 28;
  const slots = stack(side, 44, width - 2 * side, cellH, n, gap, 0);
  const bottom = slots[n - 1].y + cellH;
  return { width, height, slots, footer: footerBand(width, height, side, bottom + 24, 36), labels: [] };
}

/** Together grid: `cols` x `rows` cells, filled row by row. */
function grid(cols, rows, cellH) {
  const width = 1600;
  const height = 2400;
  const side = 64;
  const gap = 32;
  const cellW = (width - 2 * side - (cols - 1) * gap) / cols;
  const slots = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      slots.push({ ...rect(side + c * (cellW + gap), side + r * (cellH + gap), cellW, cellH), person: 0 });
    }
  }
  const bottom = side + rows * cellH + (rows - 1) * gap;
  return { width, height, slots, footer: footerBand(width, height, side, bottom + 28, 48), labels: [] };
}

function polaroid() {
  const width = 1800;
  const height = 2200;
  const side = 92;
  const photo = 1616;
  const slots = [{ ...rect(side, 132, photo, photo), person: 0 }];
  return { width, height, slots, footer: footerBand(width, height, side, 132 + photo + 28, 64), labels: [] };
}

/** Relay: one column per person, `per` cells each, label under each column. */
function relayColumns(people, per, { width, height, colGap, cellH, rowGap }) {
  const side = 56;
  const colW = (width - 2 * side - (people - 1) * colGap) / people;
  const slots = [];
  const labels = [];
  for (let p = 0; p < people; p++) {
    const x = side + p * (colW + colGap);
    slots.push(...stack(x, side, colW, cellH, per, rowGap, p));
    const bottom = side + per * cellH + (per - 1) * rowGap;
    labels.push({ ...rect(x, bottom + LABEL_GAP, colW, LABEL_H), person: p });
  }
  const labelBottom = labels[0].y + LABEL_H;
  return { width, height, slots, footer: footerBand(width, height, side, labelBottom + 20, side), labels };
}

/** relay4x1: 2x2 grid, one photo per person, label under each photo. */
function relayGrid4() {
  const width = 1600;
  const height = 2400;
  const side = 56;
  const colGap = 40;
  const rowGap = 32;
  const cellW = (width - 2 * side - colGap) / 2;
  const cellH = 884;
  const slots = [];
  const labels = [];
  for (let p = 0; p < 4; p++) {
    const col = p % 2;
    const row = Math.floor(p / 2);
    const x = side + col * (cellW + colGap);
    const y = side + row * (cellH + LABEL_GAP + LABEL_H + rowGap);
    slots.push({ ...rect(x, y, cellW, cellH), person: p });
    labels.push({ ...rect(x, y + cellH + LABEL_GAP, cellW, LABEL_H), person: p });
  }
  const labelBottom = labels[3].y + LABEL_H;
  return { width, height, slots, footer: footerBand(width, height, side, labelBottom + 20, side), labels };
}

const BUILDERS = {
  // Cells about 1.44:1 like a booth strip; 4 portrait cells would not fit a 2400 px strip.
  strip4: () => strip(4, 493),
  grid2x2: () => grid(2, 2, 960), // 720x960 portrait (3:4)
  strip3: () => strip(3, 666), // about square
  grid2x3: () => grid(2, 3, 640), // 2 columns x 3 rows
  polaroid,
  relay2x4: () => relayColumns(2, 4, { width: 1400, height: 2400, colGap: 40, cellH: 468, rowGap: 24 }), // 624x468 (4:3)
  relay2x2: () => relayColumns(2, 2, { width: 1600, height: 2400, colGap: 40, cellH: 940, rowGap: 24 }), // 724x940
  relay3x2: () => relayColumns(3, 2, { width: 1800, height: 2400, colGap: 34, cellH: 940, rowGap: 24 }), // 540x940 (about 9:16)
  relay4x2: () => relayColumns(4, 2, { width: 1800, height: 1960, colGap: 24, cellH: 716, rowGap: 20 }), // 404x716 (about 9:16)
  relay4x1: relayGrid4, // 724x884
  // Added 23 Dec 2569 for more choice per head count. Each was read back from a shrunken baton picture
  // (long side 800) before it shipped; sheets are never wider than tall, or the picker card squashes them.
  relay2x1: () => relayColumns(2, 1, { width: 1600, height: 1840, colGap: 40, cellH: 1290, rowGap: 24 }), // 724x1290 (about 9:16)
  relay2x3: () => relayColumns(2, 3, { width: 1400, height: 2400, colGap: 40, cellH: 624, rowGap: 24 }), // 624x624 (square)
  relay3x1: () => relayColumns(3, 1, { width: 1800, height: 1800, colGap: 34, cellH: 1200, rowGap: 24 }), // 540x1200
  relay3x3: () => relayColumns(3, 3, { width: 1800, height: 2400, colGap: 34, cellH: 620, rowGap: 24 }), // 540x620
};

const INFO = {
  strip4: { kind: 'together', people: 1, perPerson: 4 },
  grid2x2: { kind: 'together', people: 1, perPerson: 4 },
  strip3: { kind: 'together', people: 1, perPerson: 3 },
  grid2x3: { kind: 'together', people: 1, perPerson: 6 },
  polaroid: { kind: 'together', people: 1, perPerson: 1 },
  relay2x4: { kind: 'relay', people: 2, perPerson: 4 },
  relay2x2: { kind: 'relay', people: 2, perPerson: 2 },
  relay3x2: { kind: 'relay', people: 3, perPerson: 2 },
  relay4x2: { kind: 'relay', people: 4, perPerson: 2 },
  relay4x1: { kind: 'relay', people: 4, perPerson: 1 },
  relay2x1: { kind: 'relay', people: 2, perPerson: 1 },
  relay2x3: { kind: 'relay', people: 2, perPerson: 3 },
  relay3x1: { kind: 'relay', people: 3, perPerson: 1 },
  relay3x3: { kind: 'relay', people: 3, perPerson: 3 },
};

/** Basic facts about a layout without computing rects: {id, kind, people, perPerson, slots}. */
export function layoutInfo(layoutId) {
  const info = INFO[layoutId];
  if (!info) throw new Error(`unknown layout "${layoutId}" (expected one of ${LAYOUT_IDS.join(', ')})`);
  return { id: layoutId, ...info, slots: info.people * info.perPerson };
}

export function isRelayLayout(layoutId) {
  return layoutInfo(layoutId).kind === 'relay';
}

/** Full geometry of a layout in sheet pixels. Returns a new object on every call. */
export function computeLayout(layoutId) {
  const info = layoutInfo(layoutId);
  const g = BUILDERS[layoutId]();
  const round = (r) => {
    const out = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) };
    if (r.person !== undefined) out.person = r.person;
    return out;
  };
  return {
    id: layoutId,
    kind: info.kind,
    people: info.people,
    perPerson: info.perPerson,
    width: g.width,
    height: g.height,
    slots: g.slots.map(round),
    footer: round(g.footer),
    labels: g.labels.map(round),
  };
}

/**
 * Center crop that fills a dstW x dstH box without stretching: the largest source rectangle with the
 * destination's aspect ratio, centred. Use with drawImage(src, sx, sy, sw, sh, dx, dy, dstW, dstH).
 * A landscape camera in a portrait slot keeps the middle; a portrait camera in a landscape slot too.
 */
export function coverCrop(srcW, srcH, dstW, dstH) {
  for (const v of [srcW, srcH, dstW, dstH]) {
    if (!(Number.isFinite(v) && v > 0)) {
      throw new RangeError(`coverCrop needs positive sizes, got ${srcW}x${srcH} into ${dstW}x${dstH}`);
    }
  }
  const srcAspect = srcW / srcH;
  const dstAspect = dstW / dstH;
  if (srcAspect === dstAspect) return { sx: 0, sy: 0, sw: srcW, sh: srcH };
  if (srcAspect > dstAspect) {
    const sw = srcH * dstAspect;
    return { sx: (srcW - sw) / 2, sy: 0, sw, sh: srcH };
  }
  const sh = srcW / dstAspect;
  return { sx: 0, sy: (srcH - sh) / 2, sw: srcW, sh };
}

/** The full phone screen TikTok, Reels and Shorts show (9:16). */
export const PAGE = Object.freeze({ width: 1080, height: 1920 });
/** The same page for a phone whose video encoder does not take the full size: 720p, sides in whole blocks of 16. */
export const SMALL_PAGE = Object.freeze({ width: 720, height: 1280 });

/**
 * Where a whole sheet goes on the 9:16 page: as large as it can be without being cut or stretched, in the
 * middle. A strip (800x2400) fills the height; every other layout fills the width.
 * @returns {{x: number, y: number, w: number, h: number, scale: number}} page pixels, not rounded
 */
export function pageRect(layoutId, page = PAGE) {
  const L = computeLayout(layoutId);
  const scale = Math.min(page.width / L.width, page.height / L.height);
  const w = L.width * scale;
  const h = L.height * scale;
  return { x: (page.width - w) / 2, y: (page.height - h) / 2, w, h, scale };
}
