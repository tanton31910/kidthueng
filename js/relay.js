// Relay flow of ตู้คิดถึง (plan Task 8): 2 to 4 people far apart make one sheet by passing the baton
// picture through a chat. Photos never leave the phone except through the share sheet the user picks;
// this module makes no network request of any kind.
//
// Starting (home ถ่ายกับคนที่คิดถึง): frames screen (relay frames, chips narrow them by the number of
//   people) -> camera, person 0 (shoot.js starts it on `frame:chosen`) -> shoot.js `shoot:done` with
//   mode 'relay' is taken over here -> relay screen: preview, optional label under the person's photos
//   (e.g. แม่ อุดร), ทำรูปส่งต่อ builds the baton (baton.js) -> ส่งรูปนี้ในแชต opens the share sheet with
//   the picture and copy.batonMessage + the booth link (#j=...), or downloads it where the phone cannot
//   share files; the picture stays on screen for a long press, and LINE's in-app browser gets
//   copy.relayLineHint.
// Receiving (home ต่อรูปที่ได้รับ, or a link with #j= which opens the receive screen by itself): who sent
//   it (from the link), how to save the picture from LINE (copy.saveFromLine), a file input ->
//   readBaton. A complete baton goes straight to the editor (Review Focus 5). Otherwise the screen says
//   whose turn it is and how many photos, and one button opens the camera for the next person's slots
//   with everyone else's photos kept. Then the relay screen again: a new baton, or, when the sheet is
//   now full, ไปแต่งรูป -> editor -> export screen whose first button sends the full sheet back
//   (copy.sendBackAll). A picture the booth cannot read gives the Thai message from batonErrorMessage
//   (says to save the original picture, not a screenshot) with a button to choose again; an unknown
//   frame or newer booth in the link shows its message before any picture is chosen.
// Local resume: the relay so far (frame, person, photos, labels, looks) is kept in IndexedDB
//   (draft.js) after every photo, after reading a baton and after typing the label; the home screen and
//   the receive screen offer copy.resumeDraft while one is stored. The #j= link is cleared from the
//   address once its picture is read, so a reload (iOS drops the page when LINE takes over) comes back
//   to the home screen with that offer, not to the receive screen. Reading the same baton again keeps
//   the photos this person already took (copy.receiveKeptOwn). (Inside an app's browser the link stays
//   in the address, so it can still be carried to Safari or Chrome.) Only a send through the share sheet
//   clears the stored relay: a download may save nothing (LINE on Android) or land in Files instead of
//   Photos (iOS), so after a download the photos stay and the screen says to long-press the picture.
//
// For parents and grandparents (research/2026-12-13-kidthueng-audience-family.md, Task 11): the relay
//   landing (receive screen) starts with who invites them and that it is free with no sign-up, the frame
//   they are joining and a few-second demo clip (demo.js), before any step; the steps count ขั้นที่ 1, 2, 3
//   จาก 3 on this path (pick the picture, shoot, send on) as on the starter's path (frame, shoot, send);
//   one sentence comes before the button that opens the camera; the send step shows the ready-made
//   message that goes with the picture and link (batonMessage, with the sender's name when given) and
//   a button that copies it with the link, for chats that drop the text from the share sheet.
// Events on window: `relay:draft-saved` {filled} after each save. relayState() is the state for tests.
// Look values come from css/theme.css; sheet text is drawn by compose.js/sheet-text.js only.

import copy from './copy.js';
import { show, app, currentScreen } from './main.js';
import { getFrame } from './packs/index.js';
import { computeLayout } from './layout.js';
import { renderThumbnail, ensureSheetAssets, composeSheet } from './compose.js';
import { encodeMeta, decodeMeta, batonLink, metaFromLink, buildBatonImage, readBaton, batonErrorMessage, clampLabel, labelsWithPhotos, BATON_VERSION } from './baton.js';
import { startSession } from './shoot.js';
import { openEditor } from './editor.js';
import { shareFiles } from './share.js';
import { saveDraft, loadDraft, hasDraft, clearDraft } from './draft.js';
import { externalBrowserUrl, inAppBrowser, inlineVideoBlocked } from './ua.js';
import { arrivalBox } from './open-out.js';
import { fileStamp } from './dates.js';
import { ensureStickerArt } from './stickers/index.js';
import { fillDemo } from './demo.js';

