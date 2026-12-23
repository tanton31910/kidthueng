// Frame art of ตู้คิดถึง in look 5, ตู้เกาหลีวาดเล่น (President's pick, card kidlook, 13 Dec 2569):
// a booth print in one plain colour with white gel-pen doodles drawn over it by hand, the way people
// scribble on the screen of a Korean four-cut booth. Style source: design-refs/kbooth (board, art, src)
// and design-refs/lookbook. Every frame is drawn in code with the same pen (draw.js, pen.js) from the
// doodles in doodles.js; nothing is an image file and nothing comes from another host.
//
// frameArt(id) -> {drawBackground(ctx, L, o), drawOverlay(ctx, L, o), slotRadius?} for the frame packs
// (js/packs/*.js). Rules every frame keeps (tests/e2e/gallery.spec.mjs checks them):
//   - over the photos, art stays at the edges and corners: never in the middle half of a photo, where
//     faces are, and never on the footer, where the caption goes;
//   - words on the sheet (ส.ค.ส., the year, countdown numbers, film edge numbers, the date stamp) go
//     through sheet-text.js drawSheetText (draw.js `words`), so the lettering pass swaps them all;
//   - colours are palette roles (draw.js), never colour values: the palettes live in css/theme.css.
//
// The words themselves are in js/copy.js (frameWords). DOM-free at import.

import copy from '../../js/copy.js';
import { frameDrawing, curve } from './draw.js';
import { sparkPts, hash } from './pen.js';

import { at, year, dateStamp, spark, confetti } from './kit.js';
// More relay frames (23 Dec 2569), one file per pack so each can grow on its own.
import relayChristmas, { withWhole } from './relay-christmas.js';
import relayNewyear from './relay-newyear.js';
import relayEveryday from './relay-everyday.js';

const ART = {};

// ------------------------------------------------------------------ Christmas

// Four friends doodled differently: antlers, a halo, a Santa hat, hearts.
ART['xmas-antlers'] = frameDrawing((a, L) => {
  const [s0, s1, s2, s3] = L.slots;
  // The antlers start inside the photo and stop short of the sheet's top edge (strip4 has a thin top margin).
  const ah = s0.h * 0.25;
  a.doodle('antler', { x: s0.x + s0.w * 0.33, y: s0.y + s0.h * 0.22, h: ah, anchor: 'bottom', rot: -14 });
  a.doodle('antler', { x: s0.x + s0.w * 0.67, y: s0.y + s0.h * 0.22, h: ah * 1.03, anchor: 'bottom', rot: 12, flip: true });
  spark(a, ...at(s0, 0.86, 0.16), 34, 8, 9);
  spark(a, ...at(s0, 0.93, 0.32), 14, -4, 6);
  a.doodle('halo', { x: s1.x + s1.w * 0.5, y: s1.y + s1.h * 0.09, w: s1.w * 0.36, rot: -5 });
  a.doodle('heart', { x: s1.x + s1.w * 0.77, y: s1.y + s1.h * 0.13, w: 50, rot: 14 });
  a.doodle('heart', { x: s1.x + s1.w * 0.85, y: s1.y + s1.h * 0.03, w: 30, rot: -12 });
  a.doodle('hat', { x: s2.x + s2.w * 0.52, y: s2.y + s2.h * 0.19, w: s2.w * 0.34, rot: -9, anchor: 'bottom' });
  a.doodle('heartFill', { x: s3.x + s3.w * 0.87, y: s3.y + s3.h * 0.85, w: 96, rot: 12 });
  a.doodle('heart', { x: s3.x + s3.w * 0.95, y: s3.y + s3.h * 0.64, w: 40, rot: -8 });
  spark(a, ...at(s3, 0.09, 0.86), 34, -6, 9);
  spark(a, ...at(s3, 0.18, 0.95), 15, 10, 6);
  // Little marks in the gaps, bunched where the doodles are.
  spark(a, s0.x - 4, s0.y + s0.h + 14, 20, 12, 7);
  spark(a, s1.x + s1.w + 6, s1.y + s1.h + 12, 22, -10, 7);
  a.doodle('flake', { x: s2.x + 10, y: s2.y + s2.h * 0.74, w: 70, rot: 18 });
});

