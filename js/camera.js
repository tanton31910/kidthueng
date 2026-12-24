// Camera access for ตู้คิดถึง.
//
// openCamera({facing}) -> Promise<{video, facing, stream, track, stop()}>
//   facing: 'user' (front, default) or 'environment' (back). Asks for video only (audio: false, the booth
//   never asks for the microphone). Call it from a button tap: phones show the permission prompt then.
//   `video` is a playing, muted, inline <video>; pass {video: el} to reuse an element that is already in
//   the page (iOS Safari decodes camera frames most reliably for a <video> that is in the document).
//   `facing` is what the browser reports, or the requested side when it does not say (Chromium's fake
//   camera, many laptops).
// Rejects with CameraError {code}:
//   'denied'   the user (or the browser) refused the camera
//   'notfound' there is no camera
//   'insecure' the page is not https, so browsers hide the camera
//   'inapp'    it failed inside LINE, Instagram, Facebook or TikTok's own browser: open the booth in
//              Safari or Chrome instead (the fix is the same whatever the browser reported)
//   'unknown'  anything else, usually another app holding the camera
// error.name keeps the browser's own error name in error.reason for diagnosis.

import { detectInAppBrowser, inlineVideoBlocked } from './ua.js';

export class CameraError extends Error {
  /**
   * @param {'denied'|'notfound'|'insecure'|'inapp'|'unknown'} code
   * @param {string} [reason] the browser's error name, e.g. NotAllowedError
   */
  constructor(code, reason = '', options) {
    super(`camera ${code}${reason ? ` (${reason})` : ''}`, options);
    this.name = 'CameraError';
    this.code = code;
    this.reason = reason;
  }
}

// Ask for a sharp picture without forcing a shape: each side ideally 1920, so the phone picks its
// largest ordinary mode (4:3 or 16:9) instead of a cropped one. The sheet crops each photo to its slot.
const PREFERRED = (facing) => ({
  facingMode: { ideal: facing },
  width: { ideal: 1920 },
  height: { ideal: 1920 },
  frameRate: { ideal: 30, max: 30 },
});
const SIMPLE = (facing) => ({ facingMode: { ideal: facing } });

/** Errors after which a plainer request may still work (a phone that cannot do the preferred size). */
const RETRYABLE = new Set(['OverconstrainedError', 'ConstraintNotSatisfiedError', 'NotReadableError', 'TrackStartError', 'AbortError', 'TypeError']);

/** The CameraError for a getUserMedia failure. */
export function toCameraError(err, { inApp = null } = {}) {
  if (err instanceof CameraError) return err;
  const reason = (err && err.name) || 'Error';
  let code;
  switch (reason) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      code = 'denied';
      break;
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      code = 'notfound';
      break;
    default:
      code = 'unknown';
  }
  // Inside a chat or video app, a refusal or a strange failure is almost always the app's browser:
  // the fix is to open the booth in Safari or Chrome. A phone with no camera stays 'notfound'.
  if (inApp && code !== 'notfound') code = 'inapp';
  return new CameraError(code, reason, { cause: err });
}

/** Whether this page can ask for the camera at all: {secure, api, inApp}. */
export function cameraSupport(userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  const secure = typeof window !== 'undefined' ? window.isSecureContext !== false : false;
  const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
  const inApp = detectInAppBrowser(userAgent) || (inlineVideoBlocked(globalThis.document, userAgent) ? 'webview' : null);
  return { secure, api: Boolean(md && typeof md.getUserMedia === 'function'), inApp };
}

function waitForPicture(video, timeoutMs) {
  return new Promise((resolve, reject) => {
    if (video.videoWidth > 0 && video.videoHeight > 0) {
      resolve();
      return;
    }
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearInterval(poll);
      clearTimeout(timer);
      video.removeEventListener('loadedmetadata', check);
      video.removeEventListener('resize', check);
      if (ok) resolve();
      else reject(new CameraError('unknown', 'NoPicture'));
    };
    const check = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) finish(true);
    };
    video.addEventListener('loadedmetadata', check);
    video.addEventListener('resize', check);
    const poll = setInterval(check, 50);
    const timer = setTimeout(() => finish(false), timeoutMs);
  });
}

/**
 * Opens the camera and starts playing it in a <video>.
 * @param {{facing?: 'user'|'environment', video?: HTMLVideoElement, userAgent?: string, timeoutMs?: number}} [opts]
 */
export async function openCamera({ facing = 'user', video, userAgent, timeoutMs = 8000 } = {}) {
  const side = facing === 'environment' ? 'environment' : 'user';
  const { secure, api, inApp } = cameraSupport(userAgent ?? navigator.userAgent);
  if (!secure) throw new CameraError('insecure', 'InsecureContext');
  if (!api) throw new CameraError(inApp ? 'inapp' : 'unknown', 'NoMediaDevices');

  let stream = null;
  let lastErr = null;
  for (const constraints of [PREFERRED(side), SIMPLE(side), true]) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: constraints, audio: false });
      break;
    } catch (err) {
      lastErr = err;
      if (!RETRYABLE.has(err && err.name)) break;
    }
  }
  if (!stream) throw toCameraError(lastErr, { inApp });

  const track = stream.getVideoTracks()[0];
  if (!track) {
    stream.getTracks().forEach((t) => t.stop());
    throw new CameraError(inApp ? 'inapp' : 'unknown', 'NoVideoTrack');
  }
  const el = video || document.createElement('video');
  el.muted = true;
  el.defaultMuted = true;
  el.playsInline = true;
  el.autoplay = true;
  el.setAttribute('playsinline', '');
  el.setAttribute('muted', '');
  el.srcObject = stream;
  const stop = () => {
    stream.getTracks().forEach((t) => t.stop());
    if (el.srcObject === stream) {
      el.pause();
      el.srcObject = null;
    }
  };
  try {
    await el.play().catch(() => {}); // autoplay rules may refuse play(); muted inline video still starts
    await waitForPicture(el, timeoutMs);
  } catch (err) {
    stop();
    throw err instanceof CameraError ? err : toCameraError(err, { inApp });
  }
  const reported = track.getSettings ? track.getSettings().facingMode : undefined;
  const actual = reported === 'environment' || reported === 'user' ? reported : side;
  return { video: el, facing: actual, stream, track, stop };
}
