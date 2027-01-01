// Short clip of ตู้คิดถึง (plan Task 6, spec goal 9): the countdown before each photo, played in every cell
// of the same frame as the photo sheet, stickers and text included, as one MP4 (H.264) for IG Story,
// TikTok and LINE.
//
// startClipCapture(source, {fps = CLIP_FPS, seconds = CLIP_SECONDS, width, height, mirror}) -> capture
//   source: the filtered preview canvas, or a function that returns it (the filter may move to a fresh
//   canvas after iOS drops WebGL). Copies the picture CLIP_FPS times a second, centre-cropped to
//   width x height (clipFrameSize), flipped left to right when `mirror`,
//   and keeps only the last `seconds`. capture.stop() -> Clip {frames: ImageBitmap[], fps, width, height}
//   (frames may be empty); capture.cancel() drops everything.
// renderClipVideo({frame, layout, clips, stills, overlays, opts, onProgress, motion, unwanted}) -> Promise<{blob,
//   mime: 'video/mp4', via: 'webcodecs'|'mediarecorder', width, height, seconds}>
//   frame: frame object or id; clips/stills: one entry per layout slot (a cell with a clip plays it, a
//   cell without one shows its still photo, e.g. the other people in a relay); overlays and opts as for
//   composeSheet (editor overlays() and opts()). Every cell loops its clip; the video lasts CLIP_LOOPS
//   times the longest clip, at most MAX_SECONDS.
//   motion: 'relay' (the last person of a finished relay; timing in clip-timeline.js): the photos without
//   a clip fade into their cells one by one, then the cells with a clip play it, then the finished sheet
//   bounces once and holds; at most RELAY_MAX_SECONDS. It needs no clip at all, only photos.
//   Way 1 (Safari 16.4+, Chrome): WebCodecs VideoEncoder (H.264, the first profile the phone takes at
//   this size), packed into MP4 by vendor/mp4-muxer.js (loaded only now). Frames are made one by one, so
//   this is faster than real time and never depends on canvas.captureStream (black video on some iOS).
//   Way 2, without VideoEncoder or when it fails half way: MediaRecorder on canvas.captureStream() when it
//   can record MP4. Neither: rejects with ClipError {code: 'unsupported'}. No clip in any cell (and not a
//   relay with photos): ClipError 'noclips'. unwanted() true at any picture (the person went back and
//   finished again): it stops there with ClipError 'unwanted'.
//   Nothing has sound: the camera is opened with audio: false (camera.js) and the MP4 has one video track.
// clipSupport() -> 'webcodecs' | 'mediarecorder' | null (what this browser has, checked without encoding).
// clipFrameSize(layoutId, slotIndex) -> {width, height}; videoSize(layoutId) -> {width, height, scale}.
//
// Export screen ([data-clip-export], built here): after the editor's เสร็จแล้ว (`edit:done`) the clip is
// made at once in the background, so the save button can open the share sheet straight from the tap
// (Safari opens it only from a fresh tap). The box shows a status line, then the clip playing (muted,
// inline, looping) and one big บันทึกคลิป button (share.js: share sheet, else a download). A phone that
// cannot make a clip gets one short line (copy.clipUnsupported) and the photo part of the screen is not
// touched; any other failure says so and offers ทำคลิปอีกครั้ง. Nothing disappears by itself.
// In a finished relay the box is always there when the phone can make a clip (also without any clip left
// after a reload), sits right under the send-back button, and shows how far the clip has come.
// data-state on the box: making | ready | failed | unsupported (tests and styles). clipState() for tests.
//
// Photos and clips never leave the phone except through the share sheet the user picks. All sheet text
// is drawn by compose.js (sheet-text.js); this file draws none. Look values come from css/theme.css.

