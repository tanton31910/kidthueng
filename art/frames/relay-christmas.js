// Christmas relay frames added 23 Dec 2569 (more choice for 2, 3 and 4 people shooting apart).
// Same rules as index.js: art stays at the edges and corners of each photo, never on the footer or a name
// label; words go through a.words; colours are palette roles only. The top-left corner of each person's
// first photo stays clear, because the waiting sheet puts that person's turn tag there.
// On a waiting sheet a whole shape that reaches into an empty photo is left out (draw.js), so wires and
// ribbons that must survive run in the margins and gaps without touching any photo.
// Each entry is ART[id] for the frame of that id in js/packs/christmas.js.
import { frameDrawing, curve } from './draw.js';
import { hash } from './pen.js';
import { spark } from './kit.js';

const ART = {};

/**
 * Art that straddles two photos in pieces (a bow over a gap): draw.js drops only the pieces that reach into
 * an empty photo, which would leave half a bow on a waiting sheet. Each extra here is [build, slots]: it is
 * drawn whole once all those slots have a photo, and not at all before that. index.js and relay-newyear.js
 * use it too.
 */
export function withWhole(base, ...extras) {
  const groups = extras.map(([build, slots]) => ({ art: frameDrawing(build), slots }));
  const main = frameDrawing(base);
  return {
    drawBackground: main.drawBackground,
    drawOverlay(ctx, L, o) {
      main.drawOverlay(ctx, L, o);
      const waiting = Boolean(o.emptyText) && Array.isArray(o.filled);
      for (const g of groups) if (!waiting || g.slots.every((i) => o.filled[i] !== false)) g.art.drawOverlay(ctx, L, o);
    },
  };
}

// ------------------------------------------------------------------ fairy lights (three and four houses)

/** One bulb hung by its cap at (x, y), leaning `lean` degrees (positive swings the glass to the left). */
function bulb(a, x, y, h, lean, colour) {
  const r = (lean * Math.PI) / 180;
  a.doodle('bulb', { x: x - Math.sin(r) * h * 0.5, y: y + Math.cos(r) * h * 0.5, h, rot: lean, roles: { m: colour } });
}

/** The y of a left-to-right wire at x. */
const wireY = (wire, x) => wire.reduce((best, p) => (Math.abs(p[0] - x) < Math.abs(best[0] - x) ? p : best))[1];

/**
 * A string of lights: one wire down each side margin and one looped across the top margin, pinned in the
 * gaps between the houses and sagging over the right half of each photo (the left half is the turn tag's).
 * The wires never touch a photo, so they stay on a waiting sheet. A bulb either sits wholly in the margin,
 * or hangs where the wire swings so close to the photo that all of it (cap too) reaches in: then an empty
 * photo keeps no half bulb, it just stays dark until that person has shot.
 * `top[i]` = bulbs over column i as [fraction of its width (0.5 to 0.82, the low part of the loop), size,
 * lean, colour]; `left`, `right` = knots of the side wires as [y, distance from the sheet edge, size, lean,
 * colour], size left out where no bulb hangs. A distance of 49 reaches into the photo, 30 or less does not.
 */
function lights(a, L, { top, left, right }) {
  const W = L.width;
  const columns = L.slots.filter((s, i) => i % L.perPerson === 0);
  const loop = [[24, 30]];
  columns.forEach((s, i) => {
    loop.push([s.x + s.w * 0.2, 20 + (i % 2) * 5], [s.x + s.w * 0.5, 45 - (i % 2)], [s.x + s.w * 0.66, 47 - (i % 3)], [s.x + s.w * 0.82, 43 + (i % 2) * 2]);
    loop.push([i < columns.length - 1 ? s.x + s.w + 13 : W - 24, i < columns.length - 1 ? 11 + i * 3 : 28]);
  });
  const across = curve(loop, 8);
  const down = curve(left.map(([y, d]) => [d, y]), 8);
  const up = curve(right.map(([y, d]) => [W - d, y]), 8);
  for (const wire of [down, up, across]) a.line(wire, { w: 5.5 });
  columns.forEach((s, i) => {
    for (const [f, h, lean, colour] of top[i]) {
      const x = s.x + s.w * f;
      bulb(a, x, wireY(across, x), h, lean, colour);
    }
  });
  for (const [y, d, h, lean, colour] of left) if (h) bulb(a, d, y, h, lean, colour);
  for (const [y, d, h, lean, colour] of right) if (h) bulb(a, W - d, y, h, lean, colour);
}

