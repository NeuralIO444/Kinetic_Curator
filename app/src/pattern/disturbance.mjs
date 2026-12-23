// disturbance.mjs — PATTERN × dish, slice 1 (#1796): the pattern's disturbance ledger.
//
// Spec: docs/design/pattern-dish-spec-2026-11-29.md (the four rulings recorded on #1796).
//
// What this slice is: the ACCOUNTING only. Each pattern tile carries a disturbance level 0..1 — how much the
// ground underfoot has been pressed. Nothing reads it yet: no tile reacts on screen (slice 2, per-mode verbs) and
// no dish signal is tilted by it (slice 3). The module is pure and unwired, so the live stage is untouched.
//
// The law, as ruled:
//   ONE ACCOUNTING (Q1, Q4) — everything that presses counts: dish bodies (creatures and marks, read from the shared
//     contact grid's density field, engine/dishDensity.mjs) and the performer's hand. Every source goes through the
//     same door, addPress — a hand press and a body press of the same weight dent the ground identically.
//   PER-MODE RECOVERY (Q1, Q3) — the accounting is shared; how fast a mode heals is its own (RECOVERY_PER_S).
//   BOTH CLOCKS (Q3) — once press leaves a tile its disturbance decays continuously at the mode's rate, and a phrase
//     wrap (the input's phraseWrapGen changing) resets the whole ledger: no disturbance outlives its loop.
//   REPLAY LAW — the ledger is a pure function of its press history, dt and wrap generations: same inputs, same
//     levels, same hash. No clock, no Math.random, no store.
//
// Taste numbers (rise, per-mode recovery, dt cap) are modest starting values, listed as "Choices for Matt" in the PR.

import { registerCostTier } from '../engine/kernel/costRegistry.mjs';
import { DISH_DENSITY_SATURATE } from '../engine/dishDensity.mjs';

/** Disturbance gained per second by a tile under full press (1): a saturated tile fully dents in 0.5 s. */
export const DENT_RISE_PER_S = 2;

/**
 * Disturbance shed per second once press leaves a tile, per PATTERN mode (patternTrack.PATTERN_MODES).
 * Full dent → clean ground in 1 / rate seconds. GLYPH and TIDES are posters/readouts and snap back fastest;
 * BLOCKS is a heavy still partition and settles slowest.
 */
export const RECOVERY_PER_S = Object.freeze({
  QUILT: 0.25,
  GLYPH: 0.5,
  FIELD: 0.35,
  TIDES: 0.5,
  REWRITE: 0.2,
  BLOCKS: 0.15,
  PICTURE: 0.25,
  LIVING: 0.35,
});

/** The recovery rate for a mode the table does not name. */
export const RECOVERY_DEFAULT_PER_S = 0.25;

/** A step longer than this is accounted as this long: a stalled frame cannot dent or heal the ground in one jump. */
export const MAX_STEP_S = 0.1;

/** The recovery rate for a mode (the default for an unnamed one). */
export function recoveryRate(mode) {
  const r = Object.prototype.hasOwnProperty.call(RECOVERY_PER_S, mode) ? RECOVERY_PER_S[mode] : undefined;
  return r === undefined ? RECOVERY_DEFAULT_PER_S : r;
}

/** A fresh, clean ledger for a cols × rows tile grid. */
export function createPatternDisturbance(cols, rows, wrapGen = 0) {
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 1 || rows < 1)
    throw new Error(`patternDisturbance: tile grid must be positive integers (got ${cols} × ${rows})`);
  return { cols, rows, level: new Float32Array(cols * rows), wrapGen: wrapGen | 0, steps: 0 };
}

/** A zeroed press buffer for a ledger's grid. Sources add into it; the step consumes it. */
export function createPress(state) {
  return new Float32Array(state.cols * state.rows);
}

/**
 * The tile under normalized position (x01, y01), or -1 off the grid. `layout` ({ x0, y0, tw, th }, normalized: the
 * grid's origin and one tile's size as shares of the canvas) places the grid the way the mode draws it — square
 * tiles, a centred board; null spreads cols × rows evenly over the canvas.
 */
export function tileIndexAt(cols, rows, x01, y01, layout = null) {
  if (!Number.isFinite(x01) || !Number.isFinite(y01)) return -1;
  let tx;
  let ty;
  if (layout) {
    tx = Math.floor((x01 - layout.x0) / layout.tw);
    ty = Math.floor((y01 - layout.y0) / layout.th);
  } else {
    if (x01 < 0 || y01 < 0 || x01 >= 1 || y01 >= 1) return -1;
    tx = Math.floor(x01 * cols);
    ty = Math.floor(y01 * rows);
  }
  if (tx < 0 || ty < 0 || tx >= cols || ty >= rows) return -1;
  return ty * cols + tx;
}

/**
 * THE door: one press of `weight` (0..1) at normalized canvas position (x01, y01), added to its tile. Every source —
 * a body, a mark, the hand — comes through here. Off-grid or non-finite presses are ignored; a tile's summed press
 * is clamped to 1 at step time, so presses never stack past full. `layout`: see tileIndexAt.
 */
