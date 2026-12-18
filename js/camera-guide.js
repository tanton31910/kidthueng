// Picture guide that turns the camera back on after someone tapped ไม่อนุญาต (Task 11, research/
// 2026-12-13-kidthueng-audience-family.md: show, do not just tell). Each step is one small "screen" the
// person will see on their phone, with a drawn mark (art/ui/, tinted by theme.css) and the words from
// copy.js. iPhone people see the iPhone steps, Android people the Android steps, anyone else both.
// No look values here: app.css arranges, theme.css colours, art/ui/ holds the marks.

import copy from './copy.js';

// One mark per step of copy.cameraGuideIphone / cameraGuideAndroid (iPhone: ตั้งค่า → แอป, Safari, กล้อง → ถาม,
// back to ลองอีกครั้ง; tests/unit/senior.test.mjs holds the counts equal).
const MARKS = {
  iphone: ['gear', 'compass', 'camera', 'check'],
  android: ['lock', 'gear', 'toggle', 'check'],
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function phone(os) {
  const steps = os === 'iphone' ? copy.cameraGuideIphone : copy.cameraGuideAndroid;
  const fig = el('figure', 'cam-guide-phone');
  fig.dataset.os = os;
  fig.append(el('figcaption', 'cam-guide-os', os === 'iphone' ? copy.cameraGuideIphoneName : copy.cameraGuideAndroidName));
  const list = el('ol', 'cam-guide-steps');
  steps.forEach((text, i) => {
    const item = el('li', 'cam-guide-step');
    const mark = el('span', `icon icon-${MARKS[os][i] || 'check'} cam-guide-mark`);
    mark.setAttribute('aria-hidden', 'true');
    item.append(mark, el('span', 'cam-guide-text', text));
    list.append(item);
  });
  fig.append(list);
  return fig;
}

/**
 * The guide for a platform from ua.js detectPlatform: 'ios', 'android' or 'other' (both).
 * @returns {HTMLElement}
 */
export function cameraGuide(platform) {
  const box = el('div', 'cam-guide');
  box.dataset.platform = platform;
  box.append(el('p', 'cam-guide-title', copy.cameraGuideTitle));
  const which = platform === 'ios' ? ['iphone'] : platform === 'android' ? ['android'] : ['iphone', 'android'];
  for (const os of which) box.append(phone(os));
  return box;
}