// The whole gang in Santa hats, a big snowflake where the four photos meet.
ART['xmas-hats'] = frameDrawing((a, L) => {
  const [s0, s1, s2, s3] = L.slots;
  // Not four copies: different sizes, tilts and sides, one pushed back like it is slipping off.
  a.doodle('hat', { x: s0.x + s0.w * 0.44, y: s0.y + s0.h * 0.2, w: s0.w * 0.38, rot: -14, anchor: 'bottom' });
  a.doodle('hat', { x: s1.x + s1.w * 0.58, y: s1.y + s1.h * 0.19, w: s1.w * 0.32, rot: 18, flip: true, anchor: 'bottom' });
  a.doodle('hat', { x: s2.x + s2.w * 0.5, y: s2.y + s2.h * 0.2, w: s2.w * 0.35, rot: 3, anchor: 'bottom' });
  a.doodle('hat', { x: s3.x + s3.w * 0.38, y: s3.y + s3.h * 0.18, w: s3.w * 0.3, rot: -32, flip: true, anchor: 'bottom' });
  // Nothing where the four photos meet (day-pastel has its heart there): snow comes down the right edge, in
  // uneven sizes, bunched at the top, and one star by the lowest hat.
  const R = s1.x + s1.w;
  a.doodle('flake', { x: R - 6, y: s1.y + s1.h * 0.52, w: 120, rot: 9 });
  a.doodle('flake', { x: R + 8, y: s1.y + s1.h * 0.8, w: 58, rot: -24 });
  a.doodle('flake', { x: R - 22, y: s3.y + s3.h * 0.3, w: 86, rot: 31 });
  a.doodle('flake', { x: R + 4, y: s3.y + s3.h * 0.62, w: 44, rot: 4 });
  a.dot(R - 40, s1.y + s1.h * 0.66, 6);
  a.dot(R + 12, s3.y + s3.h * 0.12, 4.5);
  a.dot(R - 8, s3.y + s3.h * 0.82, 5);
  a.doodle('flake', { x: s0.x + 8, y: s0.y + s0.h * 0.78, w: 90, rot: -20 });
  spark(a, s3.x + s3.w * 0.1, s3.y + s3.h * 0.12, 24, -8, 8);
});

// Fairy lights strung down both sides and across the top of a dark print.
ART['xmas-lights'] = frameDrawing((a, L) => {
  const W = L.width;
  const bottom = L.slots[L.slots.length - 1];
  const end = bottom.y + bottom.h + 4;
  const left = curve([[30, 24], [70, 200], [20, 400], [64, 610], [24, 820], [68, 1010], [22, 1240], [62, 1430], [26, 1650], [66, 1860], [30, end]]);
  const right = curve([[W - 26, 30], [W - 64, 250], [W - 22, 470], [W - 66, 660], [W - 24, 890], [W - 60, 1100], [W - 20, 1300], [W - 66, 1540], [W - 26, 1760], [W - 62, 1950], [W - 32, end]]);
  const top = curve([[30, 24], [210, 70], [400, 84], [590, 70], [W - 40, 34], [W - 26, 30]]);
  for (const wire of [left, right, top]) a.line(wire, { w: 6 });
  const colours = ['m', 's', 'w', 'm', 's', 'm', 'w', 's'];
  const hang = (wire, fractions, side) => {
    a.along(wire, fractions).forEach((p, i) => {
      a.doodle('bulb', { x: p.x, y: p.y, h: 74, rot: p.angle - 90 + side * (8 + (i % 3) * 6), anchor: 'bottom', roles: { m: colours[(i + side + 3) % colours.length] } });
    });
  };
  hang(left, [0.05, 0.12, 0.2, 0.31, 0.38, 0.5, 0.59, 0.65, 0.77, 0.86, 0.95], 1);
  hang(right, [0.07, 0.17, 0.27, 0.35, 0.46, 0.53, 0.66, 0.75, 0.83, 0.93], -1);
  hang(top, [0.16, 0.32, 0.47, 0.63, 0.8], 0);
});

// A white polaroid, drawn on with a pen: a snowman and a little tree sitting on the photo's edge.
ART['xmas-snowpolaroid'] = frameDrawing((a, L) => {
  const s = L.slots[0];
  a.doodle('snowman', { x: s.x + s.w * 0.11, y: s.y + s.h * 1.02, h: s.h * 0.24, anchor: 'bottom', rot: -4 });
  a.doodle('tree', { x: s.x + s.w * 0.89, y: s.y + s.h * 1.01, h: s.h * 0.23, anchor: 'bottom', rot: 3 });
  a.doodle('flake', { x: s.x + 30, y: s.y - 6, w: 150, rot: 12 });
  a.doodle('flake', { x: s.x + s.w - 50, y: s.y + 46, w: 100, rot: -16 });
  a.doodle('flake', { x: s.x + s.w * 0.8, y: s.y - 62, w: 56, rot: 30 });
  spark(a, s.x + 200, s.y - 66, 32, 6, 9);
  spark(a, s.x + s.w * 0.22, s.y + s.h * 0.86, 22, -8, 8);
  a.dot(s.x + s.w * 0.68, s.y - 48, 7, 'm');
  a.dot(s.x + s.w * 0.3, s.y - 36, 6, 'm');
});

