// ตู้คิดถึง: entry module. Screen router, copy filling and the home buttons.
//
// Screens are <section data-screen="home|frames|camera|edit|export|receive|relay"> in index.html.
// show(screenId) reveals one of them, records it in history (so the phone's back gesture returns to
// the previous screen instead of leaving the site), sets <body data-active-screen="..."> and fires
// `screenchange` on window with detail {from, to}.
//
// Other modules: `import { show, app } from './main.js'` and call show() only from event handlers or
// later code, never at module top level (main.js imports screen modules, so that would be a cycle).
// Buttons with data-action="<name>" that main.js does not handle fire `app:action` on window with
// detail {action, element}, so a screen module can listen without editing this file.
// Choosing a frame sets app.frameId, fires `frame:chosen` on window with detail {frameId, mode}
// and shows the camera screen.
// When start-up has finished, `app:ready` fires on window (relay.js opens the receive screen for a
// #j= link there) and then <html data-ready="true"> is set (the e2e harness waits for it).
// The relay frame list can be narrowed by the number of people (chips above the list).
// Look values (colours, sizes) come from css/theme.css only; this file reads tokens, never hard-codes them.

import copy from './copy.js';
import { pickerGroups } from './packs/index.js';
import { layoutInfo } from './layout.js';
import { renderThumbnail, ensureSheetFonts } from './compose.js';
// Screen modules: they only add listeners at load time (no use of show/app at top level), so this
// import cycle is safe.
import './shoot.js';
import './editor.js';
import './relay.js';
import './clip.js';
import './export.js';
import './tall-export.js';
import './demo.js';
import './music.js';
import { arrivalBox } from './open-out.js';

// GitHub Pages cannot send frame-ancestors: inside someone else's frame show only a way out.
if (window.top !== window.self) {
  const out = document.createElement('a');
  out.href = location.href;
  out.target = '_top';
  out.rel = 'noopener';
  out.textContent = copy.appName;
  document.body.replaceChildren(out);
  throw new Error('framed');
}

export const SCREENS = Object.freeze(['home', 'frames', 'camera', 'edit', 'export', 'receive', 'relay']);

/** Shared state for the current session. Later modules add their own fields. */
export const app = {
  mode: null, // 'together' | 'relay'
  frameId: null,
  people: null, // relay frame list narrowed to this many people, or null for every relay frame
};

let current = null;

/** Look up a copy key; dots reach nested keys ("layoutNames.strip4"). */
export function t(key) {
  return key.split('.').reduce((node, part) => (node == null ? undefined : node[part]), copy);
}

/** Fills every [data-copy] element's text and every [data-copy-aria] aria-label under root. */
export function applyCopy(root = document) {
  for (const el of root.querySelectorAll('[data-copy]')) {
    const text = t(el.dataset.copy);
    if (typeof text === 'string') el.textContent = text;
    else console.warn(`copy.js has no text for "${el.dataset.copy}"`);
  }
  for (const el of root.querySelectorAll('[data-copy-aria]')) {
    const text = t(el.dataset.copyAria);
    if (typeof text === 'string') el.setAttribute('aria-label', text);
    else console.warn(`copy.js has no text for "${el.dataset.copyAria}"`);
  }
}

/**
 * Shows one screen and hides the others.
 * @param {string} screenId one of SCREENS
 * @param {{replace?: boolean, history?: boolean}} [opts] replace: overwrite the current history entry
 *   instead of adding one; history: false skips history entirely (used for the back gesture itself).
 */
export function show(screenId, { replace = false, history: useHistory = true } = {}) {
  if (!SCREENS.includes(screenId)) throw new Error(`unknown screen: ${screenId}`);
  const from = current;
  for (const el of document.querySelectorAll('section[data-screen]')) {
    el.hidden = el.dataset.screen !== screenId;
  }
  document.body.dataset.activeScreen = screenId;
  current = screenId;
  if (useHistory && from !== screenId) {
    const state = { screen: screenId };
    if (replace || from === null) history.replaceState(state, '');
    else history.pushState(state, '');
  }
  window.scrollTo(0, 0);
  const heading = document.querySelector(`section[data-screen="${screenId}"] :is(h1, h2)`);
  heading?.focus({ preventScroll: true });
  window.dispatchEvent(new CustomEvent('screenchange', { detail: { from, to: screenId } }));
}

