// New Year relay frames added 23 Dec 2569 (more choice for 2, 3 and 4 people shooting apart).
// Same rules as index.js: art stays at the edges and corners of each photo, never on the footer or a name
// label; words go through a.words; colours are palette roles only. The top-left corner of each person's
// first photo stays clear, because the waiting sheet puts that person's turn tag there.
// Each entry is ART[id] for the frame of that id in js/packs/newyear.js.
import copy from '../../js/copy.js';
import { frameDrawing, curve } from './draw.js';
import { DOODLES, doodleBox } from './doodles.js';
import { withWhole } from './relay-christmas.js';
import { year, spark, confetti } from './kit.js';

const ART = {};

// Two homes, one sky: the biggest burst opens where the four photos meet, smaller ones in the far corners.
// relay2x2 lists its slots person by person: top left, bottom left, then top right, bottom right.
const skyGaps = (L) => {
  const [tl, bl, tr] = L.slots;
  return { cx: (tl.x + tl.w + tr.x) / 2, cy: (tl.y + tl.h + bl.y) / 2 };
};

ART['ny-relay-sky-2x2'] = withWhole(
  (a, L) => {
    const [tl, bl, tr, br] = L.slots;
    const { cx, cy } = skyGaps(L);
    // The first person's side; the bursts over the other two photos spill into the margin, so they wait too.
    a.doodle('fireC', { x: tl.x + tl.w - 76, y: tl.y + 92, w: 168, rot: 30 });
    a.doodle('burst', { x: tl.x + 54, y: tl.y + tl.h * 0.84, w: 104, rot: 40 });
    a.doodle('fireB', { x: bl.x + 102, y: bl.y + bl.h - 134, w: 250, rot: -18 });
    spark(a, tl.x + tl.w * 0.74, tl.y + 216, 16, -6, 6);
    spark(a, tr.x + tr.w * 0.6, tr.y + 54, 26, 8, 9);
    spark(a, bl.x + bl.w * 0.42, bl.y + bl.h - 56, 20, -10, 7);
    spark(a, br.x + br.w * 0.66, br.y + br.h - 44, 13, 4, 6);
    confetti(a, [
      [cx + 3, tl.y + 300, 34, 78, 'm'],
      [cx - 4, tl.y + 372, 26, 112, 's'],
      [cx - 278, cy + 1, 30, 8, 's'],
      [cx - 2, bl.y + 560, 30, 96, 'g'],
      [26, tl.y + 240, 30, 70, 's'],
      [30, bl.y + 190, 24, 112, 'm'],
    ]);
  },
  // On a waiting sheet half of the big burst read as a torn scrap, so it opens whole when the second person is in.
  [(a, L) => {
    const [, , tr, br] = L.slots;
    const { cx, cy } = skyGaps(L);
    a.doodle('fire', { x: cx + 4, y: cy, w: 462, rot: 8 });
    a.doodle('fireC', { x: cx - 3, y: cy + 4, w: 176, rot: 47 });
    a.doodle('fireB', { x: tr.x + tr.w - 108, y: tr.y + 112, w: 248, rot: 22 });
    a.doodle('fireC', { x: br.x + br.w - 84, y: br.y + br.h - 130, w: 204, rot: 4 });
    a.doodle('burst', { x: br.x + br.w - 40, y: br.y + br.h * 0.14, w: 92, rot: -25 });
    confetti(a, [
      [cx + 286, cy - 2, 26, -10, 'g'],
      [L.width - 28, tr.y + 620, 32, 98, 'g'],
      [L.width - 24, br.y + 300, 26, 62, 's'],
    ]);
  }, [0, 1, 2, 3]],
);

// A red marker dot coloured in by hand, a little squashed and never quite round, for a countdown number.
function badge(a, cx, cy, rx, ry, tilt, lumps) {
  const c = Math.cos((tilt * Math.PI) / 180);
  const s = Math.sin((tilt * Math.PI) / 180);
  const around = (deg, k) => {
    const t = (deg * Math.PI) / 180;
    const x = Math.cos(t) * rx * k;
    const y = Math.sin(t) * ry * k;
    return [cx + x * c - y * s, cy + x * s + y * c];
  };
  a.fill(lumps.map((k, i) => around((360 / lumps.length) * i, k)), 'm');
}

