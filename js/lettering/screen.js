// The gel hand on screen: draws the text of some elements (the wordmark, screen headings, pack names) with the
// lettering engine as an inline SVG, so the phone shows the same white-gel hand as the sheet (lettering pick 1
// เจลขาววาดเล่น). Which elements get the hand is a look decision: css/theme.css lists them in --hand-on. Buttons and
// step instructions stay in the web font (senior screen rules), so they are never in that list.
//
// The real text stays in the element for screen readers and tests (a visually hidden span, class hand-sr); the
// SVG is aria-hidden and paints in currentColor. Text the hand has no letter for (an emoji) is left as it is.
// Text that changes later (main.js sets headings when a screen opens) is redrawn by a MutationObserver.
import { GEL, PEN_W, canDraw, handLayout, inkBox, handOutlines, seedOf } from './index.js';
import { outlinesToPath } from './pen.js';

const EM = GEL.metrics.em ?? 1.8;
const NS = 'http://www.w3.org/2000/svg';
const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;

/** Words the Thai word breaker splits in two but a reader takes as one: a heading never breaks inside. */
const KEEP = /(ส่งต่อ)/;

function words(text) {
  if (!segmenter) return text.split(/(\s+)/);
  return text.split(KEEP).flatMap((part, i) => (i % 2 ? [part] : Array.from(segmenter.segment(part), (s) => s.segment)));
}

function rootVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Greedy wrap in hand units (Thai word breaks from Intl.Segmenter). */
function wrap(text, maxW, seed, w) {
  const width = (t) => {
    const b = inkBox(handLayout(t.trim(), seed, w), w);
    return b.x1 - b.x0;
  };
  const lines = [];
  let line = '';
  for (const seg of words(text)) {
    if (!line.trim() && /^\s+$/.test(seg)) continue;
    if (!line || width(line + seg) <= maxW) line += seg;
    else {
      lines.push(line.trim());
      line = /^\s+$/.test(seg) ? '' : seg;
    }
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

function render(el) {
  const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
  const svg = el.querySelector(':scope > svg.hand-svg');
  const width = el.clientWidth;
  if (svg && el.dataset.handText === text && el.dataset.handW === String(width)) return;
  if (!text || !canDraw(text) || !width) {
    if (svg) {
      el.dataset.handText = '';
      el.textContent = text;
    }
    return;
  }
  const cs = getComputedStyle(el);
  const px = parseFloat(cs.fontSize) || 20;
  const unit = px / EM / 100;
  const bold = (parseInt(cs.fontWeight, 10) || 400) >= 600;
  const penMin = parseFloat(rootVar('--hand-pen-min')) || 0;
  const w = Math.min(PEN_W * 1.8, Math.max(PEN_W * (bold ? 1.2 : 1), penMin / unit));
  const seed = seedOf(text);
  const lines = wrap(text, width / unit, seed, w);
  const runs = lines.map((l) => handLayout(l, seed, w));
  const inks = runs.map((r) => inkBox(r, w));
  const lead = Math.max(1.45, parseFloat(cs.lineHeight) / px || 1.45) * EM * 100;
  let y = -inks[0].y0;
  let d = '';
  let maxW = 0;
  const align = cs.textAlign;
  const blockW = Math.max(...inks.map((b) => b.x1 - b.x0));
  runs.forEach((run, i) => {
    const b = inks[i];
    const lw = b.x1 - b.x0;
    let x = -b.x0;
    if (align === 'center') x += (blockW - lw) / 2;
    else if (align === 'right' || align === 'end') x += blockW - lw;
    d += outlinesToPath(handOutlines(run, w), x * unit, y * unit, unit);
    maxW = Math.max(maxW, lw);
    if (i < runs.length - 1) y += Math.max(lead, b.y1 - inks[i + 1].y0 + 14);
  });
  const H = (y + inks[inks.length - 1].y1) * unit;
  const W = blockW * unit;
  const out = document.createElementNS(NS, 'svg');
  out.setAttribute('class', 'hand-svg');
  out.setAttribute('aria-hidden', 'true');
  out.setAttribute('focusable', 'false');
  out.setAttribute('width', String(Math.ceil(W + 2)));
  out.setAttribute('height', String(Math.ceil(H + 2)));
  out.setAttribute('viewBox', `-1 -1 ${Math.ceil(W + 2)} ${Math.ceil(H + 2)}`);
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', 'currentColor');
  out.append(path);
  const sr = document.createElement('span');
  sr.className = 'hand-sr';
  sr.textContent = text;
  el.dataset.handText = text;
  el.dataset.handW = String(width);
  el.replaceChildren(out, sr);
}

function selector() {
  return rootVar('--hand-on').replace(/^["']|["']$/g, '');
}

let pending = false;
function renderAll() {
  pending = false;
  const sel = selector();
  if (!sel) return;
  for (const el of document.querySelectorAll(sel)) {
    if (el.closest('[hidden]')) continue;
    render(el);
  }
}

function schedule() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(renderAll);
}

/** Starts drawing the hand on screen (once). */
export function startScreenHand() {
  if (typeof document === 'undefined' || startScreenHand.started) return;
  startScreenHand.started = true;
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
  addEventListener('resize', schedule);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
  schedule();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startScreenHand, { once: true });
  else startScreenHand();
}