import copy from './copy.js';
import { app } from './main.js';
import { getFrame } from './packs/index.js';
import { computeLayout, coverCrop, pageRect } from './layout.js';
import { withTrueRange } from './h264.js';
import { normalizeOptions, drawBase, drawCells, drawTop, drawPhoto, ensureSheetAssets } from './compose.js';
import { attachStickerImages } from './stickers/index.js';
import { shareFiles } from './share.js';
import { fileStamp } from './dates.js';
import { relayTimeline, fadeIn, POP_FRAMES, BOUNCE, BOUNCE_FRAMES } from './clip-timeline.js';
import { inAppBrowser, inlineVideoBlocked } from './ua.js';
import { openOutHelp } from './open-out.js';

/** Frames a second, while capturing and in the video (12 is smooth enough for a booth and keeps files small). */
export const CLIP_FPS = 12;
/** Seconds kept before each shutter. */
export const CLIP_SECONDS = 2.5;
/** Every cell plays its clip this many times. */
export const CLIP_LOOPS = 2;
/** Longest video (spec: about 6 seconds). */
export const MAX_SECONDS = 6;
/** Long side of the video in pixels: sharp on a phone, small enough to send in LINE on mobile data. */
export const VIDEO_LONG_SIDE = 1280;
/** Bytes for one person's clips: a little over what the polaroid has needed since the first version (106 MB). */
const CLIP_ROOM = 115e6;
/** Bits per pixel per frame, and the limits of the resulting bitrate (about 1 MB for a 5 s clip). */
const BITS_PER_PIXEL = 0.1;
const MIN_BITRATE = 600_000;
const MAX_BITRATE = 2_500_000;
/** A key frame every this many seconds. */
const KEY_EVERY_S = 2;
/** H.264 profiles to try, simplest first (Baseline plays everywhere); the level grows with the size. */
const CODECS = ['avc1.42E01F', 'avc1.42E020', 'avc1.42E028', 'avc1.4D0028', 'avc1.640028'];
/** MediaRecorder types to try for the fallback, H.264 first. */
const RECORDER_TYPES = ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4'];

export class ClipError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'ClipError';
    this.code = code;
  }
}

const even = (v) => Math.max(2, Math.round(v / 2) * 2);

// ---------- sizes ----------

/** The video size for a layout: the sheet scaled so its long side is VIDEO_LONG_SIDE (never larger), even. */
export function videoSize(layoutId) {
  const L = computeLayout(layoutId);
  const scale = Math.min(1, VIDEO_LONG_SIDE / Math.max(L.width, L.height));
  return { width: even(L.width * scale), height: even(L.height * scale), scale };
}

/**
 * The size at which a cell's clip is kept: as large as the 9:16 page shows the cell (a strip is larger there
 * than in the clip), as far as CLIP_ROOM holds the clips of the person with the most cells, and never
 * smaller than the clip on the export screen shows it.
 */
export function clipFrameSize(layoutId, slotIndex) {
  const L = computeLayout(layoutId);
  const slot = L.slots[slotIndex];
  if (!slot) throw new Error(`clipFrameSize: ${layoutId} has no slot ${slotIndex}`);
  const cells = {};
  for (const s of L.slots) cells[s.person] = (cells[s.person] || 0) + s.w * s.h;
  const roomFor = Math.sqrt(CLIP_ROOM / (Math.max(...Object.values(cells)) * 4 * CLIP_FPS * CLIP_SECONDS));
  const scale = Math.max(videoSize(layoutId).scale, Math.min(pageRect(layoutId).scale, roomFor));
  return { width: Math.max(2, Math.round(slot.w * scale)), height: Math.max(2, Math.round(slot.h * scale)) };
}

// ---------- capture during the countdown ----------

/**
 * Starts copying the preview into small frames. See the top of this file.
 * @returns {{stop: () => {frames: ImageBitmap[], fps: number, width: number, height: number}, cancel: () => void}}
 */
