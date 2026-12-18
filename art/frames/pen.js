// The white gel pen of look 5 (ตู้เกาหลีวาดเล่น), ported from design-refs/kbooth/src/pen.cjs for the app.
// Every doodle is a list of hand-placed centre lines; this file turns a centre line into a filled
// outline with uneven pressure, a little tremor and a thinner tail where the pen lifts, the way a
// 0.8 mm white gel pen behaves on a glossy booth print. Nothing here is random: the same points give
// the same outline on every phone, so a frame looks the same for everyone in a relay.
//
// Pure and DOM-free. Outlines are arrays of [x, y]; fillOutline() draws one on a canvas context.

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/** Smooth value noise in -1..1. */
export function vnoise(x, seed) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hash(i * 1.7 + seed * 31.3);
  const b = hash((i + 1) * 1.7 + seed * 31.3);
  return (a + (b - a) * u) * 2 - 1;
}

export { hash };

/** Catmull-Rom through the points; a point may carry a pressure as its third value. */
function spline(pts, closed) {
  const P = pts.map((p) => [p[0], p[1], p[2] ?? 1]);
  const n = P.length;
  const out = [];
  const get = (i) => (closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    const d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(2, Math.ceil(d / 2));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a, b, c, e) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - e) * t2 + (-a + 3 * b - 3 * c + e) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1]), p1[2] + (p2[2] - p1[2]) * t]);
    }
  }
  if (!closed) out.push([...P[n - 1]]);
  return out;
}

function resample(S, step) {
  const L = [0];
  for (let i = 1; i < S.length; i++) L.push(L[i - 1] + Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]));
  const T = L[L.length - 1] || 1;
  const n = Math.max(3, Math.round(T / step));
  const out = [];
  let j = 1;
  for (let k = 0; k <= n; k++) {
    const s = (T * k) / n;
    while (j < L.length - 1 && L[j] < s) j++;
    const a = S[j - 1] || S[0];
    const b = S[j] || S[0];
    const seg = L[j] - L[j - 1] || 1;
    const t = Math.min(1, Math.max(0, (s - L[j - 1]) / seg));
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, s]);
  }
  return { pts: out, T };
}

/**
 * Open stroke -> closed outline.
 * @param {Array<[number, number, number?]>} pts centre line (x, y, pressure)
 * @param {{w?: number, wob?: number, ts?: number, te?: number, seed?: number, unit?: number}} o
 *   w pen width, wob tremor, ts/te start/end taper lengths, all in the points' units; `unit` scales the
 *   tremor wavelength and sampling step with the pen (1 = a 10-unit pen).
 */
export function pen(pts, o = {}) {
  const unit = o.unit ?? 1;
  const W = o.w ?? 10 * unit;
  const seed = o.seed ?? pts[0][0] * 0.37 + pts[0][1] * 0.71 + pts.length * 1.3;
  if (pts.length === 1) return circle(pts[0][0], pts[0][1], W / 2, 8, seed, 0.1);
  const { pts: P, T } = resample(spline(pts, false), (o.step ?? 2.4) * unit);
  const n = P.length;
  const wob = o.wob ?? 0.75 * unit;
  const N = P.map((p, i) => {
    const a = P[Math.max(0, i - 1)];
    const b = P[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });
  const C = P.map((p, i) => {
    const off = wob * (vnoise(p[3] / (34 * unit), seed) + 0.45 * vnoise(p[3] / (9 * unit), seed + 3));
    return [p[0] + N[i][0] * off, p[1] + N[i][1] * off];
  });
  const ts = o.ts ?? 9 * unit;
  const te = o.te ?? 18 * unit;
  const Wd = P.map((p) => {
    const s = p[3];
    let f = 1;
    if (s < ts) f = 0.82 + 0.18 * (s / ts);
    if (T - s < te) f *= 0.42 + 0.58 * Math.pow(Math.max(0, T - s) / te, 0.8);
    const v = 1 + 0.2 * vnoise(s / (44 * unit), seed + 7) + 0.07 * vnoise(s / (6 * unit), seed + 11);
    return Math.max(0.5 * unit, W * p[2] * f * v) / 2;
  });
  const left = C.map((c, i) => [c[0] + N[i][0] * Wd[i], c[1] + N[i][1] * Wd[i]]);
  const right = C.map((c, i) => [c[0] - N[i][0] * Wd[i], c[1] - N[i][1] * Wd[i]]);
  const cap = (c, r, a0, k) => {
    const out = [];
    for (let i = 1; i < k; i++) {
      const a = a0 - (i * Math.PI) / k;
      out.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]);
    }
    return out;
  };
  const e = n - 1;
  const endCap = cap(C[e], Wd[e], Math.atan2(N[e][1], N[e][0]), 5);
  const startCap = cap(C[0], Wd[0], Math.atan2(-N[0][1], -N[0][0]), 5);
  return [...left, ...endCap, ...right.reverse(), ...startCap];
}