/** The relay on this phone: {frame, layout, personIndex, cells, looks, clips, labels, baton}. */
let relay = null;

export function relayState() {
  return relay;
}

const fmt = (template, vars = {}) => String(template).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));

function el(tag, className, attrs = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') node.textContent = v;
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : String(v));
  }
  return node;
}

function button(label, { primary = true, secondary = false, className = '' } = {}) {
  const kind = primary && !secondary ? 'btn-primary' : secondary ? 'btn-secondary' : 'btn-quiet';
  const b = el('button', `btn ${kind} btn-center ${className}`.trim(), { type: 'button' });
  b.append(el('span', 'btn-label', { text: label }));
  return b;
}

function setLabel(btn, text) {
  btn.querySelector('.btn-label').textContent = text;
}

function newRelay(frame, personIndex, { cells = [], labels = [], looks = [], clips = [] } = {}) {
  const layout = computeLayout(frame.layout);
  const n = layout.slots.length;
  const at = (arr, i) => (Array.isArray(arr) && arr[i] ? arr[i] : null);
  return {
    frame,
    layout,
    personIndex,
    cells: Array.from({ length: n }, (_, i) => at(cells, i)),
    looks: Array.from({ length: n }, (_, i) => at(looks, i)),
    clips: Array.from({ length: n }, (_, i) => at(clips, i)),
    labels: Array.from({ length: layout.people }, (_, p) => clampLabel(typeof labels[p] === 'string' ? labels[p] : '')),
    baton: null,
  };
}

const ownSlots = (r) => r.layout.slots.map((s, i) => (s.person === r.personIndex ? i : -1)).filter((i) => i >= 0);
const isComplete = (r) => r.cells.every(Boolean);

/** First person with an empty slot, or -1 when every slot is filled. */
function nextPerson(layout, filled) {
  for (let p = 0; p < layout.people; p++) {
    if (layout.slots.some((s, i) => s.person === p && !filled[i])) return p;
  }
  return -1;
}

/** Labels of the people who have photos in, joined for a sentence ("แม่ อุดร กับ พี่ กทม."). */
function namesOf(layout, filled, labels) {
  const names = [];
  for (let p = 0; p < layout.people; p++) {
    const has = layout.slots.some((s, i) => s.person === p && filled[i]);
    const name = (labels[p] || '').trim();
    if (has && name) names.push(name);
  }
  return names.join(copy.namesJoin);
}

const stepLabel = (i) => el('p', 'step-count relay-step', { text: fmt(copy.stepOf, { i, n: 3 }) });

/** The ready-made message that goes with the baton: who sends it (their label), then what to do. */
function inviteMessage(r) {
  const name = (r.labels[r.personIndex] || '').trim();
  return name ? `${fmt(copy.batonMessageFrom, { name })} ${copy.batonMessage}` : copy.batonMessage;
}

/** Looks travel per slot; only filled slots carry one. */
function metaNow(r) {
  return {
    v: BATON_VERSION,
    frameId: r.frame.id,
    people: r.layout.people,
    filled: r.cells.map(Boolean),
    labels: r.labels.map(clampLabel),
    looks: r.cells.map((c, i) => {
      const l = r.looks[i];
      return c && l && typeof l.look === 'string' ? { look: l.look, smooth: Math.max(0, Math.min(100, Math.round(Number(l.smooth) || 0))) } : null;
    }),
  };
}

// ---------- draft (local resume) ----------

function persist() {
  if (!relay) return Promise.resolve();
  const r = relay;
  return saveDraft({ frameId: r.frame.id, personIndex: r.personIndex, cells: r.cells, labels: r.labels, looks: r.looks })
    .then(({ filled }) => window.dispatchEvent(new CustomEvent('relay:draft-saved', { detail: { filled } })))
    .catch((err) => console.warn('relay: could not keep the photos on this phone', err));
}

/** Shows or hides every resume offer (home screen, receive screen) by whether a relay is stored. */
async function refreshResume() {
  const cards = document.querySelectorAll('[data-resume]');
  if (!cards.length) return;
  const stored = await hasDraft();
  for (const card of cards) card.hidden = !stored;
}