/** Three short rays off a lit bulb, at (x, y), pointing towards `aim` degrees. */
function glow(a, x, y, aim, r = 22) {
  [-38, 2, 36].forEach((turn, i) => {
    const t = ((aim + turn) * Math.PI) / 180;
    const from = r * (0.9 + i * 0.07);
    const to = from + r * [0.55, 0.9, 0.45][i];
    a.line([[x + Math.cos(t) * from, y + Math.sin(t) * from], [x + Math.cos(t) * to, y + Math.sin(t) * to]], { w: 8, c: 's' });
  });
}

ART['xmas-relay-lights-3x2'] = frameDrawing((a, L) => {
  lights(a, L, {
    top: [
      [[0.56, 70, 14, 'm'], [0.76, 90, -10, 's']],
      [[0.55, 86, -14, 'w'], [0.79, 64, 17, 'm']],
      [[0.5, 60, 9, 's'], [0.66, 92, -7, 'm'], [0.83, 68, 21, 's']],
    ],
    left: [
      [30, 22], [190, 25, 54, 3, 's'], [330, 20], [430, 49, 82, -40, 'm'], [560, 18], [650, 26, 58, -4, 'w'],
      [830, 49, 76, -46, 's'], [950, 20], [1080, 27, 60, -2, 'm'], [1270, 19], [1390, 49, 72, -34, 'w'], [1530, 22],
      [1640, 49, 84, -44, 'm'], [1780, 21], [1900, 27, 62, -5, 's'], [1990, 22],
    ],
    right: [
      [28, 23], [130, 29, 60, 4, 'm'], [260, 19], [400, 30, 52, -3, 'w'], [540, 49, 86, 44, 's'], [690, 20],
      [830, 28, 62, 6, 'm'], [960, 22], [1100, 49, 74, 36, 'w'], [1250, 19], [1340, 29, 56, 2, 's'], [1520, 22],
      [1680, 49, 82, 42, 'm'], [1830, 20], [1930, 29, 58, -4, 'w'], [1985, 22],
    ],
  });
  // A couple of bulbs shine: little rays over the photo they light.
  const [first, , , , third] = L.slots;
  glow(a, first.x + first.w * 0.775, first.y + 46, 45, 40);
  glow(a, third.x + third.w * 0.65, third.y + 50, 135, 40);
});

// Four houses: the same string, hung and bunched its own way, with a snowflake low on two photos.
ART['xmas-relay-lights-4x2'] = frameDrawing((a, L) => {
  lights(a, L, {
    top: [
      [[0.63, 78, -9, 's'], [0.82, 58, 19, 'm']],
      [[0.61, 56, 16, 's'], [0.74, 76, -5, 'm']],
      [[0.58, 80, 8, 'm'], [0.79, 54, -21, 's']],
      [[0.51, 62, -13, 's'], [0.65, 84, 6, 'w'], [0.81, 60, 23, 'm']],
    ],
    left: [
      [30, 23], [130, 21], [250, 49, 80, -43, 's'], [390, 19], [520, 27, 58, -5, 'm'], [650, 21], [760, 26, 52, -2, 'w'],
      [890, 49, 74, -35, 'm'], [1010, 20], [1140, 49, 84, -47, 'w'], [1260, 18], [1370, 27, 60, -6, 's'], [1520, 23],
    ],
    right: [
      [28, 22], [120, 29, 54, -4, 'w'], [230, 20], [380, 49, 76, 40, 'm'], [500, 19], [610, 28, 62, 5, 's'], [760, 22],
      [930, 49, 86, 45, 'w'], [1040, 21], [1150, 29, 56, -3, 'm'], [1270, 19], [1390, 49, 72, 33, 's'], [1545, 24],
    ],
  });
  const low0 = L.slots[1];
  const second = L.slots[2];
  const low3 = L.slots[7];
  glow(a, second.x + second.w * 0.74, second.y + 40, 40, 36);
  // The small flake is on the first house (so it travels with the string), the big one far across.
  a.doodle('flake', { x: low0.x + 60, y: low0.y + low0.h * 0.885, w: 96, rot: -18 });
  a.dot(low0.x + 138, low0.y + low0.h * 0.945, 7);
  a.doodle('flake', { x: low3.x + low3.w - 146, y: low3.y + low3.h * 0.897, w: 130, rot: 12 });
  a.dot(low3.x + low3.w - 248, low3.y + low3.h * 0.94, 8);
  a.dot(low3.x + low3.w - 82, low3.y + low3.h * 0.8, 5.5);
});

