// #781 Build C — cell kinemes. Parts stay static assets; only the UV window moves.
import { MOTION_SEC_PER_BEAT, usesNotePeriods } from '../engine/clockLaw.mjs'; // Beat clock BC3 (#2815)
import { MICRO_HUD_STRIPS } from './assets/assets-micro-hud-strips.js';
import { LINE_STRIPS } from './assets/assets-line-strips.js';

export const CELL_KINEMES = Object.freeze(
  [
    { id: 'dial-sweep', cells: 8, period: 4, costCells: 8 },
    { id: 'wave-scroll', cells: 6, period: 2.4, costCells: 6 },
    { id: 'chevron-chase', cells: 4, period: 1.6, costCells: 4 },
    { id: 'spec-chase', cells: 8, period: 2, costCells: 8 }, // #705 — 3-bar accent window slides and wraps
    { id: 'line-boil', cells: 7, period: 2.8, costCells: 7 }, // #1435 R4 — the squiggle roll: 7 frames x 8 units = the 56-unit wave
    { id: 'wave-roll', cells: 8, period: 3.2, costCells: 8 }, // #1435 R4 — the tight waveform roll: 8 frames x 4 units = the 32-unit wave
  ].map(Object.freeze),
);

const BY_ID = new Map(CELL_KINEMES.map((k) => [k.id, k]));
export function getCellKineme(id) {
  return BY_ID.get(id);
}

/** Beat clock BC3 (#2815) — the strip periods as note values in beats (nearest by ratio); clock law 2 plays these. */
export const CELL_KINEME_NOTE_BEATS = Object.freeze({
  'dial-sweep': 8,
  'wave-scroll': 4,
  'chevron-chase': 4,
  'spec-chase': 4,
  'line-boil': 4,
  'wave-roll': 8,
});
/** A strip kineme's period in kineme seconds under a clock law (absent = the live law). */
export function cellPeriodForLaw(kineme, law) {
  return usesNotePeriods(law) ? CELL_KINEME_NOTE_BEATS[kineme.id] * MOTION_SEC_PER_BEAT : kineme.period;
}

/**
 * #705 — which assets animate *inside* the mark via a baked UV strip.
 * The asset id never changes; only the UV window moves. Cell 0 is always the
 * canonical frame (pixel-identical to today's single-cell bake) — shed and
 * freeze park here. This is the AUTHORed track: frame-exact, deterministic.
 * (Region mattes #725 are the GENERAL track: auto-detected regions on
 * arbitrary assets. Complementary, not competing — the dial needle is the
 * bridge case and strips own it for v1.)
 */
export const ASSET_CELL_KINEME = Object.freeze({
  mic_dial: 'dial-sweep',
  mic_chevrons: 'chevron-chase',
  mic_specbar_h: 'spec-chase',
  mic_specbar_v: 'spec-chase',
  mic_wave: 'wave-scroll',
  line_squiggle_01: 'line-boil', // #1435 R4
  line_squiggle_02: 'wave-roll', // #1435 R4
});

/** Every strip-frame table, one lookup: the micro-HUD ornaments + the lines. */
const STRIP_FRAMES = Object.freeze({ ...MICRO_HUD_STRIPS, ...LINE_STRIPS });

/** Shed / freeze pins cell 0. */
export function cellIndexAt(motionTime, { period = 1, cells = 4, shed = false } = {}) {
  const n = Math.max(1, Math.floor(cells));
  if (shed) return 0;
  const p = period > 0 ? period : 1;
  const t = Number(motionTime) || 0;
  return Math.floor(((((t % p) + p) % p) / p) * n) % n;
}

/** Horizontal strip: cell i of n inside a baked UV rect. Asset id never changes. */
export function cellUvWindow(cell, index, count) {
  const n = Math.max(1, Math.floor(count));
  const i = Math.max(0, Math.min(n - 1, Math.floor(index)));
  const w = (cell.u1 - cell.u0) / n;
  return { u0: cell.u0 + w * i, v0: cell.v0, u1: cell.u0 + w * (i + 1), v1: cell.v1 };
}

/**
 * #1431 — the baked frames for an asset's strip, or null when the asset has
 * no playable strip. The one source of truth shared by both atlas bakers and
 * the pack path: an asset plays only when its kineme assignment, its frame
 * data, and the kineme's cell count all agree — a mismatch fails closed to
 * the plain single-cell bake (the asset renders exactly as it did before
 * this lane) instead of subdividing a cell that holds one frame.
 */
export function stripFramesFor(assetId) {
  const kinemeId = ASSET_CELL_KINEME[assetId];
  if (!kinemeId) return null;
  const kineme = getCellKineme(kinemeId);
  const frames = STRIP_FRAMES[assetId];
  if (!kineme || !frames || frames.length !== kineme.cells) return null;
  return frames;
}
