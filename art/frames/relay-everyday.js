// Everyday relay frames added 23 Dec 2569 (more choice for 2, 3 and 4 people shooting apart).
// Same rules as index.js: art stays at the edges and corners of each photo, never on the footer or a name
// label; words go through a.words; colours are palette roles only. The top-left corner of each person's
// first photo stays clear, because the waiting sheet puts that person's turn tag there.
// Each entry is ART[id] for the frame of that id in js/packs/everyday.js.
import copy from '../../js/copy.js';
import { frameDrawing, curve } from './draw.js';
import { at, dateStamp, spark } from './kit.js';

const ART = {};

// One roll of film shared by three homes: holes down both edges, edge numbers, the orange date stamp.
ART['day-film-relay-3x2'] = frameDrawing((a, L) => {
  a.bg();
  for (let y = 22; y + 34 < L.height - 10; y += 66) {
    a.roundRect(14, y, 24, 34, 6, 'h');
    a.roundRect(L.width - 14 - 24, y, 24, 34, 6, 'h');
  }
  const nums = copy.frameWords.film;
  const n = (i) => nums[i % nums.length];
  const firsts = L.slots.filter((s, i) => i % L.perPerson === 0);
  // The printed edge of the film: a number with its little arrow above each column, and again under the sheet.
  const mark = (x, y, i) => {
    a.fill([[x, y - 11], [x + 22, y + 1], [x, y + 12]], 's', { wob: 0.4 });
    a.words(n(i), { x: x + 30, y: y - 19, w: 90, h: 38 }, { c: 's', maxPx: 34, align: 'left' });
  };
  firsts.forEach((s, i) => mark(s.x + [34, 196, 88][i], 29, i));
  mark(firsts[0].x + 268, L.height - 29, 3);
  mark(firsts[2].x + 310, L.height - 29, 4);
  // Frame numbers in the thin gap between the two rows.
  firsts.forEach((s, i) => {
    a.words(n(i + 1), { x: s.x + s.w * [0.72, 0.08, 0.6][i], y: s.y + s.h + 1, w: 90, h: 22 }, { c: 's', maxPx: 22, align: 'left' });
  });
  a.over();
  // A loose red grease-pencil ring round one edge number, the way a keeper is marked on a contact sheet.
  const rx = firsts[1].x + 196 + 56;
  a.line(curve([[rx + 46, 16], [rx - 8, 13], [rx - 70, 21], [rx - 72, 38], [rx - 20, 52], [rx + 50, 46], [rx + 68, 30], [rx + 38, 17], [rx + 2, 14]]), { w: 5, c: 'm', shadow: false });
  const [s0, s1, s2, , s4, s5] = L.slots;
  spark(a, ...at(s0, 0.86, 0.09), 30, 8, 8);
  spark(a, ...at(s0, 0.93, 0.17), 12, -6, 6);
  a.doodle('heart', { x: s1.x + 70, y: s1.y + s1.h * 0.92, w: 72, rot: -12 });
  spark(a, s1.x + 134, s1.y + s1.h * 0.95, 14, 8, 6);
  a.doodle('heart', { x: s2.x + s2.w * 0.84, y: s2.y + s2.h * 0.1, w: 70, rot: 12 });
  a.doodle('heart', { x: s2.x + s2.w * 0.95, y: s2.y + s2.h * 0.175, w: 34, rot: -14 });
  a.doodle('sparkOne', { x: s4.x + s4.w * 0.9, y: s4.y + s4.h * 0.08, w: 54, rot: 10 });
  a.words(dateStamp, { x: s5.x + s5.w * 0.4, y: s5.y + s5.h * 0.88, w: s5.w * 0.55, h: s5.h * 0.08 }, { c: 's', maxPx: 52, align: 'right' });
}, { dateInPhoto: true }); // the stamp is the only date on this sheet (compose.js leaves the footer date out)

