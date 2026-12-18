// state/trailRoll.mjs — what KINETIC does to the TRAILS amount (teamLab TL4.4, #2745).
//
// The integration law (#2709) lets KINETIC deal a content kind; for the trail (engine/trailKinds.mjs, `trail:line`)
// the issue says "KINETIC may deal the TRAILS amount". Built the way #2709 ruled the other open-door kinds
// (patterns "on request", creatures "may change a family the artist set, never turn them on"):
//   · the artist opens the door by raising the TRAILS dial; a roll then re-deals HOW MUCH, never WHETHER.
//   · TRAILS off (absent or 0) is returned untouched — the same object, no key written, no dice drawn: every old
//     project, seed and replay deals exactly what it dealt before.
//   · a locked TRAILS dial is left alone.
//   · a roll never lands on 0 (that would turn the artist's trails off) and never leaves [DEAL_FLOOR, 1].
// Dealing from OFF (adding trails the artist never asked for) is a call that is Matt's — the math deal's 2026-12-09
// "deal freely" precedent would allow it; this build does not take it (staging report, Choices for Matt).
//
// Kinds mirror fx/mathRoll.mjs: chaos / curate deal a fresh amount from the dial's own stops; weather (the VOICE tap)
// drifts the standing amount a little. Pure: it takes an rng (a () => [0,1) function) and returns the new layout;
// the caller owns the undo entry and the stream (a pure function of the roll's seed, so no pass die is consumed).
import { trailsAmount } from '../engine/trailKinds.mjs';

/** The amounts a fresh deal picks from: the TRAILS dial's own stops (data/layout-modes.js) without its OFF stop. A modest default, Matt's to tune. */
export const TRAIL_DEAL_STOPS = Object.freeze([0.25, 0.55, 1]);
/** The most a VOICE-tap drift moves the amount, either way. A modest default, Matt's to tune. */
export const TRAIL_DRIFT = 0.1;
/** No roll deals below this (the lowest stop): a roll never turns trails off. */
export const DEAL_FLOOR = TRAIL_DEAL_STOPS[0];

const round2 = (v) => Math.round(v * 100) / 100;

/**
 * @param {object} layoutParams
 * @param {'chaos'|'curate'|'weather'} kind
 * @param {() => number} rng
 * @param {{ locked?: object }} [opts]
 * @returns {{ layoutParams: object, changed: boolean }} `layoutParams` is the same object when nothing moved.
 */
export function rollTrailsParams(layoutParams, kind, rng, { locked } = {}) {
  const standing = trailsAmount(layoutParams);
  if (standing === 0 || (locked && locked.trails)) return { layoutParams, changed: false };
  let next = standing;
  if (kind === 'chaos' || kind === 'curate') {
    const others = TRAIL_DEAL_STOPS.filter((s) => s !== standing);
    const pool = others.length ? others : TRAIL_DEAL_STOPS;
    next = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
  } else if (kind === 'weather') {
    next = round2(Math.min(1, Math.max(DEAL_FLOOR, standing + (rng() * 2 - 1) * TRAIL_DRIFT)));
  } else {
    return { layoutParams, changed: false };
  }
  if (next === layoutParams.trails) return { layoutParams, changed: false };
  return { layoutParams: { ...layoutParams, trails: next }, changed: true };
}
