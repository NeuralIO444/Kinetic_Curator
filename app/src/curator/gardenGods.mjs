// gardenGods.mjs — the garden's balance and whose turn it is (the garden game, step 1; Matt, 2026-12-23: the personas are
// gods of the culture garden, DAVIS and LOIS the main ones). Pure: no clock, no store, no random.
//
// THE GAME IS THE KEEP. A keep while a god's move stands, or in the phrase after it, sides with that god: his next moves
// reach further, the other's less. Nothing is counted for the artist to see; the stage is the score. Left alone, the
// balance drifts back to even, so neither god ever wins.

/**
 * The gods, and the moves each one makes (engine/choreo/godMoves.mjs, places.mjs). DAVIS has three and goes round them, one
 * a turn: his grove, and the whole layout into a ring or a wave and home again (Matt, 2026-12-23: "Yes, both").
 */
export const GODS = Object.freeze({
  davis: Object.freeze({
    side: 1,
    moves: Object.freeze([
      Object.freeze({ move: 'grove', beats: 28, words: 'grew a grove', placed: true }),
      Object.freeze({ move: 'ring', beats: 28, words: 'gathered the stage into a ring' }),
      Object.freeze({ move: 'wave', beats: 28, words: 'laid the stage on a wave' }),
    ]),
  }),
  lois: Object.freeze({
    side: -1,
    moves: Object.freeze([Object.freeze({ move: 'moon', beats: 28, words: 'opened a moon', placed: true })]),
  }),
  // the god between them (Matt, 2026-12-23): he tends the border and never leads
  escher: Object.freeze({
    side: 0,
    moves: Object.freeze([
      Object.freeze({ move: 'interlock', beats: 28, words: 'closed the border between them', placed: true }),
    ]),
  }),
});
export const GARDEN_EVERY_BARS = 64;
/**
 * DAVIS's phrase, LOIS's, and one more for a god the artist has clearly sided with. LOIS's cut keeps bar 24 and his sound
 * move bar 40 while neither leads, so the stage never holds two moves at once, nor a big one within 16 bars of the last.
 */
export const DAVIS_LANDS_AT = 8;
export const LEADER_LANDS_AT = 40;
export const LOIS_LANDS_AT = 56;
/** INTERLOCK's phrase is the leader's, every second time round, while nobody leads. LOIS's sound move has it the other times. */
export const BORDER_EVERY_BARS = 2 * GARDEN_EVERY_BARS;
/** A keep for INTERLOCK is a keep for the two of them: this much of the balance is left. */
export const BORDER_EVENS = 0.5;
/** A god leads from here: two keeps for him, close together. */
export const LEADS_FROM = 0.5;
/** One keep moves the balance this far to a side; four in a row take it nearly all the way. */
export const KEEP_PULL = 0.3;
/** How much of the balance is left after one bar: half of it is gone in about 46. */
export const EVEN_OUT_PER_BAR = 0.985;
/** Bars after a move is over in which a keep still answers it. */
export const ANSWER_BARS = 4;
const SIZE = Object.freeze({ low: 0.8, mid: 0.9, peak: 1 });

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** The balance after a keep that sides with `god`: 1 is all DAVIS, -1 all LOIS. */
export const sideWith = (balance, god) =>
  GODS[god].side ? leanTo(balance, KEEP_PULL * GODS[god].side) : balance * BORDER_EVENS;
export const leanTo = (balance, by) => clamp(balance + by, -1, 1);

export const evenOut = (balance, bars = 1) => {
  const b = balance * EVEN_OUT_PER_BAR ** Math.max(0, bars);
  return Math.abs(b) < 0.01 ? 0 : b;
};

/** Whose move lands on this bar, or null. */
export function godOf(bar, balance) {
  const at = ((bar % GARDEN_EVERY_BARS) + GARDEN_EVERY_BARS) % GARDEN_EVERY_BARS;
  if (at === DAVIS_LANDS_AT) return 'davis';
  if (at === LOIS_LANDS_AT) return 'lois';
  if (at !== LEADER_LANDS_AT) return null;
  if (Math.abs(balance) >= LEADS_FROM) return balance < 0 ? 'lois' : 'davis';
  if (Math.floor(bar / GARDEN_EVERY_BARS) % (BORDER_EVERY_BARS / GARDEN_EVERY_BARS) === 0) return 'escher';
  return null;
}

/** Which of his moves a god makes on this bar: round them one a turn, from a start the seed picks. */
export function moveOf(god, seed, bar) {
  const { moves } = GODS[god];
  return moves[((seed >>> 0) + Math.floor(bar / (LEADER_LANDS_AT - DAVIS_LANDS_AT))) % moves.length];
}

/** How far a god's move reaches: the room's size, times his side of the balance (0.65 when it is all the other's, 1.35 his). */
export const reachOf = (god, balance, intensity) =>
  (SIZE[intensity] ?? SIZE.mid) * (1 + 0.35 * balance * GODS[god].side);

/** Where it happens, in degrees around the middle: LOIS answers across the stage from where DAVIS last grew. */
export function placeOf(god, seed, bar, lastDir = null) {
  if (lastDir !== null) return (lastDir + 180) % 360;
  let h =
    Math.imul((seed >>> 0) ^ (god === 'lois' ? 0x5bd1e995 : 0x9e3779b9), 0x85ebca6b) ^ Math.imul(bar + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) % 360;
}
