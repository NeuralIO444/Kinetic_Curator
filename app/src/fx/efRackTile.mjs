// #716 — EF rack tile face; #1046 — header strip. The editor opens with one
// line of three items in a row, abbreviation, mode word, and the remove ✕ (e.g.
// `GRN grain ✕`), then only its controls. There is no glyph and no reserved row:
// the tile is as tall as its content. An empty slot has nothing to remove, so its
// line is just the first two, the slot naming itself (`FIN finish`). The
// abbreviation renders uppercase; the mode word is lowercased by CSS.

export const SLOT_ABBR = {
  'EF-1': 'FOC', // Blur / Focus family, holding SHARPEN and HAZE: no claim of a blur (#1072)
  'EF-2': 'DST',
  'EF-3': 'TON',
  'EF-4': 'FIN',
};

export const KIND_FACE = {
  sharpen: { abbr: 'SHP', word: 'sharp' },
  haze: { abbr: 'HAZ', word: 'haze' },
  displace: { abbr: 'WRP', word: 'warp' },
  tear: { abbr: 'TEAR', word: 'tear' },
  slice: { abbr: 'SLC', word: 'SLICER' },
  rgbSplit: { abbr: 'SPL', word: 'split' },
  edge: { abbr: 'EDG', word: 'edge' },
  posterize: { abbr: 'PST', word: 'post' },
  solarize: { abbr: 'SOL', word: 'solar' },
  invert: { abbr: 'INV', word: 'invert' },
  grade: { abbr: 'GRD', word: 'grade' },
  gradientMap: { abbr: 'GRM', word: 'gradient' }, // #2443 — the luminance gradient map's face
  grain: { abbr: 'GRN', word: 'grain' },
  feedbackWarp: { abbr: 'FBW', word: 'feedback' },
  scanlines: { abbr: 'SCN', word: 'scan' },
  dither: { abbr: 'DTH', word: 'dither' },
  stipple: { abbr: 'STP', word: 'stipple' }, // #2038 — the dot screen's face
  riso: { abbr: 'RSO', word: 'riso' },
  halo: { abbr: 'HAL', word: 'halo' },
  bloom: { abbr: 'BLM', word: 'bloom' }, // #2736
};

export function efTileFace(slot, kind) {
  const family = SLOT_ABBR[slot?.slot] || 'EF';
  // #1046: an empty slot says what the slot is for, never the bare word "empty".
  if (!kind) return { abbr: family, word: String(slot?.label || family).toLowerCase() };
  const face = KIND_FACE[kind];
  if (!face) return { abbr: family, word: String(kind) };
  return { abbr: face.abbr, word: face.word };
}
