// kernel/field/poleField.js — POLES: every mark turns to line up with a few magnets, like iron filings.
//
// Each magnet is a pair of seeded points, one that pushes and one that pulls. A mark's angle is the direction of the
// summed push and pull where it stands. Marks never move; only their rotation changes. (The ferrofluid's magnets and
// PULL's attractors draw things toward them; this is the field that turns.)
//
// The idea is HMagneticField from HYPE_Processing (Joshua Davis and contributors, BSD 3-Clause; see docs/CREDITS.md); no
// code is copied. Where HYPE's poles are placed by hand, these are dealt from the seed.
//
// Pure. The poles ride the spatial stream: re-rolling spatial moves them, re-rolling colour never does.
import { hashU01 } from '../rng.js';

/** The registered string channel (kernel/rng.js STRING_CHANNEL_GROUPS, the spatial stream). */
export const POLE_CHANNEL = 'poles';
/** The most magnets a stage holds. Past three the lines tangle and stop reading as a field. */
export const MAX_POLE_PAIRS = 3;
/** A magnet's centre stays this far inside the stage, as a share of each side. */
export const POLE_INSET = 0.2;
/** Half the distance between a magnet's two poles, as a share of the stage's short side. */
export const POLE_HALF_LENGTH = 0.18;

/**
 * Deal the poles. The k-th magnet depends on the seed and k alone, so adding a magnet never moves the others.
 * @returns {Array<{ x: number, y: number, sign: 1 | -1 }>} two per magnet, in stage pixels; empty when count is 0
 */
export function dealPoles({ seed, count, w, h, seedOffsets = null }) {
  const n = Math.min(MAX_POLE_PAIRS, Math.max(0, Math.floor(count) || 0));
  const draw = (i) => hashU01(seed, POLE_CHANNEL, i, seedOffsets);
  const poles = [];
  for (let k = 0; k < n; k++) {
    const cx = w * (POLE_INSET + (1 - 2 * POLE_INSET) * draw(k * 3));
    const cy = h * (POLE_INSET + (1 - 2 * POLE_INSET) * draw(k * 3 + 1));
    const a = draw(k * 3 + 2) * Math.PI * 2;
    const dx = Math.cos(a) * POLE_HALF_LENGTH * Math.min(w, h);
    const dy = Math.sin(a) * POLE_HALF_LENGTH * Math.min(w, h);
    poles.push({ x: cx + dx, y: cy + dy, sign: 1 }, { x: cx - dx, y: cy - dy, sign: -1 });
  }
  return poles;
}

/**
 * The rotation, in degrees -180..180, that points a mark's top along the field at (x, y): away from + poles, toward -
 * poles, weaker with distance. The top, because most marks are drawn standing up (leaf, petal, drop, triangle), so
 * their long side is what follows the line.
 */
export function poleAngle(poles, x, y) {
  let fx = 0;
  let fy = 0;
  for (const p of poles) {
    const dx = x - p.x;
    const dy = y - p.y;
    const d2 = dx * dx + dy * dy;
    if (d2 === 0) continue; // on the pole itself: only the others speak
    // the unit vector (d / |d|) times a 1 / |d| falloff
    fx += (p.sign * dx) / d2;
    fy += (p.sign * dy) / d2;
  }
  return (Math.atan2(fx, -fy) * 180) / Math.PI; // rotation 0 is up, which is -y on the stage
}

/** Turn every placed mark to the field, in place. No poles = untouched. */
export function applyPoles(soa, poles) {
  if (poles.length === 0) return soa;
  for (let k = 0; k < soa.n; k++) soa.rotation[k] = poleAngle(poles, soa.x[k], soa.y[k]);
  return soa;
}
