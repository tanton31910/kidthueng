// The gel pen of the lettering, ported from design-refs/fonts/engine/pens.cjs (gel): a centre line becomes a
// filled outline with pressure (thicker where the pen presses, thinner where it lifts), a little tremor and a
// thin tail. Same maths as the engine, but it returns point lists instead of SVG path strings, so canvas code
// can fill them. DOM-free.
import { hash, vnoise, spline, resample } from './util.js';

function dot(c, r, seed) {
  const Q = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const rr = r * (1 + (hash(seed + i) - 0.5) * 0.12);
    Q.push([c[0] + Math.cos(a) * rr, c[1] + Math.sin(a) * rr]);
  }
  return Q;
}

/** One centre line [[x, y, pressure?], ...] -> closed outline [[x, y], ...] (engine gelOutline). */
export function gelOutline(pts, o) {
  const W = o.w;
  const seed = o.seed ?? pts[0][0] * 0.37 + pts[0][1] * 0.71 + pts.length * 1.3;
  const len = pts.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
  if (pts.length === 1 || len < W * 0.6) return dot(pts[0], W * (o.dot ?? 0.62), seed);
  const { pts: P, T } = resample(spline(pts, false), o.step ?? 2.4);
  const n = P.length;
  const wob = o.wob ?? 0.75;
  const N = P.map((p, i) => {
    const a = P[Math.max(0, i - 1)];
    const b = P[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });
  const C = P.map((p, i) => {
    const off = wob * (vnoise(p[3] / 34, seed) + 0.45 * vnoise(p[3] / 9, seed + 3));
    return [p[0] + N[i][0] * off, p[1] + N[i][1] * off];
  });
  const ts = o.ts ?? 9;
  const te = o.te ?? 18;
  const press = o.press ?? 0.2;
  const tail = o.tail ?? 0.42;
  const Wd = P.map((p) => {
    const s = p[3];
    let f = 1;
    if (s < ts) f = 0.82 + 0.18 * (s / ts);
    if (T - s < te) f *= tail + (1 - tail) * Math.pow(Math.max(0, T - s) / te, 0.8);
    const v = 1 + press * vnoise(s / 44, seed + 7) + press * 0.35 * vnoise(s / 6, seed + 11);
    return Math.max(0.5, W * p[2] * f * v) / 2;
  });
  const left = C.map((c, i) => [c[0] + N[i][0] * Wd[i], c[1] + N[i][1] * Wd[i]]);
  const right = C.map((c, i) => [c[0] - N[i][0] * Wd[i], c[1] - N[i][1] * Wd[i]]);
  const cap = (c, r, a0, k) => {
    const q = [];
    for (let i = 1; i < k; i++) {
      const a = a0 - (i * Math.PI) / k;
      q.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]);
    }
    return q;
  };
  const e = n - 1;
  return [...left, ...cap(C[e], Wd[e], Math.atan2(N[e][1], N[e][0]), 5), ...right.reverse(), ...cap(C[0], Wd[0], Math.atan2(-N[0][1], -N[0][0]), 5)];
}

/** Fills outlines (in their own units) on a canvas context, scaled by `unit` and moved to (x, y). */
export function fillOutlines(ctx, outlines, x, y, unit) {
  ctx.beginPath();
  for (const Q of outlines) {
    const n = Q.length;
    if (n < 3) continue;
    const px = (p) => x + p[0] * unit;
    const py = (p) => y + p[1] * unit;
    const a = Q[n - 1];
    const b = Q[0];
    ctx.moveTo((px(a) + px(b)) / 2, (py(a) + py(b)) / 2);
    for (let i = 0; i < n; i++) {
      const p = Q[i];
      const q = Q[(i + 1) % n];
      ctx.quadraticCurveTo(px(p), py(p), (px(p) + px(q)) / 2, (py(p) + py(q)) / 2);
    }
    ctx.closePath();
  }
  ctx.fill('nonzero');
}

/** The same outlines as one SVG path string (for art made ahead of time, e.g. stickers). */
export function outlinesToPath(outlines, x = 0, y = 0, unit = 1) {
  const r = (v) => Math.round(v * 10) / 10;
  let d = '';
  for (const Q of outlines) {
    const n = Q.length;
    if (n < 3) continue;
    const P = Q.map((p) => [x + p[0] * unit, y + p[1] * unit]);
    const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const s = m(P[n - 1], P[0]);
    d += `M${r(s[0])} ${r(s[1])}`;
    for (let i = 0; i < n; i++) {
      const q = m(P[i], P[(i + 1) % n]);
      d += `Q${r(P[i][0])} ${r(P[i][1])} ${r(q[0])} ${r(q[1])}`;
    }
    d += 'Z';
  }
  return d;
}