// The pen goes once round a badge and runs past where it started, on a slightly different path.
function ring(a, cx, cy, rx, ry, from) {
  const pts = [];
  for (let i = 0; i <= 13; i++) {
    const t = ((from + i * 31) * Math.PI) / 180;
    const k = 1.2 - i * 0.006 + (i % 3) * 0.018;
    pts.push([cx + Math.cos(t) * rx * k, cy + Math.sin(t) * ry * k]);
  }
  a.line(curve(pts, 8), { w: 6 });
}

// Counting in the new year from four homes: 3, 2, 1, then the year. Each dot is a little bigger and louder
// than the one before, and the last photo gets the fireworks. relay4x1 is one photo each, row by row.
ART['ny-relay-count-4x1'] = frameDrawing((a, L) => {
  const [p0, p1, p2, p3] = L.slots;
  const lumps = [[1, 0.95, 1.03, 0.97, 1.02, 0.94, 1.04, 0.98], [0.97, 1.04, 0.95, 1.02, 0.96, 1.03, 0.98, 1.01], [1.03, 0.98, 1.01, 0.94, 1.04, 0.97, 1, 0.95]];
  const dots = [
    { s: p0, dx: 108, dy: 104, r: 90, tilt: -12, from: 205 },
    { s: p1, dx: 120, dy: 112, r: 101, tilt: 9, from: 320 },
    { s: p2, dx: 130, dy: 122, r: 112, tilt: -5, from: 150 },
  ];
  dots.forEach(({ s, dx, dy, r, tilt, from }, i) => {
    const x = s.x + s.w - dx;
    const y = s.y + dy;
    badge(a, x, y, r * 1.04, r * 0.95, tilt, lumps[i]);
    ring(a, x, y, r, r * 0.92, from);
    a.words(copy.frameWords.count[i], { x: x - r, y: y - r, w: r * 2, h: r * 2 }, { c: 'w', maxPx: Math.round(r * 1.35) });
  });
  const yx = p3.x + p3.w - 188;
  const yy = p3.y + 104;
  badge(a, yx, yy, 164, 90, -5, lumps[0]);
  ring(a, yx, yy, 160, 86, 190);
  a.words(year, { x: yx - 140, y: yy - 80, w: 280, h: 160 }, { c: 'w', maxPx: 108 });

  // The build-up: one spark, then two, then a burst, then everything.
  spark(a, p0.x + p0.w - 236, p0.y + 58, 22, -8, 8, 'm');
  spark(a, p1.x + p1.w - 262, p1.y + 66, 28, 6, 8, 'm');
  spark(a, p1.x + p1.w - 46, p1.y + 262, 15, -12, 6);
  a.doodle('burst', { x: p2.x + 82, y: p2.y + p2.h - 90, w: 118, rot: 18, roles: { g: 'm' } });
  spark(a, p2.x + p2.w - 280, p2.y + 74, 26, 10, 8, 'm');
  spark(a, p2.x + p2.w - 40, p2.y + 280, 17, -6, 7);
  a.doodle('fire', { x: p3.x + p3.w - 132, y: p3.y + p3.h - 150, w: 232, rot: 12, roles: { g: 'm', m: 'g' } });
  a.doodle('fireC', { x: p3.x + 96, y: p3.y + p3.h - 108, w: 148, rot: -30, roles: { g: 's', m: 'g' } });
  a.doodle('heartFill', { x: p3.x + p3.w - 396, y: p3.y + 70, w: 62, rot: -16 });
  spark(a, p3.x + p3.w - 36, p3.y + 252, 21, 8, 8, 'm');

  // Confetti keeps to the paper: the side edges and the gap between the two columns.
  const gap = (p0.x + p0.w + p1.x) / 2;
  confetti(a, [
    [28, p0.y + 420, 28, 76, 'm'],
    [gap + 2, p0.y + 560, 30, 104, 'g'],
    [gap - 3, p2.y + 260, 34, 68, 'm'],
    [gap + 3, p2.y + 340, 24, 118, 'g'],
    [gap, p2.y + 640, 30, 84, 'm'],
    [26, p2.y + 130, 26, 100, 'g'],
    [L.width - 27, p1.y + 690, 30, 62, 'g'],
    [L.width - 29, p3.y + 440, 34, 96, 'm'],
    [L.width - 24, p3.y + 520, 22, 70, 'g'],
  ]);
});

