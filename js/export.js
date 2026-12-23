// Export screen of ตู้คิดถึง (plan Task 9, spec goal 5): keep the finished sheet or send it on.
//
// After the editor's เสร็จแล้ว (`edit:done`, the same detail as app.edit: {frame, cells, overlays, opts,
// clips, ...}) this module fills [data-export-body]:
//   - the sheet itself, big (the person sees what they keep; it is also the picture to long-press when
//     the phone cannot save by itself),
//   - บันทึกรูป: the sheet as a PNG (kidthueng-<yyyymmdd-hhmm>.png, full sheet size),
//   - รูปสำหรับสตอรี่: the sheet on a 1080x1920 picture in the pack's story colour (share.js toStory),
//   - the clip (MP4) is the box under this one ([data-clip-export], js/clip.js), same screen.
// In a finished relay the box above ([data-relay-export], js/relay.js) comes first: send the full sheet back.
//
// Both pictures are made right after เสร็จแล้ว, before any tap, so a tap opens the share sheet at once
// (Safari opens it only straight from a tap). Each button shares its file alone through share.js:
// the share sheet where the phone has one (บันทึกรูปภาพ, LINE, IG ...), else a download. After a download
// the screen never says "saved" (a blob download inside LINE's browser keeps nothing): it says where the
// file would be and to long-press the picture, which then shows the file just downloaded. Inside an app's
// own browser (LINE, IG, Facebook, TikTok) one line before any tap says what to do if saving does nothing,
// and after a download the way out to Safari or Chrome (open-out.js), warning that the photos stay behind.
// Closing the share sheet changes nothing on screen. Nothing disappears by itself and nothing is timed.
//
// data-state on [data-export-body]: making | ready | failed (tests and styles). exportState() for tests.
// Photos never leave the phone except through the share sheet the person picks; no upload, no analytics.
// All sheet text is drawn by compose.js through sheet-text.js; this file draws none. All screen text comes
// from copy.js; look values from css/theme.css.

import copy from './copy.js';
import { composeSheet, ensureSheetAssets, resolvePalette } from './compose.js';
import { shareFiles, toStory, canvasToFile } from './share.js';
import { fileStamp } from './dates.js';
import { detectInAppBrowser } from './ua.js';
import { openOutHelp } from './open-out.js';
import { ensureStickerArt } from './stickers/index.js';

const view = { token: 0, status: 'idle', sheet: null, story: null, urls: {} };

/** For tests: {status, sheet: File|null, story: File|null}. */
export function exportState() {
  return { status: view.status, sheet: view.sheet, story: view.story };
}

const fill = (text, vars) => String(text).replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? '' : String(vars[k])));

function el(tag, className, attrs = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') node.textContent = v;
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : String(v));
  }
  return node;
}

function button(label, hint, kind) {
  const b = el('button', `btn btn-${kind}`, { type: 'button' });
  b.append(el('span', 'btn-label', { text: label }));
  if (hint) b.append(el('span', 'btn-hint', { text: hint }));
  return b;
}

function release(canvas) {
  if (!canvas) return;
  canvas.width = 0; // iPhone: hand the canvas memory back at once
  canvas.height = 0;
}

function forget() {
  for (const url of Object.values(view.urls)) URL.revokeObjectURL(url);
  view.urls = {};
  view.sheet = null;
  view.story = null;
}

/** The sheet PNG and the story PNG, made one after the other so only one big canvas lives at a time. */
async function makeFiles(detail) {
  // Sticker art still on its way (a slow connection, or a sticker re-tried after a failed load) would
  // otherwise be left out of both pictures: compose.js skips a sticker it has no image for.
  await Promise.all([ensureSheetAssets(detail.frame), ensureStickerArt(detail.overlays || [])]);
  const stamp = fileStamp();
  let sheetCanvas = null;
  let storyCanvas = null;
  try {
    sheetCanvas = composeSheet(detail.frame, detail.cells || [], detail.overlays || [], detail.opts || {});
    const sheet = await canvasToFile(sheetCanvas, `kidthueng-${stamp}.png`);
    storyCanvas = toStory(sheetCanvas, { background: resolvePalette(detail.frame).story });
    release(sheetCanvas);
    sheetCanvas = null;
    const story = await canvasToFile(storyCanvas, `kidthueng-${stamp}-story.png`);
    return { sheet, story };
  } finally {
    release(sheetCanvas);
    release(storyCanvas);
  }
}