export function startClipCapture(source, { fps = CLIP_FPS, seconds = CLIP_SECONDS, width, height, mirror = false } = {}) {
  const getSource = typeof source === 'function' ? source : () => source;
  const keep = Math.max(1, Math.ceil(fps * seconds));
  const w = Math.max(2, Math.round(width || 0)) || 2;
  const h = Math.max(2, Math.round(height || 0)) || 2;
  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d');
  const frames = [];
  let stopped = false;
  let busy = false;

  const tick = () => {
    if (stopped || busy) return;
    const src = getSource();
    const sw = src && (src.width || src.videoWidth);
    const sh = src && (src.height || src.videoHeight);
    if (!sw || !sh) return;
    const crop = coverCrop(sw, sh, w, h);
    ctx.save();
    if (mirror) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    try {
      ctx.drawImage(src, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
    } catch {
      ctx.restore();
      return; // the preview canvas is being swapped; the next tick catches up
    }
    ctx.restore();
    busy = true;
    createImageBitmap(work).then(
      (bitmap) => {
        busy = false;
        if (stopped) {
          bitmap.close();
          return;
        }
        frames.push(bitmap);
        while (frames.length > keep) frames.shift().close();
      },
      () => {
        busy = false;
      },
    );
  };
  tick();
  const timer = setInterval(tick, 1000 / fps);

  const end = () => {
    stopped = true;
    clearInterval(timer);
    work.width = 0;
    work.height = 0;
  };
  return {
    stop() {
      if (!stopped) end();
      return { frames: frames.slice(), fps, width: w, height: h };
    },
    cancel() {
      if (!stopped) end();
      for (const f of frames) f.close();
      frames.length = 0;
    },
  };
}

// ---------- what this browser can do ----------

function hasWebCodecs() {
  return typeof window !== 'undefined' && typeof window.VideoEncoder === 'function' && typeof window.VideoFrame === 'function';
}

/** The first MP4 type this browser's MediaRecorder takes, or null. */
export function recorderType() {
  if (typeof window === 'undefined' || typeof window.MediaRecorder !== 'function' || typeof MediaRecorder.isTypeSupported !== 'function') return null;
  if (typeof HTMLCanvasElement === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') return null;
  return RECORDER_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || null;
}

/** 'webcodecs', 'mediarecorder' or null. */
export function clipSupport() {
  if (hasWebCodecs()) return 'webcodecs';
  if (recorderType()) return 'mediarecorder';
  return null;
}

async function pickCodec(codecs, width, height, bitrate) {
  for (const codec of codecs) {
    try {
      // Some phones never answer this at all: without a limit the button stays at กำลังทำไฟล์ for good.
      const asked = VideoEncoder.isConfigSupported({ codec, width, height, bitrate, framerate: CLIP_FPS, avc: { format: 'avc' } });
      const res = await within(asked, SUPPORT_MS, 'the phone did not say whether it has this encoder');
      if (res && res.supported) return res.config;
    } catch {
      // try the next one
    }
  }
  return null;
}

// ---------- drawing the frames ----------

/**
 * Sets up the drawing: the frame's background and everything above the photos are drawn once and reused.
 * The picture is the sheet at the video's size or, with `page` (layout.js PAGE or SMALL_PAGE), the whole sheet
 * in the middle of that 9:16 page (pageRect) on the frame's own paper colour. Nothing is cut at the sheet's edge there: a
 * drawing or a sticker that reaches over the edge goes on over the page, so no edge shows.
 * draw(cells, {fades, waiting}): one picture. cells: per slot what to show; fades: [{slot, photo, alpha}]
 * for photos on their way in; waiting: cells without a photo show the frame's soft fill only.
 */
export async function makeStage({ frame, layout, clips, stills, overlays, opts, page = null }) {
  const f = typeof frame === 'string' ? getFrame(frame) : frame;
  if (!f) throw new ClipError('failed', `unknown frame ${frame}`);
  const layoutId = layout || f.layout;
  const L = computeLayout(layoutId);
  const { width, height } = page || videoSize(layoutId);
  const at = page ? pageRect(layoutId, page) : { x: 0, y: 0, w: width, h: height };
  const toSheet = (x) => x.transform(at.w / L.width, 0, 0, at.h / L.height, at.x, at.y);
  await ensureSheetAssets(f);
  const ov = await attachStickerImages(overlays || []);
  const cellsNow = L.slots.map((_, i) => (clips && clips[i] && clips[i].frames && clips[i].frames.length ? clips[i].frames[0] : (stills && stills[i]) || null));
  const o = normalizeOptions(f, opts || {}, cellsNow);
  const quiet = { ...o, emptyText: '' };

  const layer = (draw) => {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    draw(c.getContext('2d'));
    return c;
  };
  const base = layer((x) => {
    if (page) {
      x.fillStyle = o.palette.paper;
      x.fillRect(0, 0, width, height);
    }
    toSheet(x);
    drawBase(x, f, L, o);
  });
  const top = layer((x) => {
    toSheet(x);
    drawTop(x, f, L, ov, o);
  });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const moving = L.slots.map((_, i) => (clips && clips[i] && clips[i].frames && clips[i].frames.length ? clips[i] : null));
  const longest = Math.max(0, ...moving.map((c) => (c ? c.frames.length : 0)));
  const fps = (moving.find(Boolean) || {}).fps || CLIP_FPS;

  const draw = (cells, { fades = [], waiting = false } = {}) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(base, 0, 0);
    ctx.save();
    toSheet(ctx);
    drawCells(ctx, f, L, cells, waiting ? quiet : o);
    // A photo on its way in fades up at full size (clip-timeline.js fadeIn).
    for (const { slot, photo, alpha } of fades) {
      ctx.save();
      ctx.globalAlpha = alpha;
      drawPhoto(ctx, photo, L.slots[slot], o.theme.slotRadius);
      ctx.restore();
    }
    ctx.restore();
    ctx.drawImage(top, 0, 0);
  };
  const free = () => {
    for (const c of [base, top, canvas]) {
      c.width = 0;
      c.height = 0;
    }
  };
  return { L, canvas, ctx, width, height, fps, moving, longest, draw, free };
}

/** The clip on the export screen: every cell plays its clip twice, or the order of a finished relay. */
async function makePainter({ frame, layout, clips, stills, overlays, opts, motion }) {
  const stage = await makeStage({ frame, layout, clips, stills, overlays, opts });
  const { L, canvas, ctx, width, height, fps, moving, longest } = stage;
  const stillOnly = L.slots.map((_, i) => (!moving[i] && stills && stills[i]) || null);
  const tl = motion === 'relay' ? relayTimeline({ stills: stillOnly, longest, fps, loops: CLIP_LOOPS }) : null;
  const total = tl ? tl.total : Math.min(longest * CLIP_LOOPS, Math.floor(MAX_SECONDS * fps));

  const paint = (i) => stage.draw(L.slots.map((_, s) => (moving[s] ? moving[s].frames[i % moving[s].frames.length] : (stills && stills[s]) || null)));

  // The relay order (clip-timeline.js). A cell that has no photo yet shows the frame's soft fill only.
  let copyCanvas = null; // the frame being bounced is read from a copy of itself
  const paintRelay = (i) => {
    const k = i - (tl.arrive + tl.play); // frames into the last beat, where every cell is its real photo
    const cells = L.slots.map((_, s) => {
      if (k >= 0) return (stills && stills[s]) || (moving[s] ? moving[s].frames[moving[s].frames.length - 1] : null);
      if (moving[s]) return i < tl.arrive ? null : moving[s].frames[(i - tl.arrive) % moving[s].frames.length];
      return i >= tl.appear.get(s) + POP_FRAMES ? stillOnly[s] : null;
    });
    const fades = [];
    for (const [s, t0] of tl.appear) if (i >= t0 && i < t0 + POP_FRAMES) fades.push({ slot: s, photo: stillOnly[s], alpha: fadeIn(i - t0) });
    stage.draw(cells, { fades, waiting: true });
    if (k >= 0 && k < BOUNCE_FRAMES) {
      if (!copyCanvas) {
        copyCanvas = document.createElement('canvas');
        copyCanvas.width = width;
        copyCanvas.height = height;
      }
      copyCanvas.getContext('2d').drawImage(canvas, 0, 0);
      const z = 1 + BOUNCE * Math.sin((Math.PI * (k + 1)) / (BOUNCE_FRAMES + 1));
      ctx.drawImage(copyCanvas, (width * (1 - z)) / 2, (height * (1 - z)) / 2, width * z, height * z);
    }
  };

  const free = () => {
    stage.free();
    if (copyCanvas) copyCanvas.width = 0;
  };
  return { canvas, width, height, fps, total, paint: tl ? paintRelay : paint, free };
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

// An encoder or a recorder that stops answering gives no error by itself, and the screen would wait at
// 100% with no save and no retry button (Codex review, 24 Dec 2569). No word for this long counts as
// a failure: the encoder then gets its one try with the recorder, the recorder ends in ทำคลิปอีกครั้ง.
// Only time the page was awake counts. Someone who goes to another app for a minute while the clip is
// made must not come back to a healthy encoder being dropped (the recorder gives a black video on some
// iPhones), so a gap between two looks counts as one short tick however long it really was.
export const STALL_MS = 10_000;
const TICK_MS = 100;
/** The longest wait for the phone to say whether it has a video profile. It normally answers at once. */
const SUPPORT_MS = 4000;
const TICK_CAP_MS = 250;

/** A clock for one wait: `over(ms)` is true once that much awake time has passed since it was made. */
function waitClock() {
  let waited = 0;
  let last = performance.now();
  return (ms) => {
    const now = performance.now();
    waited += Math.min(now - last, TICK_CAP_MS);
    last = now;
    return waited >= ms;
  };
}

/** `promise`, or a rejection once `ms` of awake time have passed without it settling. The timer never outlives the wait. */
function within(promise, ms, what) {
  let timer = 0;
  const late = new Promise((_, reject) => {
    const over = waitClock();
    const tick = () => {
      if (over(ms)) reject(new Error(`${what} within ${ms} ms`));
      else timer = setTimeout(tick, TICK_MS);
    };
    timer = setTimeout(tick, TICK_MS);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** The painter, but it stops as soon as unwanted() says that nobody waits for this video any more. */
export function whileWanted(p, unwanted) {
  if (!unwanted) return p;
  return {
    ...p,
    paint(i) {
      if (unwanted()) throw new ClipError('unwanted', 'a newer video took its place');
      p.paint(i);
    },
  };
}

/** Whether two decoder settings need the video to be read differently. A value left out is not a changed one. */
function otherSettings(a, b) {
  const differs = (x, y) => x != null && y != null && x !== y;
  if (differs(a.codedWidth, b.codedWidth) || differs(a.codedHeight, b.codedHeight)) return true;
  if (!a.description || !b.description) return false;
  const bytes = (d) => (ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d));
  const x = bytes(a.description);
  const y = bytes(b.description);
  return x.length !== y.length || x.some((v, i) => v !== y[i]);
}

/**
 * Every picture of a painter through the phone's own H.264 encoder. onChunk(chunk, meta) gets the pictures as
 * they come out; isKey(i) says which ones stand on their own. Returns the profile used, or null when the
 * browser has none of `codecs` at this size. meta.decoderConfig says which brightness range the stream really
 * uses (h264.js), so the file is labelled right. A file keeps one set of settings only, so an encoder that
 * changes them in the middle is an error.
 */
export async function encodeH264(p, { codecs, bitrate, isKey, onChunk, onProgress }) {
  const config = await pickCodec(codecs, p.width, p.height, bitrate);
  if (!config) return null;
  let failure = null;
  let settings = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const config = meta && meta.decoderConfig;
      if (config) {
        if (settings && otherSettings(settings, config)) failure = new Error('the video encoder changed its settings in the middle of the video');
        // What was said last for each value: a later one that leaves it out changes nothing.
        settings = {
          codedWidth: config.codedWidth ?? settings?.codedWidth,
          codedHeight: config.codedHeight ?? settings?.codedHeight,
          description: config.description ?? settings?.description,
        };
      }
      onChunk(chunk, config ? { ...meta, decoderConfig: withTrueRange(config) } : meta);
    },
    error: (err) => {
      failure = err;
    },
  });
  const step = 1e6 / p.fps;
  try {
    encoder.configure({ codec: config.codec, width: p.width, height: p.height, bitrate, framerate: p.fps, avc: { format: 'avc' } });
    for (let i = 0; i < p.total; i++) {
      if (failure) throw failure;
      p.paint(i);
      const vf = new VideoFrame(p.canvas, { timestamp: Math.round(i * step), duration: Math.round(step) });
      try {
        encoder.encode(vf, { keyFrame: isKey(i) });
      } finally {
        vf.close(); // a picture left open holds its memory until the page goes
      }
      if (onProgress) onProgress((i + 1) / p.total);
      const stuck = waitClock();
      while (encoder.encodeQueueSize > 3 && !failure) {
        await new Promise((r) => setTimeout(r, 4));
        if (stuck(STALL_MS)) throw new Error(`the video encoder stopped answering (${encoder.encodeQueueSize} frames waiting)`);
      }
      if (i % 6 === 5) await pause(); // let the page breathe on an older phone
    }
    await within(encoder.flush(), STALL_MS, 'the video encoder did not finish');
    if (failure) throw failure;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  return config.codec;
}

/** An empty MP4 with one H.264 track, the table of contents first so it plays while it loads. */
export async function newMp4({ width, height, fps }) {
  const { Muxer, ArrayBufferTarget } = await import('../vendor/mp4-muxer.js');
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width, height, frameRate: fps },
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });
  return {
    muxer,
    toBlob() {
      muxer.finalize();
      return new Blob([muxer.target.buffer], { type: 'video/mp4' });
    },
  };
}

