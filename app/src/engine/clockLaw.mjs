// clockLaw.mjs — Beat clock BC1 (#2813) / BC2a (#2814): the clock law stamp (the engine/motionLaw.mjs pattern). Pure.
// v0 = today's clocks (the anchored kinemeRate clock, the integrated BEAT clock, the resolver's driver clock).
// v1 = the beat-reading movers (spec docs/design/beat-clock-spec.md §3.2): movers count `motionBeats`, the integrated
// beat scaled by the musical rate step (C3). A take and a project carry the law they ran under; absent = v0.
//
// Matt's ruling (2026-12-21): BC2 lands in three slices and v1 goes live at BC2c. Until then v1 is KNOWN (the frame
// clock and the resolver can run it, and the selfchecks drive it) but not LIVE and not STAMPABLE: no take may claim a
// law whose meaning is still growing, so the door refuses a present stamp until LIVE_CLOCK_LAW reaches it.

/** The newest clock law this build knows. 0 = today's clocks (BC1); 1 = the beat-reading movers (BC2); 2 = v1 with
 *  the kineme library periods snapped to note values (BC3 #2815); 3 = v2 with tempo authority (BC4 #2816): a tap
 *  bends the beat into phase over one beat and the QUEEN's tempo glides (gl/tempoAuthority.mjs); 4 = v3 with the CULTURE
 *  dish on the loop clock (BC6 #2818): its inputs ride the resolver input (engine/cultureClock.mjs); 5 = v4 with kineme
 *  phase origins in double on the CPU (BC7 #2819, gl/kinemePhase.mjs), so a stage that runs for days does not stutter;
 *  6 = v5 with the swarm on a fixed step (BC5 #2817, engine/swarmClock.mjs), the same at every frame rate. */
export const CLOCK_LAW_VERSION = 6;
export const CLOCK_LAW_VERSIONS = Object.freeze(Array.from({ length: CLOCK_LAW_VERSION + 1 }, (_, v) => v));
/** The law the stage runs: 6 since BC5 (#2817). v0 to v5 stay frozen reference paths for their takes (C6). */
export const LIVE_CLOCK_LAW = 6;
/** The first law that runs the CULTURE dish on the loop clock (BC6 #2818). */
export const CULTURE_LOOP_LAW = 4;
/** The first law that steps the swarm on a fixed clock (BC5 #2817). */
export const SWARM_STEP_LAW = 6;
/** The first law whose GPU kinemes read a CPU phase origin instead of the raw float32 seconds (BC7 #2819). */
export const KINEME_PHASE_LAW = 5;
/** The first law whose kineme periods are note values. */
export const NOTE_PERIOD_LAW = 2;
/** The first law with tempo authority (BC4 #2816). */
export const TEMPO_LAW = 3;
/** Does this law play the note-value periods? Absent (a still, an export, a live frame naming none) = the live law. */
export function usesNotePeriods(law) {
  return (law === undefined || law === null ? LIVE_CLOCK_LAW : law) >= NOTE_PERIOD_LAW;
}

/** A beat → seconds scale for movers whose drivers count seconds: v1 runs them at motionBeats × this (120 BPM). */
export const MOTION_SEC_PER_BEAT = 0.5;
/** The tempo that scale stands for: phrases count motionBeats at this fixed BPM under v1, so a tap never re-anchors them. */
export const MOTION_BPM = 60 / MOTION_SEC_PER_BEAT;

export function isClockLawVersion(v) {
  return Number.isInteger(v) && v >= 0 && v <= CLOCK_LAW_VERSION;
}
/** A law a take or a project may name: a known law above v0 that the stage has run (≤ LIVE_CLOCK_LAW). */
export function isStampableClockLaw(v) {
  return isClockLawVersion(v) && v > 0 && v <= LIVE_CLOCK_LAW;
}
/** The header fields a take or a project carries for its clock law: none for v0 (absent = v0). */
export function clockLawStamp(version = LIVE_CLOCK_LAW) {
  if (!isClockLawVersion(version)) throw new Error(`clockLaw ${String(version)} is not a known clock law`);
  if (version === 0) return {};
  if (!isStampableClockLaw(version))
    throw new Error(`clockLaw ${String(version)} is not a stampable clock law (not live yet)`);
  return { clockLaw: version };
}
/** The door (fail-closed): absent reads as v0; a present stamp must be a stampable law. */
export function checkClockLawStamp(clockLaw) {
  if (clockLaw === undefined) return 0;
  if (!isStampableClockLaw(clockLaw))
    throw new Error(`clockLaw ${JSON.stringify(clockLaw)} is not a stampable clock law (this build knows no such law)`);
  return clockLaw;
}

/**
 * What the beat-reading movers count, from a frame's record (BC2a #2814), or null under v0 / with no record (the mover
 * keeps its v0 clock: a take recorded before the record existed replays exactly as it was).
 *   motionBeatsOf(rec)   the v1 beat count (gaits pass it as `beatPos`)
 *   motionSecOf(rec)     the same count in driver seconds (CPU drivers, rhythm patterns, gait break-up)
 */
export function motionBeatsOf(rec) {
  return rec && rec.law >= 1 && typeof rec.motionBeats === 'number' && Number.isFinite(rec.motionBeats)
    ? rec.motionBeats
    : null;
}
/**
 * The beats CHOREO counts (#3060): the wind, and the moves asked for. The same as motionBeats, except while a sound route
 * drives the motion clock: louder is further, never faster, so that route does not reach the wind.
 */
export function choreoBeatsOf(rec) {
  const beats = motionBeatsOf(rec);
  return beats !== null && Number.isFinite(rec.wind?.motionBeats) ? rec.wind.motionBeats : beats;
}
/**
 * What GROW, WAVE and COUNT read, in seconds: the movers' clock, until MOTION has held it back (choreo.lostMs,
 * engine/choreo/motionDial.mjs). A big moment still redraws the marks on a stage held still, and the stamps still count.
 */
export function markClockOf(rec, choreo) {
  return choreo?.lostMs > 0 && Number.isFinite(rec?.wind?.motionBeats)
    ? rec.wind.motionBeats * MOTION_SEC_PER_BEAT
    : rec?.kinemeTime;
}
export function motionSecOf(rec) {
  const mb = motionBeatsOf(rec);
  return mb === null ? null : mb * MOTION_SEC_PER_BEAT;
}
/** The beat a gait counts: v1 motionBeats; v0 the integrated beatPos (BC0 #2812); null with no record. */
export function gaitBeatOf(rec) {
  const mb = motionBeatsOf(rec);
  if (mb !== null) return mb;
  return rec && typeof rec.beatPos === 'number' && Number.isFinite(rec.beatPos) ? rec.beatPos : null;
}
