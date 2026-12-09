// slicer.mjs — #2466: the SLICER law (EF-2 Distort).
//
// The content below the FX stratum is cut into strips (horizontal, vertical
// or grid) and the strips move. Matt's rulings, 2026-11-29, with Q2 amended
// 2026-12-08 ("audio first"):
//   · the driver is the live beat drive (input.beatDrive). No private glitch
//     clock: the strip phase advances only by drive, so silence holds still.
//     Dish heat and persona moves wait for a signal that exists.
//   · relax law: when the drive drops, strips settle back to rest (offset 0).
//   · count, offset range, orientation and reorder are per-Look constants
//     (a Look's `slicer` record). A Look that declares none leaves the count
//     and range to the effect's own two params: horizontal, no reorder.
//   · strips stay in their bands; they swap bands only at peak drive, and
//     only in a Look that arms reorder.
//
// sliceSample() is the CPU reference for FX_SLICE_FS (gl/effects/fxShaders.mjs).

import { COMPOSITION_PRESETS } from '../data/presets.js';

export const SLICE_AXIS = Object.freeze({ horizontal: 0, vertical: 1, grid: 2 });
/** Release time constant of the drive level (attack is immediate). */
export const SLICE_RELEASE_TAU_SEC = 0.6;
/** Below this the level snaps to 0: the picture is exactly at rest. */
export const SLICE_REST_EPS = 0.002;
/** Strip phase advance, cycles per second at full drive. */
export const SLICE_RATE_HZ = 1.2;
/** Drive level at which an armed Look swaps strips between bands. */
export const SLICE_PEAK = 0.8;
/** Strip i's phase offset is fract(i * SLICE_SPREAD) — no two neighbours move together. */
export const SLICE_SPREAD = 0.618034;

const clamp01 = (v) => (v > 0 ? (v < 1 ? v : 1) : 0);
const fract = (v) => v - Math.floor(v);

export function createSliceState() {
  return { level: 0, phase: 0, hit: 0, peaked: 0 };
}

/** Advance one layer's state by dtSec under `driver` (0..1). Mutates and returns what the step renders. */
export function stepSlice(state, { driver = 0, dtSec = 0 } = {}) {
  const dt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0;
  if (dt > 0) {
    const d = clamp01(driver);
    const level = Math.max(d, state.level * Math.exp(-dt / SLICE_RELEASE_TAU_SEC));
    state.level = level < SLICE_REST_EPS ? 0 : level;
    state.phase = fract(state.phase + dt * state.level * SLICE_RATE_HZ);
    const atPeak = state.level >= SLICE_PEAK ? 1 : 0;
    if (atPeak && !state.peaked) state.hit = (state.hit + 1) % 100000; // each new peak deals a new swap
    state.peaked = atPeak;
  }
  return { level: state.level, phase: state.phase, hit: state.hit };
}

/** A Look's declared constants, or null when it declares none. */
export function sliceConstants(look) {
  const s = look && typeof look === 'object' ? look.slicer : null;
  if (!s || typeof s !== 'object') return null;
  return {
    slices: Math.round(s.slices),
    range: s.range,
    axis: SLICE_AXIS[s.orientation] ?? SLICE_AXIS.horizontal,
    reorder: !!s.reorder,
  };
}

export function sliceConstantsForComposition(compositionId) {
  const look = typeof compositionId === 'string' ? COMPOSITION_PRESETS.find((p) => p.id === compositionId) : null;
  return sliceConstants(look);
}

/**
 * The scene contract's seam: attach the Look's constants and this frame's
 * drive to the slice entry. Returns the input array untouched when there is
 * no slice entry, so other documents build byte-identical contracts.
 */
export function withSlicer(effects, compositionId, drive) {
  if (!Array.isArray(effects) || !effects.some((fx) => fx && fx.kind === 'slice')) return effects;
  const look = sliceConstantsForComposition(compositionId);
  const rest = { level: 0, phase: 0, hit: 0 };
  return effects.map((fx) =>
    fx && fx.kind === 'slice'
      ? {
          ...fx,
          params: {
            ...(fx.params || {}),
            ...(look || { axis: SLICE_AXIS.horizontal, reorder: false }),
            ...(drive || rest),
          },
        }
      : fx,
  );
}

/** Where output point (u, v) in 0..1 reads from. At level 0 it reads itself. */
export function sliceSample(u, v, { slices, range, axis = 0, reorder = false, level = 0, phase = 0, hit = 0 }) {
  if (!(level > 0)) return [u, v];
  const n = Math.max(2, Math.round(slices));
  const amp = (range / 1000) * clamp01(level);
  const swap = reorder && level >= SLICE_PEAK;
  const wave = (i) => Math.sin(2 * Math.PI * (phase + fract(i * SLICE_SPREAD)));
  // The partner of strip i for this hit: its own inverse, so strips trade places.
  const partner = (i, count) => (((hit * 3 + 1) % count) - i + count) % count;
  if (axis === SLICE_AXIS.grid) {
    const col = Math.min(n - 1, Math.floor(u * n));
    const row = Math.min(n - 1, Math.floor(v * n));
    const cell = row * n + col;
    const src = swap ? partner(cell, n * n) : cell;
    const lx = fract(u * n - col + amp * wave(src) * n);
    const ly = fract(v * n - row + amp * wave(src + 0.5) * n);
    return [((src % n) + lx) / n, (Math.floor(src / n) + ly) / n];
  }
  const vertical = axis === SLICE_AXIS.vertical;
  const along = vertical ? v : u;
  const across = vertical ? u : v;
  const band = Math.min(n - 1, Math.floor(across * n));
  const src = swap ? partner(band, n) : band;
  const a = fract(along + amp * wave(src));
  const c = (src + (across * n - band)) / n;
  return vertical ? [c, a] : [a, c];
}
