// motionLaw.mjs — teamLab TL1.1 (#2732, epic #2717, slice #2718; spec docs/design/teamlab-spec.md §2 + §11).
//
// THE MOTION LAW'S SHARED SOURCE. Matt's standing direction (2026-12-09): KC-1 should always be slow and organic.
// The law makes that mechanical: one versioned table of the floors and ceilings every stage system reads, so a
// transition never hard-cuts and nothing moves faster than its class allows.
//
// Pure: no clock, no GL, no DOM, no store. The one import is the kernel-owned easing curve (the dependency arrow
// points gl → kernel, as engine/kernel/easing.mjs records), so the law adds no third smootherstep copy and no
// engine → gl edge.
//
// VERSIONS (R9: old takes replay as recorded).
//   v0 — today's numbers, exactly. A take or project with no stamp is v0. motionLaw.selfcheck.mjs pins every v0
//        value against the constant it was taken from (particles.js, swarmSim.mjs, cultureSwarm.mjs, beastRoam.js,
//        beastBuilder.js, beatClock.mjs, paletteMix.mjs, layout-modes.js, the squeeze in liveResolve.mjs), so a
//        drift between this table and the code it describes fails by name.
//   v1 — the law. Its values are PROVISIONAL taste values (Choices for Matt, listed in the staging report):
//        TL1.2 (transitions), TL1.3 (speed + turn ceilings) and TL1.4 (governor cut 6 relaxes) wire them, and each
//        may retune its own rows before it moves LIVE_MOTION_LAW.
//
// TL1.1 IS NO BEHAVIOUR CHANGE. Nothing on stage reads this table yet, and LIVE_MOTION_LAW — the law the stage
// actually runs — stays 0. The stamps (performance file, project document) record LIVE_MOTION_LAW, and are written
// only when it is not 0 (absent = v0), so every take and project this build writes is byte-for-byte what it was.
// A take stamped with a law its recorder did not run would replay under the wrong law once TL1.2 lands; stamping
// the live law, not the newest defined one, is what keeps R9 honest.
import { morphEase } from './kernel/easing.mjs';

/** The newest law this build DEFINES. */
export const MOTION_LAW_VERSION = 1;

/**
 * The law the stage RUNS. 0 until TL1.2–TL1.4 wire the v1 rows; the slice that makes the stage obey v1 moves this,
 * and with it every new take and project starts carrying `motionLaw: 1`.
 */
export const LIVE_MOTION_LAW = 0;

/** Every law version this build knows, oldest first. */
export const MOTION_LAW_VERSIONS = Object.freeze([0, 1]);

/** The speed classes the law caps (the `clampSpeed` vocabulary). */
export const SPEED_CLASSES = Object.freeze(['cloud', 'moth', 'swarm', 'cultureSwarm', 'kinemeRate', 'beastCrankHz']);

/** The transition eases the law can name. Only one today: the house smootherstep. */
const EASES = Object.freeze({ smootherstep: morphEase });

const deepFreeze = (o) => {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
};

/**
 * v0 — today, exactly. Every row names its source; the selfcheck reads each one back.
 *   mixFloorBeats / mixFloorSeconds  the shortest MIX dissolve. 0 = MIX 0 is a hard cut (paletteMix.mjs MIX_MIN).
 *   glitchCeilingSeconds             BEAT: a beat shorter than this writes MIX 0, a hard cut (beatClock.mjs).
 *   squeeze.factor / squeeze.floor   a chip mashed mid-transition shrinks the new duration ×0.65, floored at 0.5 of
 *                                    MIX (liveResolve.mjs, the item-morph retarget).
 *   squeezeFloorBeats                an absolute floor in beats on top of that. 0 = none today.
 *   relaxBeats / driftFloor          governor cut 6: 0 / 0 = slowRender freezes (hooks/governorCuts.js).
 *   speed.cloud / speed.moth         particles.js MAX_SPEED_CLOUD / MAX_SPEED_MOTH.
 *   speed.swarm                      gl/swarmSim.mjs SWARM_CORE_CLOUD.maxSpeed (the GPU kernel's u_maxSpeed).
 *   speed.cultureSwarm               engine/cultureSwarm.mjs CULTURE_SWARM_PARAMS.maxSpeed.
 *   speed.kinemeRate                 data/layout-modes.js kinemeRate.max (the KINEME RATE ceiling).
 *   speed.beastCrankHz               engine/beastBuilder.js BEAST.crankHz (= beastRig.js LINKAGE_CRANK_HZ).
 *   turn.degPerSec                   particles.js MAX_TURN_DEG_PER_SEC.
 *   turn.beastTurnGain               engine/beastRoam.js BEAST_ROAM.turnGain.
 *   ease                             the transition ease: smootherstep (paletteMix mixEase, tintWash smootherstep,
 *                                    kernel morphEase — one curve).
 */
