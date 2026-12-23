// Edit screen of ตู้คิดถึง (plan Task 5): stickers on the sheet, the caption, the date and its year.
//
// createEditor(stageEl, frame, layoutId = frame.layout, {cells, date, labels}) -> editor
//   Draws the sheet preview into stageEl (a scroll box) and lays sticker elements over it. The stage
//   scrolls when the sheet is taller than it (strips). Editor API:
//     ready                       Promise: fonts, sheet art and all sticker art loaded, preview drawn
//     frame, layout               the frame object and layout id
//     add(stickerId) -> index     places the sticker on a photo corner near the middle of what is in
//                                 view, clear of faces and of other stickers, and selects it (-1 if unknown)
//     update(index, {x, y, scale, rot}) -> boolean
//     remove(index) -> boolean    undo() -> boolean    canUndo() -> boolean
//     select(index), selected() -> index or -1
//     setCaption(text), setShowDate(bool), setEra('CE'|'BE')  (an unchanged frame caption follows the
//                                 year: สวัสดีปีใหม่ 2027 <-> 2570)
//     overlays() -> [{stickerId, x, y, scale, rot}] in sheet pixels (x, y = sticker centre, rot in
//                                 radians), the same overlays composeSheet and the clip renderer take
//     state() -> {caption, showDate, era, date, labels, overlays}
//     opts() -> composeSheet options {caption, showDate, date, era, labels}
//     displayScale() -> CSS pixels on screen per sheet pixel
//     exportSheet() -> Promise<HTMLCanvasElement> the full-size sheet with stickers
//     measure()                   fits the preview to the stage; refresh() redraws it from the cells
//                                 as they are now (a retake swaps a photo in the same array)
//     on(fn) -> unsubscribe       fn() after every change (state or selection)
//     destroy()
//   Touch: one finger drags a sticker (or scrolls the stage on bare paper); two fingers anywhere on the
//   stage scale and turn the selected sticker; the round handle on its corner turns and resizes with
//   one finger; the other handle deletes. The same things work without gestures (parents and
//   grandparents, research/2026-12-13-kidthueng-audience-family.md): tap a sticker in the tray and it
//   places itself, the buttons under the sheet make it smaller, bigger, turn it or delete it, and
//   ย้อนกลับ undoes. Keyboard: arrows move the focused sticker, + and - resize, R turns, Delete removes.
//   Every gesture or button press is one undo step; typing the caption is one step until the field
//   loses focus.
//
// openEditor({frameId | frame, cells, date, labels}) builds the edit screen ([data-edit-body]) around a
//   createEditor stage: hint, stage, sticker buttons, panel tabs (sticker panels + ข้อความ), tray or text
//   form, ย้อนกลับ and เสร็จแล้ว; shows the edit screen and returns the editor. currentEditor() is it.
//   Showing the edit screen after shooting (main.js app.frameId, app.cells, app.labels) opens it by
//   itself. เสร็จแล้ว fires `edit:done` on window with detail {frameId, frame, overlays, opts, cells,
//   clips, looks}, stores the same in app.edit and shows the export screen. Coming back keeps the work.
//
// Sheet text (caption, date, labels) is drawn only by compose.js through sheet-text.js, so the
// lettering pass (Task 13) changes it in one place. Look values come from css/theme.css (--edit-*).

import copy from './copy.js';
import { show, app, currentScreen } from './main.js';
import { getFrame, defaultCaption } from './packs/index.js';
import { computeLayout } from './layout.js';
import { drawBase, drawCells, drawTop, normalizeOptions, composeSheet, ensureSheetAssets } from './compose.js';
import { PANELS, listStickers, getSticker, loadAllStickerArt, ensureStickerArt } from './stickers/index.js';

export { fitText } from './compose.js';

// ---------- behaviour constants (not look values) ----------

/** A sheet that would fit the stage narrower than STRIP_SHARE of its width (a tall strip) is shown
 * MIN_SHEET_SHARE of the width instead and scrolls, so stickers on it stay big enough to hold. */
const STRIP_SHARE = 0.45;
const MIN_SHEET_SHARE = 0.6;
/** Default sticker: long side about this share of the sheet's short side ... */
const DEFAULT_SHARE = 0.22;
/** ... at least this many CSS pixels on screen, so a finger can hold it ... */
const MIN_HOLD_PX = 56;
/** ... and at most this share of the smallest photo's short side, so it never covers a face. */
const MAX_SLOT_SHARE = 0.45;
/** Spots tried for a new sticker, as fractions of a photo: its four corners, away from the face. */
const SPOTS = [
  [0.2, 0.16],
  [0.8, 0.16],
  [0.2, 0.84],
  [0.8, 0.84],
];
/** A finger that moves less than this (CSS px) between down and up is a tap. */
const TAP_SLOP = 10;
/** The scroll hint stays away when less than this (CSS px) of the sheet is still below the stage. */
const SCROLL_HINT_SLACK = 24;
/** Sticker size limits: long side as a share of the sheet's short side. */
const MIN_LONG_SHARE = 0.04;
const MAX_LONG_SHARE = 1.2;
/** Button steps. */
const SCALE_STEP = 1.2;
const TURN_STEP = Math.PI / 12; // 15 degrees
const KEY_STEP_PX = 4; // CSS pixels per arrow key press

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