// Short pen flicks fanning out from a point, the way people make a number shout. Each: [angle, from, to].
function flicks(a, x, y, list, w = 9) {
  for (const [deg, r0, r1] of list) {
    const t = (deg * Math.PI) / 180;
    a.line([[x + Math.cos(t) * r0, y + Math.sin(t) * r0], [x + Math.cos(t + 0.05) * r1, y + Math.sin(t + 0.05) * r1]], { w });
  }
}

// A pen arrow that hops from one column to the next: a high arc, then two quick strokes for the head.
function hop(a, x0, y0, x1, y1, lift) {
  a.line(curve([[x0, y0], [x0 + (x1 - x0) * 0.3, y0 - lift], [x0 + (x1 - x0) * 0.7, y0 - lift * 0.92], [x1, y1]], 8), { w: 7 });
  a.line([[x1 - 30, y1 - 12], [x1 + 1, y1 + 1], [x1 + 4, y1 - 34]], { w: 7 });
}

// Three homes counting together: a big white number on each person's top photo, the year under the last one.
// relay3x2 lists its slots column by column.
ART['ny-relay-count-3x2'] = frameDrawing((a, L) => {
  const [t0, b0, t1, b1, t2, b2] = L.slots;
  // Numbers sit right of each turn tag, growing and stepping up and down so they do not line up. Each is
  // written twice, a red marker first, so the white figure still reads on a pale wall.
  const nums = [
    { x: t0.x + t0.w - 214, y: t0.y - 46, w: 192, h: 326, px: 222 },
    { x: t1.x + t1.w - 220, y: t1.y - 34, w: 198, h: 352, px: 240 },
    { x: t2.x + t2.w - 224, y: t2.y - 56, w: 204, h: 384, px: 262 },
  ];
  nums.forEach((n, i) => {
    a.words(copy.frameWords.count[i], { x: n.x + 9, y: n.y + 11, w: n.w, h: n.h }, { c: 'm', maxPx: n.px });
    a.words(copy.frameWords.count[i], { x: n.x, y: n.y, w: n.w, h: n.h }, { maxPx: n.px, shadow: true });
  });
  const mid = (n) => [n.x + n.w / 2, n.y + n.h / 2];
  // One flick more each time.
  flicks(a, ...mid(nums[0]), [[196, 92, 130], [160, 96, 124]]);
  flicks(a, ...mid(nums[1]), [[214, 108, 146], [182, 100, 150], [146, 110, 138]]);
  flicks(a, ...mid(nums[2]), [[224, 116, 152], [196, 106, 162], [166, 104, 154], [136, 120, 148]], 10);
  a.line(curve([[nums[2].x + 40, t2.y + 232], [nums[2].x + 96, t2.y + 221], [nums[2].x + 164, t2.y + 214]], 8), { w: 9 });
  hop(a, t0.x + t0.w - 50, t0.y + 330, t1.x + 58, t1.y + 318, 66);
  hop(a, t1.x + t1.w - 46, t1.y + 372, t2.x + 62, t2.y + 344, 74);

  const yb = { x: b2.x + 40, y: b2.y + b2.h - 206, w: b2.w - 80, h: 196 };
  a.words(year, { ...yb, x: yb.x + 6, y: yb.y + 8 }, { c: 'm', maxPx: 132 });
  a.words(year, yb, { maxPx: 132, shadow: true });
  a.line(curve([[yb.x + 96, b2.y + b2.h - 34], [yb.x + 230, b2.y + b2.h - 46], [yb.x + 372, b2.y + b2.h - 42]], 8), { w: 8 });
  a.doodle('heartFill', { x: b2.x + b2.w - 56, y: b2.y + b2.h - 214, w: 78, rot: 14 });
  a.doodle('burst', { x: b2.x + 66, y: b2.y + b2.h - 212, w: 104, rot: -18 });
  a.doodle('burst', { x: b0.x + 74, y: b0.y + b0.h - 90, w: 120, rot: 12 });
  spark(a, b0.x + 164, b0.y + b0.h - 44, 16, -8, 6);
  spark(a, b1.x + b1.w - 56, b1.y + b1.h - 74, 30, 8, 9);
  spark(a, b1.x + b1.w - 116, b1.y + b1.h - 36, 14, -6, 6);
  spark(a, b0.x + b0.w - 46, b0.y + 62, 20, 10, 7);

  // Confetti on the paper only: the two gaps, the gap between the rows and the side edges.
  const g1 = (t0.x + t0.w + t1.x) / 2;
  const g2 = (t1.x + t1.w + t2.x) / 2;
  const row = (t0.y + t0.h + b0.y) / 2;
  confetti(a, [
    [g1 - 2, t0.y + 640, 34, 74, 'g'],
    [g1 + 3, t0.y + 716, 24, 116, 's'],
    [g1, b0.y + 430, 30, 96, 'g'],
    [g2 + 2, t1.y + 800, 30, 100, 's'],
    [g2 - 2, b1.y + 180, 34, 64, 'g'],
    [g2 + 2, b1.y + 256, 22, 108, 'g'],
    [b0.x + 128, row, 30, 6, 's'],
    [b0.x + 392, row + 1, 26, -12, 'g'],
    [b2.x + 214, row, 28, 8, 'g'],
    [28, t0.y + 520, 30, 68, 's'],
    [26, b0.y + 300, 26, 104, 'g'],
    [L.width - 28, t2.y + 700, 32, 110, 'g'],
    [L.width - 26, b2.y + 290, 26, 76, 's'],
  ]);
});