/** The screen on display, or null before start-up. */
export function currentScreen() {
  return current;
}

function goBack() {
  if (history.state && history.state.screen && history.length > 1 && current !== 'home') history.back();
  else show('home', { replace: true });
}

/**
 * Frames offered for a mode, grouped by pack in season order: packs/index.js pickerGroups (the plain
 * เรียบ ๆ frames only when no designed pack has a frame of that kind).
 * @returns {Array<{pack: string, frames: object[]}>}
 */
export function framesFor(mode, today = new Date()) {
  return pickerGroups(mode, today);
}

/** Drawing time for picker previews before the browser gets a turn. */
const THUMB_SLICE_MS = 12;

/** Waits for the next animation frame: the browser paints what is drawn so far in between. */
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/** CSS pixel height of a frame preview, as theme.css sizes .frame-thumb (--thumb-height). */
function thumbHeight(list) {
  const probe = document.createElement('canvas');
  probe.className = 'frame-thumb';
  list.append(probe);
  const height = probe.getBoundingClientRect().height;
  probe.remove();
  return height > 0 ? height : parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--thumb-height')) || 0;
}

/** Shows only the relay frame cards for app.people people (all when null); hides packs left empty. */
function applyPeopleFilter() {
  for (const card of document.querySelectorAll('.frame-card[data-people]')) {
    card.hidden = app.people != null && Number(card.dataset.people) !== app.people;
  }
  for (const pack of document.querySelectorAll('.frame-pack')) {
    pack.hidden = ![...pack.querySelectorAll('.frame-card')].some((c) => !c.hidden);
  }
  for (const chip of document.querySelectorAll('[data-people-filter] [data-people-choice]')) {
    const value = chip.dataset.peopleChoice === 'all' ? null : Number(chip.dataset.peopleChoice);
    chip.setAttribute('aria-pressed', String(value === app.people));
  }
}

/** Chips above the relay frame list: ทุกแบบ, 2 คน, 3 คน, 4 คน (only counts some frame has). */
function renderPeopleFilter(mode, groups) {
  const box = document.querySelector('[data-people-filter]');
  if (!box) return;
  box.replaceChildren();
  const counts = [...new Set(groups.flatMap((g) => g.frames.map((f) => layoutInfo(f.layout).people)))].sort((a, b) => a - b);
  box.hidden = mode !== 'relay' || counts.length < 2;
  if (box.hidden) return;
  if (app.people != null && !counts.includes(app.people)) app.people = null;
  const label = document.createElement('p');
  label.className = 'people-filter-label';
  label.id = 'people-filter-label';
  label.textContent = t('framesPeopleLabel');
  const row = document.createElement('div');
  row.className = 'people-filter-row';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-labelledby', label.id);
  for (const n of ['all', ...counts]) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.dataset.peopleChoice = String(n);
    chip.textContent = n === 'all' ? t('framesPeopleAll') : t('framesPeople').replace('{n}', String(n));
    row.append(chip);
  }
  box.append(label, row);
}

