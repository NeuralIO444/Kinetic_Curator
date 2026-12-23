// growMarks.mjs — GROW and WAVE: which marks draw themselves, and how each one moves (the asset library plan, step 3).
//
//   rows   the pieces do not touch: each starts when this share of the one before it is drawn (absent: a piece starts when
//          the line reaches it)
//   ebb    how far, in the mark's 100-unit box, the free ends breathe back between redraws
//   wave   a slow wave across the mark: `amp` and `len` in the same units; `root` holds the start still and lets the far end
//          swing; `side` swings it sideways, for a mark that stands or hangs
//
//   rock   the whole mark swings slowly to and fro around its middle, this many radians each way
//   swell  the whole mark breathes around its middle by this share of its size
//
// How it is drawn (gl/growMap.mjs), when the order of its markup is not the order it should grow in:
//
//   order  the elements in the order they come, by their place in the markup
//   flip   these elements (by the same numbers) are drawn from their other end
//   reach  a piece waits until the line passes within this many units of it (absent: it has to touch)
//   bloom  shapes open from here outward, one after another around it: petals
//   sweep  pieces come in from the left ('x'), from the top ('y') or from the middle ('r')
//
//   spread how far around a line its numbers reach, for a body thicker than a stroke (absent: 9 units)
//   art    lines that stand in for a mark written in a font: where a pen would go to write it
//
//   law    the mark law it began under (gl/markSeed.mjs; absent: 3). An older take draws it as it did
//
// A mark that is not listed here is drawn exactly as before.
import { REDRAWN_GROW } from './growRedrawn.mjs';

const pen = (d) => `<path d="${d}" fill="none" stroke="var(--ink)" stroke-width="10"/>`;

