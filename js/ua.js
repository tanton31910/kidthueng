// In-app browser and platform detection for ตู้คิดถึง. Pure and DOM-free (unit-tested in Node).
//
// People who tap the booth link in a post open it inside the app's own browser first. Those browsers
// often refuse the camera, file downloads and the share sheet, so the camera screen asks them to open
// the booth in Safari or Chrome.
//
// detectInAppBrowser(userAgent, {standalone}) -> 'line' | 'instagram' | 'facebook' | 'tiktok' | 'webview' | null
//   'webview' is an app's own web view that does not say which app it is (see bareWebView below).
//   standalone: the page runs from the home screen (default: navigator.standalone where there is one).
// inlineVideoBlocked(doc, userAgent) -> true in an iPhone web view that will not play a video inside
//   the page; there the camera cannot be shown in the page at all (see the function).
// inAppBrowser(nav, doc)        -> what the screens ask: detectInAppBrowser for this page, or 'webview'
//   where inlineVideoBlocked says so although the user agent looks like a real browser; null otherwise.
// detectPlatform(userAgent)     -> 'ios' | 'android' | 'other'
// takesLivePhotos(nav)          -> true on an iPhone, iPad or iPod: the only phones with Live Photos
// externalBrowserUrl(href, {app, platform}) -> a link that leaves the in-app browser, or null:
//   LINE (iPhone and Android): the same page with ?openExternalBrowser=1, which LINE opens in the
//   phone's default browser. Other apps on Android: a Chrome intent link. Other apps on iPhone: null
//   (no reliable link; the screen shows the app's own menu steps and a copy-link button instead).
//   Safari's own link form (x-safari-https://) is left out on purpose: in TikTok on iPhone it was
//   measured to do nothing on nearly every tap (work/kidthueng/notes/launch/STATUS.md, 24 Dec 2569).

export const IN_APP_IDS = Object.freeze(['line', 'instagram', 'facebook', 'tiktok', 'webview']);

// Order matters: Instagram is checked before Facebook (same company; some builds share markers).
const MARKERS = [
  ['line', /\bLine\/\d/],
  ['instagram', /\bInstagram[ /]\d/],
  ['facebook', /\bFBAN\/|\bFBAV\/|\bFB_IAB\/|\bFB4A\b|\bFBIOS\b|\bMessengerForiOS\b|\bMessengerLiteForiOS\b/],
  ['tiktok', /\bmusical_ly|\bBytedanceWebview\b|\bTTWebView\b|\bAppName\/(trill|musical_ly|ultralite|musically_go)\b|\btrill_\d|\bTikTok[ /]\d|\bcom\.zhiliaoapp\.musically/],
];

/**
 * An app's web view that carries no app name. On an iPhone every real browser (Safari, Chrome, Firefox,
 * Edge) says "Safari/" in its user agent and a plain app web view does not: the viewer TikTok uses for
 * links in chats is one (reported 24 Dec 2569: no TikTok word in its user agent, so no notice showed).
 * On Android the system web view says "; wv)".
 */
function bareWebView(ua) {
  if (/\b(iPhone|iPad|iPod)\b/.test(ua)) return /\bAppleWebKit\//.test(ua) && !/\bSafari\//.test(ua);
  return /\bAndroid\b/.test(ua) && /;\s*wv\)/.test(ua);
}

/**
 * Which app's built-in browser this is ('webview' when the app does not say), or null for a real browser.
 * @param {string} userAgent
 * @param {{standalone?: boolean}} [where] standalone: a page opened from the home screen, which also
 *   runs without Safari's name and is not inside an app
 */
export function detectInAppBrowser(userAgent, { standalone } = {}) {
  const ua = typeof userAgent === 'string' ? userAgent : '';
  for (const [id, re] of MARKERS) if (re.test(ua)) return id;
  const alone = standalone ?? (typeof navigator !== 'undefined' && navigator.standalone === true);
  return !alone && bareWebView(ua) ? 'webview' : null;
}

/**
 * True in a web view that will not play a video inside the page. An iPhone app that leaves its web
 * view as it comes gets this: the phone then plays every video, the camera's included, in its own
 * full-screen player, and closing that player pauses the video for good (in TikTok's link viewer the
 * preview froze and all four photos were one picture, 24 Dec 2569). WebKit answers the question
 * through webkitSupportsPresentationMode('inline'), asked of a video that has playsinline; other
 * engines have no such method and count as able. A web view that hides the method is still found out
 * when the phone's player takes the camera video and gives it back paused: the camera screen then calls
 * noteNativePlayer(), and from that moment every screen of this page treats the app the same way.
 * @param {Document} [doc]
 * @param {string} [userAgent]
 */
export function inlineVideoBlocked(doc = globalThis.document, userAgent = globalThis.navigator?.userAgent) {
  if (nativePlayerTookVideo) return true;
  try {
    if (!doc || detectPlatform(userAgent) !== 'ios') return false;
    const probe = doc.createElement('video');
    probe.setAttribute('playsinline', '');
    return typeof probe.webkitSupportsPresentationMode === 'function' && probe.webkitSupportsPresentationMode('inline') === false;
  } catch {
    return false;
  }
}

let nativePlayerTookVideo = false;
/** The phone's own player took a video of this page and gave it back paused (false undoes it, for tests). */
export function noteNativePlayer(seen = true) {
  nativePlayerTookVideo = Boolean(seen);
}

/** Which app's browser this page is in, judged by its name and by how it behaves; null in a real browser. */
export function inAppBrowser(nav = globalThis.navigator, doc = globalThis.document) {
  if (!nav) return null;
  return detectInAppBrowser(nav.userAgent, { standalone: nav.standalone === true }) || (inlineVideoBlocked(doc, nav.userAgent) ? 'webview' : null);
}

/** 'ios' for iPhone, iPad and iPod (including apps' web views), 'android', or 'other'. */
export function detectPlatform(userAgent) {
  const ua = typeof userAgent === 'string' ? userAgent : '';
  if (/\b(iPhone|iPad|iPod)\b/.test(ua)) return 'ios';
  if (/\bAndroid\b/.test(ua)) return 'android';
  return 'other';
}

/**
 * True on an iPhone, iPad or iPod. An iPad, and an iPhone asked for the desktop page, call themselves a Mac;
 * they have a touch screen, which no Mac has.
 */
export function takesLivePhotos(nav = globalThis.navigator) {
  if (!nav) return false;
  return detectPlatform(nav.userAgent) === 'ios' || (/\bMacintosh\b/.test(nav.userAgent) && nav.maxTouchPoints > 1);
}

/**
 * A link that opens `href` outside the in-app browser, or null when there is no reliable one.
 * @param {string} href the page to open (keeps its path, query and #j= baton hash where possible)
 * @param {{app: string|null, platform: 'ios'|'android'|'other'}} where
 */
export function externalBrowserUrl(href, { app, platform } = {}) {
  if (!app) return null;
  let url;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (app === 'line') {
    url.searchParams.set('openExternalBrowser', '1');
    return url.href;
  }
  if (platform === 'android') {
    // Chrome intent links cannot carry the page's own #fragment; the fallback URL keeps the full link.
    const target = `${url.host}${url.pathname}${url.search}`;
    const fallback = encodeURIComponent(url.href);
    return `intent://${target}#Intent;scheme=${url.protocol.replace(':', '')};package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
  }
  return null;
}