async function encodeWebCodecs(p, onProgress) {
  const bitrate = Math.round(Math.min(MAX_BITRATE, Math.max(MIN_BITRATE, p.width * p.height * p.fps * BITS_PER_PIXEL)));
  const mp4 = await newMp4(p);
  const codec = await encodeH264(p, {
    codecs: CODECS,
    bitrate,
    isKey: (i) => i % Math.round(KEY_EVERY_S * p.fps) === 0,
    onChunk: (chunk, meta) => mp4.muxer.addVideoChunk(chunk, meta),
    onProgress,
  });
  return codec ? mp4.toBlob() : null; // no H.264 at this size: try MediaRecorder
}

/** The pictures of a painter recorded in real time from its canvas (phones without a video encoder). */
export async function encodeRecorder(p, type, onProgress, bitrate = MAX_BITRATE) {
  const stream = p.canvas.captureStream(p.fps);
  const chunks = [];
  let failure = null;
  let recorder = null;
  try {
    recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bitrate });
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size) chunks.push(e.data);
    };
    const done = new Promise((resolve, reject) => {
      recorder.onstop = resolve;
      recorder.onerror = (e) => {
        failure = e.error || new Error('MediaRecorder failed');
        reject(failure);
      };
    });
    done.catch(() => {}); // reported below; this only keeps an early error from counting as unhandled
    p.paint(0);
    recorder.start();
    const t0 = performance.now();
    const step = 1000 / p.fps;
    for (let i = 0; i < p.total; i++) {
      if (failure) throw failure;
      p.paint(i);
      if (onProgress) onProgress((i + 1) / p.total);
      const wait = t0 + (i + 1) * step - performance.now();
      await new Promise((r) => setTimeout(r, Math.max(0, wait)));
    }
    if (failure) throw failure;
    recorder.stop();
    await within(done, STALL_MS, 'the recorder did not report that it stopped');
    return new Blob(chunks, { type: 'video/mp4' });
  } finally {
    // Also after a failure, so neither the recorder nor the canvas stream is left open behind the retry button.
    try {
      if (recorder && recorder.state !== 'inactive') recorder.stop();
    } catch {
      // it was stopping already
    }
    for (const t of stream.getTracks()) t.stop();
  }
}

