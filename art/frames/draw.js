// Drawing kit for frame art: places doodles (doodles.js) and hand lines on a sheet in sheet pixels,
// keeps the result, and paints it on a canvas with the frame's palette.
//
// A frame's art is built once per frame (the layout never changes) as two layers, `bg` (under the
// photos) and `over` (over the photos, under the caption and stickers). A layer holds shapes (gel-pen
// outlines, marker strokes, fills) and words. Words are never drawn here: they go through
// sheet-text.js drawSheetText, the one swappable lettering function (plan "Look on hold"; Task 13 puts
// the gel lettering behind it).
//
// The pen: a 10-unit gel line is 0.47% of the sheet's long side (about 11 px on a 2400 px sheet), a
// little bolder than the kbooth board's print so lines still read on a phone-sized preview; every frame
// is drawn with this one pen.
//
// Colour roles (palette keys from the frame, resolved from css/theme.css by compose.js):
//   g gel line -> palette.gel (falls back to ink)     m marker -> palette.marker (falls back to accent)
//   w shine    -> palette.shine (falls back to gel)    p paper  -> palette.paper
//   s stamp    -> palette.stamp (falls back to marker) h film hole -> palette.hole (falls back to soft)
// Gel lines over photos get a faint drop of palette.gelShadow when the frame has one, so white ink
// still shows on a white shirt (the board does the same).
//
// DOM-free at import.

import { pen, blob, circle, tr, fillOutline, hash } from './pen.js';
import { DOODLES, doodleBox } from './doodles.js';
import { drawSheetText } from '../../js/sheet-text.js';

/** Pen unit for a layout: 1 unit of a 10-unit pen, in sheet pixels. */
export function penUnit(L) {
  return Math.max(L.width, L.height) * 0.00047;
}

const boxes = new Map();
function boxOf(name) {
  if (!boxes.has(name)) {
    const items = DOODLES[name];
    if (!items) throw new Error(`no doodle "${name}"`);
    boxes.set(name, doodleBox(items));
  }
  return boxes.get(name);
}

/**
 * Collects the art of one frame. Methods add to the current layer (start: 'over'); call bg() or
 * over() to switch. Coordinates are sheet pixels.
 */
