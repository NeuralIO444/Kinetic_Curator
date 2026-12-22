// gardenSeasons.mjs — GARDEN GD7 (#2843, spec G22, G23): what a SET season does to the garden. Pure.
//
// The season phase is teamLab TL7's (engine/seasonArc.mjs), read off the recorded `input.season.phase`; this module
// keeps no clock of its own. It answers, for one phase: how far the pools move, which families DAVIS may deal, what
// share of the pools move at all, and how long trails should linger.
//
//   early  (phase < 1/3)  sparse small oscillators
//   middle (< 2/3)        every pool, follow and morphs open
//   late                  amplitudes fall, trails linger, the stage settles
//
// SET OFF IS THE ENDLESS MIDDLE (G23): no season, or phase 0, reads as the full palette at middle amounts — the factor
// is exactly 1 and nothing is restricted, so it is GD2 byte for byte. DAVIS's per-phrase deal is the gentle cycle.
// Phase 0 means off because LIFECYCLE with SET off records a season at rest (engine/stillnessInput.mjs): phase 0, no
// leans. A set that is on passes 0 within its first second.

/** The amplitude of an early set, as a share of the middle's. Choice for Matt. */
export const EARLY_AMP = 0.5;
/** Where the early amplitude starts to open toward the middle's (it arrives at 1/3). Choice for Matt. */
export const EARLY_OPEN_FROM = 0.25;
/** The amplitude at the set's end. Choice for Matt. */
export const LATE_AMP = 0.35;
/** The share of the style pools that move in an early phrase. Choice for Matt. */
export const EARLY_POOL_SHARE = 0.5;
/** How much longer trails linger by the set's end (read by GD6's trails; nothing here draws one). Choice for Matt. */
export const LATE_LINGER = 1.5;

const EARLY = 1 / 3;
const LATE = 2 / 3;
const ALL = Object.freeze(['oscillate', 'follow', 'morph']);

export const MIDDLE_SEASON = Object.freeze({ name: 'middle', amp: 1, families: ALL, poolShare: 1, linger: 1 });

/** The garden's season at one TL7 phase (0..1). Absent, junk or ≤ 0: the endless middle. */
export function gardenSeason(phase) {
  if (!(typeof phase === 'number' && phase > 0)) return MIDDLE_SEASON;
  const p = Math.min(1, phase);
  if (p < EARLY) {
    const open = Math.max(0, (p - EARLY_OPEN_FROM) / (EARLY - EARLY_OPEN_FROM));
    return {
      name: 'early',
      amp: EARLY_AMP + (1 - EARLY_AMP) * open,
      families: ['oscillate'],
      poolShare: EARLY_POOL_SHARE,
      linger: 1,
    };
  }
  if (p < LATE) return MIDDLE_SEASON;
  const k = (p - LATE) / (1 - LATE);
  return {
    name: 'late',
    amp: 1 + (LATE_AMP - 1) * k,
    families: ['oscillate', 'follow'], // no new layout morphs while the stage settles
    poolShare: 1,
    linger: 1 + (LATE_LINGER - 1) * k,
  };
}