// Six photos wrapped like a present: ribbon down every gap, a bow on top.
ART['xmas-gifts'] = frameDrawing((a, L) => {
  const [s0, s1, s2, , s4] = L.slots;
  const midX = (s0.x + s0.w + s1.x) / 2;
  const gap1 = (s0.y + s0.h + s2.y) / 2;
  const gap2 = (s2.y + s2.h + s4.y) / 2;
  const top = s0.y - 30;
  const bottom = L.slots[5].y + L.slots[5].h + 12;
  const wob = (pts, dx = 0, dy = 0) => curve(pts.map(([x, y]) => [x + dx, y + dy]), 10);
  // A wide marker band (the ribbon) with two gel edges drawn by hand: each edge is its own stroke with its own
  // bends, pressing harder in places and lifting near the ends, and stops and restarts once where the pen ran out
  // of room (Gemini 16 Dec 2569: the first ribbon was straight, evenly parallel lines with no pen pressure).
  const vertical = [[midX, top], [midX + 6, 620], [midX - 5, 1220], [midX + 4, 1800], [midX, bottom]];
  const across = (y) => [[14, y], [520, y + 6], [1080, y - 5], [L.width - 14, y + 2]];
  // Pressure that swells and eases along the stroke (slow waves, lighter at both ends), never per-point noise.
  const press = (pts, k, lo = 0.7, hi = 1.3) => pts.map((p, i) => {
    const t = i / Math.max(1, pts.length - 1);
    const wave = 0.5 + 0.5 * Math.sin(i * (0.07 + 0.04 * hash(k * 2.7)) + k * 1.9) * Math.cos(i * 0.023 + k);
    const ends = Math.min(1, t * 6, (1 - t) * 6);
    return [p[0], p[1], (lo + (hi - lo) * wave) * (0.55 + 0.45 * ends)];
  });
  [vertical, across(gap1), across(gap2)].forEach((path, n) => {
    const horizontal = Math.abs(path[0][1] - path[path.length - 1][1]) < 20;
    const side = (sgn, k) => path.map(([x, y], i) => {
      const j = (hash(k * 5.3 + i * 1.9) - 0.5) * 10;
      return horizontal ? [x, y + sgn * (13 + j)] : [x + sgn * (13 + j), y];
    });
    a.line(press(wob(path), n + 11, 0.8, 1.15), { w: 27, c: 'm', shadow: false });
    for (const [sgn, k] of [[-1, n * 2 + 1], [1, n * 2 + 2]]) {
      const P2 = press(wob(side(sgn, k)), k);
      const cut = Math.floor(P2.length * (0.35 + 0.3 * hash(k * 3.3)));
      a.line(P2.slice(0, cut), { w: 7 });
      a.line(P2.slice(cut + 3), { w: 6 });
    }
  });
  a.doodle('bow', { x: midX, y: s0.y + 56, w: 300, rot: -3 });
  spark(a, midX + 200, s0.y + 40, 22, 10);
  spark(a, midX - 186, s0.y + 120, 14, -8, 6);
  spark(a, midX + 40, gap2 + 4, 13, 0, 6);
});

// Two homes, one string between them: antlers on one side, a Santa hat on the other.
const firstsOfTwo = (L) => {
  const first0 = L.slots.find((s) => s.person === 0);
  const first1 = L.slots.find((s) => s.person === 1);
  const lastRow = L.slots.filter((s) => s.person === 0).pop();
  return { first0, first1, mid: (first0.x + first0.w + first1.x) / 2, yEnd: lastRow.y + lastRow.h };
};
// The doodles stand at the same spot on the waiting sheet and on the finished one: whatever is drawn over a
// photo travels inside the baton picture's crop, so a doodle that moved between the two would show twice.
ART['xmas-relay-2x4'] = withWhole(
  (a, L) => {
    const { first0, first1, mid, yEnd } = firstsOfTwo(L);
    a.doodle('antlers', { x: first0.x + first0.w * 0.5, y: first0.y + first0.h * 0.24, h: first0.h * 0.32, anchor: 'bottom', rot: -4 });
    spark(a, first0.x + first0.w * 0.86, first0.y + first0.h * 0.14, 26, 10, 8);
    a.doodle('hat', { x: first1.x + first1.w * 0.52, y: first1.y + first1.h * 0.22, w: first1.w * 0.3, rot: 9, anchor: 'bottom' });
    const string = curve([[mid, first0.y - 20], [mid - 8, 300], [mid + 9, 620], [mid - 7, 860], [mid, 1000], [mid + 8, 1300], [mid - 9, 1600], [mid + 4, 1850], [mid, yEnd]], 10);
    a.line(string, { w: 6 });
    spark(a, first0.x - 4, first0.y + first0.h * 1.5, 18, 10, 6);
    spark(a, first1.x + first1.w + 4, yEnd - 180, 22, -6);
    a.doodle('flake', { x: first1.x + first1.w - 36, y: first1.y + first1.h * 2.35, w: 50, rot: 14 });
  },
  // The heart hangs across the four middle photos, so it shows once all four are in.
  [(a, L) => {
    const { first0, mid, yEnd } = firstsOfTwo(L);
    a.doodle('heartFill', { x: mid, y: (first0.y + yEnd) / 2 + 20, w: 104, rot: -8 });
  }, [1, 2, 5, 6]],
);

