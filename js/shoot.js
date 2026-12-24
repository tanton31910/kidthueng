// Camera screen of ตู้คิดถึง: live preview, countdown, continuous shooting, retake, flip, mirror,
// camera errors, in-app browsers, and recovery when the camera stops mid-session.
//
// startSession({frame, personIndex = 0, onShot, onDone, cells, clips, looks, mode, doneLabel, autoOpen = true})
//   frame: frame object or id. Shoots the slots of `personIndex` (layout slots with that person) in order.
//   cells/clips/looks: optional arrays (one entry per layout slot) to start from, e.g. the photos of
//   earlier people in a relay; other people's entries are kept as they are.
//   onShot({slotIndex, bitmap, clip}) after every photo (clip: the last seconds of that countdown from
//   clip.js startClipCapture, {frames, fps, width, height}, or null where the phone cannot make clips).
//   onDone(result) when the user taps the done button; without onDone the module fires a cancelable
//   `shoot:done` event on window (detail = result) and, unless a listener calls preventDefault(), shows
//   the edit screen. result = {frame, frameId, mode, personIndex, slots, cells, clips, looks}.
//   Returns the session controller {retake, flip, stop, session}.
// retake(slotIndex): shoots that slot again (global slot index of the layout).
// flip(): front <-> back camera.
// stopSession(): turns the camera off and forgets the session.
// Choosing a frame (main.js `frame:chosen`) starts a session for person 0 by itself. relay.js may call
// startSession again with its own options; the new session replaces the old one.
//
// State for other modules: app.session (main.js) = {frameId, frame, layout, mode, personIndex, slots,
// cells, clips, looks, facing, state}; cells/clips/looks fill in as photos are taken. Events on window:
// `shoot:state` {state}, `shoot:shot` {slotIndex, personIndex, filled, total}, `shoot:done` (above).
// The camera body element carries data-state="idle|opening|inapp|error|ready|countdown|interrupted|review",
// data-facing, data-mirrored and data-error for styles and tests.
//
// A web view that will not play video inside the page (an iPhone app that leaves its web view as it
// comes; the viewer TikTok uses for links in chats is one, reported 24 Dec 2569): the phone puts the
// camera in its own full-screen player, and closing that player pauses the video for good, so the
// preview froze and all four photos were the same picture. Three guards:
//   1. where ua.js inlineVideoBlocked() says so, the camera is never opened: the panel says the app
//      cannot show the camera and offers the way to Safari, the link and photos from the phone
//      (data-error "noinline"), with no "try here" button;
//   2. if the phone's own player takes the camera video anyway and gives it back paused, the same panel
//      shows as soon as that player closes, ua.js is told (noteNativePlayer), and the camera is not
//      opened again in this page;
//   3. a paused camera video is never photographed: the watchdog and the shutter treat it as a camera
//      that stopped (the panel's button opens it again from a tap).
//
// Colour looks and หน้าใส go through js/filters.js (WebGL): the preview and the saved photo use the
// same filter and settings, so the photo looks like the preview. A frame's forcedFilter locks the look.
// หน้าใส has ใสน้อยลง/ใสขึ้น buttons (steps of SMOOTH_STEP) next to the slider, because a tap is easier
// than a drag. The preview canvas stays within PREVIEW_MAX_PIXELS so an older iPhone keeps up.
//
// The preview of the front camera is mirrored like a mirror; saved photos are not, unless the user
// turns on mirrorPhoto. Photos are cropped to the slot's shape at capture, so the preview shows exactly
// what the photo will hold. When the camera stops on its own (iOS ends it when another app takes over,
// the page is hidden, the picture freezes), the countdown stops, photos already taken stay, and the
// screen offers one button that reopens the camera and carries on. When every photo is already taken,
// the done button stays on screen as well, so the photos reach the editor even if the camera never
// comes back (Review Focus 3). The shutter ignores a second tap within SHUTTER_GUARD_MS, so a double tap
// does not start and stop the countdown at once.
//
// For parents and grandparents (research/2026-12-13-kidthueng-audience-family.md, Task 11): every photo
// gets a shutter sound (played with Web Audio from the tap that started it; the microphone is never
// asked for), the white flash, and the word ถ่ายแล้ว over the picture that stays until the next countdown;
// when all photos are in, the line under the picture says so and stays. In a relay the screen shows
// ขั้นที่ 2 จาก 3. When the camera cannot open (refused, no camera, an app's own browser), a picture guide
// shows how to turn it back on for this phone, and เลือกรูปจากเครื่องแทน fills the slots from photos
// already on the phone (cropped to the slot through the same filter, no clip for those slots).

import copy from './copy.js';
import { show, app, currentScreen } from './main.js';
import { getFrame } from './packs/index.js';
import { computeLayout, coverCrop } from './layout.js';
import { openCamera, CameraError } from './camera.js';
import { detectPlatform, externalBrowserUrl, inAppBrowser, inlineVideoBlocked, noteNativePlayer } from './ua.js';
import { menuSteps, openLinkRisky } from './open-out.js';
import { cameraGuide } from './camera-guide.js';
import { createFilter } from './filters.js';
import { startClipCapture, clipFrameSize, clipSupport, CLIP_SECONDS } from './clip.js';

export const COUNTDOWNS = Object.freeze([3, 5, 10]);
export const LOOK_IDS = Object.freeze(['natural', 'warm', 'cool', 'film', 'bw']);
export const DEFAULT_SMOOTH = 40;
/** One tap on ใสน้อยลง or ใสขึ้น moves หน้าใส this much (tapping is easier than dragging for older hands). */
export const SMOOTH_STEP = 10;
/**
 * Largest live preview canvas in pixels. The preview is redrawn for every camera picture through the
 * WebGL filter, so it stays small enough for an older iPhone to keep up (about 540 x 720); the saved
 * photo is drawn separately at full slot size through the same filter.
 */
export const PREVIEW_MAX_PIXELS = 400000;

/** Choices that carry over from one session to the next while the page is open. */
const settings = { countdown: 3, look: 'natural', smooth: DEFAULT_SMOOTH, mirrorPhoto: false, facing: 'user' };

/** Countdown speed. Tests only: setTiming({scale: 0.2}) makes every second last 0.2 s. */
const timing = { scale: 1 };
export function setTiming({ scale = 1 } = {}) {
  timing.scale = Number.isFinite(scale) && scale > 0 ? scale : 1;
}

