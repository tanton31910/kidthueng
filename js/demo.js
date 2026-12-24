// Few-second demo clips recorded from the real booth with the cartoon test figure, no real people
// (tools/make-demo.mjs writes site/art/demo/<kind>.mp4). Older users would rather watch someone do it
// than try (research/2026-12-13-kidthueng-audience-family.md, finding 5), so:
//   - home: ดูคลิปวิธีถ่าย beside the credit line opens the "together" clip under it (loaded on that tap
//     only, so the home screen stays light); the same button closes it again.
//   - the relay landing (receive screen, relay.js) shows the "receive" clip near the top by itself.
// The clips are muted, loop, play inline, and never start by themselves when the phone asks for less
// motion (then a tap on the clip plays it), nor in an app that plays every video in the phone's own
// full-screen player (ua.js inlineVideoBlocked): there a clip that started by itself would cover the
// booth. No sound, no network: the files are part of the site.

import copy from './copy.js';
import { inlineVideoBlocked } from './ua.js';

export const DEMO_KINDS = Object.freeze(['together', 'receive']);

const LABELS = { together: 'demoTogetherLabel', receive: 'demoReceiveLabel' };

function lessMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/** A <video> for a demo kind: muted, looping, inline; plays at once unless the phone asks for less motion. */
export function demoVideo(kind) {
  if (!DEMO_KINDS.includes(kind)) throw new Error(`unknown demo: ${kind}`);
  const video = document.createElement('video');
  video.className = 'demo-video';
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.setAttribute('aria-label', copy[LABELS[kind]]);
  video.preload = 'auto';
  video.dataset.demo = kind;
  video.src = `art/demo/${kind}.mp4`;
  if (!lessMotion() && !inlineVideoBlocked()) {
    video.autoplay = true;
    video.setAttribute('autoplay', '');
  }
  video.addEventListener('click', () => {
    if (video.paused) video.play().catch(() => {});
  });
  return video;
}

/** Fills a <figure class="demo"> with the clip once; returns the video. */
export function fillDemo(figure, kind) {
  let video = figure.querySelector('video.demo-video');
  if (!video) {
    video = demoVideo(kind);
    figure.append(video);
  }
  return video;
}

function toggleHomeDemo(button) {
  const figure = document.getElementById(button.getAttribute('aria-controls'));
  if (!figure) return;
  const open = figure.hidden;
  figure.hidden = !open;
  button.setAttribute('aria-expanded', String(open));
  const label = button.querySelector('[data-copy]');
  if (label) {
    label.dataset.copy = open ? 'homeDemoClose' : 'homeDemo';
    label.textContent = open ? copy.homeDemoClose : copy.homeDemo;
  }
  if (open) {
    const video = fillDemo(figure, figure.dataset.demo || 'together');
    video.play().catch(() => {});
    figure.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  } else {
    figure.querySelector('video')?.pause();
  }
}

window.addEventListener('app:action', (event) => {
  if (event.detail && event.detail.action === 'home-demo') toggleHomeDemo(event.detail.element);
});