/**
 * Removes the #j= link from the address bar entry, once its picture has been read. Not inside an app's
 * browser: the person still has to leave it, and both the app's menu (open in browser) and คัดลอกลิงก์
 * take the address as it stands.
 */
function clearLinkHash() {
  if (inAppBrowser()) return;
  if (!metaFromLink(location.hash)) return;
  history.replaceState(history.state, '', location.pathname + location.search);
}

async function resumeDraft() {
  const d = await loadDraft();
  const frame = d && getFrame(d.frameId);
  if (!frame) {
    await clearDraft();
    refreshResume();
    return;
  }
  relay = newRelay(frame, d.personIndex, d);
  app.mode = 'relay';
  app.frameId = frame.id;
  const own = ownSlots(relay);
  startSession({ frame, personIndex: relay.personIndex, cells: relay.cells, looks: relay.looks, mode: 'relay', autoOpen: !own.every((i) => relay.cells[i]) });
  show('camera');
}

// ---------- preview ----------

/** Draws the sheet so far (photos, labels, the invitation in empty slots) into a box. */
async function drawPreview(box, r) {
  await ensureSheetAssets(r.frame);
  if (!box.isConnected) return;
  const width = box.clientWidth || 320;
  const canvas = renderThumbnail(r.frame, {
    width,
    pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
    cells: r.cells,
    opts: { labels: r.labels, emptyText: copy.slotWaiting, caption: '', showDate: false },
  });
  canvas.className = 'relay-preview-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  box.replaceChildren(canvas);
}

/** The frame alone (as in the frame picker) with the names from the link, for the relay landing. */
async function drawFrameOnly(box, frame, labels) {
  await ensureSheetAssets(frame);
  if (!box.isConnected) return;
  const height = box.clientHeight || 160;
  const canvas = renderThumbnail(frame, { height, pixelRatio: Math.min(window.devicePixelRatio || 1, 2), opts: { labels, caption: '', showDate: false } });
  canvas.className = 'relay-welcome-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  box.replaceChildren(canvas);
}

// ---------- relay screen: label, baton, send ----------

let relayView = null;

function openRelayScreen() {
  renderRelay();
  if (currentScreen() !== 'relay') show('relay');
}

