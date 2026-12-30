// Sending files from ตู้คิดถึง: the phone's share sheet where it can take files, else a download.
//
// shareFiles(files, {text, url, onLinkCopied}) -> Promise<'shared'|'downloaded'|'cancelled'>
//   1. navigator.canShare({files}) -> navigator.share({files, text}) with the link at the end of the text
//      (chat apps keep text more often than a separate url field).
//   2. If the phone refuses files together with text, it shares the files alone, copies the link to the
//      clipboard and calls onLinkCopied() so the screen can say so (spec 8: picture first, then the link).
//   3. No file sharing at all (desktop, many in-app browsers): downloads the first file through an
//      object URL. The caller keeps the picture on screen so a long press can save it (copy.longPressToSave).
//   The user closing the share sheet gives 'cancelled' (nothing else happens).
// Nothing leaves the phone except through the share sheet the user chose; there is no upload here.
// Written for the relay (plan Task 8); the export screen (Task 9, js/export.js) builds on the same function.
// Saving buttons (photo, story, clip) pass the file alone, no text: with text the iPhone share sheet can
// leave out Save Image / Save Video, and every sheet already shows the booth's name and link.
//
// toStory(sheetCanvas, {background}) -> HTMLCanvasElement 1080x1920 (STORY_SIZE): the whole sheet,
//   scaled to fit, never stretched or cut, centred on `background` (the frame palette's story colour,
//   resolvePalette(frame).story). The margins come from theme.css (--story-pad-x, --story-pad-y, in
//   story pixels) and keep the sheet clear of the bars IG and TikTok lay over a story. It draws no text.
// storyRect(sheetWidth, sheetHeight) -> {x, y, w, h}: where the sheet goes in the story.
// canvasToFile(canvas, name, type) -> Promise<File>.

import { themeToken } from './compose.js';

/** Size of a story picture (IG, TikTok, Facebook and LINE stories are 9:16). */
export const STORY_SIZE = Object.freeze({ width: 1080, height: 1920 });

/** True when the phone can share these files through its share sheet. */
export function canShareFiles(files) {
  try {
    return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files });
  } catch {
    return false;
  }
}

function isAbort(err) {
  return err && (err.name === 'AbortError' || /abort|cancel/i.test(err.message || ''));
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Downloads a file through an object URL (the page keeps no copy anywhere else). */
export function downloadFile(file) {
  const href = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = href;
  a.download = file.name || 'kidthueng';
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  // Long enough for the slowest phone, and for someone who reads "download this file?" before answering.
  setTimeout(() => URL.revokeObjectURL(href), 10 * 60000);
}

/**
 * @param {File[]} files
 * @param {{text?: string, url?: string, onLinkCopied?: () => void}} [opts]
 * @returns {Promise<'shared'|'downloaded'|'cancelled'>}
 */
export async function shareFiles(files, { text = '', url = '', onLinkCopied } = {}) {
  if (!Array.isArray(files) || !files.length) throw new TypeError('shareFiles needs at least one file');
  const message = [text, url].filter(Boolean).join('\n');
  if (canShareFiles(files)) {
    let withText = true;
    try {
      withText = message ? navigator.canShare({ files, text: message }) : false;
    } catch {
      withText = false;
    }
    if (withText) {
      try {
        await navigator.share({ files, text: message });
        return 'shared';
      } catch (err) {
        if (isAbort(err)) return 'cancelled';
        // Some apps refuse files with text only at share time: fall through to files alone.
      }
    }
    try {
      await navigator.share({ files });
    } catch (err) {
      if (isAbort(err)) return 'cancelled';
      downloadFile(files[0]);
      return 'downloaded';
    }
    if (url && (await copyText(url)) && typeof onLinkCopied === 'function') onLinkCopied();
    return 'shared';
  }
  downloadFile(files[0]);
  return 'downloaded';
}

// ---------- story picture ----------

function storyPads() {
  const num = (name) => {
    const v = parseFloat(themeToken(name));
    return Number.isFinite(v) && v >= 0 ? v : 0;
  };
  return { padX: num('--story-pad-x'), padY: num('--story-pad-y') };
}

/** Where a sheet of sheetWidth x sheetHeight sits in the story: scaled to fit inside the margins, centred. */
export function storyRect(sheetWidth, sheetHeight, { padX, padY } = storyPads()) {
  const W = STORY_SIZE.width;
  const H = STORY_SIZE.height;
  const k = Math.min((W - 2 * padX) / sheetWidth, (H - 2 * padY) / sheetHeight);
  const w = Math.round(sheetWidth * k);
  const h = Math.round(sheetHeight * k);
  return { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h };
}

/**
 * The sheet on a 9:16 story picture.
 * @param {HTMLCanvasElement|ImageBitmap} sheetCanvas the composed sheet (composeSheet)
 * @param {{background?: string}} [opts] the frame's story colour; else theme.css --sheet-story
 * @returns {HTMLCanvasElement}
 */
export function toStory(sheetCanvas, { background } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = STORY_SIZE.width;
  canvas.height = STORY_SIZE.height;
  const ctx = canvas.getContext('2d');
  // Stand-in white only when neither the frame nor theme.css gives a colour (a bare test page).
  ctx.fillStyle = background || themeToken('--sheet-story') || 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const r = storyRect(sheetCanvas.width, sheetCanvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sheetCanvas, r.x, r.y, r.w, r.h);
  return canvas;
}

/** A canvas as a File (PNG unless `type` says otherwise). */
export function canvasToFile(canvas, name, type = 'image/png') {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(new File([blob], name, { type })) : reject(new Error('toBlob failed'))), type);
  });
}
