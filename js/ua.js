// In-app browser and platform detection for ตู้คิดถึง. Pure and DOM-free (unit-tested in Node).
//
// People who tap the booth link in a post open it inside the app's own browser first. Those browsers
// often refuse the camera, file downloads and the share sheet, so the camera screen asks them to open
// the booth in Safari or Chrome.
//
// detectInAppBrowser(userAgent) -> 'line' | 'instagram' | 'facebook' | 'tiktok' | null
// detectPlatform(userAgent)     -> 'ios' | 'android' | 'other'
// externalBrowserUrl(href, {app, platform}) -> a link that leaves the in-app browser, or null:
//   LINE (iPhone and Android): the same page with ?openExternalBrowser=1, which LINE opens in the
//   phone's default browser. Other apps on Android: a Chrome intent link. Other apps on iPhone: null
//   (no reliable link; the screen shows the app's own menu steps and a copy-link button instead).

export const IN_APP_IDS = Object.freeze(['line', 'instagram', 'facebook', 'tiktok']);

// Order matters: Instagram is checked before Facebook (same company; some builds share markers).
const MARKERS = [
  ['line', /\bLine\/\d/],
  ['instagram', /\bInstagram[ /]\d/],
  ['facebook', /\bFBAN\/|\bFBAV\/|\bFB_IAB\/|\bFB4A\b|\bFBIOS\b|\bMessengerForiOS\b|\bMessengerLiteForiOS\b/],
  ['tiktok', /\bmusical_ly|\bBytedanceWebview\b|\bTTWebView\b|\bAppName\/(trill|musical_ly|ultralite)\b|\btrill_\d|\bTikTok[ /]\d|\bcom\.zhiliaoapp\.musically/],
];

/** Which app's built-in browser this is, or null for a real browser. */
export function detectInAppBrowser(userAgent) {
  const ua = typeof userAgent === 'string' ? userAgent : '';
  for (const [id, re] of MARKERS) if (re.test(ua)) return id;
  return null;
}

/** 'ios' for iPhone, iPad and iPod (including apps' web views), 'android', or 'other'. */
export function detectPlatform(userAgent) {
  const ua = typeof userAgent === 'string' ? userAgent : '';
  if (/\b(iPhone|iPad|iPod)\b/.test(ua)) return 'ios';
  if (/\bAndroid\b/.test(ua)) return 'android';
  return 'other';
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
