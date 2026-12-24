// ghosts.mjs — the ghosts in the machine: who may stir, when, and in which mark (the garden game, step 2). Pure: no clock,
// no store, no random.
//
// Matt, 2026-12-23: a ghost is an old tool that woke up. "They stir, I let them in"; "Some lean, some don't"; one at a
// time, "or two rivals".

/** `lean`: which god's side letting it in is on, as gardenGods.mjs counts it (1 DAVIS, -1 LOIS), or neither. */
export const GHOSTS = Object.freeze({
  menkman: Object.freeze({
    move: 'crush',
    lean: 0,
    tags: Object.freeze(['layout', 'material']),
    words: 'broke the picture',
  }),
  carson: Object.freeze({ move: 'burst', lean: 1, tags: Object.freeze(['layout', 'marks']), words: 'tore it open' }),
  ashworth: Object.freeze({
    move: 'square',
    lean: -1,
    tags: Object.freeze(['layout', 'marks']),
    words: 'set it square',
  }),
  molnar: Object.freeze({
    move: 'near-grid',
    lean: -1,
    tags: Object.freeze(['layout', 'marks']),
    words: 'lined them up, all but one',
  }),
});
/** They argue: when one stirs the other often does too, and the artist can side with one of them. */
export const RIVALS = Object.freeze(['carson', 'ashworth']);
/** What letting one in moves the balance by; siding with one of two rivals the same again. A keep is worth twice this. */
export const GHOST_LEAN = 0.15;

/**
 * When one may stir: from bar `at` of `every`, for `bars` bars. It is over, act included, before the next god's move or
 * LOIS's cut lands, and it never stands in DAVIS's phrase (bar 13 of 128, sceneMovesLive.js), which deals the marks anew.
 */
export const STIRS = Object.freeze([
  Object.freeze({ at: 29, every: 64, bars: 6 }),
  Object.freeze({ at: 80, every: 128, bars: 4 }),
]);
/** What a ghost does once it is in. */
export const ACT_BARS = 4;
/** How near a touch has to be to the mark, in short sides. */
export const TOUCH_REACH = 0.12;
/** While two rivals are both in, their whole ground answers. */
export const SIDE_REACH = 0.25;
/** Two rivals stand at least this far apart. */
export const APART = 0.45;

const hash = (seed, bar, salt) => {
  let h = Math.imul((seed >>> 0) ^ salt, 0x85ebca6b) ^ Math.imul(bar + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
};

/** The stir that begins on this bar, or null. */
export const stirAt = (bar) => STIRS.find(({ at, every }) => bar >= 0 && bar % every === at) ?? null;

/** Who stirs: one, or the two rivals. Never the one that stirred last, while there are others. */
export function whoStirs(seed, bar, last = null) {
  const ids = Object.keys(GHOSTS).filter((id) => id !== last);
  const one = ids[Math.floor(hash(seed, bar, 0x1b873593) * ids.length)];
  if (!RIVALS.includes(one) || hash(seed, bar, 0x7f4a7c15) > 0.6) return [one];
  return [one, RIVALS.find((id) => id !== one)];
}

/** The marks as spots: { x, y } from the middle of the stage, in short sides. */
export function spotsOf({ items, W, H }) {
  const unit = Math.min(W, H);
  return items
    .filter((it) => it && Number.isFinite(it.x) && Number.isFinite(it.y))
    .map((it) => ({
      x: (it.x - W / 2) / unit,
      y: (it.y - H / 2) / unit,
      size: Number.isFinite(it.scale) ? Math.abs(it.scale) : 1,
      alpha: Number.isFinite(it.alpha) ? it.alpha : 100,
    }));
}
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const nearestSpot = (spots, to) =>
  spots.reduce((best, s) => (best === null || far(s, to) < far(best, to) ? s : best), null);

/** The mark a ghost picks: one the artist can see and reach, with room around it for what the ghost does. Well inside the stage, at least of middling size, clear of `other`. */
export function pickSpot(marks, seed, bar, other = null) {
  const { W, H } = marks;
  const unit = Math.min(W, H);
  const inside = spotsOf(marks).filter(
    (s) => Math.abs(s.x) < (0.3 * W) / unit && Math.abs(s.y) < (0.3 * H) / unit && s.alpha > 30,
  );
  if (!inside.length) return null;
  const middling = inside.map((s) => s.size).sort((a, b) => a - b)[Math.floor(inside.length / 2)];
  const fit = inside.filter((s) => s.size >= middling && (!other || far(s, other) >= APART));
  const s = fit[Math.floor(hash(seed, bar, other ? 0x38b34ae5 : 0x0e6546b6) * fit.length)];
  return s ? { x: s.x, y: s.y } : null;
}