const BEAT_AFTER_SHOT_MS = 650; // the new photo shows in its thumbnail before the next countdown
const STALL_MS = 2500; // no camera picture for this long during a countdown = the camera stopped
const RVFC_GRACE_MS = 1200; // requestVideoFrameCallback silent this long after start = fall back to rAF
const FIRST_FRAME_MS = 1500; // longest wait for the first camera picture before showing the shutter
const PAUSED_MS = 400; // during a countdown, or after the phone's own player showed the video: paused this long = the camera stopped
// With no countdown running the phone may start the video again by itself (after a call banner or Siri),
// so the frozen preview gets this long before the camera is closed and the panel asks for a tap.
const PAUSED_IDLE_MS = 4000;
// A second tap on the shutter this soon after the first is a double tap, not a change of mind: it would
// start and stop the countdown at once (older hands often tap twice). Real time, not scaled by setTiming.
export const SHUTTER_GUARD_MS = 600;

let ui = null;
let session = null;
let sessionCounter = 0;
let cam = null; // {video, facing, stream, track, stop}
let seq = null; // running countdown sequence: {ctrl: AbortController, remaining: number[]}
let loop = null; // preview loop state
let watchdog = 0;
let inAppDismissed = false;
let playerShown = false; // the phone's own full-screen player showed the camera video since the camera was last opened
let pausedSince = 0; // when the watchdog first found the camera video paused (0 = it is playing)
let previewFilter = null;
let captureFilter = null;
let lastShutterAt = -Infinity;

// ---------- shutter sound (Web Audio playback only; never the microphone) ----------

/** Loudness of the shutter click, 0..1. */
const SHUTTER_VOLUME = 0.35;
let audio = null;
const sound = { played: 0 };

/** Makes or wakes the audio output from a tap (iOS plays Web Audio only after a user gesture). */
function primeSound() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audio ??= new Ctx();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  } catch {
    audio = null;
  }
}

/** Two short clicks of filtered noise, like a camera shutter. A phone on silent may stay quiet. */
function shutterSound() {
  if (!audio) return;
  try {
    const rate = audio.sampleRate;
    const len = Math.floor(rate * 0.12);
    const buf = audio.createBuffer(1, len, rate);
    const data = buf.getChannelData(0);
    const second = Math.floor(rate * 0.055);
    for (let i = 0; i < len; i++) {
      const a = i < second ? Math.pow(1 - i / second, 4) : 0.7 * Math.pow(1 - (i - second) / (len - second), 4);
      data[i] = (Math.random() * 2 - 1) * a;
    }
    const src = audio.createBufferSource();
    src.buffer = buf;
    const gain = audio.createGain();
    gain.gain.value = SHUTTER_VOLUME;
    src.connect(gain);
    gain.connect(audio.destination);
    src.start();
    sound.played++;
  } catch (err) {
    console.warn('shutter sound', err);
  }
}

/** For tests: how many shutter sounds played, and the audio output's state ('none' before any tap). */
export function soundInfo() {
  return { played: sound.played, state: audio ? audio.state : 'none' };
}

/** "{n} รูป" style templates from copy.js. */
export function fmt(template, vars = {}) {
  return String(template).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
}

// ---------- filters (js/filters.js) ----------
// The preview and the photo use one WebGL filter each, with the same look and หน้าใส settings, so the
// photo looks like the preview. Without WebGL (or after iOS drops the context) the filters fall back to
// the plain picture by themselves, with no message.

function previewFilterNow() {
  previewFilter ??= createFilter(ui.preview, {
    onCanvas(canvas) {
      ui.preview = canvas; // the filter moved to a fresh canvas in the same place
    },
  });
  return previewFilter;
}

function filterState(f) {
  return f ? { mode: f.mode, frames: f.frames, width: f.canvas.width, height: f.canvas.height } : null;
}

/** For tests and checks: how the preview and photo filters are running right now. */
export function filterInfo() {
  return { at: performance.now(), preview: filterState(previewFilter), capture: filterState(captureFilter), previewMaxPixels: PREVIEW_MAX_PIXELS };
}

/** For tests: the filter objects themselves ({preview, capture}, null until first used). */
export function filterDebug() {
  return { preview: previewFilter, capture: captureFilter };
}

// ---------- small helpers ----------

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('data-') || k.startsWith('aria-') || k === 'role' || k === 'type' || k === 'href' || k === 'for' || k === 'id') node.setAttribute(k, v === true ? '' : v);
    else node[k] = v;
  }
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}

