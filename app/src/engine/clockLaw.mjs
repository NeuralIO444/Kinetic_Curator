// clockLaw.mjs — Beat clock BC1 (#2813): the clock law stamp (the engine/motionLaw.mjs pattern). Pure: no imports.
// v0 = today's clocks (the anchored kinemeRate clock, the integrated BEAT clock, the resolver's driver clock). BC2
// (#2814) adds law 1, the beat-reading movers. A take and a project carry the law they ran under; absent = v0.

/** The newest clock law this build knows. 0 = today's clocks (BC1); BC2 (#2814) adds law 1. */
export const CLOCK_LAW_VERSION = 0;
export const CLOCK_LAW_VERSIONS = Object.freeze([0]);
/** The law the stage runs. */
export const LIVE_CLOCK_LAW = 0;

export function isClockLawVersion(v) {
  return Number.isInteger(v) && v >= 0 && v <= CLOCK_LAW_VERSION;
}
/** The header fields a take or a project carries for its clock law: none for v0 (absent = v0). */
export function clockLawStamp(version = LIVE_CLOCK_LAW) {
  if (!isClockLawVersion(version)) throw new Error(`clockLaw ${String(version)} is not a known clock law`);
  return {};
}
/** The door (fail-closed): absent reads as v0; a present stamp must be a stampable law — none yet (v0 is absent). */
export function checkClockLawStamp(clockLaw) {
  if (clockLaw === undefined) return 0;
  if (!isClockLawVersion(clockLaw) || clockLaw === 0)
    throw new Error(`clockLaw ${JSON.stringify(clockLaw)} is not a stampable clock law (this build knows v0 only)`);
  return clockLaw;
}
