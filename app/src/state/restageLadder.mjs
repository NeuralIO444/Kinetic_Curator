// restageLadder — the pure law of the never-pause restage (#2536,
// Matt's rulings 2026-11-25, SPEC COMPLETE same day). Kept pure (no
// React, no store) like state/watchdogLaw.mjs and hooks/governorCuts.js,
// so every clause is unit-testable: state/restageLadder.selfcheck.mjs
// pins this module, and the governor hook consumes it.
//
// The ruling: the perf watchdog's PERF PAUSED trip is ABOLISHED as a
// stop. When performance collapses, the show does not pause — it
// restages, thinner but alive. A hard stop (tripWatchdog) remains ONLY
// for true faults: the correctness trips (accum-nan, render-error) and
// GPU context loss. Perf pressure — fps-critical, the loop-time crawl,
// a stalled frame stream — never trips again; it escalates HERE.
//
// The five ladder rulings, as implemented:
//   1. ORDER — Governor sheds first (tiers, resolution: the existing
//      governorCuts ladder, cuts 0–6.5), node counts thin next, and
//      LOIS/DAVIS restage the design last. This module's levels sit
//      AFTER the governor ladder: level 1 is entered only once that
//      ladder is exhausted (the old #1919 watchdog gate — the ladder
//      must finish before the restage begins), level 2 thins nodes,
//      levels 3–4 are the directors' rungs.
//   2. AUTHORITY — directors thin and simplify ONLY; the Look NEVER
//      changes except by the performer's hand. Every stage below is a
//      render-only overlay in the governor's own class (a live count
//      clamp on perfClampOverride): no stage names a look, a palette, a
//      composition, a layout param, or a quality ceiling, and nothing
//      here is serialized into a document.
//   3. RECOVERY — climbs back rung by rung as sustained headroom
//      allows, never in one jump: nextRestageRecovery moves exactly
//      one level per sustained-headroom window (the hook owns the
//      window; this module owns the step size — one).
//   4. FLOOR — the current scene thinned to its skeleton: same scene,
//      same Look, the fewest nodes that still read as the piece
//      (RESTAGE_SKELETON_COUNT). No fallback scene, no held still: at
//      the floor the governor's cut-6 freeze is LIFTED, so the
//      skeleton keeps moving — a still instrument is the dead tab the
//      ruling forbids, wearing a thinner coat.
//   5. INDICATION — a quiet badge where PERF PAUSED used to be, present
//      for the WHOLE restage: restageBadgeLabel answers for every
//      level above 0, and TapeCounter renders it whenever a restage is
//      active and no true-fault stop stands.
//
// The performer's own pause (RUN / Space) is untouched by all of this:
// a restage never writes `running`, and the Space-resume law
// (watchdogLaw.shouldSpaceResume) keys on the watchdog stop only, so
// Space keeps its normal toggle meaning throughout a restage. The
// #2481 grace + 5 s windows now govern the performer's pause and the
// remaining fault stops only.

/** The deepest restage level — the floor (ruling 4). */
export const RESTAGE_MAX_LEVEL = 4;

/**
 * The floor's node count (ruling 4): the fewest nodes that still read
 * as the piece. A judgment call, flagged in the staging report: the
 * governor's own cut-5 clamp floors at 80, which is a crowd, not a
 * skeleton; 12 live nodes keep a composition's gesture (a dozen marks
 * still read as the scene's layout) at a cost any surviving frame
 * rate can carry in motion.
 */
export const RESTAGE_SKELETON_COUNT = 12;

/**
 * The restage stages, in escalation order. `count` is the live node
 * clamp the stage applies through the governor's perfClampOverride
 * overlay (null = the stage applies no clamp of its own — the
 * governor's own cut-5 clamp, if any, stands). `directors` marks the
 * LOIS/DAVIS rungs (ruling 1: directors restage last; ruling 2: thin
 * and simplify only).
 */
export const RESTAGE_STAGES = [
  { level: 0, id: 'none', directors: false, count: null, label: null },
  // Ruling 1, first movement: the Governor's sheds stand complete
  // (tiers stepped down, resolution trimmed, finishes shed). Entering
  // this level is the act that replaces the old watchdog trip.
  { level: 1, id: 'governor', directors: false, count: null, label: 'RESTAGED · GOVERNOR SHED' },
  // Ruling 1, second movement: node counts thin — below the governor
  // ladder's own clamp floor, through the same live-only overlay.
  { level: 2, id: 'thin', directors: false, count: 48, label: 'RESTAGED · THINNED' },
  // Ruling 1, last movement + ruling 2: the directors simplify the
  // staging — fewer nodes again, nothing about the Look touched.
  { level: 3, id: 'simplify', directors: true, count: 24, label: 'RESTAGED · SIMPLIFIED' },
  // Ruling 4: the floor — the same scene at skeleton count, in motion.
  { level: 4, id: 'skeleton', directors: true, count: RESTAGE_SKELETON_COUNT, label: 'RESTAGED · SKELETON' },
];

/** Clamp any junk level to a lawful one (0..RESTAGE_MAX_LEVEL, integer). */
export function clampRestageLevel(level) {
  const n = Math.round(Number(level));
  if (!Number.isFinite(n)) return 0;
  return Math.min(RESTAGE_MAX_LEVEL, Math.max(0, n));
}

/** The stage descriptor for a level (clamped first). */
export function restageStage(level) {
  return RESTAGE_STAGES[clampRestageLevel(level)];
}

/** Is a restage in progress at this level? (The badge's condition, ruling 5.) */
export function restageActive(level) {
  return clampRestageLevel(level) > 0;
}

/**
 * Ruling 5 — the quiet badge's text for a level: a label for EVERY
 * active level, null only when no restage stands. The badge is present
 * for the whole restage or the ruling is not implemented.
 */
export function restageBadgeLabel(level) {
  return restageStage(level).label;
}

/**
 * Escalation (rulings 1 + 4): exactly one level deeper, and never past
 * the floor. At the floor the answer is the floor — the ladder ends at
 * a minimal survivable scene, and nothing beyond it pauses the show.
 */
export function nextRestageEscalation(level) {
  return Math.min(RESTAGE_MAX_LEVEL, clampRestageLevel(level) + 1);
}

/**
 * Recovery (ruling 3): exactly one level back per sustained-headroom
 * window — never a jump, however much headroom there is. A level that
 * re-collapses is simply not climbed past: the hook re-arms the window
 * after every step, and escalation pre-empts recovery while pressure
 * stands.
 */
export function nextRestageRecovery(level) {
  return Math.max(0, clampRestageLevel(level) - 1);
}

/**
 * At the floor (ruling 4) the cut-6 motion freeze must not stand: the
 * skeleton scene keeps moving. True from the first directors' rung
 * down — once node counts are thinned to restage levels, motion at
 * those counts is cheaper than the freeze is worth, and a frozen
 * skeleton is a held still, which the ruling forbids.
 */
export function restageLiftsFreeze(level) {
  return clampRestageLevel(level) >= 2;
}

/**
 * The live count clamp a level applies, or null when the level leaves
 * the governor's own clamp alone. Levels 2–4 always name a count, and
 * the counts strictly descend — thinning is monotone down the ladder.
 */
export function restageCountForLevel(level) {
  return restageStage(level).count;
}
