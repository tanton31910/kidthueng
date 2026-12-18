// Lettering layout, ported from design-refs/fonts/engine/layout.cjs to a browser ES module (logic unchanged;
// see the engine README for the Thai rules it applies: front vowels, upper marks on `up`, tones stacking over
// upper vowels, marks moved clear of rising strokes, lower vowels on `lo`, ำ split into ํ + า, wobble per letter).
// layout(text, G, {size, maxWidth, align, leading, seed, ink}) -> {strokes, boxes, lines, unit, width, bbox, missing}.
import { hash, bboxOf } from './util.js';

const UPPER = new Set(['ั', 'ิ', 'ี', 'ึ', 'ื', '็', 'ํ']);
const TONE = new Set(['่', '้', '๊', '๋', '์', '๎']);
const LOWER = new Set(['ุ', 'ู', 'ฺ']);
const FRONT = new Set(['เ', 'แ', 'โ', 'ใ', 'ไ']);
const isMark = (c) => UPPER.has(c) || TONE.has(c) || LOWER.has(c);
const SARA_AM = 'ำ', NIKHAHIT = 'ํ', SARA_AA = 'า';

export function parse(text) {
  const out = [];
  let last = null;
  for (const ch of String(text)) {
    if (ch === '\n') { out.push({ t: 'nl' }); last = null; continue; }
    if (ch === ' ' || ch === ' ') { out.push({ t: 'sp', nb: ch === ' ' }); last = null; continue; }
    if (isMark(ch)) { if (last) last.marks.push(ch); continue; } // a mark with no letter before it is dropped
    if (ch === SARA_AM) { if (last) last.marks.push(NIKHAHIT); last = { t: 'g', ch: SARA_AA, marks: [] }; out.push(last); continue; }
    last = { t: 'g', ch, marks: [] };
    out.push(last);
  }
  let i = 0;
  for (const c of out) if (c.t === 'g') c.i = i++;
  return out;
}

const clone = (s) => s.map((p) => [p[0], p[1], p[2] ?? 1]);
const shift = (S, dx, dy) => S.map((s) => s.map((p) => [p[0] + dx, p[1] + dy, p[2]]));
const allPts = (S) => S.flat();
const minY = (S) => Math.min(...allPts(S).map((p) => p[1]));
const maxY = (S) => Math.max(...allPts(S).map((p) => p[1]));

function cluster(c, G, ink, missing) {
  const M = G.metrics;
  const hasLow = c.marks.some((m) => LOWER.has(m));
  const g = (hasLow && G.glyphs[c.ch + '.cut']) || G.glyphs[c.ch];
  if (!g) { missing.add(c.ch); return null; }
  const out = g.s.map((s) => ({ pts: clone(s), part: 'base' }));
  if (!c.marks.length) return { strokes: out, g };
  const ups = [], tones = [], lows = [];
  for (const m of c.marks) {
    const mk = G.marks[m];
    if (!mk) { missing.add(m); continue; }
    (UPPER.has(m) ? ups : TONE.has(m) ? tones : lows).push(mk);
  }
  const gap = (M.markGap ?? 6) + ink;
  const upX = g.up ?? g.a - 8, loX = g.lo ?? upX;
  const put = (mk, dx, dy) => shift(mk.s.map(clone), dx, dy);
  let U = ups.map((mk) => put(mk, upX - mk.ax, 0));
  let T = [];
  let ceil = U.length ? Math.min(...U.map(minY)) : null;
  for (const mk of tones) {
    let s = put(mk, upX - mk.ax + (ceil !== null ? M.stackDx ?? 0 : 0), 0);
    if (ceil !== null) s = shift(s, 0, ceil - gap - maxY(s));
    T.push(s);
    ceil = minY(s);
  }
  // letters that rise above the body: move all upper marks left until the ones level with the rising stroke clear it
  const rise = allPts(g.s).filter((p) => p[1] < -ink);
  if (rise.length && (U.length || T.length)) {
    const rx = Math.min(...rise.map((p) => p[0])), ry = Math.min(...rise.map((p) => p[1]));
    const level = [...U, ...T].flatMap(allPts).filter((p) => p[1] >= ry - gap);
    if (level.length) {
      const need = rx - gap - Math.max(...level.map((p) => p[0]));
      if (need < 0) { U = U.map((s) => shift(s, need, 0)); T = T.map((s) => shift(s, need, 0)); }
    }
  }
  const L = lows.map((mk) => put(mk, loX - mk.ax, g.desc ? M.descShift ?? 0 : 0));
  for (const s of U) for (const p of s) out.push({ pts: p, part: 'up' });
  for (const s of T) for (const p of s) out.push({ pts: p, part: 'tone' });
  for (const s of L) for (const p of s) out.push({ pts: p, part: 'low' });
  return { strokes: out, g };
}

function wobble(i, code, W, seed) {
  const h = (k) => hash(seed * 13.7 + i * k + code * 0.0173 * k) - 0.5;
  return { r: (h(3.1) * (W.tilt ?? 0) * Math.PI) / 180, sc: 1 + h(9.3) * (W.size ?? 0), dy: h(5.7) * (W.bob ?? 0) };
}

