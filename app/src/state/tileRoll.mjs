// tileRoll.mjs — #2927: what a double-click on a layout tile re-rolls, by mode. Pure.
//
// Every mode gets a new COUNT. Beyond that a mode lists only the dials its own picture reads, inside ranges where the mode still
// reads as itself: narrower than PARAM_SPEC (what a value may be) and than DICE_RANGES (what the full dice may propose).
// A dial the player has locked is never touched.
import { LAYOUT_MODES } from '../data/layout-modes.js';

const COUNT = { count: { lo: 120, hi: 420, int: true } };
const JITTER = { jitter: { lo: 0, hi: 24, int: true } }; // the default is 24, so a roll is never rougher than a new scene
const GROWTH = {
  growthRate: { lo: 2, hi: 6, dec: 1 },
  growthBranch: { lo: 0.35, hi: 1, dec: 2 },
};
const FLOCK = {
  particleCount: { lo: 90, hi: 260, int: true },
  swarmCohesion: { lo: 0.6, hi: 2.4, dec: 2 },
  gravityWells: { lo: 0.3, hi: 1.8, dec: 2 },
};

/** The dials of each mode that has some of its own. A mode not named here rolls COUNT and JITTER. */
const OWN = {
  phyllotaxis: { phylloDivergence: { lo: -6, hi: 6, dec: 2 } },
  gaussian: { gaussianSigma: { lo: 0.08, hi: 0.3, dec: 2 } },
  noise: { noiseFreq: { lo: 0.003, hi: 0.01, dec: 4 }, displacement: { lo: 20, hi: 120, int: true } },
  brush: {
    trailCount: { lo: 3, hi: 12, int: true },
    fieldScale: { lo: 0.002, hi: 0.007, dec: 4 },
    wobbleAmp: { lo: 0, hi: 18, int: true },
    wobbleFreq: { lo: 0.1, hi: 0.8, dec: 2 },
  },
  lsystem: { lsysDepth: { lo: 3, hi: 5, int: true }, lsysAngle: { lo: 16, hi: 42, int: true } },
  totem: { count: { lo: 480, hi: 800, int: true }, totemLiteral: { lo: 0.12, hi: 0.4, dec: 2 } }, // it needs its marks
  living: { count: { lo: 520, hi: 800, int: true }, density: { lo: 82, hi: 100, int: true } }, // how fine the lines are, and a few gaps in them
  dla: GROWTH,
  eden: GROWTH,
  colonize: {
    colonizeInfluence: { lo: 60, hi: 160, int: true }, // stays well over KILL, or the veins starve (PARAM_SPEC)
    colonizeKill: { lo: 10, hi: 28, int: true },
    colonizeBranch: { lo: 0.1, hi: 0.6, dec: 2 },
  },
  streamline: { streamlineTraces: { lo: 20, hi: 64, int: true }, streamlineSteps: { lo: 100, hi: 260, int: true } },
  swarm: FLOCK,
  hype: FLOCK,
  murmuration: FLOCK,
};

/** Each layout mode's roll set: { param: { lo, hi, int | dec } }. */
export const TILE_ROLL = Object.freeze(
  Object.fromEntries(LAYOUT_MODES.map(({ id }) => [id, Object.freeze({ ...COUNT, ...(OWN[id] ?? JITTER) })])),
);

const rollOne = ({ lo, hi, int, dec }, rng) =>
  int ? lo + Math.floor(rng() * (hi - lo + 1)) : +(lo + rng() * (hi - lo)).toFixed(dec);

/** The params a re-roll of `mode` lands, over `params`. `rng` returns 0..1 (seeded by the caller with the new seed). */
export function rollTile(mode, params, locked, rng) {
  const next = { ...params, mode };
  for (const [key, range] of Object.entries(TILE_ROLL[mode] ?? {})) if (!locked?.[key]) next[key] = rollOne(range, rng);
  return next;
}
