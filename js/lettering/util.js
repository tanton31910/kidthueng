// Lettering maths, ported from design-refs/fonts/engine/util.cjs (the engine the President's lettering pick
// 1 เจลขาววาดเล่น was drawn with) to a browser ES module. Integer hash, so the same text draws the same
// letters on every phone (both phones of a relay agree). DOM-free.


// Integer hash of a number -> [0, 1). Exact on every JS engine (no Math.sin).
export function hash(v) {
  let h = Math.round(v * 1009) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
// Smooth 1-D value noise in [-1, 1].
export function vnoise(x, seed) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  const a = hash(i * 1.7 + seed * 31.3), b = hash((i + 1) * 1.7 + seed * 31.3);
  return (a + (b - a) * u) * 2 - 1;
}
// Catmull-Rom spline through hand-placed points [x, y, pressure?]; returns dense points [x, y, p].
export function spline(pts, closed = false) {
  const P = pts.map((p) => [p[0], p[1], p[2] ?? 1]);
  const n = P.length, out = [];
  if (n === 1) return [[...P[0]], [P[0][0] + 0.01, P[0][1] + 0.01, P[0][2]]];
  const get = (i) => (closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(2, Math.ceil(d / 2));
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, e) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - e) * t2 + (-a + 3 * b - 3 * c + e) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1]), p1[2] + (p2[2] - p1[2]) * t]);
    }
  }
  if (!closed) out.push([...P[n - 1]]);
  return out;
}
// Even spacing along a dense line; each point gets its arc length as a 4th value.
export function resample(S, step) {
  const L = [0];
  for (let i = 1; i < S.length; i++) L.push(L[i - 1] + Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]));
  const T = L[L.length - 1] || 1, n = Math.max(3, Math.round(T / step)), out = [];
  let j = 1;
  for (let k = 0; k <= n; k++) {
    const s = (T * k) / n;
    while (j < L.length - 1 && L[j] < s) j++;
    const a = S[j - 1], b = S[j], seg = L[j] - L[j - 1] || 1, t = Math.min(1, Math.max(0, (s - L[j - 1]) / seg));
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, s]);
  }
  return { pts: out, T };
}
export function bboxOf(points, pad = 0) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of points) { if (p[0] < x0) x0 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[0] > x1) x1 = p[0]; if (p[1] > y1) y1 = p[1]; }
  return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
}
