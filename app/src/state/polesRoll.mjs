// state/polesRoll.mjs — POLES on the random doors: KINETIC's roll, RANDOMIZE and CURATE may turn it on (Matt, 2026-12-22).
//
// Its own small deal, not a row in the shared dice table (paramUtils.DICE_RANGES): that table feeds the taste features
// and rolls evenly, which would light POLES on three presses in four. Here most presses deal OFF, so it stays a surprise.
// A roll deals the setting afresh, so it also clears one left standing, like every other key a roll touches.
//
// Left alone: a locked ROTATE (POLES would override the angle the lock protects), and a Look that names its own POLES.
import { MAX_POLE_PAIRS } from '../engine/kernel/field/poleField.js';
import { getPreset } from '../data/presets.js';

/** How often a roll turns POLES on. */
export const POLES_CHANCE = 0.2;

/** Deal POLES into rolled params. Always two draws, so the stream never depends on the outcome. */
export function rollPoles(params, rng, { locked = {} } = {}) {
  const on = rng() < POLES_CHANCE;
  const count = 1 + Math.floor(rng() * MAX_POLE_PAIRS);
  if (locked.poles || locked.rotate) return params;
  if (Object.hasOwn(getPreset(params.composition)?.params || {}, 'poles')) return params;
  const { poles: _standing, ...rest } = params;
  return on ? { ...rest, poles: count } : rest; // absent is OFF
}