// Naughty or nice: a halo, devil horns, antlers and a Santa hat, one each.
// Everyone wears theirs in the middle. (The turn tag is drawn only on a photo slot that is still empty, and
// art over an empty slot is hidden, so the two never meet.)
ART['xmas-relay-4x1'] = frameDrawing((a, L) => {
  const at4 = { halo: 0.5, spark: [0.82, 0.05], horns: 0.5, hornsW: 0.5, antlers: 0.5 };
  const [p0, p1, p2, p3] = L.slots;
  a.doodle('halo', { x: p0.x + p0.w * at4.halo, y: p0.y + p0.h * 0.072, w: p0.w * 0.38, rot: -4 });
  spark(a, ...at(p0, ...at4.spark), 20, 10, 7);
  a.doodle('horns', { x: p1.x + p1.w * at4.horns, y: p1.y + p1.h * 0.11, w: p1.w * at4.hornsW, rot: 5 });
  // Persons 3 and 4 sit right under the name labels of 1 and 2, so their doodles start inside the photo.
  a.doodle('antlers', { x: p2.x + p2.w * at4.antlers, y: p2.y + p2.h * 0.245, h: p2.h * 0.22, anchor: 'bottom', rot: 3 });
  a.doodle('hat', { x: p3.x + p3.w * 0.52, y: p3.y + p3.h * 0.09, w: p3.w * 0.4, rot: 11 });
  // The sparks sit in the gap between the two top photos: the gap between the rows is the label band.
  const cx = (p0.x + p0.w + p1.x) / 2;
  const cy = p0.y + p0.h * 0.56;
  spark(a, cx, cy, 30, 6);
  spark(a, cx + 30, cy - 46, 12, -8, 6);
  a.doodle('heart', { x: p3.x + p3.w * 0.92, y: p3.y + p3.h * 0.86, w: 44, rot: 10 });
});

// ------------------------------------------------------------------ New Year 2027

// The Thai paper New Year card (ส.ค.ส.): postcard border, the heading, a stamp and a postmark.
ART['ny-sks-card'] = frameDrawing((a, L) => {
  const s = L.slots[0];
  a.bg();
  const W = L.width;
  const H = L.height;
  a.handRect(30, 30, W - 60, H - 60, { w: 8, c: 'm', seed: 3 });
  a.handRect(46, 46, W - 92, H - 92, { w: 4, c: 'm', seed: 8, over: 3 });
  a.words((o) => `${copy.frameWords.sks} ${year(o)}`, { x: s.x + 8, y: 52, w: 900, h: s.y - 58 }, { c: 'm', maxPx: 70, align: 'left' });
  // Postmark: a ring and wavy cancel lines in the top margin, under the stamp.
  a.line(curve([[1040, 70], [1100, 58], [1160, 74], [1220, 60], [1290, 74], [1340, 62]], 8), { w: 6, c: 'i', shadow: false });
  a.line(curve([[1060, 104], [1120, 92], [1180, 106], [1240, 94], [1300, 108], [1350, 96]], 8), { w: 6, c: 'i', shadow: false });
  a.over();
  // The stamp over the photo's top right corner: red with paper perforations, a booth inside.
  const sx = s.x + s.w - 230;
  const sy = 34;
  const sw = 220;
  const sh = 262;
  a.roundRect(sx, sy, sw, sh, 6, 'm', { rot: 4 });
  const holes = [];
  for (let x = sx + 10; x <= sx + sw - 6; x += 22) holes.push([x, sy], [x, sy + sh]);
  for (let y = sy + 12; y <= sy + sh - 6; y += 22) holes.push([sx, y], [sx + sw, y]);
  const c4 = Math.cos((4 * Math.PI) / 180);
  const s4 = Math.sin((4 * Math.PI) / 180);
  const mx = sx + sw / 2;
  const my = sy + sh / 2;
  for (const [hx, hy] of holes) {
    const dx = hx - mx;
    const dy = hy - my;
    a.dot(mx + dx * c4 - dy * s4, my + dx * s4 + dy * c4, 7.5, 'p');
  }
  a.roundRect(sx + 22, sy + 22, sw - 44, sh - 44, 4, 'p', { rot: 4 });
  a.doodle('booth', { x: mx + 2, y: my + 4, h: sh - 84, rot: 4, roles: { g: 'i' } });
  a.line(curve([[sx - 70, sy + sh - 20], [sx - 10, sy + sh + 10], [sx + 60, sy + sh - 6]], 8), { w: 6, c: 'i', shadow: false });
  a.line([[sx - 40, sy + 120], [sx - 34, sy + 70], [sx - 4, sy + 40], [sx + 40, sy + 34]].map(([x, y]) => [x, y]), { w: 6, c: 'i', shadow: false });
  spark(a, s.x + 40, s.y + s.h * 0.95, 20, -10, 7, 'm');
});