// Pearls strung by hand: no two quite the same size, each with its little shine.
function pearls(a, pts, n, r) {
  const path = curve(pts);
  const sizes = [1, 0.82, 1.12, 0.94, 0.76, 1.05];
  a.along(path, Array.from({ length: n }, (_, i) => (i + 0.5) / n)).forEach((p, i) => {
    const rr = r * sizes[i % sizes.length];
    a.dot(p.x, p.y, rr, 'w');
    a.dot(p.x - rr * 0.32, p.y - rr * 0.34, rr * 0.26, 'h');
  });
}

// Four friends, four different stones: a round brilliant, a heart, a tall drop and a square step cut.
ART['day-gems-relay-4x1'] = frameDrawing((a, L) => {
  const [p0, p1, p2, p3] = L.slots;
  // Brilliant.
  a.doodle('gem', { x: p0.x + p0.w * 0.83, y: p0.y + p0.h * 0.11, w: 176, rot: 13 });
  spark(a, ...at(p0, 0.66, 0.07), 17, -6, 7);
  spark(a, ...at(p0, 0.94, 0.23), 11, 8, 6, 'm');
  // Heart cut: the outline, a smaller heart for the flat top, and facets running out to the edge.
  const hx = p1.x + p1.w * 0.81;
  const hy = p1.y + p1.h * 0.115;
  a.doodle('heart', { x: hx, y: hy, w: 158, rot: -11 });
  a.doodle('heart', { x: hx - 3, y: hy - 4, w: 74, rot: -11 });
  for (const [x0, y0, x1, y1] of [[-34, -16, -70, -38], [27, -28, 57, -59], [-30, 10, -58, 26], [31, 0, 68, -2], [-4, 30, 14, 69]]) {
    a.line([[hx + x0, hy + y0], [hx + x1, hy + y1]], { w: 6 });
  }
  spark(a, hx + 108, hy - 52, 24, 10, 8);
  spark(a, hx - 104, hy + 50, 12, -8, 6, 'm');
  // Tall drop.
  a.doodle('gemTall', { x: p2.x + p2.w * 0.86, y: p2.y + p2.h * 0.125, h: 180, rot: -14 });
  spark(a, ...at(p2, 0.72, 0.065), 21, 6, 7);
  spark(a, ...at(p2, 0.955, 0.235), 13, -10, 6);
  // Square step cut, two rings with their corners joined.
  const sx = p3.x + p3.w * 0.82;
  const sy = p3.y + p3.h * 0.115;
  const turn = (15 * Math.PI) / 180;
  const put = ([x, y]) => [sx + x * Math.cos(turn) - y * Math.sin(turn), sy + x * Math.sin(turn) + y * Math.cos(turn)];
  const outer = [[-42, -68], [40, -70], [70, -40], [68, 41], [40, 70], [-41, 68], [-70, 39], [-68, -42]];
  const inner = [[-21, -36], [20, -37], [37, -21], [36, 20], [21, 37], [-22, 36], [-37, 21], [-36, -22]];
  a.line([...outer, outer[0], [-24, -70]].map(put), { w: 9 });
  a.line([...inner, inner[0]].map(put), { w: 7 });
  outer.forEach((q, i) => a.line([q, inner[i]].map(put), { w: 6 }));
  spark(a, sx - 110, sy - 34, 19, -6, 7);
  spark(a, sx + 92, sy + 80, 14, 12, 6, 'm');
  // A short strand in one bottom corner, a longer one in the opposite corner; both stop above the labels.
  pearls(a, [[p0.x - 20, p0.y + p0.h * 0.73], [p0.x + p0.w * 0.08, p0.y + p0.h * 0.9], [p0.x + p0.w * 0.25, p0.y + p0.h - 14]], 11, 12);
  pearls(a, [[p3.x + p3.w - 6, p3.y + p3.h * 0.64], [p3.x + p3.w * 0.9, p3.y + p3.h * 0.89], [p3.x + p3.w * 0.64, p3.y + p3.h - 16]], 16, 12);
  spark(a, ...at(p0, 0.34, 0.91), 18, 8, 7);
  spark(a, ...at(p1, 0.93, 0.88), 26, -8, 8);
  spark(a, ...at(p2, 0.09, 0.9), 22, 6, 8);
});