function renderRelay() {
  const body = document.querySelector('[data-relay-body]');
  if (!body || !relay) return;
  const r = relay;
  const complete = isComplete(r);
  const root = el('div', 'relay');
  const intro = el('p', 'relay-text', { text: complete ? copy.relayIntroLast : copy.relayIntroNext });
  const turn = turnTag(r.personIndex);
  const step = complete ? null : stepLabel(3);
  const preview = el('div', 'relay-preview');

  const field = el('div', 'relay-field');
  const label = el('label', 'relay-field-label', { for: 'relay-label', text: copy.relayLabelField });
  const note = el('p', 'relay-note', { id: 'relay-label-note', text: copy.relayLabelHint });
  const input = el('input', 'relay-input', {
    id: 'relay-label',
    type: 'text',
    autocomplete: 'off',
    enterkeyhint: 'done',
    placeholder: copy.relayLabelPlaceholder,
    'aria-describedby': 'relay-label-note',
  });
  input.value = r.labels[r.personIndex] || '';
  field.append(label, note, input);

  const error = el('p', 'relay-error', { role: 'alert', hidden: true });
  const status = el('p', 'relay-status relay-text', { role: 'status', 'aria-live': 'polite' });
  const main = button(complete ? copy.relayToEdit : copy.relayMakeBaton);

  const sendBox = el('div', 'relay-send', { hidden: true });
  const ready = el('p', 'relay-text', { text: copy.relayReadyHint });
  const img = el('img', 'relay-baton', { alt: copy.relayBatonAlt });
  const send = button(copy.relaySend);
  const longPress = el('p', 'relay-note', { text: copy.longPressToSave, hidden: true });
  const notice = el('p', 'relay-note', { role: 'status', hidden: true });
  // The ready-made message for the chat, shown in full, with a button that copies it with the link.
  const invite = el('div', 'relay-invite');
  const inviteText = el('p', 'relay-invite-text relay-text');
  const copyInvite = button(copy.copyInvite, { primary: false, className: 'relay-copy-invite' });
  invite.append(el('p', 'relay-invite-title relay-note', { text: copy.inviteTitle }), inviteText, copyInvite);
  sendBox.append(ready, img, send, notice, longPress, invite);
  if (inAppBrowser() === 'line') sendBox.append(el('p', 'relay-note', { text: copy.relayLineHint }));

  root.append(...[step, turn, intro, preview, field, error, status, main, sendBox].filter(Boolean));
  body.replaceChildren(root);
  relayView = { preview, input, main, sendBox };
  drawPreview(preview, r).catch((err) => console.warn('relay preview', err));

  let frameReq = 0;
  input.addEventListener('input', () => {
    r.labels[r.personIndex] = clampLabel(input.value);
    if (r.baton) dropBaton();
    cancelAnimationFrame(frameReq);
    frameReq = requestAnimationFrame(() => drawPreview(preview, r).catch(() => {}));
  });
  input.addEventListener('change', () => persist());
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') input.blur();
  });

  function dropBaton() {
    if (r.baton) URL.revokeObjectURL(r.baton.url);
    r.baton = null;
    sendBox.hidden = true;
    main.hidden = false;
    preview.hidden = false;
    status.textContent = '';
    main.before(status); // back out of the send box (now hidden), where the next progress line shows
  }

  main.addEventListener('click', async () => {
    error.hidden = true;
    r.labels[r.personIndex] = clampLabel(input.value);
    persist();
    if (complete) {
      app.mode = 'relay';
      openEditor({ frame: r.frame, cells: r.cells, labels: r.labels, looks: r.looks, clips: r.clips });
      return;
    }
    main.disabled = true;
    status.textContent = copy.relayMaking;
    try {
      const meta = metaNow(r);
      const blob = await buildBatonImage({ frame: r.frame, cells: r.cells, meta });
      if (r.baton) URL.revokeObjectURL(r.baton.url);
      r.baton = {
        file: new File([blob], `kidthueng-${fileStamp()}-baton.jpg`, { type: 'image/jpeg' }),
        url: URL.createObjectURL(blob),
        // The link typed into the chat (not the one in the QR code): LINE opens it in the phone's own
        // browser because of ?openExternalBrowser=1. Other apps ignore the parameter.
        link: externalBrowserUrl(batonLink(encodeMeta(meta)), { app: 'line' }),
      };
      img.src = r.baton.url;
      inviteText.textContent = inviteMessage(r);
      setLabel(copyInvite, copy.copyInvite);
      await img.decode().catch(() => {});
      status.textContent = '';
      main.hidden = true;
      preview.hidden = true; // the baton picture shows the same sheet; one picture on screen is enough
      sendBox.hidden = false;
      longPress.hidden = true;
      notice.hidden = true;
      sendBox.scrollIntoView({ block: 'start', behavior: 'auto' });
      send.focus({ preventScroll: true });
    } catch (err) {
      console.warn('relay: building the baton failed', err);
      status.textContent = '';
      error.textContent = copy.relayMakeFailed;
      error.hidden = false;
    } finally {
      main.disabled = false;
    }
  });

  send.addEventListener('click', async () => {
    if (!r.baton) return;
    notice.hidden = true;
    let result;
    try {
      result = await shareFiles([r.baton.file], {
        text: inviteMessage(r),
        url: r.baton.link,
        onLinkCopied: () => {
          notice.textContent = copy.linkCopiedNotice;
          notice.hidden = false;
        },
      });
    } catch (err) {
      console.warn('relay: sharing failed', err);
      notice.textContent = copy.relayShareFailed;
      notice.hidden = false;
      longPress.hidden = false;
      return;
    }
    if (result === 'shared') {
      status.textContent = copy.relaySent;
      sendBox.after(status);
      clearDraft().then(refreshResume);
    } else if (result === 'downloaded') {
      // Nothing is known to be saved: keep the stored relay and say how to save the picture by hand.
      status.textContent = copy.relayDownloaded;
      longPress.hidden = true;
      // Right under the button that was just tapped, and on the screen: nothing else visibly changed.
      send.after(status);
      status.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }
  });

  copyInvite.addEventListener('click', async () => {
    if (!r.baton) return;
    const text = `${inviteMessage(r)}\n${r.baton.link}`;
    try {
      await navigator.clipboard.writeText(text);
      setLabel(copyInvite, copy.inviteCopied);
    } catch (err) {
      // No clipboard (older in-app browsers): leave the text selected so a long press can copy it.
      console.warn('relay: copying the message failed', err);
      inviteText.textContent = text;
      const range = document.createRange();
      range.selectNodeContents(inviteText);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
  });
}