/** Closed filled shape through hand-placed points (marker fills, glossy sticker parts, dots). */
export function blob(pts, o = {}) {
  const unit = o.unit ?? 1;
  const seed = o.seed ?? pts[0][0] * 0.29 + pts.length;
  const { pts: P } = resample(spline(pts, true), (o.step ?? 3) * unit);
  const wob = o.wob ?? 0.9 * unit;
  const cx = P.reduce((a, p) => a + p[0], 0) / P.length;
  const cy = P.reduce((a, p) => a + p[1], 0) / P.length;
  return P.slice(0, -1).map((p) => {
    const dx = p[0] - cx;
    const dy = p[1] - cy;
    const l = Math.hypot(dx, dy) || 1;
    const off = wob * vnoise(p[3] / (20 * unit), seed);
    return [p[0] + (dx / l) * off, p[1] + (dy / l) * off];
  });
}

/** Points around a slightly uneven circle (k points, radius jitter j). */
export function circlePts(cx, cy, r, k = 9, seed = 1, j = 0.08) {
  const out = [];
  for (let i = 0; i < k; i++) {
    const a = (i / k) * Math.PI * 2;
    const rr = r * (1 + (hash(seed + i) - 0.5) * j);
    out.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return out;
}

/** A small filled dot as an outline. */
export function circle(cx, cy, r, k = 8, seed = 1, j = 0.1) {
  return blob(circlePts(cx, cy, r, k, seed, j), { wob: r * 0.06, step: Math.max(0.5, r / 4) });
}

/** Scale, rotate (degrees, around 0,0 after scaling) and move a point list. Pressure is kept. */
export function tr(pts, dx = 0, dy = 0, s = 1, rot = 0, flip = false) {
  const c = Math.cos((rot * Math.PI) / 180);
  const sn = Math.sin((rot * Math.PI) / 180);
  return pts.map((p) => {
    const x = p[0] * s * (flip ? -1 : 1);
    const y = p[1] * s;
    return [dx + x * c - y * sn, dy + x * sn + y * c, p[2] ?? 1];
  });
}

/** A four-arm hand sparkle around (cx, cy) with radius r, as a centre line. */
export function sparkPts(cx, cy, r, rot = 0) {
  const b = [[0.02, -1.14], [0.15, -0.2], [0.84, -0.04], [0.2, 0.15], [0.03, 0.96], [-0.17, 0.2], [-0.78, 0.05], [-0.15, -0.12], [0.07, -1.02]];
  return tr(b, cx, cy, r, rot);
}

/** Fills one outline with quadratic curves through the midpoints (soft corners, like ink). */
export function fillOutline(ctx, Q) {
  const n = Q.length;
  if (n < 3) return;
  const mx = (a, b) => (a[0] + b[0]) / 2;
  const my = (a, b) => (a[1] + b[1]) / 2;
  ctx.beginPath();
  ctx.moveTo(mx(Q[n - 1], Q[0]), my(Q[n - 1], Q[0]));
  for (let i = 0; i < n; i++) {
    const p = Q[i];
    const q = Q[(i + 1) % n];
    ctx.quadraticCurveTo(p[0], p[1], mx(p, q), my(p, q));
  }
  ctx.closePath();
  ctx.fill();
}