// Korean minimal for two homes: rounded photos, a pencil line round the print and one heart each.
ART['day-korean-relay-2x4'] = frameDrawing(
  (a, L) => {
    a.bg();
    // Four separate strokes, each pressing at one end and lifting at the other, the corners not quite meeting.
    const W = L.width;
    const H = L.height;
    const side = (pts) => a.line(curve(pts, 14), { w: 7, c: 'g', shadow: false });
    side([[34, 21, 0.5], [W * 0.4, 25, 1.25], [W * 0.75, 19, 1], [W - 8, 23, 0.6]]);
    side([[W - 24, 10, 0.6], [W - 19, H * 0.38, 1.3], [W - 25, H * 0.7, 0.9], [W - 21, H - 30, 0.5]]);
    side([[W - 36, H - 19, 0.7], [W * 0.5, H - 24, 1.2], [12, H - 18, 0.55]]);
    side([[20, H - 8, 0.5], [24, H * 0.6, 1.15], [18, H * 0.25, 1], [23, 38, 0.6]]);
    a.over();
    const first = L.slots[0];
    const last = L.slots[L.slots.length - 1];
    a.doodle('heartDot', { x: first.x + first.w - 72, y: first.y + 62, w: 120, rot: 12 });
    spark(a, first.x + first.w - 156, first.y + 34, 18, -6, 7);
    a.doodle('heart', { x: last.x + 80, y: last.y + last.h - 80, w: 130, rot: -13 });
    spark(a, last.x + 180, last.y + last.h - 40, 22, 8, 7);
  },
  { slotRadius: 14 },
);

// Two best friends: a crown each, one string of beads between their strips, a bow low on each side.
ART['day-crown-relay-2x3'] = frameDrawing((a, L) => {
  const tops = [0, 1].map((p) => L.slots.find((s) => s.person === p));
  const lows = [0, 1].map((p) => L.slots.filter((s) => s.person === p).pop());
  const [t0, t1] = tops;
  const [b0, b1] = lows;
  a.doodle('crown', { x: t0.x + t0.w * 0.66, y: t0.y + t0.h * 0.115, w: 188, rot: -11 });
  a.doodle('crown', { x: t1.x + t1.w * 0.6, y: t1.y + t1.h * 0.105, w: 160, rot: 9, flip: true });
  spark(a, ...at(t0, 0.9, 0.08), 26, 8, 8);
  spark(a, ...at(t0, 0.94, 0.19), 11, -6, 6, 'm');
  spark(a, ...at(t1, 0.79, 0.19), 17, 6, 7);
  spark(a, ...at(t1, 0.9, 0.09), 12, -10, 6, 'm');
  // The string keeps inside the gap, so it stays whole while the second strip is still waiting.
  const mid = (t0.x + t0.w + t1.x) / 2;
  const string = curve([[mid - 2, 14], [mid + 5, 330], [mid - 5, 700], [mid + 4, 1040], [mid - 4, 1420], [mid + 5, 1730], [mid - 1, b0.y + b0.h + 6]], 10);
  a.line(string, { w: 3.5 });
  const radii = [11, 8, 12.5, 9, 7.5];
  // Strung by hand: some beads sit close, some have slid apart.
  a.along(string, Array.from({ length: 56 }, (_, i) => (i + 0.5 + 0.22 * Math.sin(i * 2.3) + 0.12 * Math.sin(i * 0.7)) / 56)).forEach((p, i) => {
    if (Math.abs(p.y - 690) < 40) return; // room for the little heart
    a.dot(p.x, p.y, radii[i % radii.length], i % 7 === 3 || i % 11 === 5 ? 'm' : 'g');
  });
  a.doodle('heartFill', { x: mid, y: 690, w: 34, rot: -8 });
  a.doodle('bowGloss', { x: b0.x + 88, y: b0.y + b0.h - 62, w: 150, rot: -15 });
  a.doodle('bow', { x: b1.x + b1.w - 76, y: b1.y + b1.h - 62, w: 132, rot: 13, roles: { g: 'm' } });
  spark(a, ...at(b0, 0.34, 0.95), 14, 8, 6);
  spark(a, ...at(b1, 0.93, 0.7), 20, -8, 7);
});