export function makeArt(L) {
  const k = penUnit(L);
  const layers = { bg: [], over: [] };
  let layer = layers.over;
  const shape = (Q, c, extra = {}) => {
    layer.push({ kind: 'shape', Q, c, op: extra.op ?? 1, shadow: extra.shadow ?? (c === 'g' || c === 'w') });
  };
  const art = {
    L,
    k,
    layers,
    bg() {
      layer = layers.bg;
      return art;
    },
    over() {
      layer = layers.over;
      return art;
    },
    /**
     * A doodle at (x, y): its centre, or its bottom middle with anchor 'bottom'. Size by w or h in sheet
     * pixels; rot in degrees; flip mirrors it; roles maps colour roles (e.g. {m: 's'} paints the marker
     * parts in stamp orange).
     */
    doodle(name, { x, y, w, h, rot = 0, flip = false, anchor = 'center', roles = {}, op } = {}) {
      const items = DOODLES[name];
      const b = boxOf(name);
      const s = w ? w / b.w : h / b.h;
      const oy = anchor === 'bottom' ? -(b.h * s) / 2 : 0;
      const c = Math.cos((rot * Math.PI) / 180);
      const sn = Math.sin((rot * Math.PI) / 180);
      const place = (px, py) => {
        const ux = (px - b.cx) * s * (flip ? -1 : 1);
        const uy = (py - b.cy) * s + oy;
        return [x + ux * c - uy * sn, y + ux * sn + uy * c];
      };
      const pts = (list) => list.map((p) => [...place(p[0], p[1]), p[2] ?? 1]);
      for (const it of items) {
        const role = roles[it.c] || it.c;
        if (it.k === 'pen') shape(pen(pts(it.pts), { w: it.w * k, unit: k }), role, { op });
        else if (it.k === 'mark') shape(pen(pts(it.pts), { w: it.w * s, unit: Math.max(s, 0.2), ts: 3 * s, te: 8 * s, wob: 1.3 * s }), role, { op: op ?? 0.94, shadow: false });
        else if (it.k === 'fill') shape(blob(pts(it.pts), { wob: (it.wob ?? 0.9) * s, unit: Math.max(s, 0.2) }), role, { op, shadow: false });
        else if (it.k === 'dot') {
          const [cx, cy] = place(it.x, it.y);
          shape(circle(cx, cy, Math.max(it.r * s, 0.9 * k), 8, cx * 0.37 + cy), role, { op });
        }
      }
      return art;
    },
    /** A hand line through the points (sheet pixels); w is in pen units (10 = the standard pen). */
    line(points, { w = 10, c = 'g', op, shadow } = {}) {
      shape(pen(points, { w: w * k, unit: k }), c, { op, shadow });
      return art;
    },
    /** A dashed hand line along the points: dashes of about `dash` px with `gap` px between. */
    dashed(points, { w = 8, c = 'g', dash = 34, gap = 22, op } = {}) {
      const P = densify(points, 2);
      let s = 0;
      let n = 0;
      const total = P[P.length - 1][2];
      while (s < total) {
        const len = dash * (0.8 + 0.4 * hash(n * 3.1 + 7));
        const seg = P.filter((p) => p[2] >= s && p[2] <= s + len).map((p) => [p[0], p[1]]);
        if (seg.length >= 2) shape(pen(seg, { w: w * k, unit: k, ts: 2 * k, te: 4 * k }), c, { op });
        s += len + gap * (0.85 + 0.3 * hash(n * 1.7 + 2));
        n++;
      }
      return art;
    },
    /** Round dots of radius r every `step` px along the points (pearls, bulbs of a light string). */
    beads(points, { r, step, c = 'w', shine = null } = {}) {
      const P = densify(points, 2);
      const total = P[P.length - 1][2];
      for (let s = step / 2; s < total; s += step) {
        const p = P.find((q) => q[2] >= s) || P[P.length - 1];
        shape(circle(p[0], p[1], r, 9, p[0] + p[1]), c);
        if (shine) shape(circle(p[0] - r * 0.35, p[1] - r * 0.35, r * 0.28, 6, p[0]), shine, { shadow: false });
      }
      return art;
    },
    /** Points along `points` (sheet pixels), every `fractions` of the way along (0..1). */
    along(points, fractions) {
      const P = densify(points, 2);
      const total = P[P.length - 1][2];
      return fractions.map((f) => {
        const s = f * total;
        const i = Math.max(1, P.findIndex((q) => q[2] >= s));
        const a = P[i - 1];
        const b = P[Math.min(i, P.length - 1)];
        return { x: b[0], y: b[1], angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI };
      });
    },
    /** A filled rounded rectangle (film holes, stamp paper); no wobble. */
    roundRect(x, y, w, h, r, c, { rot = 0, op } = {}) {
      const pts = [];
      const rr = Math.min(r, w / 2, h / 2);
      const corners = [
        [x + w - rr, y + rr, -90],
        [x + w - rr, y + h - rr, 0],
        [x + rr, y + h - rr, 90],
        [x + rr, y + rr, 180],
      ];
      for (const [cx, cy, a0] of corners) {
        for (let i = 0; i <= 3; i++) {
          const a = ((a0 + i * 30) * Math.PI) / 180;
          pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
        }
      }
      const mx = x + w / 2;
      const my = y + h / 2;
      shape(rot ? tr(pts.map((p) => [p[0] - mx, p[1] - my]), mx, my, 1, rot).map((p) => [p[0], p[1]]) : pts, c, { op, shadow: false });
      return art;
    },
    /**
     * A rectangle drawn by hand: four separate strokes that wobble a pixel or two and run a little past
     * the corners, the way a pen goes round a card. x, y, w, h in sheet pixels; seed varies the wobble.
     */
    handRect(x, y, w, h, { w: pw = 6, c = 'g', seed = 1, over = 6, shadow = false } = {}) {
      const j = (n) => (hash(seed * 13.7 + n) - 0.5) * 4;
      const sides = [
        [[x - over, y + j(1)], [x + w * 0.4, y + j(2)], [x + w * 0.7, y + j(3)], [x + w + over * 0.4, y + j(4)]],
        [[x + w + j(5), y - over * 0.3], [x + w + j(6), y + h * 0.45], [x + w + j(7), y + h * 0.8], [x + w + j(8), y + h + over]],
        [[x + w + over * 0.5, y + h + j(9)], [x + w * 0.55, y + h + j(10)], [x + w * 0.2, y + h + j(11)], [x - over * 0.6, y + h + j(12)]],
        [[x + j(13), y + h + over * 0.2], [x + j(14), y + h * 0.5], [x + j(15), y + h * 0.15], [x + j(16), y - over]],
      ];
      for (const side of sides) shape(pen(curve(side, 12), { w: pw * k, unit: k }), c, { shadow });
      return art;
    },
    /** A filled blob through hand points (sheet pixels). */
    fill(points, c = 'm', { wob = 1.5, op } = {}) {
      shape(blob(points, { wob: wob * k, unit: k }), c, { op, shadow: false });
      return art;
    },
    /** A dot (sheet pixels). */
    dot(x, y, r, c = 'g') {
      shape(circle(x, y, r, 8, x * 0.31 + y), c);
      return art;
    },
    /**
     * Words in a box, drawn by sheet-text.js drawSheetText at draw time. `text` is a string or
     * (opts) => string (for the year that follows the era switch). One line, shrinks to fit.
     */
    words(text, box, { c = 'g', maxPx = 72, minPx = 12, align = 'center', shadow = false } = {}) {
      layer.push({ kind: 'words', text, box, c, maxPx, minPx, align, shadow });
      return art;
    },
  };
  return art;
}

