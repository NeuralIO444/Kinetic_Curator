// escherFit.mjs — INTERLOCK at work: the secondary hand (#3023, spec §4). Pure. specialtyLive.js is the driver, and it
// borrows, eases and gives back his dials the way it does a specialist's.
//
// HE ANSWERS, NEVER FIRST. He waits for another persona's move, and in the middle of the phrase after it he makes one small
// step of his own: neighbours a little closer to fitting (FIT), or one family a little further into the next (ARRANGE).
// On TOTEM, where neither works, he tends the shape itself: it shows a little plainer, then sinks back (LITERAL).
// One move a phrase at most, for two phrases after the move he heard; without a TOTEM on the stage half of that (Matt,
// 2026-12-23: "Keeps fitting neighbours, less often").
//
// HALF A STEP. One step is half of what LOIS and DAVIS take at the same intensity (Matt: "Half of LOIS and DAVIS").
//
// HE LAYS OUT under LOIS. When she clears the stage or hushes it he builds nothing: that is his only disagreement.
//
// HE NEVER WANDERS. A few steps out from where the artist left the dial, then the same way home.
import { MOVE_SHARE } from './stageDoorway.mjs';

/** His beat inside the phrase: every other persona's move lands on a phrase's first bar. */
export const ANSWER_AT = 2;
export const PHRASE = 4;
/** With nobody's move to answer for this long, what he borrowed goes home. */
export const FIT_REST_BARS = 32;
/** A step takes two bars. */
export const FIT_BEATS = 8;
/** His step beside theirs. */
export const FIT_SHARE = 0.5;
/** The part of the dial he works in (`span`), or the places on it where he may rest (`stops`), how far out it may stand, and what the panel says of a step out and a step home. */
export const FIT_DIALS = Object.freeze({
  interlock: Object.freeze({
    span: 1,
    top: 0.6,
    out: 'nudged neighbours toward fit',
    home: 'let the neighbours loosen',
  }),
  arrange: Object.freeze({
    stops: Object.freeze([0.33, 0.67]), // between its thirds some marks stand half changed, so he only rests on one
    top: 0.67,
    out: 'turned one family a little further into the next',
    home: 'turned a few marks back to their own family',
  }),
  totemLiteral: Object.freeze({
    span: 0.4,
    top: 0.4, // still a haunting, not a picture
    out: 'let the shape show a little plainer',
    home: 'let the shape sink back',
  }),
});
export const FIT_KEYS = Object.freeze(Object.keys(FIT_DIALS));

/** Is this the bar in the phrase where he may answer? */
export const answersOn = (bar) => ((bar % PHRASE) + PHRASE) % PHRASE === ANSWER_AT;

/** How long after a move he may still answer it, and the least between two steps of his, with a TOTEM on the stage and without. */
export const ANSWER_BARS = 8;
export const STEP_EVERY = Object.freeze({ totem: PHRASE, other: 2 * PHRASE });
/** May he step now? `heard`: bars since he heard the move; `stepped`: bars since his own last step. */
export const mayStep = ({ heard, stepped, totem }) =>
  heard < ANSWER_BARS && stepped >= (totem ? STEP_EVERY.totem : STEP_EVERY.other);

const round = (v) => Math.round(v * 100) / 100;

/**
 * His next step: { key, value, homeward, words }, or null.
 * @param o { now: key -> value, homes: key -> the artist's value, homeward(key): that dial is on its way home,
 *            can(key), intensity, turn }
 */
export function nextFit({ now, homes, homeward, can, intensity, turn }) {
  for (let i = 0; i < FIT_KEYS.length; i++) {
    const key = FIT_KEYS[(turn + i) % FIT_KEYS.length];
    const { span, stops, top, out, home: back } = FIT_DIALS[key];
    const [from, home] = [now(key), homes(key)];
    if (!can(key) || home >= top) continue; // past his reach already: it is the artist's
    const step = (span ?? 0) * FIT_SHARE * (MOVE_SHARE[intensity] ?? MOVE_SHARE.mid);
    const away = from < top - 1e-9 && !homeward(key);
    if (!away && from <= home) continue;
    const next = away ? from + step : from - step;
    const stop = away ? stops?.find((v) => v > from) : stops?.findLast((v) => v < from);
    const value = away ? Math.min(top, stop ?? next) : Math.max(home, stops ? (stop ?? home) : next);
    return {
      key,
      value: value === home || value === top ? value : round(value),
      homeward: !away,
      words: away ? out : back,
    };
  }
  return null;
}