// ------------------------------------------------------------------ Santa hats (two people, two photos each)

// relay2x2 lists its slots person by person: top left, bottom left, then top right, bottom right.
ART['xmas-relay-hats-2x2'] = frameDrawing((a, L) => {
  const [tl, bl, tr, br] = L.slots;
  // Four hats worn four ways; the two top ones sit right of centre, clear of the turn tag.
  const wear = (s, fx, fy, w, rot, flip = false) => a.doodle('hat', { x: s.x + s.w * fx, y: s.y + s.h * fy, w: s.w * w, rot, flip, anchor: 'bottom' });
  wear(tl, 0.63, 0.205, 0.37, -9);
  wear(tr, 0.66, 0.175, 0.31, 19, true);
  wear(bl, 0.43, 0.2, 0.42, 4);
  wear(br, 0.37, 0.165, 0.33, -27, true);
  // Snow blows in at the left edge and piles up low down, in uneven sizes. It only reaches the first
  // person's photos, so it is all there on the sheet that gets passed on.
  const x = tl.x;
  a.doodle('flake', { x: x + 16, y: tl.y + tl.h * 0.56, w: 68, rot: -19 });
  a.doodle('flake', { x: x + 24, y: tl.y + tl.h * 0.9, w: 134, rot: 11 });
  a.doodle('flake', { x: x + 112, y: tl.y + tl.h * 0.962, w: 52, rot: 33 });
  a.doodle('flake', { x: x + 6, y: bl.y + bl.h * 0.42, w: 46, rot: -8 });
  a.doodle('flake', { x: x + 34, y: bl.y + bl.h * 0.87, w: 112, rot: -27 });
  a.doodle('flake', { x: x + 140, y: bl.y + bl.h * 0.945, w: 62, rot: 8 });
  a.dot(x - 22, tl.y + tl.h * 0.72, 8);
  a.dot(x + 52, tl.y + tl.h * 0.79, 5);
  a.dot(x + 12, bl.y + bl.h * 0.14, 6);
  a.dot(x + 92, bl.y + bl.h * 0.81, 7);
  a.dot(x - 24, bl.y + bl.h * 0.66, 5);
  spark(a, br.x + br.w * 0.66, br.y + br.h * 0.09, 30, 8, 8);
  spark(a, br.x + br.w * 0.74, br.y + br.h * 0.155, 13, -6, 6);
});

// ------------------------------------------------------------------ one parcel for three houses

/**
 * A ribbon along hand points: a marker band with two gel edges, each edge its own stroke that presses and
 * lifts, and stops and restarts once (the ribbon of xmas-gifts, narrow enough to stay between the photos).
 * `half` = how far the edges run from the middle line, `band` and `edge` = pen widths.
 */
