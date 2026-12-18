// The way out of an app's own browser (LINE, Facebook, IG, TikTok) for ตู้คิดถึง: a big link that opens
// the booth in Safari or Chrome where there is a reliable one, the app's menu steps, and a copy-link
// button. Used under a save button after a download, where those browsers often keep nothing
// (js/clip.js for the clip, js/export.js for the photo and the story picture).
//
// openOutHelp({prefix, marker}) -> HTMLElement
//   prefix: class prefix of the box (`<prefix>-help`), its note (`<prefix>-note`) and the link field
//           (`<prefix>-link-field`) shown when the clipboard is refused, so each screen keeps its own styles.
//   marker: attribute set on the box (e.g. 'data-clip-inapp') so the screen and its tests can find it.
// The photos never follow the person to the other browser (they stay in this page's memory only); the
// screens that use this say so in their message. Text comes from copy.js; look values from theme.css.

import copy from './copy.js';
import { detectInAppBrowser, detectPlatform, externalBrowserUrl } from './ua.js';

function el(tag, className, attrs = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') node.textContent = v;
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : String(v));
  }
  return node;
}

/** The help box (see the top of this file). */
export function openOutHelp({ prefix, marker }) {
  const ua = navigator.userAgent;
  const where = { app: detectInAppBrowser(ua), platform: detectPlatform(ua) };
  const box = el('div', `${prefix}-help`, { [marker]: true });
  const direct = externalBrowserUrl(location.href, where);
  if (direct) {
    const a = el('a', 'btn btn-primary btn-center', { href: direct });
    a.append(el('span', 'btn-label', { text: copy.openInBrowserButton }));
    box.append(a);
  }
  box.append(el('p', `${prefix}-note`, { text: copy.openInBrowserSteps }));
  const copyBtn = el('button', 'btn btn-quiet btn-center', { type: 'button' });
  copyBtn.append(el('span', 'btn-label', { text: copy.copyLink }));
  copyBtn.addEventListener('click', async () => {
    const link = location.href;
    try {
      await navigator.clipboard.writeText(link);
      copyBtn.querySelector('.btn-label').textContent = copy.linkCopied;
    } catch {
      // Older in-app browsers: put the link in a field, selected, so it can be copied by hand.
      if (!box.querySelector('input')) {
        const field = el('input', `${prefix}-link-field`, { readonly: true, value: link, 'aria-label': copy.copyLink });
        copyBtn.after(field);
        field.focus();
        field.select();
      }
    }
  });
  box.append(copyBtn);
  return box;
}
