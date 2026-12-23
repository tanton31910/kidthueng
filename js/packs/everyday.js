// Everyday pack (first outside the holidays): Gen Z black-and-white with gems (the colour look is locked
// to bw and the gems stickers open first), film strip, Korean minimal, pastel couple, and relay frames.
// Data only (see christmas.js).
import copy from '../copy.js';
import { frameArt } from '../../art/frames/index.js';
import { INK, PAPER, GREY, BLUSH } from './palettes.js';

const frame = (id, layout, palette, extra = {}) => ({
  id,
  pack: 'everyday',
  name: copy.frameNames[id],
  layout,
  defaultCaption: copy.frameCaptions[id],
  palette,
  ...extra,
  ...frameArt(id),
});

const gems = { forcedFilter: 'bw', firstPanel: 'gems' };

export default [
  frame('day-gems', 'strip4', INK, gems),
  frame('day-gems-grid', 'grid2x3', PAPER, gems),
  frame('day-film', 'strip3', INK),
  frame('day-korean', 'strip4', GREY),
  frame('day-pastel', 'grid2x2', BLUSH, { firstPanel: 'words' }),
  frame('day-pastel-relay', 'relay2x2', BLUSH, { firstPanel: 'words' }),
  frame('day-home-relay', 'relay4x1', PAPER, { firstPanel: 'everyday' }),
  frame('day-film-relay-3x2', 'relay3x2', INK),
  frame('day-gems-relay-4x1', 'relay4x1', INK, gems),
  frame('day-korean-relay-2x4', 'relay2x4', GREY),
  frame('day-crown-relay-2x3', 'relay2x3', PAPER),
  frame('day-cups-relay-3x1', 'relay3x1', BLUSH, { firstPanel: 'words' }),
  frame('day-hearts-relay-4x2', 'relay4x2', BLUSH, { firstPanel: 'words' }),
];