// ---------- receive screen ----------

let pendingReceive = null;
let receiveBuilt = false;
/** The full page link, set only while checkHash shows the receive screen (the address is bare then). */
let arrivalLink;

/** What the #j= link says before any picture: {meta, error} (error is the Thai message, or null). */
function readLinkHint(str) {
  try {
    const meta = decodeMeta(str);
    const frame = getFrame(meta.frameId);
    if (!frame) return { meta, error: copy.batonUnknownFrame };
    const L = computeLayout(frame.layout);
    if (L.kind !== 'relay' || L.people !== meta.people || L.slots.length !== meta.filled.length) return { meta, error: copy.batonUnknownFrame };
    meta.labels = labelsWithPhotos(L, meta);
    return { meta, error: null };
  } catch (err) {
    if (err && err.code === 'version') return { meta: null, error: copy.batonNewerVersion };
    return { meta: null, error: null }; // a damaged link: the picture decides
  }
}

function renderReceive({ meta = null, error = null } = {}) {
  const body = document.querySelector('[data-receive-body]');
  if (!body) return;
  receiveBuilt = true;
  const root = el('div', 'relay');
  root.append(...[arrivalBox(arrivalLink)].filter(Boolean)); // inside an app's browser: the way out, before anything

  // Before anything else: who invites you and that it is free with no sign-up. Step 1 and its button
  // come next, on the first screen. The frame you are joining (from the link; the photos come with the
  // picture in step 1) and a few-second demo sit below, so the demo's drawn button is not tapped.
  const frame = meta ? getFrame(meta.frameId) : null;
  const names = frame ? namesOf(computeLayout(frame.layout), meta.filled, meta.labels) : '';
  const welcome = el('section', 'relay-welcome');
  welcome.append(el('p', 'relay-lead relay-invite-line', { text: names ? fmt(copy.receiveInvite, { names }) : copy.receiveInviteSomeone }));
  welcome.append(el('p', 'relay-free', { text: copy.freeNoSignup }));
  const showRow = el('div', 'relay-welcome-show');
  if (frame && !error) {
    const framePreview = el('div', 'relay-welcome-frame', { role: 'img', 'aria-label': copy.receiveFrameAlt });
    showRow.append(framePreview);
    drawFrameOnly(framePreview, frame, meta.labels || []).catch((err) => console.warn('relay landing preview', err));
  }
  // Where the phone would play the clip in its own full-screen player, the clip is left out.
  if (!inlineVideoBlocked()) {
    const demo = el('figure', 'demo relay-demo');
    fillDemo(demo, 'receive');
    showRow.append(demo);
  }
  root.append(welcome);
  const alert = el('p', 'relay-error', { role: 'alert', hidden: !error, text: error || '' });

  // Photos of an unfinished relay on this phone (e.g. the page reloaded mid-turn): offer them here too.
  const resumeCard = el('div', 'resume-card', { 'data-resume': true, hidden: true });
  // The pick button below stays the one main button of this screen.
  const resumeBtn = button(copy.resumeDraft, { secondary: true });
  resumeBtn.dataset.action = 'resume-draft';
  const discardBtn = button(copy.resumeDraftDiscard, { primary: false });
  discardBtn.dataset.action = 'discard-draft';
  resumeCard.append(el('p', 'relay-text', { text: copy.resumeDraftHint }), resumeBtn, discardBtn);

  // Step 1: save the picture from the chat, then choose it.
  const pickBox = el('section', 'relay-step-box');
  pickBox.append(stepLabel(1));
  pickBox.append(el('h3', 'relay-heading', { text: copy.saveFromLineTitle }));
  const steps = el('ol', 'relay-steps');
  for (const s of copy.saveFromLine) steps.append(el('li', 'relay-text', { text: s }));
  pickBox.append(steps);
  const pick = el('label', 'btn btn-primary btn-center relay-pick');
  const input = el('input', 'visually-hidden', { type: 'file', accept: 'image/*' });
  const pickText = el('span', 'btn-label', { text: copy.receivePick });
  pick.append(input, pickText);
  const status = el('p', 'relay-status relay-text', { role: 'status', 'aria-live': 'polite' });
  pickBox.append(pick, status, el('p', 'relay-note', { text: copy.saveFromLineNote }));

  // Step 2: whose turn, the sheet so far, one button to open the camera.
  const turnBox = el('section', 'relay-step-box', { hidden: true });

  root.append(alert, resumeCard, pickBox, turnBox, showRow, el('p', 'relay-text', { text: copy.receiveLead }));
  body.replaceChildren(root);
  refreshResume();

  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    alert.hidden = true;
    turnBox.hidden = true;
    pick.classList.add('is-busy');
    status.textContent = copy.receiveReading;
    let res;
    try {
      res = await readBaton(file);
    } catch (err) {
      status.textContent = '';
      pick.classList.remove('is-busy');
      alert.textContent = batonErrorMessage(err);
      alert.hidden = false;
      pickText.textContent = copy.receivePickAgain;
      alert.scrollIntoView({ block: 'center', behavior: 'auto' });
      return;
    }
    status.textContent = '';
    pick.classList.remove('is-busy');
    clearLinkHash();
    const { meta } = res;
    if (res.complete) {
      relay = newRelay(res.frame, null, { cells: res.cells, labels: meta.labels, looks: meta.looks });
      app.mode = 'relay';
      openEditor({ frame: relay.frame, cells: relay.cells, labels: relay.labels, looks: relay.looks, clips: [] });
      return;
    }
    const L = computeLayout(res.frame.layout);
    const next = nextPerson(L, meta.filled);
    const fresh = { cells: res.cells, labels: meta.labels, looks: meta.looks };
    const kept = keepOwnShots(res.frame, next, fresh, await loadDraft());
    relay = newRelay(res.frame, next, kept || fresh);
    persist();
    resumeCard.hidden = true; // the stored relay is this one now
    renderTurn(turnBox, { kept: Boolean(kept) });
    pickText.textContent = copy.receivePickAgain;
    turnBox.hidden = false;
    turnBox.scrollIntoView({ block: 'start', behavior: 'auto' });
  });
}

