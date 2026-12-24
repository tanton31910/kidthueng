// The way out of an app's own browser (LINE, Facebook, IG, TikTok) for ตู้คิดถึง: a big link that opens
// the booth in Safari or Chrome where there is a reliable one, the app's menu steps, and a copy-link
// button. Used on arrival (home and the relay receive screen: arrivalBox, before any photo exists) and
// under a save button after a download, where those browsers often keep nothing
// (js/clip.js for the clip, js/export.js for the photo and the story picture).
//
// openOutHelp({prefix, marker, arrival, link}) -> HTMLElement
//   link: the page the open button should carry (default location.href), for a screen drawn while the
//         address is without its #j= invitation. The button's link is worked out again at the tap.
//   prefix: class prefix of the box (`<prefix>-help`), its note (`<prefix>-note`), numbered steps
//           (`<prefix>-steps`) and the link field (`<prefix>-link-field`) shown when the clipboard is
//           refused, so each screen keeps its own styles.
//   marker: attribute set on the box (e.g. 'data-clip-inapp') so the screen and its tests can find it.
//   arrival: true before any photo is taken. Otherwise finished photos are in this page's memory, and
//           TikTok and apps that name no app get no open button there (openLinkRisky): if the link fails
//           it could load over the booth and lose them.
// arrivalBox(link) -> HTMLElement | null: heading, one line naming the app, then openOutHelp. null in a
//   real browser.
// menuSteps(prefix, app) -> HTMLElement: numbered steps for when there is no open button (iPhone).
// copyFirst(app, platform) -> boolean: on an iPhone, TikTok's link windows and an app that does not say
//   its name ('webview') may have no menu at all, so their steps start with the copy-link button and
//   the menu is only named as another way.
// The photos never follow the person to the other browser (they stay in this page's memory only); the
// screens that use this say so in their message. Text comes from copy.js; look values from theme.css.

import copy from './copy.js';
import { detectPlatform, externalBrowserUrl, inAppBrowser } from './ua.js';

function el(tag, className, attrs = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') node.textContent = v;
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : String(v));
  }
  return node;
}

/** Apps whose handling of an open-in-browser link is not known well enough to offer it next to photos. */
export function openLinkRisky(app) {
  return app === 'tiktok' || app === 'webview';
}

/** True where copying the link is the first step out (see the top of this file). */
export function copyFirst(app, platform = detectPlatform(navigator.userAgent)) {
  return platform === 'ios' && (app === 'webview' || app === 'tiktok');
}

/** The way out, step by step (iPhone, where no link can open Safari by itself). */
export function menuSteps(prefix, app) {
  const list = el('ol', `${prefix}-steps`);
  const steps = copyFirst(app) ? copy.openInBrowserNumberedCopy : copy.openInBrowserNumbered;
  for (const step of steps) list.append(el('li', '', { text: step }));
  return list;
}

/** The box for the home and relay receive screens inside an app's browser; null in a real browser. */
export function arrivalBox(link) {
  const app = inAppBrowser();
  if (!app) return null;
  const box = openOutHelp({ prefix: 'inapp', marker: 'data-inapp-arrival', arrival: true, link });
  const name = copy.inAppNames[app] || app;
  box.prepend(
    el('p', 'inapp-title', { text: copy.inAppArrivalTitle }),
    el('p', 'inapp-note', { text: copy.inAppArrivalBody.replace('{app}', name) }),
  );
  return box;
}

/** The help box (see the top of this file). */
export function openOutHelp({ prefix, marker, arrival = false, link: pageLink = location.href }) {
  const where = { app: inAppBrowser(), platform: detectPlatform(navigator.userAgent) };
  const box = el('div', `${prefix}-help`, { [marker]: true });
  const direct = !arrival && openLinkRisky(where.app) ? null : externalBrowserUrl(pageLink, where);
  const note = (text) => el('p', `${prefix}-note`, { text });
  if (direct) {
    const a = el('a', 'btn btn-primary btn-center', { href: direct });
    a.append(el('span', 'btn-label', { text: copy.openInBrowserButton }));
    // The address as it is at the tap. One exception: the home screen's box, drawn with an invitation
    // the address no longer has there, keeps it.
    const invited = (url) => /#(?:[^#]*&)?j=/.test(url);
    a.addEventListener('click', () => {
      if (invited(location.href) || !invited(pageLink)) a.href = externalBrowserUrl(location.href, where);
    });
    box.append(a, note(arrival ? copy.openInBrowserStill : copy.openInBrowserSteps));
  } else if (where.platform === 'ios' && !arrival) {
    box.append(menuSteps(prefix, where.app));
    if (copyFirst(where.app, where.platform)) box.append(note(copy.openInBrowserMenuToo));
  } else if (copyFirst(where.app, where.platform)) {
    box.append(note(copy.openInBrowserCopyFirst), note(copy.openInBrowserMenuToo));
  } else {
    box.append(note(copy.openInBrowserMenu), note(copy.openInBrowserPaste));
  }
  // On arrival with no open button, copying the link is the way out, so it is the box's main button.
  const copyBtn = el('button', `btn ${arrival && !direct ? 'btn-primary' : 'btn-quiet'} btn-center`, { type: 'button' });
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
