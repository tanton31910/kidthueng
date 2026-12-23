// Christmas pack (first in the picker until 25 Dec): look 5, white gel doodles on the booth print.
// Data only: names and captions are in copy.js, colours in css/theme.css (palettes.js), art in art/frames/.
import copy from '../copy.js';
import { frameArt } from '../../art/frames/index.js';
import { CHERRY, PINE, CREAM, INK, PAPER } from './palettes.js';

const frame = (id, layout, palette) => ({
  id,
  pack: 'christmas',
  name: copy.frameNames[id],
  layout,
  defaultCaption: copy.frameCaptions[id],
  palette,
  firstPanel: 'christmas',
  ...frameArt(id),
});

export default [
  frame('xmas-antlers', 'strip4', CHERRY),
  frame('xmas-hats', 'grid2x2', PINE),
  frame('xmas-lights', 'strip3', INK),
  frame('xmas-snowpolaroid', 'polaroid', PAPER),
  frame('xmas-gifts', 'grid2x3', CREAM),
  frame('xmas-relay-2x4', 'relay2x4', PINE),
  frame('xmas-relay-4x1', 'relay4x1', CHERRY),
  frame('xmas-relay-lights-3x2', 'relay3x2', INK),
  frame('xmas-relay-hats-2x2', 'relay2x2', CHERRY),
  frame('xmas-relay-gifts-3x2', 'relay3x2', CREAM),
  frame('xmas-relay-lights-4x2', 'relay4x2', PINE),
  frame('xmas-relay-snow-2x1', 'relay2x1', INK),
  frame('xmas-relay-snow-3x1', 'relay3x1', PINE),
  frame('xmas-relay-gang-4x2', 'relay4x2', CREAM),
];
