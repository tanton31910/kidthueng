// The booth's 9:16 files: a video for TikTok, Reels and Shorts, and the iPhone Live Photo of the same
// moment. This is the formula the owner tried on his iPhone on 30 Dec 2569 (desk/bridge/tasks/
// 2026-12-30-kidthueng-live-photo-video-9x16-claude.md), made here in the browser:
//   1080x1920, the whole sheet as large as it fits, in the middle, never cut; the frame's own paper colour
//   around it. H.264 without sound from second 0. The still is a JPEG of the video's own picture at 1.5 s,
//   where every cell shows its photo (clip-timeline.js coverTimeline). Pairing and zip: live-photo.js.
//
// renderTallVideo({frame, clips, stills, overlays, opts, live, onProgress, unwanted}) -> Promise<{video, still, live,
//   via: 'webcodecs'|'mediarecorder', width, height, seconds}>
//   Same input as clip.js renderClipVideo. video: MP4 Blob. still: the picture at 1.5 s as a JPEG Blob.
//   live, when asked for: IMG_LIVE.pvt.zip as a Blob, or null when the phone cannot make it.
//   The pictures are encoded once and go into both the MP4 and the MOV, so the two show the same.
//   High profile first, as in the pair that worked. A profile that does not give back every picture, in
//   order and with its settings, is dropped for the next one (Safari has said yes to large pictures and
//   returned none, WebKit bug 258669). None left: the same page at 720x1280, because some phones' encoders
//   stop at 720p and Android ones can refuse a side that is not in whole blocks of 16, as 1080 is not (Mozilla
//   bug 2103258). The still stays 1080x1920. None left there either: MediaRecorder makes the video, and there
//   is no Live Photo.
//   Rejects with ClipError 'unsupported', 'noclips', 'unwanted' or 'failed' (clip.js).
// makeTallPainter({..., page}) -> the pictures without the encoding: {canvas, width, height, fps, total, cover,
//   paint(i), free()}. page: layout.js PAGE (left out) or SMALL_PAGE.

import { makeStage, encodeH264, encodeRecorder, newMp4, recorderType, clipSupport, hasClips, whileWanted, ClipError } from './clip.js';
import { coverTimeline } from './clip-timeline.js';
import { PAGE, SMALL_PAGE } from './layout.js';
import { newContentId, livePhotoJpeg, livePhotoMov, livePhotoZip, onTheClock } from './live-photo.js';

/** The video's file name in the tested formula. */
export const TALL_VIDEO_NAME = 'motion_9x16.mp4';
/** H.264 High, Main, Baseline at level 4, which holds 1080x1920. */
const CODECS = ['avc1.640028', 'avc1.4D0028', 'avc1.42E028'];
/** Close to the 4.4 Mbit/s of the pair that worked: about 3 MB for 5 seconds. */
const BITRATE = 5_000_000;
/** A picture that stands on its own every this many seconds, and at the cover. */
const KEY_EVERY_S = 2;
const JPEG_QUALITY = 0.95;

/** The pictures of the 9:16 video. */
export async function makeTallPainter({ frame, clips = [], stills = [], overlays = [], opts = {}, page = PAGE }) {
  const stage = await makeStage({ frame, clips, stills, overlays, opts, page });
  const { L, moving } = stage;
  const photos = L.slots.map((_, s) => (stills && stills[s]) || null);
  const tl = coverTimeline({ lengths: moving.map((c) => (c ? c.frames.length : 0)), photos, fps: stage.fps });
  const paint = (i) => {
    const fades = [];
    const cells = L.slots.map((_, s) => {
      const show = tl.cell(s, i);
      if (!show) return null;
      if (show.frame !== undefined) return moving[s].frames[show.frame];
      if (show.alpha >= 1) return photos[s];
      fades.push({ slot: s, photo: photos[s], alpha: show.alpha });
      return null;
    });
    stage.draw(cells, { fades, waiting: true });
  };
  return { ...stage, total: tl.total, cover: tl.cover, paint };
}

function canvasJpeg(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('the canvas gave no JPEG'))), 'image/jpeg', JPEG_QUALITY);
  });
}