// A paper cup with a pale body, so it reads over any photo. Returns where the string leaves its bottom.
function phoneCup(a, x, y, h, rot) {
  const s = h / 66;
  const c = Math.cos((rot * Math.PI) / 180);
  const sn = Math.sin((rot * Math.PI) / 180);
  const put = (px, py) => [x + (px - 26) * s * c - (py - 31) * s * sn, y + (px - 26) * s * sn + (py - 31) * s * c];
  a.fill([put(1, 4), put(5, 34), put(9, 63), put(26, 64), put(43, 63), put(47, 34), put(51, 4), put(26, 1)], 'p', { wob: 0.4 });
  a.doodle('cup', { x, y, h, rot });
  return put(26, 64);
}

// Three homes on a paper-cup telephone: a line across each gap, hearts travelling down it.
ART['day-cups-relay-3x1'] = frameDrawing((a, L) => {
  const [s0, s1, s2] = L.slots;
  const g1 = (s0.x + s0.w + s1.x) / 2;
  const g2 = (s1.x + s1.w + s2.x) / 2;
  const to = (s, fx, fy) => ({ x: s.x + s.w * fx, y: s.y + s.h * fy });
  const p = to(s0, 0.83, 0.115);
  const q = to(s1, 0.125, 0.245);
  const r = to(s1, 0.835, 0.09);
  const t = to(s2, 0.12, 0.245);
  const P = phoneCup(a, p.x, p.y, 118, -137);
  const Q = phoneCup(a, q.x, q.y, 108, 141);
  const R = phoneCup(a, r.x, r.y, 104, -146);
  const T = phoneCup(a, t.x, t.y, 116, 134);
  // Each line is drawn in two halves that meet in the gap, so a half stays with its own caller while the
  // other end is still waiting.
  const half = (pts) => a.line(curve(pts, 8), { w: 6.5 });
  const m1 = [g1, s0.y + 212];
  const m2 = [g2, s0.y + 236];
  half([P, [P[0] + 30, P[1] + 34], [g1 - 17, m1[1] - 36], m1]);
  half([m1, [g1 + 24, m1[1] + 40], [Q[0] - 28, Q[1] + 6], Q]);
  half([R, [R[0] + 30, R[1] + 30], [g2 - 17, m2[1] - 34], m2]);
  half([m2, [g2 + 22, m2[1] + 46], [T[0] - 28, T[1] + 8], T]);
  // The heart in each gap hangs with the caller on its left.
  a.doodle('heartDot', { x: g1 - 8, y: m1[1] + 6, w: 33, rot: -10 });
  a.doodle('heartDot', { x: g2 - 8, y: m2[1] + 4, w: 32, rot: 12 });
  a.doodle('heart', { x: g1 - 52, y: m1[1] + 92, w: 36, rot: 14 });
  a.doodle('heart', { x: g2 - 46, y: m2[1] + 118, w: 28, rot: -12 });
  // Ringing marks by two of the cups.
  for (const [x0, y0, x1, y1] of [[-96, 10, -122, 6], [-88, 44, -112, 58], [-62, 70, -72, 96]]) a.line([[p.x + x0, p.y + y0], [p.x + x1, p.y + y1]], { w: 6 });
  spark(a, r.x + 62, r.y + 66, 16, 8, 6);
  // Down low, a different little thing for each.
  a.doodle('heart', { x: s0.x + 66, y: s0.y + s0.h - 74, w: 84, rot: -14 });
  a.doodle('heart', { x: s0.x + 138, y: s0.y + s0.h - 36, w: 36, rot: 10 });
  spark(a, s1.x + s1.w - 52, s1.y + s1.h - 70, 26, -8, 8);
  spark(a, s1.x + s1.w - 100, s1.y + s1.h - 34, 11, 10, 6);
  a.doodle('heartFill', { x: s2.x + s2.w - 62, y: s2.y + s2.h - 72, w: 74, rot: 12 });
});