const FAMILIES = {
  // drawn lines
  line_zigzag_01: { ebb: 7, wave: { amp: 4, len: 84 } },
  line_dash_01: { ebb: 8, wave: { amp: 5, len: 88 } },
  line_dash_02: { ebb: 8, wave: { amp: 5, len: 88 } },
  line_solid_01: { ebb: 8, wave: { amp: 5, len: 88 } },
  line_double_01: { rows: 0.35, ebb: 8, wave: { amp: 4, len: 88 } },
  line_swoosh_01: { ebb: 7, wave: { amp: 5, len: 110, root: true } },
  line_swoosh_02: { wave: { amp: 5, len: 110, root: true } },
  line_arrow_01: { wave: { amp: 4, len: 96, root: true } },
  line_arrow_02: { wave: { amp: 4, len: 100, root: true } },
  line_arrow_03: { wave: { amp: 4, len: 96, root: true } },
  line_loop_01: { rows: 0.6, wave: { amp: 3, len: 90 } },
  line_spiral_01: { ebb: 9, rock: 0.3 },
  line_scribble_01: { wave: { amp: 3, len: 70 } },
  line_cross_01: { rows: 0.6, rock: 0.09 },
  line_brackets_01: { rows: 0.2, swell: 0.04 },
  line_step_01: { ebb: 7 },
  line_curl_01: { ebb: 6, wave: { amp: 3, len: 90, root: true } },
  line_omega_01: { ebb: 6, wave: { amp: 3, len: 96 } },
  mrk_spiral_01: { ebb: 9, rock: 0.3 },
  mrk_zig_01: { ebb: 7, wave: { amp: 3, len: 84 } },
  mrk_rain_01: { rows: 0.3, sweep: 'x', ebb: 8 },
  mrk_spear_01: { flip: [0], wave: { amp: 3, len: 120, root: true } },
  // plants: from the root, petals around the middle
  flora_flower_01: { bloom: [50, 50], rock: 0.1 },
  flora_flower_02: { bloom: [50, 50], rock: 0.1 },
  flora_flower_03: { bloom: [50, 50], rock: 0.1 },
  flora_flower_04: { bloom: [50, 50], rock: 0.1 },
  flora_pinwheel_01: { bloom: [50, 50], rock: 0.35 },
  flora_starflower_01: { swell: 0.03, rock: 0.08 },
  flora_seed_01: { ebb: 6, rock: 0.14 },
  flora_sprig_01: { flip: [0], reach: 24, wave: { amp: 4, len: 120, root: true } },
  flora_sprig_02: { flip: [0], ebb: 5, wave: { amp: 4, len: 120, root: true } },
  flora_palm_01: { flip: [0], reach: 34, wave: { amp: 4, len: 120, root: true } },
  flora_branch_01: { ebb: 6, wave: { amp: 3, len: 110, root: true } },
  flora_bud_01: { order: [2, 0, 1], flip: [2], wave: { amp: 3, len: 120, root: true } },
  flora_clover_01: { order: [3, 0, 1, 2], flip: [3], reach: 30, wave: { amp: 3, len: 120, root: true } },
  flora_seedhead_01: { order: [6, 0, 1, 2, 3, 4, 5], flip: [6], wave: { amp: 3, len: 120, root: true } },
  hae_flagella_01: { rows: 0.2, ebb: 6, wave: { amp: 4, len: 90 } },
  hae_tendril_01: { ebb: 6, wave: { amp: 3, len: 110, root: true } },
  hae_mycelium_01: { ebb: 6, wave: { amp: 3, len: 110, root: true } },
  hae_root_01: { ebb: 3, wave: { amp: 3, len: 120, root: true } },
  hae_nerve_01: { ebb: 6, wave: { amp: 3, len: 90, root: true } },
  hae_plume_01: { ebb: 5, wave: { amp: 4, len: 120, root: true } },
  hae_kelp_01: { wave: { amp: 5, len: 100, root: true } },
  hae_fern_01: { reach: 14, wave: { amp: 4, len: 120, root: true } },
  hae_coral_01: { ebb: 6, wave: { amp: 3, len: 110, root: true } },
  // bio: link by link
  bio01: { wave: { amp: 3, len: 90, root: true } },
  bio04: {},
  bio05: { wave: { amp: 3, len: 90, root: true } },
  bio06: { wave: { amp: 3, len: 90, root: true } },
  bio07: { wave: { amp: 2, len: 90 } },
  bio08: { wave: { amp: 2, len: 90 } },
  bio09: { wave: { amp: 3, len: 90, root: true } },
  bio10: { rock: 0.16 },
  bio11: { wave: { amp: 3, len: 90, root: true } },
  bio12: { wave: { amp: 3, len: 90, root: true } },
  // fragments: stroke by stroke
  frg01: { ebb: 8, wave: { amp: 5, len: 84 } },
  frg02: { ebb: 8, wave: { amp: 3, len: 90 } },
  frg03: { rows: 0.3, ebb: 7, wave: { amp: 3, len: 110, root: true } },
  frg04: { rows: 0.25 },
  frg05: { wave: { amp: 3, len: 80 } },
  frg06: { wave: { amp: 3, len: 80 } },
  frg07: { ebb: 5, wave: { amp: 4, len: 100, root: true } },
  frg08: { ebb: 5, wave: { amp: 4, len: 100, root: true } },
  frg09: { rows: 0.45 },
  frg10: { ebb: 7, wave: { amp: 3, len: 90 } },
  frg11: { rows: 0.3, ebb: 5, rock: 0.16 },
  frg12: { wave: { amp: 3, len: 80 } },
  // dot fields: a wave through the field, dots come in as it passes
  dot_field_01: { sweep: 'x', rows: 0.12, wave: { amp: 5, len: 130 } },
  dot_field_02: { sweep: 'x', rows: 0.12, wave: { amp: 5, len: 130 } },
  dot_field_03: { sweep: 'r', rows: 0.2, rock: 0.16 },
  dot_field_04: { sweep: 'x', rows: 0.12, wave: { amp: 5, len: 130 } },
  dot_field_05: { sweep: 'x', rows: 0.4, wave: { amp: 6, len: 130 } },
  dot_confetti_01: { sweep: 'y', rows: 0.15, wave: { amp: 4, len: 130 } },
  dot_confetti_02: { sweep: 'y', rows: 0.2, wave: { amp: 4, len: 130 } },
  dot_ring_01: { rows: 0.35, rock: 0.3 },
  dot_speckle_01: { sweep: 'x', rows: 0.1, wave: { amp: 5, len: 130 } },
  dot_cluster_01: { rows: 0.4, wave: { amp: 3, len: 130 } },
  mrk_dots_01: { sweep: 'x', rows: 0.2, wave: { amp: 4, len: 130 } },
  mrk_dots_02: { rows: 0.4, wave: { amp: 5, len: 130 } },
  // rings: ring by ring from the middle
  rad_rings_01: { sweep: 'r', rows: 0.35, swell: 0.04 },
  rad_rings_02: { sweep: 'r', rows: 0.35, rock: 0.3 },
  rad_rings_03: { sweep: 'r', rows: 0.35, swell: 0.04 },
  mrk_ring_01: { sweep: 'r', rows: 0.35, swell: 0.04 },
  line_target_01: { sweep: 'r', rows: 0.3, rock: 0.16 },
  rad_radial_01: { sweep: 'r', rows: 0.3, rock: 0.2 },
  rad_radial_02: { reach: 6, rock: 0.16 },
  rad_starburst_01: { bloom: [50, 50], rock: 0.12 },
  rad_petals_01: { bloom: [50, 50], rock: 0.14 },
  rad_iris_01: { bloom: [50, 50], rock: 0.2 },
  rad_pie_01: { bloom: [50, 50], rock: 0.2 },
  rad_target_01: { swell: 0.04 },
  // scan lines: they sweep in and drift
  scn01: { sweep: 'x', rows: 0.05, wave: { amp: 4, len: 130 } },
  scn02: { sweep: 'x', rows: 0.05, wave: { amp: 4, len: 130 } },
  scn03: { sweep: 'r', rows: 0.4, rock: 0.12 },
  scn04: { rows: 0.4, rock: 0.09 },
  scn05: { rows: 0.5 },
  scn06: { sweep: 'y', rows: 0.1, wave: { amp: 2, len: 90 } },
  scn07: { sweep: 'x', rows: 0.1, wave: { amp: 3, len: 90 } },
  scn08: { rows: 0.3 },
  scn09: { rows: 0.3 },
  scn10: { sweep: 'x', rows: 0.05, wave: { amp: 5, len: 130 } },
  scn11: { sweep: 'y', rows: 0.12, ebb: 5, wave: { amp: 2, len: 90 } },
  scn12: { rows: 0.5, rock: 0.2 },
};