// A white paper tag stuck on a photo, with a red pen line round it that misses its own corners a little.
function paperTag(a, cx, cy, w, h, tilt) {
  const c = Math.cos((tilt * Math.PI) / 180);
  const sn = Math.sin((tilt * Math.PI) / 180);
  const P = (dx, dy) => [cx + dx * c - dy * sn, cy + dx * sn + dy * c];
  a.roundRect(cx - w / 2, cy - h / 2, w, h, 16, 'p', { rot: tilt });
  const x = w / 2 - 16;
  const y = h / 2 - 15;
  a.line(curve([P(-x - 8, -y), P(-x * 0.3, -y - 3), P(x * 0.4, -y + 2), P(x + 6, -y - 1)], 10), { w: 5, c: 'm', shadow: false });
  a.line(curve([P(x, -y - 9), P(x + 3, 0), P(x - 1, y + 7)], 10), { w: 5, c: 'm', shadow: false });
  a.line(curve([P(x + 9, y), P(x * 0.2, y + 3), P(-x * 0.5, y - 2), P(-x - 4, y + 2)], 10), { w: 5, c: 'm', shadow: false });
  a.line(curve([P(-x, y + 9), P(-x - 3, 0), P(-x + 1, -y - 8)], 10), { w: 5, c: 'm', shadow: false });
}