function ribbon(a, pts, { half, band, edge, seed }) {
  const path = curve(pts, 10);
  const flat = Math.abs(pts[0][1] - pts[pts.length - 1][1]) < 20;
  const press = (list, k) => list.map((p, i) => {
    const t = i / Math.max(1, list.length - 1);
    const wave = 0.5 + 0.5 * Math.sin(i * (0.07 + 0.04 * hash(k * 2.7)) + k * 1.9) * Math.cos(i * 0.023 + k);
    return [p[0], p[1], (0.8 + 0.35 * wave) * (0.55 + 0.45 * Math.min(1, t * 6, (1 - t) * 6))];
  });
  a.line(press(path, seed + 11), { w: band, c: 'm', shadow: false });
  for (const [sign, k] of [[-1, seed * 2 + 1], [1, seed * 2 + 2]]) {
    const side = path.map(([x, y], i) => {
      const off = sign * (half + (hash(k * 5.3 + i * 1.9) - 0.5) * 2.4);
      return flat ? [x, y + off] : [x + off, y];
    });
    const line = press(side, k);
    const cut = Math.floor(line.length * (0.3 + 0.4 * hash(k * 3.3)));
    a.line(line.slice(0, cut), { w: edge });
    a.line(line.slice(cut + 3), { w: edge * 0.85 });
  }
}

const gifts = (L) => {
  const [s0, s1, s2, , s4] = L.slots;
  return { s0, s1, g1: (s0.x + s0.w + s2.x) / 2, g2: (s2.x + s2.w + s4.x) / 2, mid: (s0.y + s0.h + s1.y) / 2 };
};

ART['xmas-relay-gifts-3x2'] = withWhole(
  (a, L) => {
    const { g1, g2, mid } = gifts(L);
    const foot = L.footer.y - 14;
    // Two ribbons down, one across, all in the gaps: the parcel stays wrapped while the others are still empty.
    ribbon(a, [[g1 + 1, 12], [g1 - 2, 520], [g1 + 2, 1090], [g1 - 1, 1600], [g1 + 1, foot]], { half: 10.5, band: 16, edge: 4.6, seed: 1 });
    ribbon(a, [[g2 - 1, 18], [g2 + 2, 430], [g2 - 2, 980], [g2 + 1, 1520], [g2 - 1, foot - 6]], { half: 10.5, band: 16, edge: 4.6, seed: 2 });
    ribbon(a, [[14, mid - 1], [430, mid + 2], [900, mid - 2], [1390, mid + 1], [L.width - 14, mid - 1]], { half: 8, band: 12, edge: 3.6, seed: 3 });
    // A little bow wholly on the first person's lower photo, so the sheet that gets passed on already reads as
    // a present.
    const { s1 } = gifts(L);
    a.doodle('bowGloss', { x: s1.x + 90, y: s1.y + s1.h - 80, w: 134, rot: -14 });
  },
  // A bow on each upright ribbon, one tied high and one low, each once the two photos beside it are in.
  [(a, L) => {
    const { s0, g1 } = gifts(L);
    a.doodle('bowGloss', { x: g1 - 4, y: s0.y + 290, w: 244, rot: -11 });
    spark(a, g1 - 150, s0.y + 196, 24, 10, 7);
    spark(a, g1 + 130, s0.y + 236, 13, -8, 6);
  }, [0, 2]],
  [(a, L) => {
    const { s1, g2 } = gifts(L);
    a.doodle('bowGloss', { x: g2 + 6, y: s1.y + s1.h * 0.875, w: 272, rot: 9, flip: true });
    spark(a, g2 + 170, s1.y + s1.h * 0.815, 26, -6, 7);
    spark(a, g2 - 162, s1.y + s1.h * 0.93, 14, 12, 6);
  }, [3, 5]],
);

// ------------------------------------------------------------------ snow (two people, then three)

/** Snow lying along the bottom of a photo: one wavy stroke through [fraction across, height up] points. */
function drift(a, s, pts) {
  a.line(curve(pts.map(([fx, up]) => [s.x + s.w * fx, s.y + s.h - up]), 8), { w: 8 });
}