/** Fills the frames screen for a mode: one card per frame with a small preview of the sheet. */
export async function renderFramePicker(mode) {
  const list = document.querySelector('[data-frame-list]');
  const title = document.getElementById('frames-title');
  title.dataset.copy = mode === 'relay' ? 'framesTitleRelay' : 'framesTitle';
  title.textContent = t(title.dataset.copy);
  const step = document.querySelector('[data-frames-step]');
  if (step) {
    step.hidden = mode !== 'relay';
    step.textContent = mode === 'relay' ? t('stepOf').replace('{i}', '1').replace('{n}', '3') : '';
  }
  list.replaceChildren();
  const thumbs = [];
  const groups = framesFor(mode);
  renderPeopleFilter(mode, groups);
  for (const group of groups) {
    const section = document.createElement('section');
    section.className = 'frame-pack';
    const heading = document.createElement('h3');
    heading.className = 'frame-pack-title';
    heading.textContent = t(`packNames.${group.pack}`) || group.pack;
    const grid = document.createElement('div');
    grid.className = 'frame-grid';
    for (const frame of group.frames) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'frame-card';
      card.dataset.frameId = frame.id;
      if (mode === 'relay') card.dataset.people = String(layoutInfo(frame.layout).people);
      card.setAttribute('aria-pressed', String(app.frameId === frame.id));
      const name = document.createElement('span');
      name.className = 'frame-name';
      name.textContent = frame.name;
      card.append(name);
      grid.append(card);
      thumbs.push({ card, frame });
    }
    section.append(heading, grid);
    list.append(section);
  }
  applyPeopleFilter();
  await ensureSheetFonts();
  const height = thumbHeight(list);
  let since = performance.now();
  for (const { card, frame } of thumbs) {
    // Many cards: hand the screen back to the browser between them, so names and taps do not wait.
    if (performance.now() - since > THUMB_SLICE_MS) {
      await nextFrame();
      since = performance.now();
    }
    if (!card.isConnected) continue; // the picker was rebuilt meanwhile
    const canvas = renderThumbnail(frame, { height: height || undefined, pixelRatio: Math.min(window.devicePixelRatio || 1, 2) });
    canvas.className = 'frame-thumb';
    canvas.setAttribute('aria-hidden', 'true');
    card.prepend(canvas);
  }
}

function chooseFrame(frameId) {
  app.frameId = frameId;
  for (const card of document.querySelectorAll('.frame-card')) {
    card.setAttribute('aria-pressed', String(card.dataset.frameId === frameId));
  }
  window.dispatchEvent(new CustomEvent('frame:chosen', { detail: { frameId, mode: app.mode } }));
  show('camera');
}

function startMode(mode) {
  app.mode = mode;
  show('frames');
  renderFramePicker(mode).catch((err) => console.error('frame picker failed', err));
}

const actions = {
  'start-together': () => startMode('together'),
  'start-relay': () => startMode('relay'),
  receive: () => show('receive'),
  back: () => goBack(),
  home: () => show('home'),
};

document.addEventListener('click', (event) => {
  const card = event.target.closest('.frame-card[data-frame-id]');
  if (card) {
    chooseFrame(card.dataset.frameId);
    return;
  }
  const chip = event.target.closest('[data-people-choice]');
  if (chip) {
    app.people = chip.dataset.peopleChoice === 'all' ? null : Number(chip.dataset.peopleChoice);
    applyPeopleFilter();
    return;
  }
  const el = event.target.closest('[data-action]');
  if (!el) return;
  const name = el.dataset.action;
  if (actions[name]) actions[name](el, event);
  else window.dispatchEvent(new CustomEvent('app:action', { detail: { action: name, element: el } }));
});

window.addEventListener('popstate', (event) => {
  const screen = event.state && event.state.screen;
  show(SCREENS.includes(screen) ? screen : 'home', { history: false });
});

/** Copies the theme's --browser-bar colour into <meta name="theme-color"> (light and dark). */
function syncBrowserBar() {
  const colour = getComputedStyle(document.documentElement).getPropertyValue('--browser-bar').trim();
  if (!colour) return;
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
  }
  meta.content = colour;
}

function start() {
  document.title = copy.pageTitle; // the same words as the static <title>, which search engines read
  syncBrowserBar();
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', syncBrowserBar);
  applyCopy();
  const wayOut = arrivalBox();
  if (wayOut) {
    const slot = document.querySelector('[data-inapp-home]');
    slot.append(wayOut);
    slot.hidden = false;
  }
  show('home', { replace: true });
  window.dispatchEvent(new CustomEvent('app:ready'));
  document.documentElement.dataset.ready = 'true';
}

start();
