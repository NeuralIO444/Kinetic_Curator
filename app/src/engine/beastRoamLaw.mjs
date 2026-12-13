// beastRoamLaw.mjs — teamLab TL1.3 (#2734): the beast's roam under the motion law.
//
// Its own module so engine/beastRoam.js stays byte-identical (motionCore/rigSources.selfcheck pins beastRig.js and
// beastRoam.js unedited since the Motion Core adapter slice). Pure.
import { sanitizeRoam } from './beastRoam.js';
import { LINKAGE_CRANK_HZ } from './beastRig.js';

/**
 * The roam option under a motion law: the beast's crank rate (LINKAGE_CRANK_HZ × drive) is capped at the law's
 * speed.beastCrankHz and its turn gain at turn.beastTurnGain. When the law does not bind (v0 with the ruled tuning, or a
 * slower override) the caller's option comes back untouched — the same value, so the roam is exactly today's.
 * `false` (walk in place) and a missing law pass through.
 */
export function lawRoamOpt(raw, law) {
  if (raw === false || !law || !law.speed || !law.turn) return raw;
  const p = sanitizeRoam(raw);
  const driveCap = law.speed.beastCrankHz / LINKAGE_CRANK_HZ;
  const gainCap = law.turn.beastTurnGain;
  if (p.drive <= driveCap && p.turnGain <= gainCap) return raw;
  return {
    ...(raw && typeof raw === 'object' ? raw : {}),
    drive: Math.min(p.drive, driveCap),
    turnGain: Math.min(p.turnGain, gainCap),
  };
}
