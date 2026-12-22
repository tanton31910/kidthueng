// Background music (22 Dec 2569, the President's note on card kidbooth-iphone; licence and how the files
// were made: ../../notes/music-licence.md). Phones refuse sound before a tap, so nothing is downloaded or
// played until the first one. One button, moved into the header of whichever screen is on show.
// Web Audio, not <audio>: iPhone ignores an <audio> element's volume, so a soft level and a fade-in need a
// gain node, and it loops without the gap an MP3 leaves.
import copy from './copy.js';

/** Loop length in seconds. Each file is [last PAD s of the loop] + loop + [first PAD s], so whatever
    offset a phone's MP3 decoder adds, the looped window is still exactly one period. */
const TRACKS = Object.freeze({ fireside: 38.48424, stroll: 40.0044, musicbox: 54 });
const DEFAULT_TRACK = 'fireside';
const PAD = 0.5;
const LEVEL = 0.35; // soft: under the shutter click and under talk
const FADE_IN = 2.5;
const FADE_BACK = 0.8;
const KEY = 'kidthueng.music';

// ?music=<name> tries another candidate in the real booth (card kidbooth-music)
const asked = new URLSearchParams(location.search).get('music');
const track = Object.hasOwn(TRACKS, asked) ? asked : DEFAULT_TRACK;

function readChoice() {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true; // private mode: play, just do not remember
  }
}
function saveChoice(on) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* private mode */
  }
}

let wanted = readChoice();
let ctx = null;
let gain = null;
let source = null;
let loading = false;

const playing = () => Boolean(wanted && source && ctx.state === 'running');

const button = document.createElement('button');
button.type = 'button';
button.className = 'music-toggle';
button.dataset.music = '';
const icon = document.createElement('span');
icon.setAttribute('aria-hidden', 'true');
const label = document.createElement('span');
label.className = 'music-label';
label.textContent = copy.music; // short, so long screen titles still fit on a small phone
button.append(icon, label);

/** The button says what a press will do, from what is really sounding. */
function sync() {
  const on = playing();
  icon.className = `icon ${on ? 'icon-music' : 'icon-music-off'}`;
  button.setAttribute('aria-label', on ? copy.musicStop : copy.musicPlay);
}

function fadeTo(level, seconds) {
  const now = ctx.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(gain.gain.value, now);
  gain.gain.linearRampToValueAtTime(level, now + seconds);
}

async function load() {
  loading = true;
  try {
    const res = await fetch(new URL(`../audio/${track}.mp3`, import.meta.url));
    if (!res.ok) throw new Error(`music file: ${res.status}`);
    const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = PAD;
    source.loopEnd = PAD + TRACKS[track];
    source.connect(gain);
    source.start(0, PAD);
    if (wanted) fadeTo(LEVEL, FADE_IN);
  } catch (err) {
    console.warn('music', err); // the booth works without it; the next tap tries again
  }
  loading = false;
  sync();
}

/** Call only from a tap: iPhone wakes Web Audio only inside a user gesture. */
function start() {
  if (!wanted) return;
  try {
    if (!ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      ctx = new Ctx();
      gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(ctx.destination);
      ctx.onstatechange = sync;
    }
    if (ctx.state !== 'running') ctx.resume().then(sync, () => {});
    if (!source && !loading) load();
  } catch (err) {
    console.warn('music', err);
  }
}

function stop() {
  wanted = false;
  saveChoice(false);
  sync();
  ctx?.suspend().then(sync, () => {});
}

button.addEventListener('click', () => {
  if (playing()) {
    stop();
    return;
  }
  wanted = true;
  saveChoice(true);
  start();
  if (source) fadeTo(LEVEL, FADE_BACK);
  sync();
});

// the first tap anywhere (not on the button: it decides for itself), and any later tap if the phone
// has put the sound to sleep
for (const type of ['pointerup', 'touchend', 'click', 'keydown']) {
  document.addEventListener(type, (event) => {
    if (!event.target.closest?.('[data-music]')) start();
  }, true);
}

// quiet as soon as the person leaves the page, back when they return
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) {
    ctx.suspend().then(sync, () => {});
  } else if (wanted && source) {
    gain.gain.cancelScheduledValues(ctx.currentTime);
    gain.gain.value = 0;
    ctx.resume().then(() => {
      fadeTo(LEVEL, FADE_BACK);
      sync();
    }, () => {});
  }
});
window.addEventListener('pagehide', () => {
  ctx?.suspend().catch(() => {});
});

window.addEventListener('screenchange', (event) => {
  const screen = document.querySelector(`section[data-screen="${event.detail.to}"]`);
  (screen.querySelector(':scope > .bar') || screen).append(button);
});

sync();

/** For tests. */
export function musicInfo() {
  return {
    wanted,
    playing: playing(),
    state: ctx ? ctx.state : 'none',
    track,
    target: LEVEL,
    fadeSeconds: FADE_IN,
    length: TRACKS[track],
    loopStart: source ? source.loopStart : null,
    loopEnd: source ? source.loopEnd : null,
    duration: source ? source.buffer.duration : null,
  };
}
