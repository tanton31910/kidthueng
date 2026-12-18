// Basic pack: one plain frame per layout (ids basic-<layout>). Tests use these, and the frame picker
// falls back to them while a designed pack has no frame for a layout. Plain paper, no art.
// Colours point at the --sheet-* tokens in css/theme.css, so the look stays in one file.

import copy from '../copy.js';
import { LAYOUT_IDS } from '../layout.js';

const palette = Object.freeze({
  paper: 'var(--sheet-paper)',
  ink: 'var(--sheet-ink)',
  accent: 'var(--sheet-accent)',
  soft: 'var(--sheet-soft)',
  story: 'var(--sheet-story)',
  muted: 'var(--sheet-muted)',
});

function drawBackground() {
  // Plain frame: the composer has already filled the paper colour.
}

function drawOverlay() {
  // Plain frame: nothing over the photos.
}

const frames = LAYOUT_IDS.map((layout) => ({
  id: `basic-${layout}`,
  pack: 'basic',
  name: copy.layoutNames[layout],
  layout,
  defaultCaption: { ce: copy.basicCaption },
  palette,
  drawBackground,
  drawOverlay,
}));

export default frames;
