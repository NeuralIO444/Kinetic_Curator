// totem.js — the TOTEM layout's field (#3022): an even scatter over the stage and a margin round it, in three sheets.
//
// The places come from a low-discrepancy sequence, which is as even across the seam of the box as inside it, so a sheet can
// drift for ever and come round again without a gap or a crowd. engine/totem.mjs moves the sheets and lets the shape through.
import { writeSampleColumns } from './columns.js';
import { rngForChannel } from '../rng.js';

/** How far past the stage the field runs on every side: a mark comes round out of sight. */
export const TOTEM_MARGIN = 0.12;
export const TOTEM_SHEETS = 3;
const [A1, A2, A3] = [0.8191725133961645, 0.6710436067037893, 0.5497004779019703];

const frac = (v) => v - Math.floor(v);
/** A mark's own number, 0..1, even over any run of marks. */
export const totemSheet = (i) => frac((i + 1) * A3);

const starts = new Map();
function startOf(seed, seedOffsets) {
  const key = `${seed >>> 0}|${seedOffsets?.spatial || 0}`;
  let at = starts.get(key);
  if (!at) {
    const rng = rngForChannel(seed, 'fill', seedOffsets);
    at = [rng(), rng()];
    if (starts.size > 16) starts.clear();
    starts.set(key, at);
  }
  return at;
}

export function totem(ctx) {
  const { i, w, h } = ctx;
  const [sx, sy] = startOf(ctx.seed, ctx.seedOffsets);
  const x = (frac(sx + (i + 1) * A1) * (1 + 2 * TOTEM_MARGIN) - TOTEM_MARGIN) * w;
  const y = (frac(sy + (i + 1) * A2) * (1 + 2 * TOTEM_MARGIN) - TOTEM_MARGIN) * h;
  if (writeSampleColumns(ctx, x, y)) return;
  return { x, y };
}