/** Points with cumulative length, every ~step px along a Catmull-Rom-free polyline. */
function densify(points, step) {
  const out = [[points[0][0], points[0][1], 0]];
  let acc = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const d = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.ceil(d / step));
    for (let j = 1; j <= n; j++) {
      out.push([ax + ((bx - ax) * j) / n, ay + ((by - ay) * j) / n, acc + (d * j) / n]);
    }
    acc += d;
  }
  return out;
}

/** A smooth curve through hand points as a dense polyline (for wires, strings and ribbons). */
export function curve(points, step = 6) {
  const out = [];
  const n = points.length;
  const get = (i) => points[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n - 1; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    const d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(2, Math.ceil(d / step));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a, b, c, e) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - e) * t2 + (-a + 3 * b - 3 * c + e) * t3);
      const pt = [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
      if (p1.length > 2 || p2.length > 2) pt.push((p1[2] ?? 1) + ((p2[2] ?? 1) - (p1[2] ?? 1)) * t); // pen pressure
      out.push(pt);
    }
  }
  out.push([...points[n - 1]]);
  return out;
}

function colourOf(role, p) {
  switch (role) {
    case 'g':
      return p.gel || p.ink;
    case 'm':
      return p.marker || p.accent;
    case 'w':
      return p.shine || p.gel || p.ink;
    case 'p':
      return p.paper;
    case 's':
      return p.stamp || p.marker || p.accent;
    case 'h':
      return p.hole || p.soft;
    case 'i':
      return p.ink;
    default:
      return p.ink;
  }
}