// Four homes, four hearts: a filled one, a linked pair, one with an arrow through it and one on a balloon string.
ART['day-hearts-relay-4x2'] = frameDrawing((a, L) => {
  const tops = [0, 1, 2, 3].map((p) => L.slots.find((s) => s.person === p));
  const lows = [0, 1, 2, 3].map((p) => L.slots.filter((s) => s.person === p).pop());
  const [t0, t1, t2, t3] = tops;
  const [b0, b1, b2, b3] = lows;
  const pt = (s, fx, fy) => ({ x: s.x + s.w * fx, y: s.y + s.h * fy });

  // 1: plump and filled, a little one beside it.
  const h0 = pt(t0, 0.79, 0.11);
  a.doodle('heartFill', { ...h0, w: 132, rot: 13 });
  a.doodle('heart', { x: h0.x + 58, y: h0.y + 80, w: 44, rot: -12 });
  spark(a, h0.x - 84, h0.y - 26, 15, -6, 6);
  // 2: a pair hooked into each other, one in red.
  const h1 = pt(t1, 0.72, 0.105);
  a.doodle('heart', { x: h1.x - 30, y: h1.y - 4, w: 98, rot: -16 });
  a.doodle('heart', { x: h1.x + 36, y: h1.y + 18, w: 80, rot: 14, roles: { g: 'm' } });
  spark(a, h1.x + 84, h1.y - 36, 18, 8, 7, 'm');
  // 3: an arrow through it, in at the low left and out at the high right.
  const h2 = pt(t2, 0.74, 0.12);
  a.doodle('heart', { ...h2, w: 108, rot: 8 });
  a.line([[h2.x - 100, h2.y + 40], [h2.x - 45, h2.y + 20]], { w: 9 });
  a.line([[h2.x + 40, h2.y - 16], [h2.x + 70, h2.y - 28], [h2.x + 94, h2.y - 39]], { w: 9 });
  a.line([[h2.x + 70, h2.y - 48], [h2.x + 96, h2.y - 40], [h2.x + 82, h2.y - 14]], { w: 9 });
  a.line([[h2.x - 98, h2.y + 16], [h2.x - 80, h2.y + 33], [h2.x - 88, h2.y + 60]], { w: 7 });
  // 4: a heart balloon, its string wandering down the right edge.
  const h3 = pt(t3, 0.77, 0.095);
  a.doodle('heartFill', { ...h3, w: 104, rot: -9, roles: { m: 'p' } });
  a.line(curve([[h3.x + 6, h3.y + 48], [h3.x + 26, h3.y + 96], [h3.x + 12, h3.y + 150], [h3.x + 46, h3.y + 204], [h3.x + 34, h3.y + 268]], 8), { w: 5.5 });
  a.doodle('heartDot', { x: h3.x - 82, y: h3.y + 22, w: 30, rot: -18 });

  // Down low: hearts in passing, and the one swirl.
  a.doodle('heart', { x: b0.x + 50, y: b0.y + b0.h - 56, w: 66, rot: -14, roles: { g: 'm' } });
  a.doodle('heartDot', { x: b0.x + 108, y: b0.y + b0.h - 30, w: 28, rot: 12 });
  a.doodle('swirl', { x: b1.x + b1.w - 98, y: b1.y + b1.h - 46, w: 150, rot: -12 });
  a.doodle('heartDot', { x: b1.x + b1.w - 26, y: b1.y + b1.h - 92, w: 34, rot: 16 });
  spark(a, b2.x + 46, b2.y + b2.h - 52, 25, 8, 8);
  spark(a, b2.x + 90, b2.y + b2.h - 24, 10, -8, 6, 'm');
  a.doodle('heartFill', { x: b3.x + b3.w - 56, y: b3.y + b3.h - 58, w: 72, rot: 11 });
});

export default ART;