/**
 * When the stored relay is this same baton with photos this person already took (they read it, shot,
 * then the page reloaded and they chose the picture again), returns the baton's cells with those
 * photos, label and looks kept. Otherwise null: the baton starts this person's turn afresh.
 */
function keepOwnShots(frame, personIndex, fresh, draft) {
  if (!draft || draft.frameId !== frame.id || draft.personIndex !== personIndex) return null;
  const L = computeLayout(frame.layout);
  const own = (i) => L.slots[i].person === personIndex;
  const dc = draft.cells || [];
  // The other people's photos must be the same pictures too: on a shared phone, another group on the same
  // frame and turn would otherwise take over the stored photos and name.
  const sameBaton = L.slots.every((s, i) => own(i) || (Boolean(dc[i]) === Boolean(fresh.cells[i]) && (!dc[i] || samePhoto(dc[i], fresh.cells[i]))));
  if (!sameBaton || !L.slots.some((s, i) => own(i) && dc[i])) return null;
  const pickOwn = (a, b) => L.slots.map((s, i) => (own(i) ? (a && a[i]) || null : (b && b[i]) || null));
  const labels = Array.from({ length: L.people }, (_, p) => (p === personIndex ? (draft.labels || [])[p] : (fresh.labels || [])[p]) || '');
  return { cells: pickOwn(dc, fresh.cells), labels, looks: pickOwn(draft.looks, fresh.looks) };
}

/** Mean difference (0 to 255) below which two tiny copies count as the same photo read twice. */
const SAME_PHOTO_MAX_DIFF = 8;