// Fireworks over a dark print, the biggest one where the four photos meet.
ART['ny-fireworks'] = frameDrawing((a, L) => {
  const [s0, s1, s2, s3] = L.slots;
  const cx = (s0.x + s0.w + s1.x) / 2;
  const cy = (s0.y + s0.h + s2.y) / 2;
  a.doodle('fire', { x: cx + 10, y: cy - 6, w: 420, rot: 8 });
  a.doodle('fireB', { x: s0.x + 70, y: s0.y + 70, w: 250, rot: -12 });
  a.doodle('fireC', { x: s0.x + s0.w * 0.62, y: s0.y - 6, w: 170, rot: 30 });
  a.doodle('fire', { x: s1.x + s1.w - 60, y: s1.y + 120, w: 270, rot: 22 });
  a.doodle('fireC', { x: s1.x + s1.w * 0.86, y: s1.y + s1.h * 0.55, w: 140, rot: -40 });
  a.doodle('fireB', { x: s2.x + 96, y: s2.y + s2.h - 90, w: 290, rot: -18 });
  a.doodle('burst', { x: s2.x + s2.w * 0.05, y: s2.y + s2.h * 0.35, w: 120, rot: 40 });
  a.doodle('fireC', { x: s3.x + s3.w - 60, y: s3.y + s3.h - 60, w: 210, rot: 4 });
  a.doodle('burst', { x: s3.x + s3.w * 0.12, y: s3.y + s3.h * 0.9, w: 110, rot: -10 });
  confetti(a, [
    [s0.x + s0.w * 0.86, s0.y + 26, 34, 30, 's'],
    [s0.x + s0.w + 16, s0.y + 200, 26, 70, 'm'],
    [cx - 200, cy + 8, 30, 10, 'g'],
    [cx + 220, cy - 4, 28, -20, 's'],
    [s1.x + s1.w + 30, s1.y + s1.h * 0.6, 24, 80, 'g'],
    [s2.x - 30, s2.y + s2.h * 0.4, 30, 100, 's'],
    [s3.x + s3.w * 0.3, s3.y + s3.h + 14, 26, 4, 'm'],
  ]);
  spark(a, s1.x + s1.w * 0.2, s1.y + 34, 28, 8, 9);
  spark(a, s0.x + s0.w * 0.3, s0.y + 26, 14, -6, 6);
  spark(a, s3.x + s3.w * 0.74, s3.y + s3.h * 0.9, 22, -10, 8);
});

// Counting down to the new year, one number per photo, the year in the last one.
ART['ny-countdown'] = frameDrawing((a, L) => {
  const nums = copy.frameWords.count;
  L.slots.forEach((s, i) => {
    const box = { x: s.x + s.w * 0.04, y: s.y + s.h * 0.03, w: s.w * 0.2, h: s.h * 0.2 };
    if (i < nums.length) {
      a.words(nums[i], box, { maxPx: 96, align: 'left', shadow: true });
      spark(a, box.x + box.w * 0.9, box.y + box.h * 0.25, 14 + i * 3, i * 12 - 10, 6);
    } else {
      const yb = { x: s.x + s.w * 0.6, y: s.y + s.h * 0.03, w: s.w * 0.36, h: s.h * 0.2 };
      a.words(year, yb, { maxPx: 96, align: 'right', shadow: true });
      a.doodle('heartFill', { x: yb.x - 18, y: yb.y + yb.h * 0.55, w: 46, rot: -10, roles: { m: 'w' } });
      spark(a, yb.x + yb.w - 6, yb.y + yb.h + 18, 18, 8, 7);
      spark(a, s.x + s.w * 0.06, s.y + s.h * 0.88, 22, -6);
      a.doodle('burst', { x: s.x + s.w * 0.92, y: s.y + s.h * 0.86, w: 90, rot: 10 });
    }
  });
  const s0 = L.slots[0];
  a.doodle('arrow', { x: s0.x + s0.w + 6, y: s0.y + s0.h + 10, h: 70, rot: -16 });
});

// Three homes in party hats, confetti in the gaps.
ART['ny-relay-3x2'] = frameDrawing((a, L) => {
  const firsts = [0, 1, 2].map((p) => L.slots.find((s) => s.person === p));
  const rots = [-10, 8, -4];
  // Wholly inside each photo (nothing left floating over an empty one) and right of the turn tag.
  const xs = [0.66, 0.69, 0.64];
  firsts.forEach((s, i) => a.doodle('partyHat', { x: s.x + s.w * xs[i], y: s.y + s.h * 0.115, h: s.h * 0.2, rot: rots[i], roles: { m: i === 1 ? 's' : 'm' } }));
  const lows = [0, 1, 2].map((p) => L.slots.filter((s) => s.person === p).pop());
  const g1 = (firsts[0].x + firsts[0].w + firsts[1].x) / 2;
  const g2 = (firsts[1].x + firsts[1].w + firsts[2].x) / 2;
  const rowGap = (firsts[0].y + firsts[0].h + lows[0].y) / 2;
  confetti(a, [
    [g1, rowGap - 40, 30, 70, 'g'],
    [g1 + 4, rowGap + 30, 24, 120, 's'],
    [g2 - 2, rowGap - 10, 32, 60, 'g'],
    [g2 + 6, 400, 26, 100, 's'],
    [g1 - 2, 1500, 28, 80, 'g'],
    [24, rowGap + 120, 26, 95, 's'],
    [L.width - 26, 700, 28, 80, 'g'],
  ]);
  a.doodle('burst', { x: lows[2].x + lows[2].w - 74, y: lows[2].y + lows[2].h - 76, w: 110, rot: 6 });
  a.doodle('burst', { x: lows[0].x + 30, y: lows[0].y + lows[0].h - 58, w: 100, rot: -14 });
  spark(a, g2, rowGap, 22, 8);
});

