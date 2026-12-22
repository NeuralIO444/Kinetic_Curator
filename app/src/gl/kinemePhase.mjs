// kinemePhase.mjs — Beat clock BC7 (#2819, spec docs/design/beat-clock-spec.md §3.4): the per-slot phase origin.
//
// The GPU receives the kineme clock as a float32 uniform (`u_kinemeTime`, gl/renderer.mjs) and every kineme shader
// computes `fract(u_kinemeTime / period)`. Past a few hours a float32 time has lost the sub-millisecond part a short
// kineme needs: the phase steps (stutter) instead of gliding.
//
// The fix is to split the division on the CPU, in double, and upload only small numbers: the phase of a slot is
// `fract(t / period)` computed in double, and only that value in [0, 1) is handed to the GPU. This module is that
// split. It is PURE and is NOT yet wired into the renderer: wiring it changes the numbers a shader reads, so it has to
// sit behind a clock law (the engine/clockLaw.mjs pattern) and is a Choice for Matt in the staging report. Until then
// nothing this module returns reaches the GPU, so every take replays byte for byte.
//
// Units: times and periods are seconds, as the kineme clock is. Double arithmetic: the quotient t/period is exact to
// about 2^-53 relative, which at 30 days (2.6e6 s) and a 0.125 s period is ~4e-9 of a cycle — far under the float32
// step (~6e-8 at the phase, ~1e-3 once it has been multiplied back through a float32 time).

/**
 * The phase of a slot in double: fract(t / period), in [0, 1). A non-finite time reads 0; a non-positive or non-finite
 * period reads 0 (a kineme with no period does not move).
 */
export function slotPhase(tSec, periodSec) {
  if (!(typeof tSec === 'number' && Number.isFinite(tSec))) return 0;
  if (!(typeof periodSec === 'number' && Number.isFinite(periodSec) && periodSec > 0)) return 0;
  const q = tSec / periodSec;
  const p = q - Math.floor(q);
  // fract can round up to exactly 1 for a negative tiny quotient; keep the documented range
  return p >= 1 ? 0 : p;
}

/**
 * The number the GPU gets for a slot: the double phase rounded once to float32. Small by construction (in [0, 1)), so
 * the float32 rounding is at the phase's own resolution, not at the time's.
 */
export function gpuSlotPhase(tSec, periodSec) {
  return Math.fround(slotPhase(tSec, periodSec));
}

/**
 * The naive path the renderer takes today, for comparison only: float32 time, float32 quotient, float32 fract. This is
 * what a shader sees on `fract(u_kinemeTime / period)` when u_kinemeTime is a float32 uniform.
 */
export function naiveGpuSlotPhase(tSec, periodSec) {
  const t32 = Math.fround(tSec);
  const q32 = Math.fround(t32 / Math.fround(periodSec));
  return Math.fround(q32 - Math.floor(q32));
}

/**
 * Circular distance between two phases on [0, 1): the error a pose check tolerates (a cycle wraps, so 0.999 and 0.001
 * are 0.002 apart).
 */
export function phaseDistance(a, b) {
  const d = Math.abs(a - b);
  return Math.min(d, 1 - d);
}
