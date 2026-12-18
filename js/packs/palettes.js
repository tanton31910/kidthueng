// The prints the designed frames sit on (look 5): each palette names css/theme.css tokens only, so the
// look stays in theme.css (plan "Look on hold"). Roles beyond the composer's own keys are read by the
// frame art (art/frames/draw.js): gel (pen lines), marker, shine, stamp, hole, gelShadow.

/** Cherry print with white gel doodles: the booth print of the board. */
export const CHERRY = Object.freeze({
  paper: 'var(--frame-cherry)',
  ink: 'var(--frame-gel)',
  accent: 'var(--frame-gel)',
  soft: 'var(--frame-cherry-deep)',
  story: 'var(--frame-cherry)',
  muted: 'var(--frame-gel-soft)',
  gel: 'var(--frame-gel)',
  marker: 'var(--frame-cherry-deep)',
  shine: 'var(--frame-gel)',
  stamp: 'var(--frame-stamp)',
  gelShadow: 'var(--frame-gel-shadow)',
});

/** Pine print with white gel doodles and a cherry marker: the green half of the Christmas frames. */
export const PINE = Object.freeze({
  paper: 'var(--frame-pine)',
  ink: 'var(--frame-gel)',
  accent: 'var(--frame-gel)',
  soft: 'var(--frame-pine-deep)',
  story: 'var(--frame-pine)',
  muted: 'var(--frame-pine-muted)',
  gel: 'var(--frame-gel)',
  marker: 'var(--frame-cherry)',
  shine: 'var(--frame-gel)',
  stamp: 'var(--frame-stamp)',
  gelShadow: 'var(--frame-gel-shadow)',
});

/** Dark ink print (the board's sticker backing) with white gel and cherry marker. */
export const INK = Object.freeze({
  paper: 'var(--frame-ink)',
  ink: 'var(--frame-gel)',
  accent: 'var(--frame-gel)',
  soft: 'var(--frame-ink-soft)',
  story: 'var(--frame-ink)',
  muted: 'var(--frame-muted-dark)',
  gel: 'var(--frame-gel)',
  marker: 'var(--frame-cherry)',
  shine: 'var(--frame-gel)',
  stamp: 'var(--frame-stamp)',
  hole: 'var(--frame-hole)',
  gelShadow: 'var(--frame-gel-shadow)',
});

/** Glossy white print drawn on with an ink pen and a cherry marker. */
export const PAPER = Object.freeze({
  paper: 'var(--frame-paper)',
  ink: 'var(--frame-ink)',
  accent: 'var(--frame-cherry)',
  soft: 'var(--frame-grey)',
  story: 'var(--frame-grey)',
  muted: 'var(--frame-muted-ink)',
  gel: 'var(--frame-ink)',
  marker: 'var(--frame-cherry)',
  shine: 'var(--frame-gel)',
  stamp: 'var(--frame-stamp)',
});

/** Grey backing print, for the Korean minimal strip. */
export const GREY = Object.freeze({
  ...PAPER,
  paper: 'var(--frame-grey)',
  soft: 'var(--frame-paper)',
  story: 'var(--frame-paper)',
});

/** Blush print for the pastel couple frames: ink lines, cherry hearts. */
export const BLUSH = Object.freeze({
  ...PAPER,
  paper: 'var(--frame-blush)',
  soft: 'var(--frame-blush-deep)',
  story: 'var(--frame-blush)',
});

/** Cream print drawn on with a pine pen and a cherry marker. */
export const CREAM = Object.freeze({
  ...PAPER,
  paper: 'var(--frame-cream)',
  accent: 'var(--frame-pine)',
  soft: 'var(--frame-cream-deep)',
  story: 'var(--frame-cream-deep)',
  gel: 'var(--frame-pine-deep)',
  muted: 'var(--frame-muted-ink)',
});