/** The symbols and the barcode: their strokes come in turn. */
const STAMPS = {
  stamp_glyph_01: {
    rows: 0.45,
    rock: 0.3,
    art: pen('M50 36 L50 14 M50 36 L69 25 M50 36 L69 47 M50 36 L50 58 M50 36 L31 47 M50 36 L31 25'),
  },
  stamp_glyph_02: { rock: 0.12, art: pen('M57 50 A9 11 0 1 0 57 62 L57 48 L57 64 Q66 66 66 52 A17 22 0 1 0 60 76') },
  stamp_glyph_03: { rows: 0.5, rock: 0.14, art: pen('M42 74 L48 24 M53 74 L59 24 M30 40 L68 40 M30 58 L68 58') },
  stamp_glyph_04: {
    rows: 0.6,
    rock: 0.14,
    art: pen('M43 36 A6 7 0 1 0 43.1 36 M34 58 L66 42 M58 56 A6 7 0 1 0 58.1 56'),
  },
  stamp_glyph_05: { rows: 0.6, rock: 0.3, art: pen('M50 30 L50 76 M27 52 L73 52') },
  stamp_glyph_06: { rows: 0.6, rock: 0.3, art: pen('M34 36 L66 76 M66 36 L34 76') },
  stamp_arrow_01: { rows: 0.8, rock: 0.12, art: pen('M30 57 L68 57 M56 44 L68 57 M56 70 L68 57') },
  stamp_barcode_01: { sweep: 'x', rows: 0.25, wave: { amp: 5, len: 70 } },
};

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
  ...Object.fromEntries(Object.entries(FAMILIES).map(([id, mark]) => [id, { ...mark, law: 4 }])),
  ...Object.fromEntries(Object.entries(STAMPS).map(([id, mark]) => [id, { ...mark, law: 5 }])),
  ...REDRAWN_GROW,
});

/** The assets, in a fixed order: a mark's place in the growth texture (gl/growMap.mjs). */
export const GROW_IDS = Object.freeze(Object.keys(GROW_MARKS));

/** Can this asset draw itself under this mark law? */
export const isGrowMark = (assetId, law = Infinity) =>
  Object.hasOwn(GROW_MARKS, assetId) && (GROW_MARKS[assetId].law ?? 3) <= law;
