// growMarks.mjs — GROW and WAVE: which marks draw themselves, and how each one moves (the asset library plan, step 3).
//
//   rows   the pieces do not touch: each starts when this share of the one before it is drawn (absent: a piece starts when
//          the line reaches it)
//   ebb    how far, in the mark's 100-unit box, the free ends breathe back between redraws
//   wave   a slow wave across the mark: `amp` and `len` in the same units; `root` holds the start still and lets the far end
//          swing
//
// A mark that is not listed here is drawn exactly as before.
export const GROW_MARKS = Object.freeze({
  line_squiggle_01: { ebb: 7, wave: { amp: 6, len: 62 } },
  line_squiggle_02: { ebb: 7, wave: { amp: 5, len: 76 } },
  line_squiggle_03: { ebb: 7, wave: { amp: 6, len: 88 } },
  line_hatch_01: { rows: 0.28, ebb: 7 },
  line_hatch_02: { rows: 0.45, ebb: 6 },
  mrk_hatch_01: { rows: 0.5 },
  flora_vine_01: { ebb: 9, wave: { amp: 5, len: 96, root: true } },
  bio02: { wave: { amp: 3, len: 90, root: true } },
  bio03: {},
});

/** The assets, in a fixed order: a mark's place in the growth texture (gl/growMap.mjs). */
export const GROW_IDS = Object.freeze(Object.keys(GROW_MARKS));

/** Can this asset draw itself? */
export const isGrowMark = (assetId) => Object.hasOwn(GROW_MARKS, assetId);
