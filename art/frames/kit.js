// Small helpers every frame-art file shares (index.js and the relay-*.js files). DOM-free at import.
import copy from '../../js/copy.js';
import { sparkPts } from './pen.js';

/** Point at a fraction of a slot. */
export const at = (s, fx, fy) => [s.x + s.w * fx, s.y + s.h * fy];
export const year = (o) => copy.frameWords.year[o.era === 'BE' ? 'BE' : 'CE'];

/** The orange date stamp of a 2000s digital camera: 'YY MM DD in the photo's corner (follows the era). */
export function dateStamp(o) {
  if (!o.showDate) return '';
  const d = o.date;
  const y = (d.getFullYear() + (o.era === 'BE' ? 543 : 0)) % 100;
  const two = (n) => String(n).padStart(2, '0');
  return `'${two(y)} ${two(d.getMonth() + 1)} ${two(d.getDate())}`;
}

/** A spark (four-arm star) drawn as a single hand line, centre (x, y), radius r. */
export function spark(a, x, y, r, rot = 0, w = 8, c = 'g') {
  a.line(sparkPts(x, y, r, rot), { w, c });
}

/** Short curly confetti strokes; each entry [x, y, length, angle, role]. */
export function confetti(a, list) {
  for (const [x, y, len, ang, c = 'g'] of list) {
    const r = (ang * Math.PI) / 180;
    const dx = Math.cos(r) * len;
    const dy = Math.sin(r) * len;
    const nx = -dy * 0.18;
    const ny = dx * 0.18;
    a.line([[x - dx / 2, y - dy / 2], [x - dx / 6 + nx, y - dy / 6 + ny], [x + dx / 6 - nx, y + dy / 6 - ny], [x + dx / 2, y + dy / 2]], { w: 7, c });
  }
}