/** Makes the MP4. See the top of this file. */
export async function renderClipVideo({ frame, layout, clips = [], stills = [], overlays = [], opts = {}, onProgress, motion, unwanted } = {}) {
  const support = clipSupport();
  if (!support) throw new ClipError('unsupported', 'this browser can neither encode H.264 nor record MP4');
  // A relay's clip can be made from the photos alone: they fade in one by one.
  const photosAlone = motion === 'relay' && (stills || []).some(Boolean);
  if (!hasClips({ clips }) && !photosAlone) throw new ClipError('noclips', 'no cell has a clip');
  const p = whileWanted(await makePainter({ frame, layout, clips, stills, overlays, opts, motion }), unwanted);
  try {
    let blob = null;
    let via = 'webcodecs';
    let broke = null;
    if (support === 'webcodecs') {
      try {
        blob = await encodeWebCodecs(p, onProgress);
      } catch (err) {
        if (err.code === 'unwanted') throw err;
        broke = err; // the encoder gave up half way (memory, a lost codec): one try with the recorder
        console.warn('clip: the video encoder failed', err);
      }
    }
    if (!blob) {
      const type = recorderType();
      if (!type) throw broke || new ClipError('unsupported', 'no H.264 encoder for this size and no MP4 recorder');
      via = 'mediarecorder';
      blob = await encodeRecorder(p, type, onProgress);
    }
    if (!blob || !blob.size) throw new ClipError('failed', 'the clip came out empty');
    return { blob, mime: 'video/mp4', via, width: p.width, height: p.height, seconds: p.total / p.fps };
  } catch (err) {
    if (err instanceof ClipError) throw err;
    throw new ClipError('failed', err && err.message ? err.message : String(err));
  } finally {
    p.free();
  }
}