function renderExport(detail) {
  const box = document.querySelector('[data-export-body]');
  if (!box) return;
  const token = ++view.token;
  forget();
  if (!detail || !detail.frame) {
    view.status = 'idle';
    box.replaceChildren();
    delete box.dataset.state;
    return;
  }
  const appId = detectInAppBrowser(navigator.userAgent);
  const appName = appId ? copy.inAppNames[appId] || appId : '';

  const preview = el('img', 'export-preview', { alt: copy.exportSheetAlt, 'data-export-preview': '', hidden: true });
  const status = el('p', 'export-text', { role: 'status', 'aria-live': 'polite' });
  const actions = el('div', 'export-actions');
  const save = button(copy.exportSave, copy.exportSaveHint, 'primary');
  const story = button(copy.exportStory, copy.exportStoryHint, 'secondary');
  actions.append(save, story);
  // What happened after a tap, right under the buttons (the picture above is off screen on a small phone).
  const result = el('p', 'export-text', { role: 'status', 'aria-live': 'polite', 'data-export-result': '', hidden: true });
  const inAppNote = appId ? el('p', 'export-note', { text: fill(copy.exportInApp, { app: appName }) }) : null;
  box.replaceChildren(preview, status, actions, result, ...(inAppNote ? [inAppNote] : []));

  const setState = (s) => {
    view.status = s;
    box.dataset.state = s;
  };
  const setBusy = (busy) => {
    save.disabled = busy;
    story.disabled = busy;
  };
  const say = (text) => {
    result.textContent = text;
    result.hidden = false;
    result.scrollIntoView({ block: 'nearest' });
  };
  const showPicture = (kind) => {
    preview.src = view.urls[kind];
    preview.alt = kind === 'story' ? copy.exportStoryAlt : copy.exportSheetAlt;
    preview.dataset.showing = kind;
    preview.hidden = false;
  };

  const send = async (kind) => {
    const file = view[kind];
    if (!file) return;
    let outcome;
    try {
      // Straight from the tap, no await before it: Safari opens the share sheet only then.
      outcome = await shareFiles([file]);
    } catch (err) {
      console.warn('export: sharing failed', err);
      outcome = 'failed';
    }
    if (token !== view.token) return;
    if (outcome === 'cancelled') {
      // The person closed the share sheet: nothing was kept, so say so and what to tap.
      say(kind === 'sheet' ? copy.exportSaveCancelled : copy.exportStoryCancelled);
      return;
    }
    if (outcome === 'shared') {
      say(copy.exportShared);
      return;
    }
    // A download, or no way to share: the picture stays on screen for a long press.
    showPicture(kind);
    if (outcome === 'failed') {
      say(copy.exportShareFailed);
      return;
    }
    if (appId) {
      if (!box.querySelector('[data-export-inapp]')) result.after(openOutHelp({ prefix: 'export', marker: 'data-export-inapp' }));
      if (inAppNote) inAppNote.hidden = true; // the message below says the same and more
      say(fill(copy.exportInAppDownloaded, { app: appName }));
      box.querySelector('[data-export-inapp]').scrollIntoView({ block: 'nearest' });
      return;
    }
    say(copy.exportDownloaded);
  };
  save.addEventListener('click', () => send('sheet'));
  story.addEventListener('click', () => send('story'));

  const make = async () => {
    setState('making');
    setBusy(true);
    status.textContent = copy.exportMaking;
    box.querySelector('[data-export-retry]')?.remove();
    let files;
    try {
      files = await makeFiles(detail);
    } catch (err) {
      if (token !== view.token) return;
      console.warn('export: making the pictures failed', err);
      setState('failed');
      status.textContent = copy.exportFailed;
      const again = button(copy.exportRetry, null, 'quiet');
      again.classList.add('btn-center');
      again.dataset.exportRetry = '';
      again.addEventListener('click', make);
      status.after(again);
      return;
    }
    if (token !== view.token) return;
    view.sheet = files.sheet;
    view.story = files.story;
    view.urls = { sheet: URL.createObjectURL(files.sheet), story: URL.createObjectURL(files.story) };
    showPicture('sheet');
    status.textContent = copy.exportReady;
    setBusy(false);
    setState('ready');
  };
  make();
}

window.addEventListener('edit:done', (event) => renderExport(event.detail || {}));