function wrapAngle(a) {
  let r = a;
  while (r > Math.PI) r -= 2 * Math.PI;
  while (r <= -Math.PI) r += 2 * Math.PI;
  return r;
}

function el(tag, className, attrs = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  return node;
}

// ---------- the stage editor ----------

/**
 * @param {HTMLElement} stageEl
 * @param {object|string} frameOrId frame object (registered or not) or frame id
 * @param {string} [layoutId] layout id (defaults to the frame's)
 * @param {{cells?: Array, date?: Date, labels?: string[], era?: 'CE'|'BE'}} [options]
 */
export function createEditor(stageEl, frameOrId, layoutId, options = {}) {
  const frame = typeof frameOrId === 'string' ? getFrame(frameOrId) : frameOrId;
  if (!frame) throw new Error(`createEditor: unknown frame "${frameOrId}"`);
  const layout = layoutId || frame.layout;
  const sheetFrame = layout === frame.layout ? frame : { ...frame, layout };
  const L = computeLayout(layout);
  const cells = Array.isArray(options.cells) ? options.cells : [];
  const date = options.date instanceof Date && !Number.isNaN(options.date.getTime()) ? options.date : new Date();
  const labels = Array.from({ length: L.people }, (_, p) => (Array.isArray(options.labels) && typeof options.labels[p] === 'string' ? options.labels[p] : ''));
  const shortSide = Math.min(L.width, L.height);
  const smallestSlot = Math.min(...L.slots.map((s) => Math.min(s.w, s.h)));

  const initialEra = options.era === 'BE' ? 'BE' : 'CE';
  let s = { caption: defaultCaption(frame, initialEra), showDate: true, era: initialEra, overlays: [] };
  let selectedIndex = -1;
  const history = []; // [{state, key}]
  let lastKey = null; // 'typing' while one caption edit is going on
  const listeners = new Set();
  let destroyed = false;
  let k = 0; // CSS px per sheet px

  // DOM
  stageEl.classList.add('editor-stage');
  const sheetEl = el('div', 'editor-sheet');
  const canvas = el('canvas', 'editor-canvas', { 'aria-hidden': 'true' });
  const layer = el('div', 'editor-layer');
  sheetEl.append(canvas, layer);
  stageEl.append(sheetEl);
  const stickerEls = [];
  const handleDelete = el('button', 'editor-handle editor-handle-delete', { type: 'button', 'aria-label': copy.stickerDelete, text: copy.handleDeleteText });
  const handleTurn = el('button', 'editor-handle editor-handle-turn', { type: 'button', 'aria-label': copy.stickerTurn, tabindex: '-1', text: copy.handleTurnText });

  // ----- state helpers -----

  const copyOverlay = (o) => ({ stickerId: o.stickerId, x: o.x, y: o.y, scale: o.scale, rot: o.rot });
  const snapshot = () => ({ caption: s.caption, showDate: s.showDate, era: s.era, overlays: s.overlays.map(copyOverlay) });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  function emit() {
    for (const fn of listeners) {
      try {
        fn(api);
      } catch (err) {
        console.warn('editor listener failed', err);
      }
    }
  }

  function push(before, key = null) {
    history.push({ state: before, key });
    lastKey = key;
  }

  /** Records `before` as one undo step if anything changed since. */
  function commit(before, key = null) {
    if (same(before, snapshot())) return false;
    push(before, key);
    return true;
  }

  function opts() {
    return { caption: s.caption, showDate: s.showDate, date, era: s.era, labels: [...labels] };
  }

  function stickerSize(o) {
    const st = getSticker(o.stickerId);
    return st ? { w: st.w, h: st.h } : { w: 0, h: 0 };
  }

  function clampScale(o, scale) {
    const { w, h } = stickerSize(o);
    const long = Math.max(w, h) || 1;
    return clamp(scale, (MIN_LONG_SHARE * shortSide) / long, (MAX_LONG_SHARE * shortSide) / long);
  }

  // ----- layout and drawing -----

  function measure() {
    if (destroyed) return false;
    const cs = getComputedStyle(stageEl);
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const sw = stageEl.clientWidth - padX;
    const sh = stageEl.clientHeight - padY;
    if (sw <= 0) return false;
    // The whole sheet in view when it is wide enough to work on; a tall strip keeps a usable width
    // and scrolls instead.
    const fitW = Math.min(sw, sh > 0 ? (sh * L.width) / L.height : sw);
    const w = Math.max(1, Math.floor(fitW >= STRIP_SHARE * sw ? fitW : MIN_SHEET_SHARE * sw));
    const h = Math.round((w * L.height) / L.width);
    const changed = sheetEl.style.width !== `${w}px`;
    sheetEl.style.width = `${w}px`;
    sheetEl.style.height = `${h}px`;
    k = w / L.width;
    const ratio = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 2);
    const bw = Math.max(1, Math.round(w * ratio));
    const bh = Math.max(1, Math.round(h * ratio));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
      baseCache = null;
      paint();
    } else if (changed) paint();
    renderStickers();
    return true;
  }

  let baseCache = null; // photos and frame background at preview size, keyed by era and date switch
  let baseKey = '';
  let paintQueued = false;

  function paint() {
    if (destroyed || !canvas.width) return;
    const ctx = canvas.getContext('2d');
    const scale = canvas.width / L.width;
    const o = normalizeOptions(sheetFrame, opts(), cells);
    const key = `${s.era}|${s.showDate}|${canvas.width}`;
    if (!baseCache || baseKey !== key) {
      baseCache ??= document.createElement('canvas');
      baseCache.width = canvas.width;
      baseCache.height = canvas.height;
      const bc = baseCache.getContext('2d');
      bc.setTransform(scale, 0, 0, scale, 0, 0);
      drawBase(bc, sheetFrame, L, o);
      drawCells(bc, sheetFrame, L, cells, o);
      baseKey = key;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(baseCache, 0, 0);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawTop(ctx, sheetFrame, L, [], o);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  function schedulePaint() {
    if (paintQueued) return;
    paintQueued = true;
    requestAnimationFrame(() => {
      paintQueued = false;
      paint();
    });
  }

  function makeStickerEl() {
    const node = el('div', 'editor-sticker', { tabindex: '0', role: 'button' });
    const img = el('img', 'editor-sticker-art', { alt: '', draggable: 'false' });
    node.append(img);
    node.addEventListener('focus', () => {
      const i = Number(node.dataset.stickerIndex);
      if (i !== selectedIndex) select(i);
    });
    node.addEventListener('keydown', onStickerKey);
    return node;
  }

  function placeStickerEl(i) {
    const node = stickerEls[i];
    const o = s.overlays[i];
    if (!node || !o) return;
    const { w, h } = stickerSize(o);
    const dw = w * o.scale * k;
    const dh = h * o.scale * k;
    node.style.width = `${dw}px`;
    node.style.height = `${dh}px`;
    node.style.left = `${o.x * k - dw / 2}px`;
    node.style.top = `${o.y * k - dh / 2}px`;
    node.style.transform = o.rot ? `rotate(${o.rot}rad)` : '';
  }

  function renderStickers() {
    if (destroyed) return;
    while (stickerEls.length > s.overlays.length) stickerEls.pop().remove();
    while (stickerEls.length < s.overlays.length) {
      const node = makeStickerEl();
      stickerEls.push(node);
      layer.append(node);
    }
    s.overlays.forEach((o, i) => {
      const node = stickerEls[i];
      const st = getSticker(o.stickerId);
      node.dataset.stickerIndex = String(i);
      node.dataset.stickerId = o.stickerId;
      const img = node.firstElementChild;
      if (st && img.getAttribute('src') !== st.src) img.setAttribute('src', st.src);
      node.setAttribute('aria-label', copy.stickerOnSheet.replace('{i}', String(i + 1)).replace('{name}', st ? st.name : o.stickerId));
      node.setAttribute('aria-pressed', String(i === selectedIndex));
      node.classList.toggle('is-selected', i === selectedIndex);
      placeStickerEl(i);
    });
    if (selectedIndex >= 0 && stickerEls[selectedIndex]) {
      const node = stickerEls[selectedIndex];
      if (handleDelete.parentNode !== node) node.append(handleDelete);
      if (handleTurn.parentNode !== node) node.append(handleTurn);
    } else {
      handleDelete.remove();
      handleTurn.remove();
    }
  }

  // ----- geometry between screen and sheet -----

  /** The part of the sheet visible in the stage, in sheet pixels. */
  function visibleSheetRect() {
    const full = { x0: 0, y0: 0, x1: L.width, y1: L.height };
    if (!k) return full;
    const sr = stageEl.getBoundingClientRect();
    const cr = canvas.getBoundingClientRect();
    if (!cr.width) return full;
    const top = sr.top + stageEl.clientTop;
    const left = sr.left + stageEl.clientLeft;
    return {
      x0: clamp((left - cr.left) / k, 0, L.width),
      y0: clamp((top - cr.top) / k, 0, L.height),
      x1: clamp((left + stageEl.clientWidth - cr.left) / k, 0, L.width),
      y1: clamp((top + stageEl.clientHeight - cr.top) / k, 0, L.height),
    };
  }

  /** Screen point (CSS px, viewport) of a sheet point. */
  function toScreen(x, y) {
    const cr = canvas.getBoundingClientRect();
    return { x: cr.left + x * k, y: cr.top + y * k };
  }

  // ----- actions -----

  function select(index) {
    const next = Number.isInteger(index) && index >= 0 && index < s.overlays.length ? index : -1;
    if (next === selectedIndex) return;
    selectedIndex = next;
    renderStickers();
    emit();
  }

  function add(stickerId) {
    const st = getSticker(stickerId);
    if (!st) return -1;
    const long = Math.max(st.w, st.h) || 1;
    const target = clamp(Math.max(DEFAULT_SHARE * shortSide, k ? MIN_HOLD_PX / k : 0), 0, MAX_SLOT_SHARE * smallestSlot);
    const scale = target / long;
    const view = visibleSheetRect();
    const centre = { x: (view.x0 + view.x1) / 2, y: (view.y0 + view.y1) / 2 };
    const spots = L.slots.flatMap((slot) => SPOTS.map(([fx, fy]) => ({ x: slot.x + fx * slot.w, y: slot.y + fy * slot.h })));
    const inView = spots.filter((p) => p.x >= view.x0 && p.x <= view.x1 && p.y >= view.y0 && p.y <= view.y1);
    const free = inView.filter((p) => s.overlays.every((o) => Math.hypot(o.x - p.x, o.y - p.y) >= target * 0.9));
    const pool = free.length ? free : inView;
    let spot = centre;
    let best = Infinity;
    for (const p of pool) {
      const d = Math.hypot(p.x - centre.x, p.y - centre.y);
      if (d < best - 0.5) {
        best = d;
        spot = p;
      }
    }
    const before = snapshot();
    s.overlays.push({ stickerId, x: spot.x, y: spot.y, scale, rot: 0 });
    push(before);
    selectedIndex = s.overlays.length - 1;
    renderStickers();
    emit();
    // Art not loaded yet (should not happen after ready): size it when it arrives.
    ensureStickerArt([stickerId]).then(() => renderStickers());
    return selectedIndex;
  }

  function update(index, patch = {}) {
    const o = s.overlays[index];
    if (!o) return false;
    const before = snapshot();
    for (const key of ['x', 'y', 'scale', 'rot']) if (finite(patch[key])) o[key] = patch[key];
    if (!commit(before)) return true;
    renderStickers();
    emit();
    return true;
  }

  function remove(index) {
    if (!Number.isInteger(index) || index < 0 || index >= s.overlays.length) return false;
    const before = snapshot();
    s.overlays.splice(index, 1);
    push(before);
    if (selectedIndex === index) selectedIndex = -1;
    else if (selectedIndex > index) selectedIndex -= 1;
    renderStickers();
    emit();
    return true;
  }

  function undo() {
    if (!history.length) return false;
    const { state } = history.pop();
    s = { caption: state.caption, showDate: state.showDate, era: state.era, overlays: state.overlays.map(copyOverlay) };
    lastKey = null;
    if (selectedIndex >= s.overlays.length) selectedIndex = -1;
    renderStickers();
    schedulePaint();
    emit();
    return true;
  }

  /** {typing: true} joins consecutive keystrokes into one undo step (until endTyping or another action). */
  function setCaption(text, { typing = false } = {}) {
    const next = String(text ?? '');
    if (next === s.caption) return;
    if (!(typing && lastKey === 'typing')) push(snapshot(), typing ? 'typing' : null);
    s.caption = next;
    schedulePaint();
    emit();
  }

  function endTyping() {
    if (lastKey === 'typing') lastKey = null;
  }

  function setShowDate(on) {
    const next = Boolean(on);
    if (next === s.showDate) return;
    push(snapshot());
    s.showDate = next;
    schedulePaint();
    emit();
  }

  function setEra(era) {
    const next = era === 'BE' ? 'BE' : 'CE';
    if (next === s.era) return;
    push(snapshot());
    if (s.caption === defaultCaption(frame, s.era)) s.caption = defaultCaption(frame, next);
    s.era = next;
    schedulePaint();
    emit();
  }

  /** Button and key steps on the selected sticker: 'smaller' | 'bigger' | 'turn' | 'turnBack' | 'remove'. */
  function tool(name, index = selectedIndex) {
    const o = s.overlays[index];
    if (!o) return false;
    if (name === 'remove') return remove(index);
    if (name === 'smaller') return update(index, { scale: clampScale(o, o.scale / SCALE_STEP) });
    if (name === 'bigger') return update(index, { scale: clampScale(o, o.scale * SCALE_STEP) });
    if (name === 'turn') return update(index, { rot: wrapAngle(o.rot + TURN_STEP) });
    if (name === 'turnBack') return update(index, { rot: wrapAngle(o.rot - TURN_STEP) });
    return false;
  }

  function onStickerKey(event) {
    const i = Number(event.currentTarget.dataset.stickerIndex);
    const o = s.overlays[i];
    if (!o || event.target !== event.currentTarget) return;
    const step = (event.shiftKey ? KEY_STEP_PX * 5 : KEY_STEP_PX) / (k || 1);
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    let handled = true;
    if (moves[event.key]) {
      const [dx, dy] = moves[event.key];
      update(i, { x: clamp(o.x + dx, 0, L.width), y: clamp(o.y + dy, 0, L.height) });
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      remove(i);
      const next = stickerEls[Math.min(i, stickerEls.length - 1)];
      (next || stageEl).focus?.({ preventScroll: true });
    } else if (event.key === '+' || event.key === '=') tool('bigger', i);
    else if (event.key === '-') tool('smaller', i);
    else if (event.key === 'r' || event.key === 'R') tool(event.shiftKey ? 'turnBack' : 'turn', i);
    else if (event.key === 'Escape') select(-1);
    else handled = false;
    if (handled) event.preventDefault();
  }

  // ----- touch and mouse -----

  const pointers = new Map(); // pointerId -> {x, y}
  let g = null; // the gesture in progress

  const point = (e) => ({ x: e.clientX, y: e.clientY });

  function startPinch(index, before) {
    const ids = [...pointers.keys()].slice(0, 2);
    const [a, b] = ids.map((id) => pointers.get(id));
    const o = s.overlays[index];
    g = {
      mode: 'pinch',
      before,
      index,
      ids,
      d0: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
      a0: Math.atan2(b.y - a.y, b.x - a.x),
      mid0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      x0: o.x,
      y0: o.y,
      scale0: o.scale,
      rot0: o.rot,
    };
  }

  function startDrag(index, at, before) {
    const o = s.overlays[index];
    g = { mode: 'drag', before, index, start: at, x0: o.x, y0: o.y, moved: false };
  }

  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest && e.target.closest('.editor-handle-delete')) return; // its click deletes
    if (!k) measure();
    pointers.set(e.pointerId, point(e));
    try {
      stageEl.setPointerCapture(e.pointerId);
    } catch {
      // the pointer may already be gone
    }
    if (pointers.size === 1) {
      const stickerNode = e.target.closest && e.target.closest('.editor-sticker');
      const turn = e.target.closest && e.target.closest('.editor-handle-turn');
      const before = snapshot();
      if (turn && selectedIndex >= 0) {
        const o = s.overlays[selectedIndex];
        const c = toScreen(o.x, o.y);
        const p = point(e);
        g = {
          mode: 'turn',
          before,
          index: selectedIndex,
          centre: c,
          v0: { x: p.x - c.x, y: p.y - c.y },
          scale0: o.scale,
          rot0: o.rot,
        };
        e.preventDefault();
      } else if (stickerNode && layer.contains(stickerNode)) {
        const i = Number(stickerNode.dataset.stickerIndex);
        select(i);
        startDrag(i, point(e), before);
      } else {
        g = { mode: 'paper', before, start: point(e), scroll0: stageEl.scrollTop, moved: false };
      }
    } else if (pointers.size === 2 && g) {
      const index = g.mode === 'drag' || g.mode === 'turn' || g.mode === 'pinch' ? g.index : selectedIndex;
      if (index >= 0 && s.overlays[index]) startPinch(index, g.before);
      else g = { mode: 'none', before: g.before, moved: true };
    }
  }

  function onMove(e) {
    if (!pointers.has(e.pointerId) || !g) return;
    const p = point(e);
    pointers.set(e.pointerId, p);
    if (g.mode === 'drag') {
      const o = s.overlays[g.index];
      if (!o) return;
      if (Math.hypot(p.x - g.start.x, p.y - g.start.y) > TAP_SLOP / 2) g.moved = true;
      o.x = clamp(g.x0 + (p.x - g.start.x) / k, 0, L.width);
      o.y = clamp(g.y0 + (p.y - g.start.y) / k, 0, L.height);
      placeStickerEl(g.index);
    } else if (g.mode === 'turn') {
      const o = s.overlays[g.index];
      if (!o) return;
      const v = { x: p.x - g.centre.x, y: p.y - g.centre.y };
      const r0 = Math.hypot(g.v0.x, g.v0.y) || 1;
      const r1 = Math.hypot(v.x, v.y);
      if (r1 < 4) return;
      o.scale = clampScale(o, (g.scale0 * r1) / r0);
      o.rot = wrapAngle(g.rot0 + Math.atan2(v.y, v.x) - Math.atan2(g.v0.y, g.v0.x));
      placeStickerEl(g.index);
    } else if (g.mode === 'pinch') {
      const o = s.overlays[g.index];
      const a = pointers.get(g.ids[0]);
      const b = pointers.get(g.ids[1]);
      if (!o || !a || !b) return;
      const d = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      o.scale = clampScale(o, (g.scale0 * d) / g.d0);
      o.rot = wrapAngle(g.rot0 + wrapAngle(ang - g.a0));
      o.x = clamp(g.x0 + (mid.x - g.mid0.x) / k, 0, L.width);
      o.y = clamp(g.y0 + (mid.y - g.mid0.y) / k, 0, L.height);
      placeStickerEl(g.index);
    } else if (g.mode === 'paper') {
      const dy = p.y - g.start.y;
      if (Math.hypot(p.x - g.start.x, dy) > TAP_SLOP) g.moved = true;
      if (g.moved) stageEl.scrollTop = g.scroll0 - dy;
    }
  }

  function onUp(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (!g) return;
    if (pointers.size === 1 && g.mode === 'pinch') {
      // One finger left: carry on as a drag from where it is.
      const [, at] = [...pointers.entries()][0];
      startDrag(g.index, at, g.before);
      g.moved = true;
      return;
    }
    if (pointers.size > 0) return;
    const done = g;
    g = null;
    if (done.mode === 'paper' && !done.moved && e.type === 'pointerup') select(-1);
    if (commit(done.before)) {
      renderStickers();
      emit();
    }
  }

  stageEl.addEventListener('pointerdown', onDown);
  stageEl.addEventListener('pointermove', onMove);
  stageEl.addEventListener('pointerup', onUp);
  stageEl.addEventListener('pointercancel', onUp);
  const onDeleteClick = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (selectedIndex >= 0) remove(selectedIndex);
  };
  handleDelete.addEventListener('click', onDeleteClick);
  // Keep the stage from turning a long press on a sticker into the phone's picture menu.
  const onContextMenu = (event) => {
    if (event.target.closest && event.target.closest('.editor-sticker')) event.preventDefault();
  };
  stageEl.addEventListener('contextmenu', onContextMenu);

  const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => measure()) : null;
  resizeObserver?.observe(stageEl);

  const ready = Promise.all([
    ensureSheetAssets(sheetFrame),
    loadAllStickerArt().catch((err) => {
      console.warn('sticker art:', err.message);
      api.artFailed = true;
    }),
  ]).then(() => {
    if (destroyed) return;
    measure();
    paint();
    renderStickers();
  });

  const api = {
    frame,
    layout,
    ready,
    artFailed: false,
    add,
    update,
    remove,
    undo,
    canUndo: () => history.length > 0,
    select,
    selected: () => selectedIndex,
    tool,
    setCaption,
    endTyping,
    setShowDate,
    setEra,
    overlays: () => s.overlays.map(copyOverlay),
    state: () => ({ caption: s.caption, showDate: s.showDate, era: s.era, date, labels: [...labels], overlays: s.overlays.map(copyOverlay) }),
    opts,
    cells,
    displayScale: () => {
      const w = canvas.getBoundingClientRect().width;
      return w ? w / L.width : k;
    },
    measure,
    /** Redraws the preview from the cells as they are now (a retake swaps a photo in the same array). */
    refresh() {
      if (destroyed) return;
      baseCache = null;
      paint();
    },
    async exportSheet() {
      await ready;
      await ensureStickerArt(s.overlays);
      return composeSheet(sheetFrame, cells, s.overlays.map(copyOverlay), opts());
    },
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      resizeObserver?.disconnect();
      stageEl.removeEventListener('pointerdown', onDown);
      stageEl.removeEventListener('pointermove', onMove);
      stageEl.removeEventListener('pointerup', onUp);
      stageEl.removeEventListener('pointercancel', onUp);
      stageEl.removeEventListener('contextmenu', onContextMenu);
      listeners.clear();
      sheetEl.remove();
      if (baseCache) baseCache.width = 0;
      canvas.width = 0;
    },
  };
  return api;
}

