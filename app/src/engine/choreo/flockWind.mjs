// choreo/flockWind.mjs — the wind on what steers itself: the flocks, and the creatures of the dish (#3060, step 6). Pure.
//
// The breeze moves a placed mark by leaning it (engine/gardenBreeze.mjs). A flock has no place to lean from: its bodies
// fly, at their full speed most of the time, so a push on their speed is lost. What moves is the air they fly in: it
// carries every body along while they steer, spread and keep apart by their own rules. It is the one wind of the stage:
// the same heading, sway and gusts, at the same place and beat.
//   - DRIFT is how far it carries, LIFE how much each body goes its own way, loudness lifts it (further, never faster).
//   - It carries as far one way as the other, or a flock would end up along one edge.
//   - A big body answers later and less.
//   - The faster the music the quicker the sway, so it carries as far at any tempo.
// Garden law 14 and up. An older take flies as it was recorded.
import { DRIFT_HOME, LIFE_HOME, LOUD_LIFT, SWAY_BEATS, WEIGHT_KEEPS, windAt, windOf, gardenBreezePose } from '../gardenBreeze.mjs';
import { CHOREO_LIMIT, limitPose, sharePose, softLimit } from './index.mjs';

/** How far one sway carries a small body from the middle at DRIFT 0.25 in a full gust, a share of the short side. */
export const FLOCK_CARRY = 0.045;
/** From here on more wind counts for less, and it never passes the second: the limit on every mark (index.mjs). */
export const FLOCK_CARRY_LIMIT = CHOREO_LIMIT.shift;
const TAU = Math.PI * 2;

/**
 * Carry one flock for one step.
 * @param system  the flock (engine/particles.js)
 * @param w       { t (the wind's beats), secPerBeat, seed, W, H, drift, life, loud, gain (what the breeze is left with) }
 * @returns how many bodies it carried
 */
export function carryFlock(system, w, dtSec) {
  if (!system || !w || !(w.t > 0) || !(w.secPerBeat > 0) || !(w.gain > 0) || !(w.drift > 0)) return 0;
  const { x: X, y: Y, alive, mass, phaseOffset } = system;
  const unitPx = Math.min(w.W, w.H);
  if (!(unitPx > 0) || !(dtSec > 0)) return 0;
  const wind = windOf(w.seed);
  const reach = (w.drift / DRIFT_HOME) * FLOCK_CARRY * (1 + LOUD_LIFT * (w.loud || 0)) * w.gain;
  const step = ((TAU / SWAY_BEATS) * dtSec) / w.secPerBeat; // what a sway of that reach goes in this step at its fastest
  const px = softLimit(reach, FLOCK_CARRY_LIMIT) * step * unitPx;
  const ways = (w.life ?? LIFE_HOME) / LIFE_HOME;
  let carried = 0;
  for (let i = 0; i < system.n; i++) {
    if (!alive[i]) continue;
    const weight = Math.min(1, Math.max(0, mass[i]));
    const a = windAt(wind, w.t, (X[i] - w.W / 2) / unitPx, (Y[i] - w.H / 2) / unitPx, weight, phaseOffset[i], ways);
    const far = a.sway * (1 - (1 - WEIGHT_KEEPS) * weight) * px;
    X[i] += a.wx * far;
    Y[i] += a.wy * far;
    carried++;
  }
  return carried;
}

/** What a creature weighs in the wind: a big mark. */
const CREATURE_WEIGHT = 0.6;
/**
 * A creature over its pin in the wind: where its own hover stood before. { dx, dy, rot, scale } from the pin.
 * @param w  { t, seed, W, H, drift, breath, life, loud, gain }
 * @param still  the pin holds (told to keep still): it only breathes
 */
export function creatureInWind(w, pin, key, still = false) {
  const unitPx = Math.min(w.W, w.H);
  const p = gardenBreezePose(w.t, {
    wind: windOf(w.seed),
    unitPx,
    px: (pin.x - w.W / 2) / unitPx,
    py: (pin.y - w.H / 2) / unitPx,
    weight: CREATURE_WEIGHT,
    key: `creature:${key}`,
    amp: 1,
    idle: { drift: w.drift, breath: w.breath, life: w.life ?? LIFE_HOME, loud: w.loud || 0, share: 1 },
  });
  const q = limitPose(sharePose(p, w.gain), unitPx);
  return still ? { dx: 0, dy: 0, rot: 0, scale: q.sx } : { dx: q.dx, dy: q.dy, rot: q.dRot, scale: q.sx };
}