const LAW_V0 = deepFreeze({
  version: 0,
  mixFloorBeats: 0,
  mixFloorSeconds: 0,
  glitchCeilingSeconds: 0.75,
  squeeze: { factor: 0.65, floor: 0.5 },
  squeezeFloorBeats: 0,
  relaxBeats: 0,
  driftFloor: 0,
  speed: { cloud: 8.0, moth: 1.65, swarm: 8.0, cultureSwarm: 8.0, kinemeRate: 4, beastCrankHz: 0.18 },
  turn: { degPerSec: 600, beastTurnGain: 0.5 },
  ease: 'smootherstep',
});

/**
 * v1 — the law (R1: floor everything). PROVISIONAL: modest starting values, Choices for Matt, read by nothing until
 * TL1.2–TL1.4 wire them.
 *   MIX floors at max(1 beat, 0.75 s) (spec §2: a beat is 0.2 s at 300 BPM); BEAT's glitch zone retires (no beat
 *   length writes a hard cut); a mashed chip squeezes to one beat at the shortest; cut 6 eases to a drift of 25 %
 *   over two beats and never reaches zero; every speed and turn ceiling starts at 0.6× today (spec: ≤ 0.6×).
 */
const LAW_V1 = deepFreeze({
  version: 1,
  mixFloorBeats: 1,
  mixFloorSeconds: 0.75,
  glitchCeilingSeconds: 0,
  squeeze: { factor: 0.65, floor: 0.5 },
  squeezeFloorBeats: 1,
  relaxBeats: 2,
  driftFloor: 0.25,
  speed: { cloud: 4.8, moth: 0.99, swarm: 4.8, cultureSwarm: 4.8, kinemeRate: 2.4, beastCrankHz: 0.108 },
  turn: { degPerSec: 360, beastTurnGain: 0.3 },
  ease: 'smootherstep',
});

const LAWS = Object.freeze([LAW_V0, LAW_V1]);

/** True for a law version this build knows. */
export function isMotionLawVersion(v) {
  return Number.isInteger(v) && v >= 0 && v < LAWS.length;
}

/**
 * The constants table for a law version (frozen). Absent (undefined / null) is v0 — a take or project with no
 * stamp. A version this build does not know throws: a law is never guessed.
 */
export function lawFor(version) {
  if (version === undefined || version === null) return LAW_V0;
  if (!isMotionLawVersion(version)) throw new Error(`motionLaw ${String(version)} is not a known law version`);
  return LAWS[version];
}

/**
 * Cap a speed at its class's ceiling under `law` (a table from lawFor; default: the live law). Sign is kept — the
 * cap is on magnitude. An unknown class throws: a mover with no row in the table is a missing law, not a free one.
 */
export function clampSpeed(cls, v, law = lawFor(LIVE_MOTION_LAW)) {
  if (!SPEED_CLASSES.includes(cls)) throw new Error(`clampSpeed: unknown speed class ${String(cls)}`);
  const cap = law.speed[cls];
  return v > cap ? cap : v < -cap ? -cap : v;
}

/** The law's transition ease at t (clamped to [0, 1]; f(0) = 0 and f(1) = 1 exactly). Default: the live law. */
export function easeTransition(t, law = lawFor(LIVE_MOTION_LAW)) {
  const ease = EASES[law.ease];
  if (!ease) throw new Error(`easeTransition: unknown ease ${String(law.ease)}`);
  return ease(t);
}

// ── the stamp (R9) ──────────────────────────────────────────────────────────────────────────────────────────────
// The repo's law-stamp pattern (engine/kernel/simBackends.js: currentSimStamp / checkSimStamp): a writer spreads the
// stamp into its header, and a reader checks it. Like the `contacts` kernel and the world stamp, the key is written
// only when it says something: v0 is absent, so a v0 file is exactly the file it was before the stamp existed.

/** The stamp a writer spreads in: `{}` for v0, `{ motionLaw: n }` otherwise. Default: the live law. */
export function motionLawStamp(version = LIVE_MOTION_LAW) {
  if (!isMotionLawVersion(version)) throw new Error(`motionLaw ${String(version)} is not a known law version`);
  return version === 0 ? {} : { motionLaw: version };
}

/**
 * Take door (fail-closed, like checkSimStamp): absent is lawful and reads as v0; a present stamp must be a law this
 * build knows, otherwise this throws a plain Error with the reason. Returns the version.
 */
export function checkMotionLawStamp(motionLaw) {
  if (motionLaw === undefined) return 0;
  if (!isMotionLawVersion(motionLaw))
    throw new Error(`motionLaw ${JSON.stringify(motionLaw)} is not a known law version (0..${MOTION_LAW_VERSION})`);
  return motionLaw;
}

/**
 * Project door (sanitize, like every other document field): a known version passes, anything else — absent or
 * malformed — is null, which a reader takes as v0.
 */
export function sanitizeMotionLawStamp(motionLaw) {
  return isMotionLawVersion(motionLaw) ? motionLaw : null;
}