function samePhoto(a, b) {
  const tiny = (src) => {
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high';
    x.drawImage(src, 0, 0, 8, 8);
    return x.getImageData(0, 0, 8, 8).data;
  };
  const da = tiny(a);
  const db = tiny(b);
  let sum = 0;
  for (let i = 0; i < da.length; i += 4) sum += Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]);
  return sum / (64 * 3) <= SAME_PHOTO_MAX_DIFF;
}

/** คุณคือคนที่ 3 in the person's colour (theme.css .relay-turn), drawn in the gel hand on screen. */
function turnTag(person) {
  return el('p', 'relay-turn hand', { 'data-person': person, text: copy.personYou.replace('{n}', String(person + 1)) });
}

function renderTurn(box, { kept = false } = {}) {
  const r = relay;
  const own = ownSlots(r);
  const names = namesOf(r.layout, r.cells.map(Boolean), r.labels);
  box.replaceChildren(stepLabel(2));
  if (names) box.append(el('p', 'relay-text', { text: fmt(copy.receiveTurnWho, { names }) }));
  const preview = el('div', 'relay-preview');
  const shoot = button(copy.receiveShoot);
  box.append(turnTag(r.personIndex), preview, el('p', 'relay-lead', { text: fmt(copy.receiveTurn, { n: own.length }) }));
  if (kept) box.append(el('p', 'relay-text', { role: 'status', text: copy.receiveKeptOwn }));
  // One sentence before the button that opens the camera (the phone asks right after the tap). Not in
  // an app where the booth never opens the camera: there the next screen says what to do.
  if (!inlineVideoBlocked()) box.append(el('p', 'relay-text relay-camera-hint', { text: copy.receiveShootHint }));
  box.append(shoot);
  drawPreview(preview, r).catch((err) => console.warn('relay preview', err));
  shoot.addEventListener('click', () => {
    app.mode = 'relay';
    app.frameId = r.frame.id;
    // With every own slot already taken, the camera waits for a tap instead of opening by itself.
    const autoOpen = !own.every((i) => r.cells[i]);
    startSession({ frame: r.frame, personIndex: r.personIndex, cells: r.cells, looks: r.looks, mode: 'relay', autoOpen });
    show('camera');
  });
}

function checkHash() {
  const str = metaFromLink(location.hash);
  if (!str) return;
  pendingReceive = readLinkHint(str);
  if (currentScreen() === 'receive') {
    renderReceive(pendingReceive);
    pendingReceive = null;
    return;
  }
  // Only the receive screen's history entry keeps the link (until its picture is read), so going back
  // to the screen before it does not reopen the receive screen through hashchange.
  const url = location.href;
  history.replaceState(history.state, '', location.pathname + location.search);
  arrivalLink = url;
  show('receive');
  arrivalLink = undefined;
  history.replaceState(history.state, '', url);
}

// ---------- export screen in a finished relay: send the full sheet back ----------

