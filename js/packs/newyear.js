// New Year pack, ส.ค.ส. 2027 (first in the picker 26 Dec to 15 Jan). Every caption has a 2570 version
// for the ค.ศ./พ.ศ. switch, and the year the frames write on the sheet follows the same switch.
// ny-sks-card nods to the Thai paper New Year card. Data only (see christmas.js).
import copy from '../copy.js';
import { frameArt } from '../../art/frames/index.js';
import { CHERRY, INK, PAPER } from './palettes.js';

const frame = (id, layout, palette) => ({
  id,
  pack: 'newyear',
  name: copy.frameNames[id],
  layout,
  defaultCaption: copy.frameCaptions[id],
  palette,
  firstPanel: 'newyear',
  ...frameArt(id),
});

export default [
  frame('ny-sks-card', 'polaroid', PAPER),
  frame('ny-fireworks', 'grid2x2', INK),
  frame('ny-countdown', 'strip4', CHERRY),
  frame('ny-relay-3x2', 'relay3x2', PAPER), // white print: clearly not the red six-photo xmas-gifts (Gemini 16 Dec 2569)
  frame('ny-relay-4x2', 'relay4x2', INK),
  frame('ny-relay-sky-2x2', 'relay2x2', INK),
  frame('ny-relay-count-4x1', 'relay4x1', PAPER), // not red: two four-person frames already are
  frame('ny-relay-count-3x2', 'relay3x2', CHERRY), // red: the other three-person New Year frame is white
  frame('ny-relay-card-2x1', 'relay2x1', PAPER),
  frame('ny-relay-party-3x3', 'relay3x3', INK),
];