// A paper New Year card sent between two homes: each holds half of the heading (ส.ค.ส. on one photo, the
// year on the other), the card has its divider down the middle, and the second photo carries the stamp.
ART['ny-relay-card-2x1'] = frameDrawing((a, L) => {
  const [s0, s1] = L.slots;
  const W = L.width;
  const H = L.height;
  a.bg();
  a.handRect(15, 15, W - 30, H - 30, { w: 8, c: 'm', seed: 11 });
  a.handRect(33, 33, W - 66, H - 66, { w: 4, c: 'm', seed: 5, over: 4 });
  // The divider of a postcard, in the gap between the two photos (it stays on the waiting sheet).
  const mid = (s0.x + s0.w + s1.x) / 2;
  a.line(curve([[mid + 2, s0.y + 26], [mid - 3, s0.y + 420], [mid + 3, s0.y + 860], [mid - 1, s0.y + s0.h - 30]], 12), { w: 4, c: 'i', shadow: false });
  a.over();

  const lx = s0.x + 252;
  const ly = s0.y + 1170;
  paperTag(a, lx, ly, 424, 184, -3);
  a.words(copy.frameWords.sks, { x: lx - 188, y: ly - 102, w: 376, h: 204 }, { c: 'm', maxPx: 138 });
  const rx = s1.x + s1.w - 232;
  const ry = s1.y + 1146;
  paperTag(a, rx, ry, 396, 180, 2.5);
  a.words(year, { x: rx - 176, y: ry - 101, w: 352, h: 202 }, { c: 'm', maxPx: 136 });

  // The stamp over the second photo's top right corner: red with paper perforations, a firework inside.
  const sw = 196;
  const sh = 236;
  // The whole stamp, holes and all, sits on the photo: a hole left on the paper would nick the red border of the
  // waiting sheet, where the stamp itself is not drawn yet.
  const sx = s1.x + s1.w - sw - 14;
  const sy = s1.y + 18;
  const tilt = 5;
  a.roundRect(sx, sy, sw, sh, 6, 'm', { rot: tilt });
  const mx = sx + sw / 2;
  const my = sy + sh / 2;
  const c = Math.cos((tilt * Math.PI) / 180);
  const sn = Math.sin((tilt * Math.PI) / 180);
  const holes = [];
  for (let x = sx + 9; x <= sx + sw - 5; x += 22) holes.push([x, sy], [x, sy + sh]);
  for (let y = sy + 11; y <= sy + sh - 5; y += 22) holes.push([sx, y], [sx + sw, y]);
  for (const [hx, hy] of holes) a.dot(mx + (hx - mx) * c - (hy - my) * sn, my + (hx - mx) * sn + (hy - my) * c, 7.5, 'p');
  a.roundRect(sx + 20, sy + 20, sw - 40, sh - 40, 4, 'p', { rot: tilt });
  a.doodle('fire', { x: mx - 2, y: my + 6, w: 130, rot: 12, roles: { g: 'm', m: 'i' } });
  // The postmark: two cancel waves running into the stamp and a broken ring over its lower corner.
  for (const [dy, dx] of [[96, 0], [138, 18]]) {
    a.line(curve([[sx - 190 + dx, sy + dy + 8], [sx - 134 + dx, sy + dy - 8], [sx - 76 + dx, sy + dy + 9], [sx - 20 + dx, sy + dy - 7], [sx + 34 + dx, sy + dy + 4]], 8), { w: 6, c: 'i', shadow: false });
  }
  const ring = [];
  for (let i = 0; i <= 10; i++) {
    const t = ((35 + i * 29) * Math.PI) / 180;
    ring.push([sx + 6 + Math.cos(t) * (66 - i * 0.6), sy + sh - 4 + Math.sin(t) * (62 + (i % 3) * 2)]);
  }
  a.line(curve(ring, 8), { w: 5, c: 'i', shadow: false });

  a.doodle('heartFill', { x: s0.x + s0.w - 82, y: s0.y + 112, w: 82, rot: 13 });
  a.doodle('heart', { x: s0.x + s0.w - 164, y: s0.y + 70, w: 38, rot: -15 });
  a.doodle('burst', { x: s0.x + 82, y: s0.y + 566, w: 112, rot: 8, roles: { g: 'm' } });
  spark(a, s0.x + 478, s0.y + 1082, 28, 10, 9, 'm');
  spark(a, s0.x + 520, s0.y + 1132, 13, -8, 6, 'm');
  spark(a, s1.x + 214, s1.y + 1206, 24, -10, 8, 'm');
  spark(a, s1.x + 64, s1.y + 640, 18, 6, 7, 'm');
});

// A paper streamer thrown down a side margin: curls that loop over themselves, uneven and tighter at the tail.
function streamer(a, x, y0, y1, turns, phase, c) {
  const pts = [];
  const n = turns * 12;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const q = phase + (i / 12) * Math.PI * 2;
    const r = 20 - 9 * t + 2 * Math.sin(i * 0.9);
    const along = y0 + (y1 - y0) * (t + 0.07 * Math.sin(t * Math.PI * 3 + phase));
    pts.push([x + Math.sin(q) * r, along - Math.cos(q) * r * 2.1]);
  }
  a.line(curve(pts, 4), { w: 7, c });
}

// A party hat with a filled body behind its gel outline, so it shows on a pale wall and in the small preview.
function partyHat(a, { x, y, h, rot, body, stripes, flip = false }) {
  const b = doodleBox(DOODLES.partyHat);
  const k = h / b.h;
  const t = (rot * Math.PI) / 180;
  // The same placing as draw.js doodle() with anchor 'bottom'.
  const put = ([px, py]) => {
    const ux = (px - b.cx) * k * (flip ? -1 : 1);
    const uy = (py - b.cy) * k - (b.h * k) / 2;
    return [x + ux * Math.cos(t) - uy * Math.sin(t), y + ux * Math.sin(t) + uy * Math.cos(t)];
  };
  const cone = [[10, 119], [21, 92], [32, 66], [42, 39], [52, 14], [61, 38], [70, 62], [83, 90], [95, 117], [73, 124], [50, 127], [29, 124]];
  a.fill(cone.map(put), body, { wob: 0.4 });
  a.doodle('partyHat', { x, y, h, rot, flip, anchor: 'bottom', roles: { m: stripes } });
}