// ---------- the export screen ----------

let line = Promise.resolve();
/** Runs video jobs one at a time, in the order asked for: an older phone cannot run two encoders at once. */
export function inLine(job) {
  const turn = line.then(job);
  line = turn.catch(() => {}); // a job that fails does not hold up the next one
  return turn;
}

const view = { token: 0, status: 'idle', blob: null, error: null, url: null, file: null };

/** What the clip's box is doing (tall-export.js, tests): {status, blob, error}. */
export function clipState() {
  return { status: view.status, blob: view.blob, error: view.error };
}

function el(tag, className, attrs = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') node.textContent = v;
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : String(v));
  }
  return node;
}

function button(label, primary = true) {
  const b = el('button', `btn ${primary ? 'btn-primary' : 'btn-quiet'} btn-center`, { type: 'button' });
  b.append(el('span', 'btn-label', { text: label }));
  return b;
}

function forget() {
  if (view.url) URL.revokeObjectURL(view.url);
  view.url = null;
  view.blob = null;
  view.file = null;
  view.error = null;
}

/** True when a cell has a clip to play. */
export function hasClips(detail) {
  return Array.isArray(detail.clips) && detail.clips.some((c) => c && c.frames && c.frames.length);
}

/** In a finished relay the box sits right under the send-back button, so บันทึกคลิป is on the first screen. */
function placeBox(box, relayMode) {
  const above = document.querySelector(relayMode ? '[data-relay-export]' : '[data-export-body]');
  if (above && above.nextElementSibling !== box) above.after(box);
  box.classList.toggle('clip-relay', relayMode);
}