// Snow on each side: a snowman at the outer corner of one photo, a tree at the other, flakes coming down.
ART['xmas-relay-snow-2x1'] = withWhole(
  (a, L) => {
    const [s0] = L.slots;
    a.doodle('snowman', { x: s0.x + s0.w * 0.17, y: s0.y + s0.h - 4, h: 280, anchor: 'bottom', rot: -5 });
    drift(a, s0, [[0.015, 40], [0.05, 22], [0.3, 34], [0.4, 14], [0.53, 24], [0.62, 10]]);
    a.doodle('flake', { x: s0.x + s0.w * 0.87, y: s0.y + 92, w: 136, rot: 14 });
    a.doodle('flake', { x: s0.x + s0.w * 0.67, y: s0.y + 40, w: 62, rot: -23 });
    a.doodle('flake', { x: s0.x + s0.w * 0.915, y: s0.y + s0.h * 0.2, w: 52, rot: 31 });
    a.dot(s0.x + s0.w * 0.76, s0.y + 178, 9);
    a.dot(s0.x + s0.w * 0.55, s0.y + 66, 6);
    a.dot(s0.x + 30, s0.y + s0.h * 0.52, 7);
    a.dot(s0.x + 58, s0.y + s0.h * 0.715, 9);
  },
  [(a, L) => {
    const [, s1] = L.slots;
    a.doodle('tree', { x: s1.x + s1.w * 0.835, y: s1.y + s1.h - 4, h: 284, anchor: 'bottom', rot: 4 });
    drift(a, s1, [[0.42, 12], [0.55, 30], [0.66, 18], [0.93, 36], [0.985, 30]]);
    a.doodle('flake', { x: s1.x + s1.w * 0.6, y: s1.y + 64, w: 94, rot: -11 });
    a.doodle('flake', { x: s1.x + s1.w * 0.9, y: s1.y + s1.h * 0.175, w: 122, rot: 22 });
    a.doodle('flake', { x: s1.x + s1.w * 0.78, y: s1.y + 44, w: 50, rot: 6 });
    a.dot(s1.x + s1.w * 0.73, s1.y + 150, 7);
    a.dot(s1.x + s1.w * 0.94, s1.y + s1.h * 0.33, 9);
    a.dot(s1.x + s1.w * 0.47, s1.y + 30, 5);
    a.dot(s1.x + s1.w - 38, s1.y + s1.h * 0.7, 6);
    spark(a, s1.x + s1.w * 0.62, s1.y + s1.h * 0.9, 24, -8, 7);
  }, [1]],
);

// Three friends in the snow: a stocking, a tree and a snowman, one along the bottom of each photo.
ART['xmas-relay-snow-3x1'] = withWhole(
  (a, L) => {
    const [s0] = L.slots;
    a.doodle('stocking', { x: s0.x + s0.w * 0.8, y: s0.y + s0.h - 142, h: 244, rot: -13 });
    drift(a, s0, [[0.36, 16], [0.47, 30], [0.63, 14], [0.86, 34], [0.985, 24]]);
    spark(a, s0.x + s0.w * 0.56, s0.y + s0.h - 108, 26, -9, 7);
    a.doodle('flake', { x: s0.x + s0.w * 0.83, y: s0.y + 106, w: 124, rot: -16 });
    a.dot(s0.x + s0.w * 0.66, s0.y + 62, 8);
    a.dot(s0.x + s0.w * 0.94, s0.y + 236, 6);
  },
  [(a, L) => {
    const [, s1] = L.slots;
    a.doodle('tree', { x: s1.x + s1.w * 0.22, y: s1.y + s1.h - 8, h: 254, anchor: 'bottom', rot: -4 });
    drift(a, s1, [[0.015, 22], [0.1, 36], [0.38, 20], [0.52, 30], [0.71, 12]]);
    a.doodle('flake', { x: s1.x + s1.w * 0.64, y: s1.y + 54, w: 62, rot: 27 });
    a.doodle('flake', { x: s1.x + s1.w * 0.89, y: s1.y + 172, w: 80, rot: 5 });
    a.dot(s1.x + s1.w * 0.78, s1.y + 72, 6);
  }, [1]],
  [(a, L) => {
    const [, , s2] = L.slots;
    a.doodle('snowman', { x: s2.x + s2.w * 0.79, y: s2.y + s2.h - 6, h: 252, anchor: 'bottom', rot: 7 });
    drift(a, s2, [[0.14, 14], [0.27, 26], [0.45, 12], [0.6, 24], [0.985, 36]]);
    a.doodle('flake', { x: s2.x + s2.w * 0.76, y: s2.y + 92, w: 146, rot: 8 });
    a.doodle('flake', { x: s2.x + s2.w * 0.55, y: s2.y + 40, w: 46, rot: -30 });
    a.dot(s2.x + s2.w * 0.91, s2.y + 214, 8);
    a.dot(s2.x + s2.w * 0.2, s2.y + s2.h - 110, 7);
  }, [2]],
);