function renderRelayExport(detail) {
  const box = document.querySelector('[data-relay-export]');
  if (!box) return;
  // The delete offer sits at the very end of the screen (the save buttons keep the first screen).
  const forgetBox = document.querySelector('[data-relay-forget]');
  if (app.mode !== 'relay' || !relay) {
    for (const b of [box, forgetBox]) {
      b.hidden = true;
      b.replaceChildren();
    }
    return;
  }
  const hint = el('p', 'relay-text', { text: copy.sendBackAllHint });
  const send = button(copy.sendBackAll);
  const status = el('p', 'relay-status relay-text', { role: 'status', 'aria-live': 'polite' });
  const notice = el('p', 'relay-note', { role: 'status', hidden: true });
  const img = el('img', 'relay-baton', { alt: copy.editStage, hidden: true });
  // Everyone has shot: offer to take the photos off this phone (it may be a borrowed one). The sheet on
  // this screen is already made, so saving and sending still work afterwards.
  const forget = button(copy.deletePhotos, { primary: false });
  const forgetHint = el('p', 'relay-note', { text: copy.deletePhotosHint });
  const forgotten = el('p', 'relay-note', { role: 'status', hidden: true, text: copy.deletePhotosDone });
  forget.addEventListener('click', () =>
    clearDraft().then(() => {
      forget.hidden = true;
      forgetHint.hidden = true;
      forgotten.hidden = false;
      return refreshResume();
    }),
  );
  // The status sits under the picture, so "the picture above" in its text is right.
  box.replaceChildren(hint, send, notice, img, status);
  forgetBox.replaceChildren(forgetHint, forget, forgotten);
  forgetBox.hidden = false;
  box.hidden = false;

  // The picture is made before the tap, so the share sheet opens straight from it (Safari only opens
  // it from a fresh tap).
  send.disabled = true;
  const filePromise = (async () => {
    // Wait for the frame art and any sticker art still loading, or compose.js leaves those stickers out.
    await Promise.all([ensureSheetAssets(detail.frame), ensureStickerArt(detail.overlays || [])]);
    const canvas = composeSheet(detail.frame, detail.cells, detail.overlays, detail.opts);
    const blob = await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));
    canvas.width = 0;
    canvas.height = 0;
    return new File([blob], `kidthueng-${fileStamp()}.png`, { type: 'image/png' });
  })();
  filePromise.then(
    () => {
      send.disabled = false;
    },
    (err) => {
      console.warn('relay: making the sheet picture failed', err);
      status.textContent = copy.relayMakeFailed;
    },
  );

  send.addEventListener('click', async () => {
    const file = await filePromise;
    let result;
    try {
      result = await shareFiles([file], {
        text: copy.sendBackMessage,
        url: copy.siteUrl,
        onLinkCopied: () => {
          notice.textContent = copy.linkCopiedNotice;
          notice.hidden = false;
        },
      });
    } catch (err) {
      console.warn('relay: sharing failed', err);
      result = 'failed';
    }
    if (result === 'shared') status.textContent = copy.sendBackDone;
    if (result === 'downloaded' || result === 'failed') {
      if (!img.src) img.src = URL.createObjectURL(file);
      img.hidden = false;
      status.textContent = result === 'failed' ? copy.relayShareFailed : copy.sendBackDownloaded;
    }
    // Only a send through the share sheet is known to have worked; after a download the photos stay.
    if (result === 'shared') clearDraft().then(refreshResume);
  });
}

// ---------- page events ----------

window.addEventListener('frame:chosen', (event) => {
  const { frameId, mode } = event.detail || {};
  if (mode !== 'relay') return;
  const frame = getFrame(frameId);
  if (frame) relay = newRelay(frame, 0);
});

window.addEventListener('shoot:shot', () => {
  const s = app.session;
  if (!s || s.mode !== 'relay' || !relay || relay.frame.id !== s.frameId) return;
  relay.personIndex = s.personIndex;
  relay.cells = s.cells;
  relay.looks = s.looks;
  if (relay.baton) relay.baton = null;
  persist();
});

window.addEventListener('shoot:done', (event) => {
  const d = event.detail;
  if (!d || d.mode !== 'relay') return;
  event.preventDefault();
  if (!relay || relay.frame.id !== d.frameId) relay = newRelay(d.frame, d.personIndex);
  relay.personIndex = d.personIndex;
  relay.cells = d.cells;
  relay.looks = d.looks;
  relay.clips = d.clips;
  if (relay.baton) URL.revokeObjectURL(relay.baton.url);
  relay.baton = null;
  persist();
  openRelayScreen();
});

window.addEventListener('edit:done', (event) => renderRelayExport(event.detail || {}));

window.addEventListener('screenchange', (event) => {
  const { from, to } = event.detail || {};
  if (to === 'home') refreshResume();
  if (to === 'receive') {
    if (pendingReceive || from === 'home' || !receiveBuilt) {
      renderReceive(pendingReceive || {});
      pendingReceive = null;
    }
  }
  if (to === 'relay') {
    if (!relay) show('home', { replace: true });
    else if (!relayView || !relayView.preview.isConnected) renderRelay();
  }
  if (to === 'export' && app.mode !== 'relay') {
    const box = document.querySelector('[data-relay-export]');
    if (box) box.hidden = true;
  }
});

window.addEventListener('app:action', (event) => {
  const action = event.detail && event.detail.action;
  if (action === 'resume-draft') resumeDraft().catch((err) => console.warn('relay: resume failed', err));
  if (action === 'discard-draft') clearDraft().then(refreshResume);
});

window.addEventListener('app:ready', () => {
  checkHash();
  refreshResume();
});
window.addEventListener('hashchange', checkHash);