// The hats sit right of each turn tag, each worn at its own angle. relay3x3 lists its slots column by column,
// three to a person, so `slot` is that person's top photo.
const partyHats = [
  { slot: 0, fx: 0.73, h: 180, rot: 13, body: 'm', stripes: 'w' },
  { slot: 3, fx: 0.69, h: 166, rot: -9, body: 's', stripes: 'w', flip: true },
  { slot: 6, fx: 0.75, h: 186, rot: 7, body: 'm', stripes: 's' },
];
const wearHat = ({ slot, fx, ...hat }) => (a, L) => {
  const s = L.slots[slot];
  partyHat(a, { ...hat, x: s.x + s.w * fx, y: s.y + s.h * 0.24 });
};

// Three homes, nine photos, one party: a hat on top of each column, streamers down the sides, bursts where the
// photos meet.
const partyRoom = (a, L) => {
  const [a0, a1, a2, b0, b1, b2, c0, c1, c2] = L.slots;
  wearHat(partyHats[0])(a, L);

  streamer(a, 27, a0.y + 8, a0.y + 450, 5, 0.4, 'm');
  streamer(a, 28, a2.y + 110, a2.y + 400, 3, 2.2, 's');
  streamer(a, L.width - 28, c0.y + 170, c0.y + 770, 6, 1.6, 's');
  streamer(a, L.width - 27, c2.y + 270, c2.y + 540, 3, 3.5, 'm');

  const g1 = (a0.x + a0.w + b0.x) / 2;
  const g2 = (b0.x + b0.w + c0.x) / 2;
  const r1 = (a0.y + a0.h + a1.y) / 2;
  const r2 = (a1.y + a1.h + a2.y) / 2;
  // The second burst stays inside its photo, so no stray rays are left in an empty gap.
  a.doodle('fireB', { x: c1.x + 78, y: c1.y + 80, w: 140, rot: -22 });
  a.doodle('burst', { x: a2.x + 72, y: a2.y + a2.h - 78, w: 122, rot: -12 });
  a.doodle('fireC', { x: c2.x + c2.w - 74, y: c2.y + c2.h - 84, w: 150, rot: 30 });
  a.doodle('burst', { x: b0.x + 56, y: b0.y + b0.h - 62, w: 90, rot: 24 });
  spark(a, a0.x + a0.w - 40, a0.y + 186, 17, -8, 6);
  spark(a, b0.x + b0.w - 46, b0.y + 58, 24, 10, 8);
  spark(a, c0.x + c0.w - 48, c0.y + 208, 14, -4, 6);
  spark(a, b2.x + 50, b2.y + b2.h - 56, 28, 6, 9);
  spark(a, b2.x + 100, b2.y + b2.h - 30, 12, -10, 6);
  spark(a, a1.x + 44, a1.y + a1.h - 66, 19, -6, 7);
  a.doodle('heartFill', { x: b1.x + b1.w - 56, y: b1.y + b1.h - 58, w: 64, rot: -14 });

  // Confetti thrown into the gaps, in clumps.
  confetti(a, [
    [g1 - 3, a0.y + 270, 32, 72, 'g'],
    [g1 + 4, a0.y + 338, 24, 118, 's'],
    [g1, a1.y + 420, 30, 94, 'm'],
    [g2 + 2, a0.y + 450, 34, 60, 's'],
    [g2 - 4, a0.y + 522, 22, 104, 'g'],
    [g1 + 2, a2.y + 180, 30, 80, 's'],
    [g2, a1.y + 150, 28, 100, 'm'],
    [a0.x + 150, r1 - 1, 30, 10, 's'],
    [a0.x + 218, r1 + 2, 22, -16, 'g'],
    [a0.x + 372, r2, 32, -8, 'm'],
    [b0.x + 330, r1 - 1, 28, 14, 'g'],
    [b0.x + 196, r2 + 1, 30, -12, 's'],
    [c0.x + 250, r1, 32, 8, 'm'],
    [c0.x + 316, r1 + 2, 22, -18, 'g'],
  ]);
};

// A hat pokes out above its photo, so each waits for that photo; the big burst between the first two columns
// waits for the four photos around it (half a burst read as a scrap).
ART['ny-relay-party-3x3'] = withWhole(
  partyRoom,
  [wearHat(partyHats[1]), [3]],
  [wearHat(partyHats[2]), [6]],
  [(a, L) => {
    const [, a1, a2, b0] = L.slots;
    a.doodle('fire', { x: (L.slots[0].x + L.slots[0].w + b0.x) / 2 + 2, y: (a1.y + a1.h + a2.y) / 2 - 4, w: 240, rot: 14 });
  }, [1, 2, 4, 5]],
);

export default ART;