/** Every picture through one profile: {frames, meta}, or null when the phone does not have it. */
async function encodeAll(p, codec, onProgress) {
  const frames = [];
  let meta = null;
  const used = await encodeH264(p, {
    codecs: [codec],
    bitrate: BITRATE,
    isKey: (i) => i === p.cover || i % Math.round(KEY_EVERY_S * p.fps) === 0,
    onChunk(chunk, info) {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      frames.push({ data, key: chunk.type === 'key', timestamp: chunk.timestamp });
      if (info && info.decoderConfig) meta ||= info;
    },
    onProgress,
  });
  if (!used) return null;
  if (frames.length !== p.total) throw new Error(`${codec} gave ${frames.length} of ${p.total} pictures`);
  if (!meta?.decoderConfig.description?.byteLength || !frames[0].key) throw new Error(`${codec} gave no settings to play the video with`);
  if (frames.some((f, i) => i && f.timestamp <= frames[i - 1].timestamp)) throw new Error(`${codec} gave the pictures out of order`);
  if (!onTheClock(frames, p.fps)) throw new Error(`${codec} gave the pictures at the wrong times`);
  return { frames, meta };
}

async function packMp4(p, { frames, meta }) {
  const mp4 = await newMp4(p);
  frames.forEach((f, i) => mp4.muxer.addVideoChunkRaw(f.data, f.key ? 'key' : 'delta', f.timestamp, Math.round(1e6 / p.fps), i ? undefined : meta));
  return mp4.toBlob();
}

async function packLivePhoto(p, { frames, meta }, still) {
  const id = newContentId();
  const { width, height, fps } = p;
  const config = meta.decoderConfig;
  const jpeg = livePhotoJpeg(new Uint8Array(await still.arrayBuffer()), { id, ...PAGE });
  const mov = livePhotoMov({ id, video: { width, height, fps, frames, avcC: new Uint8Array(config.description), colorSpace: config.colorSpace }, coverFrame: p.cover });
  return new Blob([livePhotoZip({ jpeg, mov, date: new Date() })], { type: 'application/zip' });
}

/** Makes the 9:16 files. See the top of this file. */
export async function renderTallVideo({ frame, clips = [], stills = [], overlays = [], opts = {}, live = false, onProgress, unwanted } = {}) {
  const support = clipSupport();
  if (!support) throw new ClipError('unsupported', 'this browser can neither encode H.264 nor record MP4');
  if (!hasClips({ clips }) && !(stills || []).some(Boolean)) throw new ClipError('noclips', 'no cell has a clip or a photo');
  const painter = async (page) => whileWanted(await makeTallPainter({ frame, clips, stills, overlays, opts, page }), unwanted);
  let p = await painter(PAGE);
  const out = { video: null, still: null, live: null, via: 'webcodecs', width: p.width, height: p.height, seconds: p.total / p.fps };
  const turnTo = async (page) => {
    if (p.width === page.width) return;
    p.free();
    p = await painter(page);
    Object.assign(out, page);
  };
  let broke = null;
  try {
    // The still first: the same drawing the video gets as its picture number `cover`.
    p.paint(p.cover);
    out.still = await canvasJpeg(p.canvas);
    for (const page of support === 'webcodecs' ? [PAGE, SMALL_PAGE] : []) {
      await turnTo(page);
      for (const codec of CODECS) {
        try {
          const made = await encodeAll(p, codec, onProgress);
          if (!made) continue;
          out.video = await packMp4(p, made);
          if (live) {
            try {
              out.live = await packLivePhoto(p, made, out.still);
            } catch (err) {
              console.warn('9:16: the Live Photo could not be put together; the video is ready', err);
            }
          }
          return out;
        } catch (err) {
          if (err.code === 'unwanted') throw err;
          broke = err;
          console.warn('9:16: the video encoder failed', err);
        }
      }
    }
    const type = recorderType();
    if (!type) throw broke || new ClipError('unsupported', 'no H.264 encoder at 1080x1920 or 720x1280, and no MP4 recorder');
    await turnTo(PAGE);
    out.via = 'mediarecorder';
    out.video = await encodeRecorder(p, type, onProgress, BITRATE);
    if (!out.video || !out.video.size) throw new ClipError('failed', 'the 9:16 video came out empty');
    return out;
  } catch (err) {
    if (err instanceof ClipError) throw err;
    throw new ClipError('failed', err && err.message ? err.message : String(err));
  } finally {
    p.free();
  }
}
