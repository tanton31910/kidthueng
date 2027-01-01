// The 9:16 box on the export screen ([data-tall-export]): โหลดวิดีโอ, and on an iPhone โหลด Live Photo with
// the four steps the owner tried on his own iPhone (copy.tallSteps). The files come from tall-video.js.
//
// After the editor's เสร็จแล้ว (`edit:done`) the box waits its turn behind the short clip (clip.js inLine),
// then makes its files in the background, so a tap can open the share sheet at once (Safari opens it only from
// a fresh tap). It is there when the short clip's box has something to play: a cell with a clip, or a
// finished relay. A phone that can make no clip gets no box; clip.js already says so on the same screen.
// Live Photo: only on an iPhone or iPad (ua.js takesLivePhotos). One without a video encoder gets a line that
// it cannot make one; when it could not be made this time, a line and a button to try again. The video is
// offered either way.
// Saving: an iPhone gets the share sheet (Save Video puts the video among the photos, Save to Files keeps
// the zip), or a download when it cannot share files. Nothing we could read says that every iPhone lists
// Save to Files for a zip, so once that sheet is closed a plain download is offered as well. Elsewhere the
// video is downloaded: Android's share sheet has no way to save a file. Nothing leaves the phone otherwise.
// data-state on the box: making | ready | failed (with a button to try again) | unsupported (this phone takes
// no size of the page, so there is nothing to try again). tallState() for tests.

import copy from './copy.js';
import { app } from './main.js';
import { clipState, clipSupport, hasClips, inLine } from './clip.js';
import { renderTallVideo, TALL_VIDEO_NAME } from './tall-video.js';
import { LIVE_ZIP_NAME } from './live-photo.js';
import { shareFiles, downloadFile } from './share.js';
import { inAppBrowser, takesLivePhotos } from './ua.js';
import { openOutHelp } from './open-out.js';

const view = { token: 0, status: 'idle', files: {}, url: null, error: null };