function abortError() {
  return new DOMException('stopped', 'AbortError');
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) {
      reject(abortError());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

function cssMs(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return fallback;
  return v.endsWith('ms') ? n : v.endsWith('s') ? n * 1000 : n;
}

function emit(name, detail) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

// ---------- the screen ----------

function buildUi() {
  if (ui) return ui;
  const body = document.querySelector('[data-camera-body]');
  if (!body) throw new Error('index.html has no [data-camera-body]');
  const video = el('video', { class: 'cam-video', 'aria-hidden': 'true', muted: true, playsInline: true, autoplay: true });
  video.setAttribute('playsinline', '');
  video.setAttribute('muted', '');
  const preview = el('canvas', { class: 'cam-preview', 'aria-hidden': 'true' });
  const count = el('div', { class: 'cam-count', 'aria-live': 'assertive', 'aria-atomic': 'true' });
  const flash = el('div', { class: 'cam-flash', 'aria-hidden': 'true' });
  const panelText = el('div', { class: 'cam-panel-text' });
  const panelActions = el('div', { class: 'cam-panel-actions' });
  const panel = el('div', { class: 'cam-panel', role: 'region', 'aria-live': 'polite' }, panelText, panelActions);
  panel.hidden = true;
  video.addEventListener('webkitbeginfullscreen', onNativePlayer);
  video.addEventListener('webkitendfullscreen', onNativePlayerClosed);
  const stage = el('div', { class: 'cam-stage' }, video, preview, count, flash, panel);

  const status = el('p', { class: 'cam-status', 'aria-live': 'polite' });
  const shots = el('div', { class: 'cam-shots', role: 'group', 'aria-label': copy.shotsLabel || copy.cameraTitle });
  const shutter = el('button', { type: 'button', class: 'btn btn-primary cam-shutter' }, el('span', { class: 'btn-label' }));

  const timer = el('div', { class: 'cam-timer', role: 'group', 'aria-label': copy.timerLabel });
  for (const s of COUNTDOWNS) {
    timer.append(el('button', { type: 'button', class: 'cam-chip', 'data-seconds': String(s), 'aria-pressed': 'false', text: fmt(copy.timerSeconds, { s }) }));
  }
  const flipBtn = el('button', { type: 'button', class: 'cam-chip cam-flip', text: copy.flipCamera });
  const mirrorBtn = el('button', { type: 'button', class: 'cam-chip cam-mirror', 'aria-pressed': 'false', text: copy.mirrorPhoto });
  const tools = el('div', { class: 'cam-tools' }, timer, flipBtn, mirrorBtn);

  const looks = el('div', { class: 'cam-looks', role: 'group', 'aria-label': copy.lookLabel });
  for (const id of LOOK_IDS) {
    looks.append(el('button', { type: 'button', class: 'cam-chip', 'data-look': id, 'aria-pressed': 'false', text: copy.lookNames[id] }));
  }
  const lookNote = el('p', { class: 'cam-note' });
  lookNote.hidden = true;
  const smoothInput = el('input', { type: 'range', class: 'cam-range', id: 'cam-smooth', min: '0', max: '100', step: '1' });
  const smoothValue = el('output', { class: 'cam-range-value', for: 'cam-smooth' });
  // Buttons as well as the slider: a tap is easier than a drag (research/2026-12-13-kidthueng-audience-family.md).
  const smoothLess = el('button', { type: 'button', class: 'cam-chip cam-smooth-less', 'data-smooth-step': String(-SMOOTH_STEP), text: copy.smoothLess });
  const smoothMore = el('button', { type: 'button', class: 'cam-chip cam-smooth-more', 'data-smooth-step': String(SMOOTH_STEP), text: copy.smoothMore });
  const smooth = el(
    'div',
    { class: 'cam-smooth' },
    el('label', { for: 'cam-smooth', class: 'cam-smooth-label', text: copy.smoothLabel }),
    smoothValue,
    smoothLess,
    smoothInput,
    smoothMore,
  );

  // The looks and หน้าใส sit right under the shutter, before the timer and camera tools: they change the
  // picture, so they stay close to the preview (the preview also stays on screen, app.css).
  // ขั้นที่ 2 จาก 3 in a relay (choose a frame or the picture you got, shoot, send on).
  const step = el('p', { class: 'step-count cam-step' });
  step.hidden = true;
  const root = el('div', { class: 'cam', 'data-state': 'idle' }, step, stage, status, shots, shutter, looks, lookNote, smooth, tools);
  body.replaceChildren(root);

  shutter.addEventListener('click', () => {
    primeSound();
    onShutter();
  });
  timer.addEventListener('click', (e) => {
    const b = e.target.closest('[data-seconds]');
    if (!b || b.disabled) return;
    settings.countdown = Number(b.dataset.seconds);
    renderTools();
  });
  flipBtn.addEventListener('click', () => flip());
  mirrorBtn.addEventListener('click', () => {
    settings.mirrorPhoto = !settings.mirrorPhoto;
    renderTools();
  });
  looks.addEventListener('click', (e) => {
    const b = e.target.closest('[data-look]');
    if (!b || b.disabled) return;
    settings.look = b.dataset.look;
    renderTools();
  });
  smoothInput.addEventListener('input', () => {
    settings.smooth = Math.max(0, Math.min(100, Number(smoothInput.value) || 0));
    renderTools();
  });
  smooth.addEventListener('click', (e) => {
    const b = e.target.closest('[data-smooth-step]');
    if (!b || b.disabled) return;
    settings.smooth = Math.max(0, Math.min(100, settings.smooth + Number(b.dataset.smoothStep)));
    renderTools();
  });
  shots.addEventListener('click', (e) => {
    const b = e.target.closest('[data-slot]');
    if (!b || b.disabled) return;
    primeSound();
    retake(Number(b.dataset.slot));
  });
  window.addEventListener('resize', () => {
    if (cam) sizePreview();
  });

  ui = { body, root, step, stage, video, preview, count, flash, panel, panelText, panelActions, status, shots, shutter, timer, flipBtn, mirrorBtn, looks, lookNote, smoothInput, smoothValue, smoothLess, smoothMore };
  return ui;
}

/** The colour look in force: the frame's forced look (e.g. black and white gems) or the user's choice. */
function activeLook() {
  const forced = session && session.frame.forcedFilter;
  return forced || settings.look;
}

function ownFilled() {
  return session.slots.filter((i) => session.cells[i]).length;
}

function allOwnFilled() {
  return session.slots.every((i) => session.cells[i]);
}

/**
 * Every photo is taken but the camera is off (it stopped, failed to reopen, or the user came back to the
 * screen): the photos can still go on to the editor without the camera (Review Focus 3).
 */
function canFinishWithoutCamera() {
  return ['idle', 'interrupted', 'error', 'inapp'].includes(session.state) && allOwnFilled();
}

function setState(state) {
  if (!session) return;
  session.state = state;
  if (state !== 'error') session.error = null;
  render();
  emit('shoot:state', { state });
}

function render() {
  if (!ui || !session) return;
  const { root } = ui;
  root.dataset.state = session.state;
  root.dataset.facing = settings.facing;
  root.dataset.mirrored = String(settings.facing === 'user');
  if (session.error) root.dataset.error = session.error;
  else delete root.dataset.error;
  ui.step.hidden = session.mode !== 'relay';
  ui.step.textContent = session.mode === 'relay' ? fmt(copy.stepOf, { i: 2, n: 3 }) : '';
  renderPanel();
  renderShutter();
  renderStatus();
  renderShots();
  renderTools();
}

function renderPanel() {
  const { panel, panelText, panelActions } = ui;
  const s = session.state;
  const lines = [];
  const actions = [];
  let steps = null; // the way out, numbered (in-app browser with no open button)
  const after = []; // lines under the numbered steps
  const button = (label, onClick, cls = 'btn btn-primary') => {
    const b = el('button', { type: 'button', class: cls }, el('span', { class: 'btn-label', text: label }));
    b.addEventListener('click', onClick);
    return b;
  };
  const allTaken = canFinishWithoutCamera();
  // With every photo taken, the main way forward is the done button under the panel; reopening the
  // camera (to retake) becomes the quiet choice.
  const reopenCls = allTaken ? 'btn btn-quiet' : 'btn btn-primary';
  if (s === 'idle') {
    lines.push(allTaken ? copy.allTakenHint : copy.cameraAskHint);
    actions.push(button(copy.cameraOpen, () => openCam(), reopenCls));
  } else if (s === 'opening') {
    lines.push(copy.cameraOpening);
  } else if (s === 'interrupted') {
    // The camera video stopped by itself (reason 'paused'): if it does so again and again, the panel must
    // not be a loop with one button, so the other ways on are here too.
    const stoppedByItself = session.interruptReason === 'paused';
    lines.push(allTaken ? copy.resumeAllTaken : stoppedByItself && !ownFilled() ? copy.resumeNone : copy.resumeHint);
    if (stoppedByItself && !allTaken) lines.push(copy.resumePausedHint);
    actions.push(button(session.resume && session.resume.length ? copy.resumeShooting : copy.cameraOpen, () => resume(), reopenCls));
    if (stoppedByItself) {
      actions.push(button(copy.copyLink, (e) => copyLink(e.currentTarget), 'btn btn-quiet'));
      actions.push(pickButton());
    }
  } else if (s === 'inapp' || (s === 'error' && (session.error === 'inapp' || session.error === 'noinline'))) {
    // An app that cannot show the camera in the page at all and does not say its name counts as 'webview'.
    const noInline = session.error === 'noinline' || (s === 'inapp' && inlineVideoBlocked());
    const where = { app: inAppBrowser() || (noInline ? 'webview' : null), platform: detectPlatform(navigator.userAgent) };
    if (noInline && allTaken) {
      // Every photo is already in (picked or shot with the phone's own camera): the way on is the done
      // button under the panel, so nothing here sends the person to another browser.
      lines.push(copy.allTakenHint, copy.cameraNoInlineChange);
      actions.push(pickButton());
    } else {
      if (noInline) lines.push(copy.cameraNoInline);
      else if (s === 'inapp') lines.push(copy.openInBrowser);
      else lines.push(fmt(copy.cameraInApp, { app: copy.inAppNames[where.app] || where.app }));
      // With a photo already in a slot, an open link that fails could load over the booth and lose it, so
      // TikTok and apps that name no app get words and the copy-link button only (open-out.js).
      const direct = ownFilled() && openLinkRisky(where.app) ? null : externalBrowserUrl(location.href, where);
      if (direct) {
        actions.push(el('a', { class: 'btn btn-primary', href: direct }, el('span', { class: 'btn-label', text: copy.openInBrowserButton })));
        actions.push(el('p', { class: 'cam-still', text: copy.openInBrowserSteps }));
      } else if (where.platform === 'ios') {
        steps = menuSteps('cam', where.app);
      } else {
        after.push(copy.openInBrowserMenu, copy.openInBrowserPaste);
      }
      // Photos already in a slot stay in this page.
      if (ownFilled()) after.push(copy.cameraNoInlineKept);
      // The second way where the camera cannot show: the phone's own camera, one photo at a time.
      if (noInline) after.push(copy.cameraNoInlineHere);
      // With no open button (iPhone), copying the link is the way out, so it is the main button.
      actions.push(button(copy.copyLink, (e) => copyLink(e.currentTarget), direct ? 'btn btn-quiet' : reopenCls));
      actions.push(pickButton());
      // noInline has neither "try here" nor a retry: opening the camera in this app only brings the phone's own player.
      if (s === 'inapp' && !noInline) {
        actions.push(el('p', { class: 'cam-warn', text: copy.inAppTryWarning }));
        actions.push(
          button(copy.tryHereAnyway, () => {
            inAppDismissed = true;
            openCam();
          }, 'btn btn-quiet'),
        );
      } else if (!noInline) {
        actions.push(button(copy.cameraRetry, () => openCam(), 'btn btn-quiet'));
      }
    }
  } else if (s === 'error') {
    const code = session.error;
    if (code === 'denied') lines.push(...copy.cameraDenied.split('\n'));
    else if (code === 'notfound') lines.push(copy.cameraNotFound);
    else if (code === 'insecure') lines.push(copy.cameraInsecure);
    else lines.push(copy.cameraUnknown);
    if (allTaken) lines.push(copy.allTakenHint);
    if (code === 'insecure') {
      actions.push(el('a', { class: reopenCls, href: copy.siteUrl }, el('span', { class: 'btn-label', text: copy.siteLink })));
    } else {
      actions.push(button(copy.cameraRetry, () => openCam(), reopenCls));
      if (!allTaken) lines.push(copy.pickFromPhoneHint);
      actions.push(pickButton());
    }
  }
  panel.hidden = !lines.length && !actions.length;
  panelText.replaceChildren(...lines.map((line) => el('p', { text: line })), ...(steps ? [steps] : []), ...after.map((line) => el('p', { text: line })));
  // After a refusal: a picture of the screens to go through on this phone to turn the camera back on.
  if (s === 'error' && session.error === 'denied') panelText.append(cameraGuide(detectPlatform(navigator.userAgent)));
  if (session.pickNote) panelText.append(el('p', { class: 'cam-pick-note', role: 'status', text: session.pickNote }));
  panelActions.replaceChildren(...actions);
}

/** เลือกรูปจากเครื่องแทน: a label around a file input (photos already on the phone, several at once). */
function pickButton() {
  const input = el('input', { type: 'file', class: 'visually-hidden', accept: 'image/*' });
  input.multiple = true;
  const label = el('label', { class: 'btn btn-quiet cam-pick' }, input, el('span', { class: 'btn-label', text: copy.pickFromPhone }));
  input.addEventListener('change', () => {
    const files = [...(input.files || [])];
    input.value = '';
    if (files.length) pickPhotos(files);
  });
  return label;
}

/**
 * Fills this person's empty slots (all of them again when none is empty) from photos on the phone, in
 * order, cropped to the slot shape through the photo filter with the current look and หน้าใส.
 */
async function pickPhotos(files) {
  if (!session) return;
  const run = session;
  const targets = run.slots.filter((i) => !run.cells[i]);
  if (!targets.length) targets.push(...run.slots);
  run.pickNote = copy.pickFromPhoneReading;
  renderPanel();
  let failed = false;
  for (const file of files) {
    if (!targets.length) break;
    let bitmap;
    try {
      bitmap = await photoFromFile(file, targets[0]);
    } catch (err) {
      console.warn('a photo from the phone could not be used', err);
      failed = true;
      continue;
    }
    if (session !== run) return;
    const slotIndex = targets.shift();
    run.cells[slotIndex] = bitmap;
    run.looks[slotIndex] = { look: activeLook(), smooth: settings.smooth };
    run.clips[slotIndex] = null;
    if (run.onShot) run.onShot({ slotIndex, bitmap, clip: null });
    emit('shoot:shot', { slotIndex, personIndex: run.personIndex, filled: ownFilled(), total: run.slots.length });
  }
  if (session !== run) return;
  const left = run.slots.filter((i) => !run.cells[i]).length;
  const filledUp = !left && (!failed || !targets.length);
  if (filledUp) run.pickNote = fmt(copy.pickFromPhoneDone, { n: run.slots.length, button: doneText() });
  else run.pickNote = failed ? copy.pickFromPhoneFailed : fmt(copy.pickFromPhoneLeft, { n: left });
  render();
  // With the camera off, the photos and the button to go on are below the screen: bring them up.
  if (filledUp) ui.shutter.scrollIntoView({ block: 'nearest', behavior: 'auto' });
}

/** One photo file, decoded the way the phone shows it (turned upright), as a photo for slotIndex. */
async function photoFromFile(file, slotIndex) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const slot = session.layout.slots[slotIndex];
    const crop = coverCrop(img.naturalWidth, img.naturalHeight, slot.w, slot.h);
    const scale = Math.min(1, slot.w / crop.sw);
    const w = Math.max(2, Math.round(crop.sw * scale));
    const h = Math.max(2, Math.round(crop.sh * scale));
    captureFilter ??= createFilter(document.createElement('canvas'));
    const canvas = captureFilter.canvas;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    captureFilter.draw(img, { look: activeLook(), smooth: settings.smooth, mirror: false });
    return await captureFilter.toBitmap();
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function copyLink(buttonEl) {
  const link = location.href;
  let ok = false;
  try {
    await navigator.clipboard.writeText(link);
    ok = true;
  } catch {
    // Older in-app browsers: select the link in a field so the user can copy it by hand.
    const field = el('input', { class: 'cam-link-field', readOnly: true, value: link });
    ui.panelText.append(field);
    field.focus();
    field.select();
  }
  const label = buttonEl.querySelector('.btn-label');
  if (ok && label) label.textContent = copy.linkCopied;
}

/** The words on the button that takes the finished photos on (relay sends on, together goes to edit). */
function doneText() {
  return session.doneLabel || (session.mode === 'relay' ? copy.shootDoneNext : copy.shootDoneEdit);
}

function renderShutter() {
  const { shutter } = ui;
  const label = shutter.querySelector('.btn-label');
  const s = session.state;
  let text = copy.shootStart;
  let enabled = false;
  if (s === 'ready') {
    text = ownFilled() ? copy.shootContinue : copy.shootStart;
    enabled = true;
  } else if (s === 'countdown') {
    text = copy.shootStop;
    enabled = true;
  }
  const done = s === 'review' || canFinishWithoutCamera();
  if (done) {
    text = doneText();
    enabled = true;
  }
  label.textContent = text;
  shutter.disabled = !enabled;
  shutter.hidden = !(done || ['ready', 'countdown'].includes(s));
  shutter.dataset.role = done ? 'done' : s === 'countdown' ? 'stop' : 'start';
}

function renderStatus() {
  const s = session.state;
  const n = session.slots.length;
  let text = '';
  if (s === 'ready') text = ownFilled() ? copy.retakeHint : fmt(copy.shootHint, { n });
  else if (s === 'countdown' && session.target !== null) text = fmt(copy.shotCounter, { i: session.slots.indexOf(session.target) + 1, n });
  else if (s === 'review') text = fmt(copy.shotsDone, { n });
  ui.status.textContent = text;
}

function renderShots() {
  const { shots } = ui;
  const canRetake = ['ready', 'review'].includes(session.state);
  const L = session.layout;
  const existing = new Map([...shots.querySelectorAll('[data-slot]')].map((b) => [Number(b.dataset.slot), b]));
  const ordered = session.slots.map((slotIndex, k) => {
    let b = existing.get(slotIndex);
    if (!b) {
      b = el('button', { type: 'button', class: 'cam-shot', 'data-slot': String(slotIndex) });
      const slot = L.slots[slotIndex];
      b.style.setProperty('--shot-aspect', `${slot.w} / ${slot.h}`);
      b.style.setProperty('--shot-ratio', String(slot.w / slot.h));
    }
    const bitmap = session.cells[slotIndex];
    const filled = Boolean(bitmap);
    b.classList.toggle('is-filled', filled);
    b.classList.toggle('is-target', session.target === slotIndex && session.state === 'countdown');
    b.disabled = !(filled && canRetake);
    b.setAttribute('aria-label', fmt(filled ? copy.shotRetakeLabel : copy.shotLabel, { i: k + 1 }));
    if (b.__bitmap !== bitmap) {
      b.__bitmap = bitmap;
      b.replaceChildren(filled ? thumbnail(bitmap, L.slots[slotIndex]) : el('span', { class: 'cam-shot-num', text: String(k + 1) }));
    }
    return b;
  });
  shots.replaceChildren(...ordered);
}

function thumbnail(bitmap, slot) {
  const canvas = el('canvas', { class: 'cam-shot-img', 'aria-hidden': 'true' });
  const cssH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cam-shot-height')) || 56;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.height = Math.max(1, Math.round(cssH * dpr));
  canvas.width = Math.max(1, Math.round((canvas.height * slot.w) / slot.h));
  const ctx = canvas.getContext('2d');
  const c = coverCrop(bitmap.width, bitmap.height, canvas.width, canvas.height);
  ctx.drawImage(bitmap, c.sx, c.sy, c.sw, c.sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function renderTools() {
  if (!ui || !session) return;
  const busy = session.state === 'countdown';
  for (const b of ui.timer.querySelectorAll('[data-seconds]')) {
    b.setAttribute('aria-pressed', String(Number(b.dataset.seconds) === settings.countdown));
  }
  ui.flipBtn.disabled = busy || !cam;
  ui.mirrorBtn.setAttribute('aria-pressed', String(settings.mirrorPhoto));
  const forced = session.frame.forcedFilter;
  const look = activeLook();
  for (const b of ui.looks.querySelectorAll('[data-look]')) {
    b.setAttribute('aria-pressed', String(b.dataset.look === look));
    b.disabled = Boolean(forced) && b.dataset.look !== forced;
  }
  ui.lookNote.hidden = !forced;
  if (forced) ui.lookNote.textContent = fmt(copy.lookLocked, { look: copy.lookNames[forced] });
  ui.smoothInput.value = String(settings.smooth);
  ui.smoothValue.textContent = String(settings.smooth);
  ui.smoothLess.disabled = settings.smooth <= 0;
  ui.smoothMore.disabled = settings.smooth >= 100;
}

// ---------- preview ----------

function ownSlotRect() {
  return session.layout.slots[session.slots[0]];
}

function sizePreview() {
  if (!cam || !session) return;
  const { videoWidth: vw, videoHeight: vh } = cam.video;
  if (!vw || !vh) return;
  const slot = ownSlotRect();
  ui.stage.style.setProperty('--slot-aspect', `${slot.w} / ${slot.h}`);
  const crop = coverCrop(vw, vh, slot.w, slot.h);
  const cssW = ui.stage.getBoundingClientRect().width || crop.sw;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let w = Math.max(2, Math.min(Math.round(crop.sw), Math.round(cssW * dpr)));
  // Keep the preview within PREVIEW_MAX_PIXELS (an older iPhone redraws it for every camera picture).
  const most = Math.floor(Math.sqrt((PREVIEW_MAX_PIXELS * slot.w) / slot.h));
  w = Math.max(2, Math.min(w, most));
  const h = Math.max(2, Math.round((w * slot.h) / slot.w));
  if (ui.preview.width !== w || ui.preview.height !== h) {
    ui.preview.width = w;
    ui.preview.height = h;
  }
}

function drawPreview() {
  if (!cam || !previewFilter) return;
  previewFilter.draw(cam.video, { look: activeLook(), smooth: settings.smooth, mirror: cam.facing === 'user' });
}

function startLoop() {
  stopLoop();
  const video = cam.video;
  const state = { token: {}, mode: typeof video.requestVideoFrameCallback === 'function' ? 'rvfc' : 'raf', started: performance.now(), lastFrameAt: 0, handle: 0 };
  loop = state;
  const tick = () => {
    if (loop !== state || !cam) return;
    state.lastFrameAt = performance.now();
    drawPreview();
    schedule();
  };
  const schedule = () => {
    if (state.mode === 'rvfc') state.handle = video.requestVideoFrameCallback(tick);
    else state.handle = requestAnimationFrame(tick);
  };
  state.fallBackToRaf = () => {
    if (state.mode !== 'rvfc') return;
    if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(state.handle);
    state.mode = 'raf';
    schedule();
  };
  schedule();
}

function stopLoop() {
  if (!loop) return;
  if (loop.mode === 'rvfc' && cam && cam.video.cancelVideoFrameCallback) cam.video.cancelVideoFrameCallback(loop.handle);
  if (loop.mode === 'raf') cancelAnimationFrame(loop.handle);
  loop = null;
}

/** Every half second: has the camera ended, gone silent (iOS mutes it), been paused, or frozen? */
function checkCamera() {
  if (!cam || !session) return;
  const { track, video } = cam;
  if (track.readyState === 'ended') {
    interrupt('ended');
    return;
  }
  const now = performance.now();
  if (video.webkitDisplayingFullscreen) playerShown = true; // in case the event never came
  if (!video.paused) pausedSince = 0;
  else if (!pausedSince) pausedSince = now;
  else if (now - pausedSince >= (playerShown || seq ? PAUSED_MS : PAUSED_IDLE_MS)) {
    cameraPaused();
    return;
  }
  if (loop && loop.mode === 'rvfc' && !loop.lastFrameAt && now - loop.started > RVFC_GRACE_MS && video.readyState >= 2) {
    loop.fallBackToRaf(); // this browser does not call requestVideoFrameCallback for this video
  }
  if (session.state === 'countdown') {
    if (track.muted) interrupt('muted');
    else if (loop && loop.mode === 'rvfc' && loop.lastFrameAt && now - loop.lastFrameAt > STALL_MS) interrupt('stalled');
  }
}

// ---------- camera on and off ----------

// ---------- a camera video that the phone took over or paused (see the top of this file) ----------

function onNativePlayer() {
  playerShown = true;
}

/** The phone's player closed. Its close button pauses the video, and then nothing more can be shown here. */
function onNativePlayerClosed() {
  playerShown = true;
  if (cam && cam.video.paused) cameraPaused();
}

/** The app cannot show the camera in the page: stop, keep the photos, and show the way out (data-error "noinline"). */
function showNoInline(reason) {
  if (!session) return;
  if (seq) seq.ctrl.abort();
  seq = null;
  hideCount();
  session.target = null;
  closeCamera();
  session.resume = null;
  session.state = 'error';
  session.error = 'noinline';
  // The player gave the video back paused: this app plays no video inside the page. Every screen of this
  // page is told (ua.js noteNativePlayer), and the camera is not opened here again.
  if (reason === 'NativePlayer') noteNativePlayer();
  render();
  emit('shoot:state', { state: 'error', error: 'noinline', reason });
}

/**
 * The camera video is paused though this screen did not stop it, so its picture no longer moves. After
 * the phone's own player, that is the app's doing and stays so. Anywhere else the camera counts as
 * stopped, and the panel's button opens it again from a tap.
 */
function cameraPaused() {
  pausedSince = 0;
  if (playerShown) showNoInline('NativePlayer');
  else interrupt('paused');
}

function onTrackEnded() {
  interrupt('ended');
}

function onTrackMute() {
  if (session && session.state === 'countdown') interrupt('muted');
}

async function openCam() {
  if (!session) return false;
  const id = session.id;
  buildUi();
  closeCamera();
  if (inlineVideoBlocked()) {
    showNoInline('Blocked');
    return false;
  }
  playerShown = false;
  setState('opening');
  let opened;
  try {
    opened = await openCamera({ facing: settings.facing, video: ui.video });
  } catch (err) {
    if (!session || session.id !== id) return false;
    const e = err instanceof CameraError ? err : new CameraError('unknown', err && err.name);
    session.state = 'error';
    session.error = e.code;
    render();
    emit('shoot:state', { state: 'error', error: e.code, reason: e.reason });
    return false;
  }
  if (!session || session.id !== id || currentScreen() !== 'camera' || session.state !== 'opening') {
    opened.stop();
    return false;
  }
  cam = opened;
  settings.facing = opened.facing;
  cam.track.addEventListener('ended', onTrackEnded);
  cam.track.addEventListener('mute', onTrackMute);
  previewFilterNow();
  sizePreview();
  // Show a picture before saying "ready": the first decoded frame, not a black canvas.
  await firstFrame(cam.video, FIRST_FRAME_MS);
  if (!session || session.id !== id || cam !== opened) return false;
  drawPreview();
  startLoop();
  clearInterval(watchdog);
  pausedSince = 0;
  watchdog = setInterval(checkCamera, 500);
  setState(allOwnFilled() ? 'review' : 'ready');
  return true;
}

/** Resolves once the video has a decoded frame to draw (or after `ms`, whichever comes first). */
function firstFrame(video, ms) {
  return new Promise((resolve) => {
    if (video.readyState >= 2) {
      resolve();
      return;
    }
    const done = () => {
      clearTimeout(timer);
      video.removeEventListener('loadeddata', done);
      video.removeEventListener('canplay', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    video.addEventListener('loadeddata', done);
    video.addEventListener('canplay', done);
  });
}

function closeCamera() {
  stopLoop();
  clearInterval(watchdog);
  watchdog = 0;
  if (!cam) return;
  cam.track.removeEventListener('ended', onTrackEnded);
  cam.track.removeEventListener('mute', onTrackMute);
  cam.stop();
  cam = null;
}

/** The camera stopped by itself: keep the photos, stop the countdown, offer to carry on. */
function interrupt(reason) {
  if (!session) return;
  const wasShooting = Boolean(seq);
  const remaining = seq ? seq.remaining.slice() : [];
  if (seq) seq.ctrl.abort();
  seq = null;
  hideCount();
  closeCamera();
  if (['idle', 'error', 'inapp'].includes(session.state) && !wasShooting) return;
  session.resume = remaining.length ? remaining : null;
  session.interruptReason = reason;
  setState('interrupted');
}

async function resume() {
  const remaining = session.resume;
  session.resume = null;
  const ok = await openCam();
  if (ok && remaining && remaining.length) runSequence(remaining);
}

// ---------- shooting ----------

function onShutter() {
  if (!session) return;
  const s = session.state;
  if (s === 'review' || canFinishWithoutCamera()) {
    finish();
    return;
  }
  if (s !== 'ready' && s !== 'countdown') return;
  // Start and stop share this button: ignore a second tap that lands right after the first.
  const now = performance.now();
  if (now - lastShutterAt < SHUTTER_GUARD_MS) return;
  lastShutterAt = now;
  if (s === 'ready') runSequence(session.slots.filter((i) => !session.cells[i]));
  else cancelSequence();
}

function cancelSequence() {
  if (!seq) return;
  seq.ctrl.abort();
  seq = null;
  hideCount();
  session.target = null;
  setState(allOwnFilled() ? 'review' : 'ready');
}

function hideCount() {
  if (!ui) return;
  ui.count.textContent = '';
  delete ui.count.dataset.kind;
}

/** ถ่ายแล้ว over the picture after the shutter; it stays until the next countdown or a new state. */
function stampTaken() {
  ui.count.replaceChildren(el('span', { class: 'cam-stamp-word', text: copy.shotTakenStamp }));
  ui.count.dataset.kind = 'stamp';
}

async function runSequence(slotList) {
  if (!session || !cam || !slotList.length) return;
  const run = { ctrl: new AbortController(), remaining: slotList.slice() };
  seq = run;
  setState('countdown');
  try {
    while (run.remaining.length) {
      await shootOne(run.remaining[0], run);
      if (run.remaining.length) await sleep(BEAT_AFTER_SHOT_MS * timing.scale, run.ctrl.signal);
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return; // stopped by the user, by leaving, or by the camera
    console.error('shooting failed', err);
    if (seq === run) seq = null;
    interrupt('error');
    return;
  }
  if (seq !== run) return;
  seq = null;
  session.target = null;
  setState(allOwnFilled() ? 'review' : 'ready');
}

/**
 * One countdown and one photo into slotIndex. The slot leaves run.remaining as soon as its photo is
 * stored, so an interruption after this point resumes with the next slot, not this one again.
 * Replaced photos are not closed: another screen may still hold them (the garbage collector frees them).
 */
async function shootOne(slotIndex, run) {
  const { signal } = run.ctrl;
  session.target = slotIndex;
  render();
  const capture = startCountdownClip(slotIndex);
  try {
    for (let n = settings.countdown; n >= 1; n--) {
      ui.count.dataset.kind = 'number';
      ui.count.textContent = String(n);
      await sleep(1000 * timing.scale, signal);
    }
  } catch (err) {
    if (capture) capture.cancel();
    throw err;
  } finally {
    hideCount();
  }
  if (!cam || cam.track.readyState !== 'live' || cam.track.muted) {
    if (capture) capture.cancel();
    interrupt('ended'); // the camera died during the last second; keep what we have and offer to go on
    throw abortError();
  }
  if (cam.video.paused) {
    if (capture) capture.cancel();
    cameraPaused(); // a paused video holds one old picture: never take that as a photo
    throw abortError();
  }
  // The clip ends at the shutter: the last frames are the moment the photo is taken.
  const clip = capture ? capture.stop() : null;
  flashNow();
  shutterSound();
  const bitmap = await capturePhoto(slotIndex);
  if (signal.aborted) {
    if (clip) for (const f of clip.frames) f.close();
    throw abortError();
  }
  session.cells[slotIndex] = bitmap;
  session.looks[slotIndex] = { look: activeLook(), smooth: settings.smooth };
  session.clips[slotIndex] = clip && clip.frames.length >= 2 ? clip : null;
  const at = run.remaining.indexOf(slotIndex);
  if (at >= 0) run.remaining.splice(at, 1);
  render();
  // Say it out loud as well as showing the thumbnail (older users look for words, not just pictures).
  ui.status.textContent = fmt(copy.shotTaken, { i: session.slots.indexOf(slotIndex) + 1 });
  stampTaken();
  if (session.onShot) session.onShot({ slotIndex, bitmap, clip: session.clips[slotIndex] });
  emit('shoot:shot', { slotIndex, personIndex: session.personIndex, filled: ownFilled(), total: session.slots.length });
}

/**
 * Starts keeping the last seconds of the filtered preview for the short clip (clip.js), at the cell's
 * size in the video. The clip shows what the photo shows: the front-camera preview is a mirror, the
 * photo is not (unless the user chose a mirrored photo), so the frames are flipped back to match.
 * No capture on a phone that cannot make a clip at all (saves its memory); any error only costs the clip.
 */
function startCountdownClip(slotIndex) {
  if (!clipSupport()) return null;
  try {
    const size = clipFrameSize(session.frame.layout, slotIndex);
    const previewMirrored = Boolean(cam && cam.facing === 'user');
    return startClipCapture(() => (previewFilter ? previewFilter.canvas : ui.preview), {
      ...size,
      seconds: CLIP_SECONDS,
      mirror: previewMirrored !== settings.mirrorPhoto,
    });
  } catch (err) {
    console.warn('clip capture could not start', err);
    return null;
  }
}

function flashNow() {
  const f = ui.flash;
  f.classList.remove('is-on');
  void f.offsetWidth; // restart the animation
  f.classList.add('is-on');
  clearTimeout(f.__timer);
  f.__timer = setTimeout(() => f.classList.remove('is-on'), cssMs('--cam-flash-ms', 320) + 60);
}

/** The current camera picture, cropped to the slot shape, through the same filter as the preview. */
async function capturePhoto(slotIndex) {
  const slot = session.layout.slots[slotIndex];
  const { videoWidth: vw, videoHeight: vh } = cam.video;
  const crop = coverCrop(vw, vh, slot.w, slot.h);
  const scale = Math.min(1, slot.w / crop.sw);
  const w = Math.max(2, Math.round(crop.sw * scale));
  const h = Math.max(2, Math.round(crop.sh * scale));
  captureFilter ??= createFilter(document.createElement('canvas'));
  const canvas = captureFilter.canvas;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  captureFilter.draw(cam.video, { look: activeLook(), smooth: settings.smooth, mirror: settings.mirrorPhoto });
  // After a lost context the filter draws on a fresh canvas of the same size; read whichever it used.
  return captureFilter.toBitmap();
}

// ---------- session ----------

function result() {
  return {
    frame: session.frame,
    frameId: session.frame.id,
    mode: session.mode,
    personIndex: session.personIndex,
    slots: session.slots.slice(),
    cells: session.cells,
    clips: session.clips,
    looks: session.looks,
  };
}

function finish() {
  if (!session || !(session.state === 'review' || canFinishWithoutCamera())) return;
  const out = result();
  if (session.onDone) {
    session.onDone(out);
    return;
  }
  const event = new CustomEvent('shoot:done', { detail: out, cancelable: true });
  window.dispatchEvent(event);
  if (event.defaultPrevented) return;
  // The editor (editor.js) reads the photos from app when the edit screen opens.
  app.frameId = out.frameId;
  app.cells = out.cells;
  app.clips = out.clips;
  app.looks = out.looks;
  show('edit');
}

/**
 * Starts shooting the slots of one person in a frame. See the top of this file.
 * @returns {{session: object, retake: (slotIndex: number) => void, flip: () => Promise<void>, stop: () => void}}
 */
export function startSession({
  frame,
  personIndex = 0,
  onShot,
  onDone,
  cells,
  clips,
  looks,
  mode,
  doneLabel,
  autoOpen = true,
} = {}) {
  const f = typeof frame === 'string' ? getFrame(frame) : frame;
  if (!f) throw new Error(`startSession: unknown frame ${frame}`);
  const L = computeLayout(f.layout);
  const slots = L.slots.map((s, i) => (s.person === personIndex ? i : -1)).filter((i) => i >= 0);
  if (!slots.length) throw new Error(`startSession: layout ${f.layout} has no slots for person ${personIndex}`);
  stopSession();
  buildUi();
  const n = L.slots.length;
  const pick = (arr) => Array.from({ length: n }, (_, i) => (Array.isArray(arr) && arr[i] ? arr[i] : null));
  session = {
    id: ++sessionCounter,
    frame: f,
    layout: L,
    mode: mode || app.mode || (L.kind === 'relay' ? 'relay' : 'together'),
    personIndex,
    slots,
    cells: pick(cells),
    clips: pick(clips),
    looks: pick(looks),
    target: null,
    state: 'idle',
    error: null,
    resume: null,
    pickNote: null, // what happened to the photos picked from the phone (shown in the panel)
    onShot: typeof onShot === 'function' ? onShot : null,
    onDone: typeof onDone === 'function' ? onDone : null,
    doneLabel: doneLabel || null,
  };
  const s = session;
  app.session = {
    frameId: f.id,
    frame: f,
    layout: L,
    mode: s.mode,
    personIndex,
    slots: slots.slice(),
    cells: s.cells,
    clips: s.clips,
    looks: s.looks,
    get facing() {
      return settings.facing;
    },
    get state() {
      return s.state;
    },
  };
  ui.stage.style.setProperty('--slot-aspect', `${L.slots[slots[0]].w} / ${L.slots[slots[0]].h}`);
  ui.shots.replaceChildren();
  render();
  // An app that cannot show the camera gets its panel at once, also when the camera would wait for a tap.
  if (inlineVideoBlocked()) setState('inapp');
  else if (autoOpen) {
    if (inAppBrowser() && !inAppDismissed) setState('inapp');
    else openCam();
  }
  return { session: app.session, retake, flip, stop: stopSession };
}

/** Shoots one slot of the current person again. */
export function retake(slotIndex) {
  if (!session || !cam || !['ready', 'review'].includes(session.state)) return;
  if (!session.slots.includes(slotIndex)) return;
  runSequence([slotIndex]);
}

/** Switches between the front and the back camera. */
export async function flip() {
  if (!session || session.state === 'countdown' || session.state === 'opening') return;
  settings.facing = settings.facing === 'user' ? 'environment' : 'user';
  if (cam) await openCam();
  else render();
}

/** Turns the camera off and forgets the session (its photos stay with whoever holds them). */
export function stopSession() {
  if (seq) seq.ctrl.abort();
  seq = null;
  hideCount();
  closeCamera();
  session = null;
}

/** The running session's public view (same object as app.session), or null. */
export function currentSession() {
  return session ? app.session : null;
}

// ---------- page events ----------

window.addEventListener('frame:chosen', (event) => {
  const frame = getFrame(event.detail && event.detail.frameId);
  if (!frame) return;
  startSession({ frame, personIndex: 0, mode: event.detail.mode });
});

window.addEventListener('screenchange', (event) => {
  const { from, to } = event.detail || {};
  if (!session) return;
  if (from === 'camera' && to !== 'camera') {
    if (seq) seq.ctrl.abort();
    seq = null;
    hideCount();
    session.target = null;
    closeCamera();
    session.resume = null;
    if (!['error', 'inapp'].includes(session.state)) setState('idle');
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && cam) interrupt('hidden');
});

window.addEventListener('pagehide', () => {
  if (cam) interrupt('hidden');
});