export function addPress(press, cols, rows, x01, y01, weight, layout = null) {
  if (!Number.isFinite(weight) || weight <= 0) return;
  const i = tileIndexAt(cols, rows, x01, y01, layout);
  if (i < 0) return;
  press[i] += weight > 1 ? 1 : weight;
}

/**
 * Bodies → press: every occupied cell of the shared contact grid's density field presses the tile under its centre,
 * with weight = its count as a share of DISH_DENSITY_SATURATE. Creatures count (Q4: everything that presses counts).
 * The empty field presses nothing.
 */
export function addDensityPress(press, cols, rows, field, canvasW, canvasH) {
  if (!field || !(field.cellSize > 0) || !(canvasW > 0) || !(canvasH > 0)) return;
  const { counts, cellSize, originX, originY } = field;
  for (let cy = 0; cy < field.rows; cy++) {
    for (let cx = 0; cx < field.cols; cx++) {
      const n = counts[cy * field.cols + cx];
      if (!(n > 0)) continue;
      const x = (originX + (cx + 0.5) * cellSize) / canvasW;
      const y = (originY + (cy + 0.5) * cellSize) / canvasH;
      addPress(press, cols, rows, x, y, n >= DISH_DENSITY_SATURATE ? 1 : n / DISH_DENSITY_SATURATE);
    }
  }
}

/**
 * The hand → press: points [{x, y, weight?}] in normalized canvas coordinates; weight defaults to 1 (a hand
 * fully presses its tile). The hand is a force, never a body — it dents like anything else (Q4).
 */
export function addHandPress(press, cols, rows, points) {
  if (!Array.isArray(points)) return;
  for (const p of points) {
    if (!p) continue;
    addPress(press, cols, rows, p.x, p.y, p.weight === undefined ? 1 : p.weight);
  }
}

/**
 * One step of the ledger, in place. A changed wrapGen first resets every tile to clean ground (the loop clock);
 * then a pressed tile rises by press × DENT_RISE_PER_S × dt and an unpressed tile decays by the mode's rate × dt
 * (the continuous clock). Levels stay in 0..1. A non-finite or non-positive dt accounts no time (the reset still
 * applies). Returns the state.
 */
export function stepPatternDisturbance(state, press, dtSec, mode, wrapGen = state.wrapGen) {
  const gen = wrapGen | 0;
  if (gen !== state.wrapGen) {
    state.level.fill(0);
    state.wrapGen = gen;
  }
  const dt = Number.isFinite(dtSec) && dtSec > 0 ? (dtSec > MAX_STEP_S ? MAX_STEP_S : dtSec) : 0;
  state.steps += 1;
  if (dt === 0) return state;
  const rise = DENT_RISE_PER_S * dt;
  const heal = recoveryRate(mode) * dt;
  const level = state.level;
  for (let i = 0; i < level.length; i++) {
    const p = press ? press[i] : 0;
    let v = level[i];
    if (p > 0) {
      v += (p > 1 ? 1 : p) * rise;
      if (v > 1) v = 1;
    } else if (v > 0) {
      v -= heal;
      if (v < 0) v = 0;
    }
    level[i] = v;
  }
  return state;
}

/** The disturbance at normalized canvas position (x01, y01) — through the ledger's `layout` when it carries one; 0 off the grid. */
export function disturbanceAt(state, x01, y01) {
  if (!state) return 0;
  const i = tileIndexAt(state.cols, state.rows, x01, y01, state.layout || null);
  return i < 0 ? 0 : state.level[i];
}

/** Mean disturbance over the whole ledger, 0..1 (the room-level read a later slice tilts signals with). */
export function meanDisturbance(state) {
  const level = state.level;
  let s = 0;
  for (let i = 0; i < level.length; i++) s += level[i];
  return level.length ? s / level.length : 0;
}

/** FNV-1a over the grid shape, wrap generation and the levels' float bits: the replay fingerprint. */
export function patternDisturbanceHash(state) {
  let h = 0x811c9dc5;
  const mix = (u) => {
    h = Math.imul(h ^ (u >>> 0), 0x01000193) >>> 0;
  };
  mix(state.cols);
  mix(state.rows);
  mix(state.wrapGen);
  const bits = new Uint32Array(state.level.buffer, state.level.byteOffset, state.level.length);
  for (let i = 0; i < bits.length; i++) mix(bits[i]);
  return h >>> 0;
}

// Never shed: the ledger is replayed state — shedding it would make a take read different ground on a slower
// machine. Per frame: one pass over the density field's cells plus one over the tiles (≤ ~600 at the densest mode).
registerCostTier('pattern/disturbance', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.1,
  notes:
    '#1796 slice 1 PATTERN × dish disturbance ledger: CPU accounting, one pass over the contact density cells and ' +
    'one over the pattern tiles (Float32 per tile). Unwired in slice 1.',
});