// Four homes under one night sky of fireworks.
const nightSky = (L) => {
  const tops = [0, 1, 2, 3].map((p) => L.slots.find((s) => s.person === p));
  const lows = [0, 1, 2, 3].map((p) => L.slots.filter((s) => s.person === p).pop());
  const gx = (i) => (tops[i].x + tops[i].w + tops[i + 1].x) / 2;
  const rowGap = (tops[0].y + tops[0].h + lows[0].y) / 2;
  return { tops, lows, gx, rowGap };
};
ART['ny-relay-4x2'] = withWhole(
  (a, L) => {
    const { tops, lows, gx, rowGap } = nightSky(L);
    // Every small burst stays inside one photo (right of the turn tags, clear of faces): on a waiting sheet it is
    // there whole or not at all, and the top edge of the sheet cuts none of them.
    a.doodle('fireB', { x: tops[0].x + tops[0].w - 86, y: tops[0].y + 84, w: 150, rot: -10 });
    a.doodle('fireC', { x: tops[1].x + tops[1].w * 0.76, y: tops[1].y + 84, w: 140, rot: 18 });
    a.doodle('fireB', { x: tops[2].x + tops[2].w - 88, y: tops[2].y + 88, w: 150, rot: 24 });
    a.doodle('fire', { x: tops[3].x + tops[3].w - 88, y: tops[3].y + 88, w: 150, rot: 30 });
    a.doodle('fireC', { x: lows[0].x + 82, y: lows[0].y + 86, w: 126, rot: -30 });
    a.doodle('fireC', { x: lows[2].x + lows[2].w - 80, y: lows[2].y + 92, w: 120, rot: 50 });
    // The bottom bursts stay above the name labels under the photos.
    a.doodle('burst', { x: lows[3].x + lows[3].w - 74, y: lows[3].y + lows[3].h - 76, w: 116, rot: 0 });
    a.doodle('burst', { x: lows[0].x + 24, y: lows[0].y + lows[0].h - 58, w: 100, rot: 14 });
    confetti(a, [
      [gx(0), rowGap, 26, 80, 's'],
      [gx(0) + 2, 1300, 28, 70, 'g'],
      [26, 900, 26, 85, 'g'],
    ]);
    spark(a, tops[1].x + tops[1].w * 0.16, tops[1].y + 140, 24, 8, 8);
    spark(a, lows[1].x + lows[1].w * 0.86, lows[1].y + lows[1].h * 0.92, 22, 12, 8);
  },
  // The big burst opens where four photos of persons 2 and 3 meet.
  [(a, L) => {
    const { tops, gx, rowGap } = nightSky(L);
    a.doodle('fire', { x: gx(1), y: rowGap, w: 270, rot: 10 });
    spark(a, gx(1), tops[1].y + 150, 16, -6, 6);
  }, [2, 3, 4, 5]],
  [(a, L) => {
    const { gx, rowGap } = nightSky(L);
    confetti(a, [
      [gx(2), rowGap + 10, 24, 100, 'm'],
      [gx(2), 1150, 22, 95, 's'],
    ]);
  }, [4, 5, 6, 7]],
);

// ------------------------------------------------------------------ everyday

// Black and white with gems: a crown, stones at the corners, a string of pearls.
ART['day-gems'] = frameDrawing((a, L) => {
  const [s0, s1, s2, s3] = L.slots;
  a.doodle('gem', { x: s0.x + 40, y: s0.y + 30, w: 110, rot: -12 });
  spark(a, s0.x + s0.w * 0.86, s0.y + s0.h * 0.12, 26, 8);
  spark(a, s0.x + s0.w * 0.94, s0.y + s0.h * 0.26, 12, -4, 6);
  a.doodle('gemTall', { x: s1.x + s1.w - 12, y: s1.y + s1.h * 0.56, h: 120, rot: 10 });
  a.doodle('crown', { x: s2.x + s2.w * 0.5, y: s2.y + s2.h * 0.1, w: s2.w * 0.2, rot: -6 });
  a.beads(curve([[s3.x - 16, s3.y + s3.h * 0.6], [s3.x + s3.w * 0.12, s3.y + s3.h * 0.9], [s3.x + s3.w * 0.32, s3.y + s3.h + 14]]), { r: 9, step: 23, c: 'w', shine: 'h' });
  a.doodle('bowGloss', { x: s3.x + s3.w - 30, y: s3.y + 26, w: 120, rot: 14 });
  spark(a, s3.x + s3.w * 0.1, s3.y + s3.h * 0.12, 20, -10);
  spark(a, s2.x + 4, s2.y + s2.h * 0.85, 16, 6, 6);
});

