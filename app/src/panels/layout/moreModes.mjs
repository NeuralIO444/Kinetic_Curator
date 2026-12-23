// moreModes.mjs — #2608: the MORE ▸ tile. The Layout matrix shows the 15 tile modes (STUB_VOICES); LAYOUT_MODES has
// more. MORE ▸ fills the matrix's 16th slot and opens the rest. Pure: which modes hide behind MORE, and which cell
// a stored mode lights in each matrix.
import { LAYOUT_MODES, RETIRED_MODES } from '../../data/layout-modes.js';
import { STUB_VOICES } from '../../data/voices.js';

/** The id of the MORE ▸ cell in the tile matrix (never a layout mode id). */
export const MORE_ID = '__more';

const TILE_IDS = new Set(STUB_VOICES.map((v) => v.id));

/** The layout modes that have no tile and are not retired, in LAYOUT_MODES order: { id, name, glyph }. */
export const MORE_MODES = Object.freeze(
  LAYOUT_MODES.filter((m) => !TILE_IDS.has(m.id) && !RETIRED_MODES.includes(m.id)),
);
const MORE_IDS = new Set(MORE_MODES.map((m) => m.id));

/** True when `mode` lives behind MORE ▸. */
export const isMoreMode = (mode) => MORE_IDS.has(mode);

/** The cell a stored mode lights in the tile matrix: its own tile, MORE ▸ when it hides behind it, else null. */
export function tileValueFor(mode) {
  if (TILE_IDS.has(mode)) return mode;
  if (MORE_IDS.has(mode)) return MORE_ID;
  return null;
}
