// gardenStack.mjs — GARDEN, stacked waves (#2980; HYPE's HOscillator amplifiers and clipping). Pure.
//
// One wave shapes another. Ruling G3 allows it: "Wild in shape, slow in time. Stacks ... are fine". Two stacks:
//   swell  a slow wave, one phrase long, brings the oscillator up (to `peak` times its size) and lets it go again: the
//          pool breathes in, moves, and breathes out, and its marks take the swell in the order of their spread.
//   flat   the wave is cut flat: marks travel, rest at the top, travel back, rest at the other end. A cut wave is steeper,
//          so it runs `slow` times slower and keeps its travel under the speed ceiling.
// Which of the two a Canon style may wear, and how far, is data (data/canon/garden.js CANON_STACKS). DAVIS deals it: a
// seeded two phrases of three wear it, the third runs plain. The phrase crossfade (gardenOscillate.mjs) carries the change.
//
// Laws it keeps: the steeper slope and the higher peak count against the speed ceiling; every period stays at least one beat;
// it runs from garden law 11, so an older take moves as it did. No clock, no random.
import { gardenDraw, PHRASE_BEATS } from './garden.js';

/** The share of phrases that wear the style's stack. */
export const STACK_SHARE = 2 / 3;
const DRAW_SALT = 0x2980;
const TAU = Math.PI * 2;

/** What a pool's oscillator wears in one phrase: its style's stack, or null (plain). `base` is the pool's own seed. */
export function stackFor(base, phrase, stack) {
  if (!stack || !(phrase >= 0)) return null;
  return gardenDraw((base ^ DRAW_SALT) >>> 0, phrase) < STACK_SHARE ? stack : null;
}

/** The deal a stacked pool runs: its own, or the same deal at a multiple of its period (`slow`). */
export const stackDeal = (deal, stack) =>
  stack?.slow > 1 ? { ...deal, periodBeats: deal.periodBeats * stack.slow } : deal;

/** The wave w (in [-1, 1]) as the stack leaves it at pool time `beats`: within ± the stack's peak, smooth where w is. */
export function stackWave(w, beats, stack) {
  if (!stack) return w;
  let v = w;
  if (stack.flat > 0) v = Math.sin((Math.PI / 2) * Math.max(-1, Math.min(1, v / (1 - stack.flat))));
  if (stack.swell > 0) v *= 1 - stack.swell * (0.5 + 0.5 * Math.cos((TAU * beats) / PHRASE_BEATS));
  return stack.peak > 0 ? v * stack.peak : v;
}

/** The stacked wave's peak slope per cycle, from the plain wave's: never less than what the stage shows. */
export function stackSlope(slope, periodBeats, stack) {
  if (!stack) return slope;
  const cut = stack.flat > 0 ? Math.PI / 2 / (1 - stack.flat) : 1;
  const breath = stack.swell > 0 ? (stack.swell * Math.PI * periodBeats) / PHRASE_BEATS : 0;
  return (slope * cut + breath) * (stack.peak > 0 ? stack.peak : 1);
}