// The same idea on a white print with pen lines: Gen Z's black-and-white with gems, six photos.
ART['day-gems-grid'] = frameDrawing((a, L) => {
  const [s0, s1, s2, s3, s4, s5] = L.slots;
  a.doodle('crown', { x: s0.x + s0.w * 0.5, y: s0.y + s0.h * 0.08, w: s0.w * 0.22, rot: -7 });
  a.doodle('gem', { x: s1.x + s1.w * 0.92, y: s1.y + 40, w: 120, rot: 14 });
  spark(a, s1.x + s1.w * 0.74, s1.y + 34, 18, -6, 7);
  a.doodle('heartFill', { x: s2.x + 4, y: s2.y + s2.h * 0.5, w: 74, rot: -12 });
  a.doodle('gemTall', { x: s3.x + s3.w - 4, y: s3.y + s3.h * 0.42, h: 116, rot: -8 });
  spark(a, s4.x + s4.w * 0.08, s4.y + s4.h * 0.86, 26, 8);
  spark(a, s4.x + s4.w * 0.18, s4.y + s4.h * 0.94, 12, -8, 6);
  spark(a, s4.x - 8, s4.y + s4.h * 0.7, 10, 0, 5);
  a.beads(curve([[s5.x + s5.w * 0.3, s5.y + s5.h - 4], [s5.x + s5.w * 0.62, s5.y + s5.h + 16], [s5.x + s5.w + 14, s5.y + s5.h * 0.7]]), { r: 8, step: 21, c: 'g' });
  a.doodle('bowGloss', { x: s5.x + s5.w - 10, y: s5.y + s5.h * 0.66, w: 96, rot: -16 });
});

// A strip of film: sprocket holes, edge numbers and the camera's orange date stamp.
ART['day-film'] = frameDrawing((a, L) => {
  a.bg();
  const holeW = 20;
  const holeH = 28;
  for (let y = 20; y + holeH < L.height - 10; y += 58) {
    a.roundRect(12, y, holeW, holeH, 5, 'h');
    a.roundRect(L.width - 12 - holeW, y, holeW, holeH, 5, 'h');
  }
  const nums = copy.frameWords.film;
  L.slots.forEach((s, i) => {
    const gapTop = s.y + s.h;
    const gapH = i < L.slots.length - 1 ? L.slots[i + 1].y - gapTop : L.footer.y - gapTop;
    a.words(nums[i % nums.length], { x: s.x + s.w * 0.72, y: gapTop + 1, w: s.w * 0.26, h: gapH - 2 }, { c: 's', maxPx: 22, align: 'right' });
    a.words(nums[(i + 1) % nums.length], { x: s.x + 2, y: gapTop + 1, w: s.w * 0.2, h: gapH - 2 }, { c: 's', maxPx: 22, align: 'left' });
  });
  a.over();
  const last = L.slots[L.slots.length - 1];
  a.words(dateStamp, { x: last.x + last.w * 0.52, y: last.y + last.h * 0.85, w: last.w * 0.44, h: last.h * 0.12 }, { c: 's', maxPx: 52, align: 'right' });
  const mid = L.slots[1];
  a.doodle('heart', { x: mid.x + mid.w * 0.9, y: mid.y + mid.h * 0.1, w: 40, rot: 10 });
  a.doodle('squig', { x: L.slots[0].x + 70, y: L.slots[0].y + L.slots[0].h * 0.9, w: 80, rot: -8 });
}, { dateInPhoto: true }); // the stamp is the only date on this sheet (compose.js leaves the footer date out)

// Korean minimal: grey print, rounded photos, a thin cut line and one tiny booth.
ART['day-korean'] = frameDrawing(
  (a, L) => {
    a.bg();
    // A thin pencil-like line round the print: four separate strokes, each pressing at one end and lifting at
    // the other, overshooting one corner and stopping short of the next (Gemini 16 Dec 2569: the first border
    // wobbled evenly like a noise filter). No booth mascot (it read as a clean digital cut-out).
    const W = L.width;
    const H = L.height;
    const side = (pts) => a.line(curve(pts, 14), { w: 3.6, c: 'g', shadow: false });
    side([[10, 24, 0.6], [W * 0.45, 19, 1.3], [W - 30, 22, 0.9], [W - 14, 25, 0.5]]);
    side([[W - 21, 8, 0.5], [W - 18, H * 0.5, 1.2], [W - 22, H - 40, 0.8]]);
    side([[W - 8, H - 22, 0.6], [W * 0.55, H - 18, 1.3], [40, H - 21, 0.7]]);
    side([[22, H - 46, 0.5], [19, H * 0.45, 1.25], [23, 40, 0.7]]);
    a.over();
    const [s0, , , s3] = L.slots;
    a.doodle('heartDot', { x: s0.x + s0.w - 24, y: s0.y + 22, w: 40, rot: 10 });
    a.doodle('heart', { x: s3.x + 46, y: s3.y + s3.h - 44, w: 54, rot: -12 });
    spark(a, s3.x + 100, s3.y + s3.h - 40, 13, 8, 5);
  },
  { slotRadius: 14 },
);

// Pastel couple: blush print, ink hearts, a red heart where the four photos meet.
ART['day-pastel'] = frameDrawing((a, L) => {
  const [s0, s1, s2, s3] = L.slots;
  const cx = (s0.x + s0.w + s1.x) / 2;
  const cy = (s0.y + s0.h + s2.y) / 2;
  a.doodle('heartFill', { x: cx, y: cy, w: 180, rot: -6 });
  a.doodle('heart', { x: cx, y: (s0.y + cy) / 2 - 120, w: 28, rot: 10 });
  a.doodle('heart', { x: cx + 3, y: (s0.y + cy) / 2 + 30, w: 20, rot: -12 });
  a.doodle('heart', { x: (s2.x + cx) / 2 - 200, y: cy + 2, w: 26, rot: 4 });
  a.doodle('heart', { x: cx + 330, y: cy - 1, w: 22, rot: -8 });
  a.doodle('heart', { x: s0.x + 30, y: s0.y + 34, w: 90, rot: -14 });
  spark(a, s1.x + s1.w - 50, s1.y + 60, 30, 8);
  spark(a, s1.x + s1.w - 100, s1.y + 120, 14, -6, 6);
  a.doodle('swirl', { x: s3.x + s3.w - 70, y: s3.y + s3.h - 20, w: 120, rot: -10 });
  a.doodle('heartDot', { x: s3.x + s3.w - 8, y: s3.y + s3.h - 60, w: 34, rot: 12 });
});