// ---------- the edit screen ----------

let screenEditor = null; // {ed, frameId, cells, cellRefs, root, off}

/** The editor on the edit screen, or null. */
export function currentEditor() {
  return screenEditor ? screenEditor.ed : null;
}

function closeScreenEditor() {
  if (!screenEditor) return;
  screenEditor.off?.();
  screenEditor.ed.destroy();
  screenEditor.root.remove();
  screenEditor = null;
}

function firstPanel(frame) {
  if (frame.firstPanel && PANELS.includes(frame.firstPanel)) return frame.firstPanel;
  if (PANELS.includes(frame.pack)) return frame.pack;
  return PANELS.includes('words') ? 'words' : PANELS[0];
}

/**
 * Builds the edit screen for a frame and its photos, shows it (unless show is false) and returns the
 * editor. Replaces any editor already open.
 * @param {{frameId?: string, frame?: object, cells?: Array, clips?: Array, looks?: Array, date?: Date,
 *   labels?: string[], show?: boolean}} args
 */
export function openEditor({ frameId, frame: frameArg, cells = [], clips, looks, date, labels, show: doShow = true } = {}) {
  const frame = frameArg || getFrame(frameId);
  if (!frame) throw new Error(`openEditor: unknown frame "${frameId}"`);
  const body = document.querySelector('[data-edit-body]');
  if (!body) throw new Error('openEditor: the page has no [data-edit-body]');
  closeScreenEditor();

  app.frameId = frame.id;
  app.cells = cells;
  if (Array.isArray(labels)) app.labels = labels;

  const root = el('div', 'edit');
  const hint = el('p', 'edit-hint', { 'aria-live': 'polite' });
  const stage = el('div', 'editor-stage', { role: 'group', 'aria-label': copy.editStage });

  const tools = el('div', 'edit-tools', { role: 'group', 'aria-label': copy.stickerToolsLabel });
  const toolButtons = [
    ['smaller', copy.stickerSmaller],
    ['bigger', copy.stickerBigger],
    ['turn', copy.stickerRotate],
    ['remove', copy.stickerRemove],
  ].map(([name, text]) => {
    const b = el('button', 'edit-tool', { type: 'button', 'data-tool': name, text });
    tools.append(b);
    return b;
  });

  const tabs = el('div', 'edit-tabs', { role: 'tablist', 'aria-label': copy.editTabs });
  const panels = el('div', 'edit-panels');
  const tabList = [];
  const addTab = (id, name, panel) => {
    const tab = el('button', 'edit-tab', { type: 'button', role: 'tab', id: `edit-tab-${id}`, 'aria-controls': `edit-panel-${id}`, 'aria-selected': 'false', tabindex: '-1', 'data-panel': id, text: name });
    panel.id = `edit-panel-${id}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    panel.hidden = true;
    tabs.append(tab);
    panels.append(panel);
    tabList.push({ id, tab, panel });
  };

  for (const panelId of PANELS) {
    const tray = el('div', 'tray');
    for (const st of listStickers(panelId)) {
      const b = el('button', 'tray-sticker', { type: 'button', 'data-sticker-id': st.id, 'aria-label': copy.stickerAdd.replace('{name}', st.name), title: st.name });
      b.append(el('img', 'tray-art', { src: st.src, alt: '', draggable: 'false', loading: 'lazy' }));
      tray.append(b);
    }
    addTab(panelId, copy.stickerPanels[panelId] || panelId, tray);
  }

  const text = el('div', 'edit-text');
  const captionLabel = el('label', 'edit-field-label', { for: 'edit-caption', text: copy.captionLabel });
  const caption = el('input', 'edit-input', { id: 'edit-caption', type: 'text', autocomplete: 'off', enterkeyhint: 'done', maxlength: '120', placeholder: copy.captionPlaceholder });
  const dateLabel = el('label', 'edit-check');
  const dateBox = el('input', 'edit-checkbox', { type: 'checkbox' });
  dateLabel.append(dateBox, el('span', '', { text: copy.showDateLabel }));
  const eraSet = el('fieldset', 'edit-era');
  eraSet.append(el('legend', 'edit-era-legend', { text: copy.eraLabel }));
  const eraRadios = {};
  for (const [value, name] of [
    ['CE', copy.eraCE],
    ['BE', copy.eraBE],
  ]) {
    const label = el('label', 'edit-radio');
    const radio = el('input', 'edit-radio-input', { type: 'radio', name: 'edit-era', value });
    label.append(radio, el('span', '', { text: name }));
    eraSet.append(label);
    eraRadios[value] = radio;
  }
  const dateRow = el('div', 'edit-row');
  dateRow.append(dateLabel, eraSet);
  text.append(captionLabel, caption, dateRow);
  addTab('text', copy.editTextTab, text);

  const status = el('p', 'edit-status', { role: 'status' });
  const actions = el('div', 'edit-actions');
  const undoButton = el('button', 'btn btn-quiet edit-undo', { type: 'button', text: copy.editUndo });
  const doneButton = el('button', 'btn btn-primary edit-done', { type: 'button', text: copy.editDone });
  actions.append(undoButton, doneButton);

  root.append(hint, stage, tools, tabs, panels, status, actions);
  body.replaceChildren(root);

  const ed = createEditor(stage, frame, frame.layout, { cells, date, labels });
  // A tall strip does not fit the box: say that the photos below are one drag away, until the end of
  // the sheet is in view. It sits over the bottom of the box and lets fingers through.
  const scrollHint = el('p', 'editor-scroll-hint', { text: copy.editHintScroll, hidden: true });
  stage.append(scrollHint);
  const syncScrollHint = () => {
    scrollHint.hidden = stage.scrollHeight - stage.clientHeight - stage.scrollTop <= SCROLL_HINT_SLACK;
  };
  stage.addEventListener('scroll', syncScrollHint, { passive: true });
  // The box and the sheet in it change size on their own (screen shown, phone turned, preview drawn).
  const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(syncScrollHint) : null;
  sizes?.observe(stage);
  sizes?.observe(stage.querySelector('.editor-sheet'));
  // cellRefs: the photos as they were when the preview was last drawn, to spot a retake on return.
  const state = { ed, frameId: frame.id, cells, cellRefs: [...cells], root, off: null };
  screenEditor = state;

  // ----- tabs -----
  const openTab = (id, focus = false) => {
    root.dataset.tab = id;
    for (const t of tabList) {
      const on = t.id === id;
      t.tab.setAttribute('aria-selected', String(on));
      t.tab.tabIndex = on ? 0 : -1;
      t.panel.hidden = !on;
      if (on && focus) t.tab.focus();
    }
  };
  tabs.addEventListener('click', (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) openTab(tab.dataset.panel);
  });
  tabs.addEventListener('keydown', (event) => {
    const i = tabList.findIndex((t) => t.tab === document.activeElement);
    if (i < 0) return;
    let j = -1;
    if (event.key === 'ArrowRight') j = (i + 1) % tabList.length;
    else if (event.key === 'ArrowLeft') j = (i - 1 + tabList.length) % tabList.length;
    else if (event.key === 'Home') j = 0;
    else if (event.key === 'End') j = tabList.length - 1;
    if (j < 0) return;
    event.preventDefault();
    openTab(tabList[j].id, true);
  });
  openTab(firstPanel(frame));

  // ----- tray, tools, text -----
  panels.addEventListener('click', (event) => {
    const b = event.target.closest('.tray-sticker');
    if (b && !b.disabled) ed.add(b.dataset.stickerId);
  });
  tools.addEventListener('click', (event) => {
    const b = event.target.closest('[data-tool]');
    if (b && !b.disabled) ed.tool(b.dataset.tool);
  });
  caption.addEventListener('input', () => ed.setCaption(caption.value, { typing: true }));
  caption.addEventListener('blur', () => ed.endTyping());
  caption.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') caption.blur();
  });
  dateBox.addEventListener('change', () => ed.setShowDate(dateBox.checked));
  for (const radio of Object.values(eraRadios)) {
    radio.addEventListener('change', () => {
      if (radio.checked) ed.setEra(radio.value);
    });
  }
  undoButton.addEventListener('click', () => ed.undo());
  doneButton.addEventListener('click', () => {
    ed.select(-1);
    const detail = {
      frameId: frame.id,
      frame,
      overlays: ed.overlays(),
      opts: ed.opts(),
      cells,
      clips: clips ?? app.clips ?? null,
      looks: looks ?? app.looks ?? null,
    };
    app.edit = detail;
    window.dispatchEvent(new CustomEvent('edit:done', { detail }));
    show('export');
  });

  const sync = () => {
    const st = ed.state();
    const sel = ed.selected();
    undoButton.disabled = !ed.canUndo();
    for (const b of toolButtons) b.disabled = sel < 0;
    hint.textContent = sel >= 0 ? copy.editHintMove : st.overlays.length ? copy.editHintPick : copy.editHintAdd;
    if (caption.value !== st.caption) caption.value = st.caption;
    dateBox.checked = st.showDate;
    eraRadios.CE.checked = st.era === 'CE';
    eraRadios.BE.checked = st.era === 'BE';
    eraSet.disabled = !st.showDate;
  };
  const unsubscribe = ed.on(sync);
  state.off = () => {
    unsubscribe();
    sizes?.disconnect();
  };
  sync();
  ed.ready.then(() => {
    if (screenEditor !== state) return;
    // A sticker whose picture did not load cannot be placed: say so in plain words, with what to do.
    if (ed.artFailed) status.textContent = copy.stickerLoadFailed;
  });

  if (doShow && currentScreen() !== 'edit') show('edit');
  else ed.measure();
  return ed;
}

// Showing the edit screen after shooting opens the editor with the photos (shoot.js sets app.frameId
// and app.cells). Coming back from the export screen keeps the editor and its work.
window.addEventListener('screenchange', (event) => {
  if (event.detail.to !== 'edit') return;
  if (screenEditor && screenEditor.frameId === app.frameId && screenEditor.cells === app.cells) {
    // A retake changes app.cells in place (shoot.js), so the same array can hold a new photo: redraw
    // the preview from it and keep the stickers and caption.
    const st = screenEditor;
    const cells = st.cells;
    const retaken = cells.length !== st.cellRefs.length || cells.some((c, i) => c !== st.cellRefs[i]);
    st.ed.measure();
    if (retaken) {
      st.cellRefs = [...cells];
      st.ed.refresh();
    }
    return;
  }
  if (!app.frameId) return;
  openEditor({ frameId: app.frameId, cells: app.cells || [], labels: app.labels, show: false });
});