/** For tests: {status, files: {video, live}, error}. */
export function tallState() {
  return { status: view.status, files: view.files, error: view.error };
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

function button(label, hint, kind) {
  const b = el('button', `btn btn-${kind}`, { type: 'button' });
  b.append(el('span', 'btn-label', { text: label }));
  if (hint) b.append(el('span', 'btn-hint', { text: hint }));
  return b;
}

/** One step, with the text between ** in bold. */
function step(text) {
  const li = el('li');
  text.split('**').forEach((part, i) => li.append(i % 2 ? el('strong', '', { text: part }) : part));
  return li;
}

function forget() {
  if (view.url) URL.revokeObjectURL(view.url);
  view.url = null;
  view.files = {};
  view.error = null;
}

function stepsBox() {
  const how = el('div', 'tall-how');
  const list = el('ol', 'clip-steps');
  list.append(...copy.tallSteps.map(step));
  how.append(el('h4', 'tall-how-title', { text: copy.tallStepsTitle }), list, el('p', 'clip-note', { text: copy.tallFilesNote }));
  return how;
}

async function renderTallExport(detail) {
  const box = document.querySelector('[data-tall-export]');
  if (!box) return;
  const token = ++view.token;
  forget();
  const hide = () => {
    view.status = 'idle';
    box.hidden = true;
    box.replaceChildren();
    delete box.dataset.state;
  };
  const support = clipSupport();
  if (!support || !detail.frame || (app.mode !== 'relay' && !hasClips(detail))) {
    hide();
    return;
  }
  const apple = takesLivePhotos();
  const live = apple && support === 'webcodecs';
  const heading = el('h3', 'clip-heading hand');
  const status = el('p', 'clip-text', { role: 'status', 'aria-live': 'polite' });
  const setState = (s) => {
    view.status = s;
    box.dataset.state = s;
  };

  const retry = () => {
    const again = button(copy.tallRetry, '', 'quiet');
    again.addEventListener('click', make);
    return again;
  };

  const showFiles = (out) => {
    view.files = {
      video: new File([out.video], TALL_VIDEO_NAME, { type: 'video/mp4' }),
      live: out.live && new File([out.live], LIVE_ZIP_NAME, { type: 'application/zip' }),
    };
    view.url = URL.createObjectURL(out.still);
    // What happened after a tap, right under the buttons, and the second way to get the Live Photo.
    const result = el('p', 'clip-text', { role: 'status', 'aria-live': 'polite', 'data-tall-result': '', hidden: true });
    const direct = button(copy.tallDirect, '', 'quiet');
    direct.hidden = true;
    const say = (text) => {
      result.textContent = text;
      result.hidden = false;
      result.scrollIntoView({ block: 'nearest' });
    };
    let taps = 0;
    const save = async (file, words, { sheet = apple } = {}) => {
      // Only the last tap is answered, and what the one before it said goes at once.
      const tap = ++taps;
      result.hidden = true;
      if (sheet) direct.hidden = true;
      let outcome = 'downloaded';
      try {
        if (sheet) outcome = await shareFiles([file]);
        else downloadFile(file);
      } catch (err) {
        console.warn('9:16: saving failed', err);
        outcome = 'failed';
      }
      if (token !== view.token || tap !== taps) return;
      if (outcome === 'cancelled') {
        if (!words.closed) return;
        say(words.closed);
        direct.hidden = false;
        direct.scrollIntoView({ block: 'nearest' });
        return;
      }
      if (outcome === 'shared') say(words.shared);
      else if (outcome === 'failed') say(copy.tallSaveFailed);
      else {
        // A download is no proof of a saved file, least of all inside another app's browser.
        const inApp = Boolean(inAppBrowser());
        if (inApp && !box.querySelector('[data-tall-inapp]')) result.after(openOutHelp({ prefix: 'clip', marker: 'data-tall-inapp' }));
        say(inApp ? copy.tallInApp : words.downloaded);
        if (inApp) box.querySelector('[data-tall-inapp]').scrollIntoView({ block: 'nearest' });
      }
    };
    const video = button(copy.tallVideo, apple && copy.tallVideoHint, 'primary');
    video.addEventListener('click', () => save(view.files.video, { shared: copy.tallVideoShared, downloaded: copy.tallVideoDownloaded }));
    const actions = el('div', 'tall-actions');
    actions.append(video);
    const row = el('div', 'tall-row');
    row.append(el('img', 'tall-preview', { src: view.url, alt: copy.tallPreviewAlt }), actions);
    box.append(row, result, direct);
    if (view.files.live) {
      const words = { shared: copy.tallLiveShared, closed: copy.tallLiveClosed, downloaded: copy.tallLiveDownloaded };
      const zip = button(copy.tallLive, copy.tallLiveHint, 'secondary');
      zip.addEventListener('click', () => save(view.files.live, words));
      direct.addEventListener('click', () => save(view.files.live, words, { sheet: false }));
      actions.append(zip);
      box.append(stepsBox());
    } else if (apple) {
      heading.textContent = copy.tallTitleVideo;
      row.after(el('p', 'clip-note', { text: live ? copy.tallLiveFailed : copy.tallNoLive }));
      if (live) box.append(retry());
    }
    setState('ready');
    status.textContent = copy.tallReady.replace('{w}', out.width).replace('{h}', out.height);
  };

  const make = async () => {
    forget();
    setState('making');
    heading.textContent = live ? copy.tallTitle : copy.tallTitleVideo;
    // The percent is for the eyes only: read aloud it would repeat all the way up.
    const percent = el('span', '', { 'aria-hidden': 'true' });
    status.textContent = copy.tallMaking;
    status.append(percent);
    box.replaceChildren(heading, status);
    box.hidden = false;
    try {
      const out = await inLine(() =>
        renderTallVideo({
          frame: detail.frame,
          clips: detail.clips || [],
          stills: detail.cells,
          overlays: detail.overlays,
          opts: detail.opts,
          live,
          unwanted: () => token !== view.token,
          onProgress: (done) => {
            percent.textContent = ` ${Math.round(done * 100)}%`;
          },
        }),
      );
      if (token === view.token) showFiles(out);
    } catch (err) {
      if (token !== view.token) return;
      view.error = err;
      if (err.code === 'unsupported') {
        // A phone that cannot make the short clip either has been told so by the clip's own box.
        if (clipState().status === 'unsupported') {
          hide();
          return;
        }
        setState('unsupported');
        status.textContent = copy.tallUnsupported;
        return;
      }
      console.warn('9:16: making the files failed', err);
      setState('failed');
      status.textContent = copy.tallFailed;
      box.append(retry());
    }
  };
  await make();
}

window.addEventListener('edit:done', (event) => renderTallExport(event.detail || {}));
