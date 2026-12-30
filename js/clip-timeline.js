// Timing of the finished relay's clip (js/clip.js, motion: 'relay') and of the 9:16 video and Live Photo
// (js/tall-video.js, coverTimeline below). Pure and DOM-free (unit-tested in Node).
//
// Only the last person's cells have a clip: the others arrive as still photos in the baton picture. So the
// video is: each still photo fades into its cell, one at a time in slot order (slots are listed person by
// person, so this is shooting order); then the cells with a clip appear and play it `loops` times; then a
// settle beat on the finished sheet. Without any clip the beat is twice as long.
// All numbers are video frames.

/** Longest relay video in seconds (together mode keeps clip.js MAX_SECONDS). */
export const RELAY_MAX_SECONDS = 9;
/** A photo takes this many frames to fade into its cell. */
export const POP_FRAMES = 6;
/** The finished sheet stays this long at the end. */
export const SETTLE_FRAMES = 12;
/** The whole sheet grows a little and comes back over the first frames of that beat. */
export const BOUNCE_FRAMES = 8;
export const BOUNCE = 0.025;

/**
 * @param {object} o
 * @param {Array} o.stills  per slot, truthy for a photo that fades in (null for a cell with a clip)
 * @param {number} o.longest  frames of the longest clip, 0 when there is none
 * @param {number} o.fps
 * @param {number} o.loops  times each clip plays
 * @returns {{appear: Map<number, number>, arrive: number, play: number, settle: number, total: number}}
 *   appear: slot index -> first frame of its fade. arrive: the frame where the clips start.
 */
export function relayTimeline({ stills, longest, fps, loops }) {
  const order = stills.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
  const n = order.length;
  const stagger = n ? Math.max(4, Math.min(8, Math.floor(24 / n))) : 0;
  const arrive = n ? (n - 1) * stagger + POP_FRAMES : 0;
  const play = longest * loops;
  const settle = play ? SETTLE_FRAMES : SETTLE_FRAMES * 2;
  const total = Math.min(arrive + play + settle, Math.floor(RELAY_MAX_SECONDS * fps));
  return { appear: new Map(order.map((slot, k) => [slot, k * stagger])), arrive, play, settle, total };
}

/**
 * How solid an arriving photo is, `frame` frames after it started (POP_FRAMES or more: fully). It keeps its
 * full size all along: a received photo already has the frame's drawings on it, which would show doubled
 * over the drawings above if the photo grew.
 */
export const fadeIn = (frame) => Math.max(0, Math.min(1, (frame + 1) / POP_FRAMES));

// ---------- the 9:16 video and Live Photo ----------
//
// One video serves both: the MP4 for TikTok, Reels and Shorts, and the moving part of the Live Photo. Its
// cover, the moment the still picture stands for, is 1.5 s in, as in the pair the owner tested on an iPhone,
// and at that moment every cell must show its photo. So the loops are turned until each cell's own shutter
// moment falls on the cover; the video then ends where it starts and plays round without a jump.

/** The still picture of the Live Photo stands for this moment of the video. */
export const COVER_SECONDS = 1.5;
/** Shortest and longest 9:16 video; clips cut short by a phone that fell behind repeat until it is reached. */
export const TALL_MIN_SECONDS = 3;
export const TALL_MAX_SECONDS = 6;

const mod = (a, n) => ((a % n) + n) % n;

/**
 * @param {object} o
 * @param {number[]} o.lengths  per slot, frames of its clip (0 for none)
 * @param {Array} o.photos  per slot, truthy when it has a photo
 * @param {number} o.fps
 * @param {number} [o.loops]  times the longest clip plays (more when it is short)
 * @returns {{total: number, cover: number, cell: (slot: number, i: number) => ({frame: number}|{alpha: number}|null)}}
 *   cell: what a slot shows at frame i: a frame of its clip, its photo (alpha below 1 while it fades in),
 *   or null for an empty cell.
 */
export function coverTimeline({ lengths, photos, fps, loops = 2 }) {
  const cover = Math.round(COVER_SECONDS * fps);
  const longest = Math.max(0, ...lengths);
  if (longest) {
    const times = Math.max(loops, Math.ceil((TALL_MIN_SECONDS * fps) / longest));
    const total = Math.min(longest * times, Math.floor(TALL_MAX_SECONDS * fps));
    const cell = (s, i) => {
      if (photos[s] && (i === cover || !lengths[s])) return { alpha: 1 };
      return lengths[s] ? { frame: mod(i - cover - 1, lengths[s]) } : null;
    };
    return { total, cover, cell };
  }
  // Photos alone (a finished relay after a reload): they come in one by one, then the sheet stays. The
  // video starts on the finished sheet, holds it up to the cover, and only then empties and fills again.
  const tl = relayTimeline({ stills: photos, longest: 0, fps, loops });
  const cell = (s, i) => {
    if (!photos[s]) return null;
    const since = mod(i - cover - 1, tl.total) - tl.appear.get(s);
    return since < 0 ? null : { alpha: fadeIn(since) };
  };
  return { total: tl.total, cover, cell };
}