// Far-apart couple: a paper-cup phone on a string from one photo to the other.
ART['day-pastel-relay'] = frameDrawing((a, L) => {
  const first0 = L.slots.find((s) => s.person === 0);
  const first1 = L.slots.find((s) => s.person === 1);
  const cupA = { x: first0.x + first0.w * 0.86, y: first0.y + first0.h * 0.05 };
  const cupB = { x: first1.x + first1.w * 0.14, y: first1.y + first1.h * 0.05 };
  a.doodle('cup', { x: cupA.x, y: cupA.y, h: 92, rot: -150 });
  a.doodle('cup', { x: cupB.x, y: cupB.y, h: 92, rot: 150 });
  const mid = (first0.x + first0.w + first1.x) / 2;
  // Two halves that meet low in the gap: the first one never reaches the other person's photo, so it is still
  // there, with its heart, while that photo is empty.
  const dip = first0.y + first0.h * 0.17;
  a.line(curve([[cupA.x + 26, cupA.y - 22], [cupA.x + 60, cupA.y - 10], [mid - 16, dip - 46], [mid, dip]], 8), { w: 4 });
  a.line(curve([[mid, dip], [mid + 16, dip - 46], [cupB.x - 60, cupB.y - 12], [cupB.x - 26, cupB.y - 22]], 8), { w: 4 });
  a.doodle('heartDot', { x: mid - 7, y: dip + 22, w: 46, rot: 8 });
  const low0 = L.slots.filter((s) => s.person === 0).pop();
  const low1 = L.slots.filter((s) => s.person === 1).pop();
  a.doodle('heart', { x: low0.x + 40, y: low0.y + low0.h - 40, w: 60, rot: -12 });
  a.doodle('heart', { x: low1.x + low1.w - 34, y: low1.y + low1.h - 60, w: 44, rot: 14 });
  spark(a, low1.x + low1.w - 90, low1.y + low1.h - 20, 16, 6, 6);
  spark(a, mid, (first0.y + first0.h + low0.y) / 2, 18, 0, 7);
});

// Going home: a little house at each person's corner, a dashed road through the gaps.
ART['day-home-relay'] = frameDrawing((a, L) => {
  const [p0, p1, p2, p3] = L.slots;
  const cx = (p0.x + p0.w + p1.x) / 2;
  const cy = (L.labels[0].y + L.labels[0].h + p2.y) / 2;
  a.bg();
  a.dashed(curve([[cx, 20], [cx - 6, 500], [cx + 5, cy - 200], [cx, cy]], 10), { w: 7, c: 'm' });
  a.dashed(curve([[cx, cy], [cx + 6, cy + 400], [cx - 4, L.footer.y - 40]], 10), { w: 7, c: 'm' });
  a.dashed(curve([[24, cy + 4], [400, cy - 3], [cx, cy]], 10), { w: 7, c: 'm' });
  a.dashed(curve([[cx, cy], [1200, cy + 3], [L.width - 24, cy - 2]], 10), { w: 7, c: 'm' });
  a.over();
  // The first house keeps out of the turn tag's corner. The second stands wholly in its photo, so no curl of
  // smoke is left floating over it while it is empty.
  a.doodle('house', { x: p0.x + 40, y: p0.y + p0.h - 104, w: 124, rot: -8 });
  a.doodle('house', { x: p1.x + p1.w - 72, y: p1.y + 92, w: 118, rot: 7, flip: true });
  // The lower houses stand clear of the name labels under their photos (a house is taller than wide).
  a.doodle('house', { x: p2.x + 40, y: p2.y + p2.h - 104, w: 124, rot: 4 });
  a.doodle('house', { x: p3.x + p3.w - 40, y: p3.y + p3.h - 100, w: 112, rot: -6, flip: true });
  // The heart rides the road between the two lower photos, not on the crossing in the label band.
  a.doodle('heartFill', { x: cx, y: p2.y + p2.h * 0.44, w: 60, rot: -6 });
  spark(a, p1.x + p1.w * 0.7, p1.y + 40, 16, 8, 6);
});

Object.assign(ART, relayChristmas, relayNewyear, relayEveryday);

/** Frame ids that have art here. */
export const FRAME_ART_IDS = Object.freeze(Object.keys(ART));

/** The art of one frame: {drawBackground, drawOverlay, slotRadius?}. Throws for an unknown id. */
export function frameArt(id) {
  const art = ART[id];
  if (!art) throw new Error(`no frame art for "${id}"`);
  return art;
}
