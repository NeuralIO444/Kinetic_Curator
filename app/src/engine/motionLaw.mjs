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
//   v2 — #2868 (Matt, 2026-12-18, ruling 1): the plain live stage. Every v1 row unchanged, plus `liveMorph: false`: a
//        board change on the live stage is the loop's pixel cross-dissolve, one per board-changing click, and the
//        item morph (sleight) plays only on the play timeline (gl/playback.mjs). v0 and v1 keep `liveMorph: true`, so
//        a take stamped 0 or 1 replays its recorded morphs and verifies unchanged.
//
// TL1.1 tabled the law with no behaviour change. TL1.2 (#2733) made the stage run it: LIVE_MOTION_LAW is 1, the
// transition rows bind (the resolver's item morph, the MIX setter, the BEAT clock), and the stamps (performance file,
// project document) record LIVE_MOTION_LAW — written only when it is not 0 (absent = v0). A take replays under the
// law it was stamped with (verifyPerformance, playback), so every v0 take still replays byte-identical.
import { morphEase } from './kernel/easing.mjs';

/** The newest law this build DEFINES. */
export const MOTION_LAW_VERSION = 2;

/**
 * The law the stage RUNS. #2868 moved it to 2 (the plain live stage, LAW_V2). TL1.2 (#2733) moved it to 1: the transition rows (MIX floor, squeeze floor, the retired
 * BEAT glitch zone) bind live, and every new take and project carries `motionLaw: 1`. TL1.3 (#2734) wired the
 * speed/turn rows; TL1.4 (#2735) wires the governor relax (engine/governorRelax.mjs).
 */
export const LIVE_MOTION_LAW = 2;

/** Every law version this build knows, oldest first. */
export const MOTION_LAW_VERSIONS = Object.freeze([0, 1, 2]);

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
 *   wash.wave / wash.jitter / wash.adopt  the WASH colour mode's three spans, fractions of one MIX that sum to 1
 *                                    (gl/tintWash.mjs WASH_WAVE_SPAN / WASH_JITTER_SPAN / WASH_ADOPT_SPAN, TL5.2 #2747).
 *   wash.rank                        what orders the wash: 'euclid' = the distance from the stage centre (tintWash
 *                                    waveRank, today); 'hop' = the nearest-neighbour hop count (engine/wave.mjs, TL5.1).
 *   liveMorph                        #2868: a live board change plans the item morph (liveResolve.mjs). true under v0/v1;
 *                                    false under v2, where the live stage dissolves and only playback morphs.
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
  wash: { wave: 0.55, jitter: 0.25, adopt: 0.2, rank: 'euclid' },
  liveMorph: true,
});

/**
 * v1 — the law (R1: floor everything). PROVISIONAL: modest starting values, Choices for Matt, read by nothing until
 * TL1.2–TL1.4 wire them.
 *   MIX floors at max(1 beat, 0.75 s) (spec §2: a beat is 0.2 s at 300 BPM); BEAT's glitch zone retires (no beat
 *   length writes a hard cut); a mashed chip squeezes to one beat at the shortest; cut 6 eases to a drift of 25 %
 *   over two beats and never reaches zero; every speed and turn ceiling starts at 0.6× today (spec: ≤ 0.6×).
 *   TL5.2 (#2747): WASH keeps today's three spans (a Choice for Matt) and ranks by hop count, so the front travels
 *   hop by hop from the centre over about one MIX.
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
  wash: { wave: 0.55, jitter: 0.25, adopt: 0.2, rank: 'hop' },
  liveMorph: true,
});

/**
 * v2 — #2868 (ruling 1, 2026-12-18): v1 exactly, except the live stage no longer plans the item morph. Its floors still
 * bind the live dissolve (the MIX store floor) and the morphs playback plans fresh for a v2 take's board changes.
 */
const LAW_V2 = deepFreeze({ ...structuredClone(LAW_V1), version: 2, liveMorph: false });

const LAWS = Object.freeze([LAW_V0, LAW_V1, LAW_V2]);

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

// ── transitions (TL1.2, #2733) ──────────────────────────────────────────────────────────────────────────────────
// The resolver, the store and the BEAT clock all read these, so the floor is one arithmetic everywhere. `beatMs` is
// the BEAT clock's beat length (the resolver input carries it since TL1.2); unknown (null, 0, non-finite) means the
// beat terms drop out and only the seconds terms stand — a v0 take's inputs never carried a beat, and v0 has no
// beat terms anyway.

/** One beat in seconds from a beat length in ms, or 0 when the beat is unknown. */
export function beatSecondsOf(beatMs) {
  const ms = Number(beatMs);
  return Number.isFinite(ms) && ms > 0 ? ms / 1000 : 0;
}

/** The shortest transition the law allows: max(mixFloorBeats beats, mixFloorSeconds). 0 under v0. */
export function mixFloorSecondsFor(law, beatMs) {
  return Math.max(law.mixFloorBeats * beatSecondsOf(beatMs), law.mixFloorSeconds);
}

/**
 * The transition length a MIX of `mixSeconds` plays at under `law`: never below the floor. Under v0 this is today's
 * `Math.max(0, mixSeconds)` exactly (0 = the hard cut v0 keeps).
 */
export function lawMixSeconds(law, mixSeconds, beatMs) {
  const raw = Math.max(0, Number(mixSeconds) || 0);
  return Math.max(raw, mixFloorSecondsFor(law, beatMs));
}

/**
 * A retargeted (mashed) transition's length: the MIX length × the squeeze, floored at squeezeFloorBeats beats.
 * Under v0 the beat floor is 0, so this is today's `mixSeconds * squeeze` exactly.
 */
export function lawSqueezedSeconds(law, mixSeconds, squeeze, beatMs) {
  return Math.max(mixSeconds * squeeze, law.squeezeFloorBeats * beatSecondsOf(beatMs));
}

/** BEAT: whether a transition of `seconds` falls through the law's glitch ceiling into a hard cut. Never under v1. */
export function lawBeatHardCut(law, seconds) {
  const s = Number(seconds);
  return Number.isFinite(s) && s < law.glitchCeilingSeconds;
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