function run(items, G, o) {
  const M = G.metrics, W = { ...(G.wobble || {}), ...(o.wobble || {}) }, slant = o.slant ?? M.slant ?? 0;
  let x = 0;
  const strokes = [], boxes = [];
  for (const c of items) {
    if (c.t === 'sp') { x += (M.space ?? 40) - (M.gap ?? 0); continue; }
    const cl = cluster(c, G, o.ink, o.missing);
    if (!cl) continue;
    const { g } = cl, w = wobble(c.i, c.ch.codePointAt(0), W, o.seed);
    const co = Math.cos(w.r), sn = Math.sin(w.r), half = g.a / 2;
    const tf = (p) => {
      const X = (p[0] - half) * w.sc, Y = (p[1] - 50) * w.sc;
      const px = x + half * w.sc + X * co - Y * sn, py = 50 + w.dy + X * sn + Y * co;
      return [px + (100 - py) * slant, py - 100, p[2]];
    };
    // shape wobble: every control point moves a little (W.jitter units), and each mark shifts as a whole (W.mark units,
    // sideways, and upward only so it never closes on the letter); all from hash(seed, letter index), so repeats differ
    const J = W.jitter ?? 0, MK = W.mark ?? 0, hs = (k) => hash(o.seed * 7.1 + c.i * 17.3 + k) - 0.5;
    const partOff = { base: [0, 0], up: [hs(0.11) * 2 * MK, -Math.abs(hs(0.23)) * MK], tone: [hs(0.37) * 2 * MK, -Math.abs(hs(0.23)) * MK - Math.abs(hs(0.41)) * MK], low: [hs(0.53) * 2 * MK, 0] };
    const jit = (p, si, k) => { const o2 = partOff[p.part] || [0, 0]; return [p[0] + hs(si * 3.7 + k * 1.31) * 2 * J + o2[0], p[1] + hs(si * 5.3 + k * 2.17 + 0.5) * 2 * J + o2[1], p[2]]; };
    const mine = cl.strokes.map((s, si) => ({ pts: s.pts.map((p, k) => tf(jit(Object.assign([...p], { part: s.part }), si, k))), part: s.part, ci: c.i, ch: c.ch }));
    strokes.push(...mine);
    boxes.push({ ch: c.ch, ci: c.i, marks: c.marks.slice(), x, adv: g.a * w.sc, base: bboxOf(mine.filter((s) => s.part === 'base').flatMap((s) => s.pts)) });
    x += g.a * w.sc + (M.gap ?? 0);
  }
  return { strokes, boxes, w: items.length ? x - (M.gap ?? 0) : 0 };
}

const moveRun = (r, dx, dy) => ({
  strokes: r.strokes.map((s) => ({ ...s, pts: s.pts.map((p) => [p[0] + dx, p[1] + dy, p[2]]) })),
  boxes: r.boxes.map((b) => ({ ...b, x: b.x + dx, base: { x0: b.base.x0 + dx, x1: b.base.x1 + dx, y0: b.base.y0 + dy, y1: b.base.y1 + dy } })),
});

function splitWord(word, G, o, maxW) {
  const parts = [];
  let cur = [];
  for (const c of word) {
    const trial = [...cur, c];
    if (cur.length && run(trial, G, o).w > maxW && !FRONT.has(cur[cur.length - 1].ch)) { parts.push(cur); cur = [c]; }
    else cur = trial;
  }
  if (cur.length) parts.push(cur);
  return parts;
}

export function layout(text, G, opts = {}) {
  const M = G.metrics, size = opts.size ?? 100, unit = size / 100;
  const o = { seed: opts.seed ?? 1, ink: opts.ink ?? 0, wobble: opts.wobble, slant: opts.slant, missing: new Set() };
  const em = 100 * (M.em ?? 1.8), pitch = (opts.leading ?? M.leading ?? 1.5) * em;
  const maxW = opts.maxWidth ? opts.maxWidth / unit : Infinity;
  const toks = parse(text), sp = M.space ?? 40;
  // words and hard breaks
  const paras = [[]];
  let word = [];
  for (const t of toks) {
    if (t.t === 'g' || (t.t === 'sp' && t.nb)) { word.push(t); continue; } // a no-break space keeps "21:15 น." on one line
    if (word.length) { paras[paras.length - 1].push(word); word = []; }
    if (t.t === 'nl') paras.push([]);
  }
  if (word.length) paras[paras.length - 1].push(word);
  const lines = [];
  for (const words of paras) {
    let line = [], lw = 0;
    const flush = () => { lines.push({ runs: line, w: lw }); line = []; lw = 0; };
    for (const wd of words) {
      const pieces = run(wd, G, o).w > maxW ? splitWord(wd, G, o, maxW) : [wd];
      for (const pc of pieces) {
        const r = run(pc, G, o), add = (line.length ? sp : 0) + r.w;
        if (line.length && lw + add > maxW) flush();
        line.push({ r, x: line.length ? lw + sp : 0 });
        lw = line.length === 1 ? r.w : lw + sp + r.w;
      }
    }
    flush();
  }
  const boxW = Number.isFinite(maxW) ? maxW : Math.max(0, ...lines.map((l) => l.w));
  const f = opts.align === 'center' ? 0.5 : opts.align === 'right' ? 1 : 0;
  const strokes = [], boxes = [], outLines = [];
  lines.forEach((ln, k) => {
    const dx = (boxW - ln.w) * f, dy = k * pitch;
    for (const it of ln.runs) {
      const m = moveRun(it.r, dx + it.x, dy);
      for (const s of m.strokes) s.line = k;
      strokes.push(...m.strokes);
      boxes.push(...m.boxes.map((b) => ({ ...b, line: k })));
    }
    outLines.push({ y: dy, x: dx, w: ln.w });
  });
  const pts = strokes.flatMap((s) => s.pts);
  return {
    strokes, boxes, lines: outLines, unit, size, pitch,
    width: Math.max(0, ...lines.map((l) => l.w)),
    bbox: pts.length ? bboxOf(pts) : { x0: 0, y0: -100, x1: 0, y1: 0 },
    missing: [...o.missing],
  };
}

export { UPPER, TONE, LOWER, FRONT };
