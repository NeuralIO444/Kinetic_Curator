// kinemePhase.mjs — Beat clock BC7 (#2819, spec docs/design/beat-clock-spec.md §3.4): the per-slot phase origin.
//
// The GPU receives the kineme clock as a float32 uniform (`u_kinemeTime`, gl/renderer.mjs) and every kineme shader
// computes `fract(u_kinemeTime / period)`. Past a few hours a float32 time has lost the sub-millisecond part a short
// kineme needs: the phase steps (stutter) instead of gliding.
//
// The fix is to split the division on the CPU, in double, and upload only small numbers: the phase of a slot is
// `fract(t / period)` computed in double, and only that value in [0, 1) is handed to the GPU. This module is that
// split. It is PURE. Under clock law 5 the scene contract says `kinemeOrigins: true` and the renderer sends these numbers
// (row 2 of the kineme table, and a spin phase per ROTATE mark); a contract without the key draws exactly as before.
//
// Units: times and periods are seconds, as the kineme clock is. Double arithmetic: the quotient t/period is exact to
// about 2^-53 relative, which at 30 days (2.6e6 s) and a 0.125 s period is ~4e-9 of a cycle — far under the float32
// step (~6e-8 at the phase, ~1e-3 once it has been multiplied back through a float32 time).

import { KINEME_KINDS } from '../data/kinemes.js';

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

/** The shader's own period floor (QUAD_VS `max(period, 1e-3)`), so both sides divide by the same number. */
const PERIOD_FLOOR = 1e-3;
/** The kineme kind whose period is the mark's own (#2821): its phase rides the mark, not the slot. */
const SPIN_KIND = KINEME_KINDS.rotateSpin;

/** Does this table hold a ROTATE spin slot? */
export function hasSpinSlot(table) {
  return !!table && table.some((k) => k && k.kind === SPIN_KIND);
}

/** Row 2 of the kineme table at time t: per slot (first member's phase, second member's, 1 for a spin slot, 0). */
export function kinemeOriginRow(table, tSec, out) {
  table.forEach((k, i) => {
    out[i * 4] = slotPhase(tSec, Math.max(k.period, PERIOD_FLOOR));
    out[i * 4 + 1] = k.b ? slotPhase(tSec, Math.max(k.b.period, PERIOD_FLOOR)) : 0;
    out[i * 4 + 2] = k.kind === SPIN_KIND ? 1 : 0;
    out[i * 4 + 3] = 0;
  });
  return out;
}

/** The assemble stamps as the shader reads them when its clock is 0: seconds from now, taken in double. */
export function relativeBreak(kinemeBreak, tSec) {
  return [kinemeBreak[0] - tSec, kinemeBreak[1] - tSec];
}

/** Where packInstanceData puts what a spin needs (floats into an instance; pinned by kinemeOrigins.selfcheck). */
export const SPIN_OFFSETS = Object.freeze({ slot: 18, period: 19, def: 21 });

/** The four floats of a_def for every packed instance: its impact deform, and its spin phase if it stands in a spin slot. */
export function packSpinDefs(data, stride, table, tSec, out) {
  const n = Math.floor(data.length / stride);
  for (let i = 0; i < n; i++) {
    const o = i * stride;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = data[o + SPIN_OFFSETS.def + c];
    const k = table[data[o + SPIN_OFFSETS.slot] - 1];
    out[i * 4 + 3] =
      k && k.kind === SPIN_KIND ? slotPhase(tSec, Math.max(Math.abs(data[o + SPIN_OFFSETS.period]), PERIOD_FLOOR)) : 0;
  }
  return n;
}