// ------------------------------------------------------------------ the gang (four people)

// A gang in antlers: one pair on each person's top photo, each dressed its own way (plain red, pine with two
// baubles, orange with stars, red with a bow), leaning their own way. `fx` = where they stand across the photo.
// Cream print: the doodles that land on dark hair are drawn in marker colours, which still show
// there.
function antlers(a, s, colour, fx, rot) {
  const x = s.x + s.w * fx;
  const y = s.y + s.h * 0.228;
  const w = 180;
  // A white gel line just behind the coloured one, so the antlers lift off the hair.
  a.doodle('antlers', { x: x + 4, y: y + 4, w, rot, anchor: 'bottom', roles: { g: 'w' } });
  a.doodle('antlers', { x, y, w, rot, anchor: 'bottom', roles: { g: colour } });
  /** Where a point of the doodle lands on the sheet, `dx`, `dy` sheet px from the bottom middle before the turn. */
  return (dx, dy) => {
    const t = (rot * Math.PI) / 180;
    return [x + dx * Math.cos(t) - dy * Math.sin(t), y + dx * Math.sin(t) + dy * Math.cos(t)];
  };
}

const GANG_FX = 0.52;
ART['xmas-relay-gang-4x2'] = withWhole(
  (a, L) => {
    const s = L.slots[0];
    antlers(a, s, 'm', GANG_FX, 8);
    spark(a, s.x + s.w * 0.88, s.y + s.h * 0.3, 18, 8, 7);
    a.doodle('heartFill', { x: L.slots[1].x + 56, y: L.slots[1].y + L.slots[1].h * 0.9, w: 70, rot: -14 });
    spark(a, L.slots[1].x + 122, L.slots[1].y + L.slots[1].h * 0.85, 15, -8, 6);
  },
  [(a, L) => {
    const s = L.slots[2];
    const put = antlers(a, s, 'g', GANG_FX, -7);
    // A bauble on a thread from each outer tine.
    for (const [dx, drop, r] of [[-82, 34, 15], [80, 26, 12]]) {
      const [x, y] = put(dx, -59);
      a.line([[x, y], [x + 2, y + drop * 0.55], [x, y + drop]], { w: 4, c: 'g', shadow: false });
      a.dot(x, y + drop + r, r, 'm');
      a.dot(x - r * 0.35, y + drop + r * 0.65, r * 0.24, 'w');
    }
  }, [2]],
  [(a, L) => {
    const s = L.slots[4];
    antlers(a, s, 's', GANG_FX, 11);
    spark(a, s.x + s.w * 0.91, s.y + s.h * 0.29, 20, -10, 7, 's');
    spark(a, s.x + s.w * 0.83, s.y + s.h * 0.33, 10, 6, 5, 's');
  }, [4]],
  [(a, L) => {
    const s = L.slots[6];
    const put = antlers(a, s, 'm', GANG_FX, -10);
    const [x, y] = put(0, -22);
    a.doodle('bowGloss', { x, y, w: 80, rot: -8 });
    const low = L.slots[7];
    a.doodle('heart', { x: low.x + low.w - 54, y: low.y + low.h * 0.875, w: 62, rot: 13 });
    a.doodle('heart', { x: low.x + low.w - 112, y: low.y + low.h * 0.94, w: 36, rot: -9 });
  }, [6]],
);

export default ART;