/** Paints one layer of a frame's art with the frame's resolved palette (opts.palette) and theme. */
export function paintLayer(ctx, list, o) {
  const p = o.palette;
  // On a waiting relay sheet (empty slots carry the invitation) art over an empty slot is left out, so the
  // turn marker and the invitation in it stay clear (Task 10 review: antlers over the camera mark).
  const waiting = Boolean(o.emptyText) && Array.isArray(o.filled);
  const skip = (it) => waiting && Array.isArray(it.slots) && it.slots.some((i) => o.filled[i] === false);
  ctx.save();
  if (p.gelShadow) {
    ctx.fillStyle = p.gelShadow;
    ctx.save();
    ctx.translate(list.shadowDx || 0, list.shadowDy || 0);
    for (const it of list) if (it.kind === 'shape' && it.shadow && !skip(it)) fillOutline(ctx, it.Q);
    ctx.restore();
  }
  for (const it of list) {
    if (skip(it)) continue;
    if (it.kind === 'shape') {
      ctx.globalAlpha = it.op;
      ctx.fillStyle = colourOf(it.c, p);
      fillOutline(ctx, it.Q);
      ctx.globalAlpha = 1;
    } else if (it.kind === 'words') {
      const text = typeof it.text === 'function' ? it.text(o) : it.text;
      if (!text) continue;
      const opts = {
        font: o.theme.fonts.caption,
        weight: o.theme.weights.caption,
        maxPx: it.maxPx,
        minPx: it.minPx,
        lineHeight: 1.45,
        maxLines: 1,
        align: it.align,
      };
      if (it.shadow && p.gelShadow) {
        const d = Math.max(1, it.maxPx * 0.04);
        drawSheetText(ctx, text, { ...it.box, x: it.box.x + d, y: it.box.y + d }, { ...opts, color: p.gelShadow });
      }
      drawSheetText(ctx, text, it.box, { ...opts, color: colourOf(it.c, p) });
    }
  }
  ctx.restore();
}

/**
 * Turns a builder function (art) => void into the frame's {drawBackground, drawOverlay}. The shapes are
 * built on first use for the layout and kept.
 */
export function frameDrawing(build, extra = {}) {
  let built = null;
  const get = (L) => {
    if (!built || built.L.id !== L.id) {
      const art = makeArt(L);
      build(art, L);
      const shadow = art.k * 1.4;
      for (const list of [art.layers.bg, art.layers.over]) {
        list.shadowDx = shadow * 0.6;
        list.shadowDy = shadow;
      }
      // Each shape and word knows the photo slots it reaches into, so a waiting relay sheet can leave an empty
      // slot clear for its turn tag and invitation (paintLayer).
      const touching = (x0, y0, x1, y1) =>
        L.slots.map((sl, i) => (x1 > sl.x + 2 && x0 < sl.x + sl.w - 2 && y1 > sl.y + 2 && y0 < sl.y + sl.h - 2 ? i : -1)).filter((i) => i >= 0);
      for (const list of [art.layers.bg, art.layers.over]) {
        for (const it of list) {
          if (it.kind === 'words') it.slots = touching(it.box.x, it.box.y, it.box.x + it.box.w, it.box.y + it.box.h);
          else {
            let x0 = Infinity;
            let y0 = Infinity;
            let x1 = -Infinity;
            let y1 = -Infinity;
            for (const q of it.Q) {
              if (q[0] < x0) x0 = q[0];
              if (q[0] > x1) x1 = q[0];
              if (q[1] < y0) y0 = q[1];
              if (q[1] > y1) y1 = q[1];
            }
            it.slots = touching(x0, y0, x1, y1);
          }
        }
      }
      built = { L, bg: art.layers.bg, over: art.layers.over };
    }
    return built;
  };
  return {
    drawBackground(ctx, L, o) {
      paintLayer(ctx, get(L).bg, o);
    },
    drawOverlay(ctx, L, o) {
      paintLayer(ctx, get(L).over, o);
    },
    ...extra,
  };
}