function renderClipExport(detail) {
  const box = document.querySelector('[data-clip-export]');
  if (!box) return;
  const token = ++view.token;
  forget();
  const supported = Boolean(clipSupport());
  const relayMode = app.mode === 'relay';
  placeBox(box, relayMode);
  // Together with no clip at all (every photo picked from the phone): no box. A finished relay always has
  // one, because its photos alone make a clip.
  if (!detail || !detail.frame || (supported && !relayMode && !hasClips(detail))) {
    view.status = 'idle';
    box.hidden = true;
    box.replaceChildren();
    delete box.dataset.state;
    return;
  }
  const heading = el('h3', 'clip-heading hand', { text: copy.clipTitle });
  const status = el('p', 'clip-text', { role: 'status', 'aria-live': 'polite' });
  box.replaceChildren(heading, status);
  box.hidden = false;

  const setState = (s) => {
    view.status = s;
    box.dataset.state = s;
  };
  if (!supported) {
    // No clip on this phone: one short line; the photo part of the screen works as usual.
    setState('unsupported');
    status.textContent = copy.clipUnsupported;
    return;
  }

  const make = async () => {
    setState('making');
    status.textContent = copy.clipMaking;
    for (const n of [...box.children]) if (n !== heading && n !== status) n.remove();
    // The percent is for the eyes only: read aloud it would repeat all the way up.
    const percent = el('span', '', { 'aria-hidden': 'true', 'data-clip-percent': '' });
    if (relayMode) status.append(percent);
    let out;
    try {
      out = await inLine(() =>
        renderClipVideo({
          frame: detail.frame,
          clips: detail.clips || [],
          stills: detail.cells,
          overlays: detail.overlays,
          opts: detail.opts,
          motion: relayMode ? 'relay' : undefined,
          unwanted: () => token !== view.token,
          onProgress: (done) => {
            percent.textContent = ` ${Math.round(done * 100)}%`;
          },
        }),
      );
    } catch (err) {
      if (token !== view.token) return;
      view.error = err;
      if (err && err.code === 'unsupported') {
        setState('unsupported');
        status.textContent = copy.clipUnsupported;
        return;
      }
      console.warn('clip: making the clip failed', err);
      setState('failed');
      status.textContent = copy.clipFailed;
      const again = button(copy.clipRetry, false);
      again.addEventListener('click', make);
      box.append(again);
      return;
    }
    if (token !== view.token) return;
    view.blob = out.blob;
    view.url = URL.createObjectURL(out.blob);
    view.file = new File([out.blob], `kidthueng-${fileStamp()}.mp4`, { type: 'video/mp4' });
    // In an app that plays every video in the phone's own player the clip waits for a tap on its play button.
    const ownPlayer = inlineVideoBlocked();
    const video = el('video', 'clip-video', { 'aria-label': copy.clipVideoLabel, loop: true, autoplay: !ownPlayer, controls: ownPlayer, playsinline: true, muted: true });
    video.muted = true; // the attribute alone is not enough for autoplay in every browser
    video.playsInline = true;
    video.src = view.url;
    const relayNote = hasClips(detail) ? copy.clipRelayNote : copy.clipRelayStillNote;
    const note = el('p', 'clip-note', { text: relayMode ? relayNote : copy.clipReadyNote });
    const save = button(copy.clipSave);
    // What happened after บันทึกคลิป, right under the button the person just tapped (the line at the
    // top is above the video, off screen on a phone by then).
    const result = el('p', 'clip-text', { role: 'status', 'aria-live': 'polite', 'data-clip-result': '', hidden: true });
    const say = (text) => {
      result.textContent = text;
      result.hidden = false;
      result.scrollIntoView({ block: 'nearest' });
    };
    save.addEventListener('click', async () => {
      let outcome;
      try {
        // The file alone, no text: with text the iPhone share sheet can leave out Save Video, and the
        // clip shows the booth's name and link in its footer anyway (same as the photo, js/export.js).
        outcome = await shareFiles([view.file]);
      } catch (err) {
        console.warn('clip: sharing failed', err);
        outcome = 'failed';
      }
      if (token !== view.token) return;
      if (outcome === 'shared') say(copy.clipShared);
      else if (outcome === 'downloaded') {
        // A download is not proof of a saved clip (LINE's browser on Android saves nothing from a blob:
        // link), so the screen never says "saved": it says where the clip would be and what to do if not.
        const inApp = Boolean(inAppBrowser());
        if (inApp && !box.querySelector('[data-clip-inapp]')) result.after(openOutHelp({ prefix: 'clip', marker: 'data-clip-inapp' }));
        say(inApp ? copy.clipInApp : copy.clipDownloaded);
        // Bring the way out (open in Safari or Chrome) on screen too, under the message.
        if (inApp) box.querySelector('[data-clip-inapp]').scrollIntoView({ block: 'nearest' });
      } else if (outcome === 'failed') say(copy.clipShareFailed);
    });
    box.append(video, note, save, result);
    setState('ready');
    status.textContent = copy.clipReady;
  };
  make();
}

window.addEventListener('edit:done', (event) => renderClipExport(event.detail || {}));
