// arrange.mjs — ARRANGE (#3023): one family of marks gives way to another across the stage. Pure.
//
// Nothing new is drawn and nothing moves. The marks the hand was dealt are dealt again among the same places: one family
// gathers at one end, another at the other, the smaller ones in between, and they mingle where they meet. Which way it runs
// comes from the seed.
//
// The dial goes in thirds. On its way each mark shrinks, changes and grows back in its own moment, so nothing pops; at a stop
// every mark is whole.
import { hashU01 } from './kernel/rng.js';

/** How far a mark's place decides over chance. At 1 the families would meet at a hard border. */
const SORTED = 0.6;
const THIRDS = 3;
/** The dial's share a mark takes to shrink away, and again to grow back. */
const TURN = 0.07;
/** How far from a third it does so: the stops are thirds to two decimals. */
const CLEAR = 0.075;

/** Layouts whose marks travel or keep growing: there is no place to arrange by. */
const NO_ARRANGE = new Set(['swarm', 'hype', 'murmuration', 'flow', 'totem', 'dla', 'eden', 'ca', 'living']);
export const canArrange = (mode) => !NO_ARRANGE.has(mode);

/** Across, down, either way corner to corner, or out from the middle. */
const WAYS = [
  (x, y, w) => x / w,
  (x, y, w, h) => y / h,
  (x, y, w, h) => x / w + y / h,
  (x, y, w, h) => x / w - y / h,
  (x, y, w, h) => Math.hypot(x / w - 0.5, y / h - 0.5),
];

const order = (n, by) => Array.from({ length: n }, (_, k) => k).sort((a, b) => by[a] - by[b] || a - b);

/**
 * The deal again, by place. `dealt[k]` is the asset (id, category) mark k holds, `index[k]` its own number. Returns `to[k]`, the
 * asset it changes to (null = it keeps its own), and `at[k]`, where on the dial it changes. Null when there is only one kind.
 */
export function arrangeMarks({ x, y, index, dealt, n, w, h, seed, seedOffsets = null }) {
  const dice = (k, turn) => hashU01(seed, 'arrange', index[k] * 4 + turn, seedOffsets);
  // families, or the drawings themselves where the hand has one family
  const kinds = new Set(dealt.map((a) => a.category));
  const family = (a) => (kinds.size > 1 ? a.category : a.id);
  const size = new Map();
  for (const a of dealt) size.set(family(a), (size.get(family(a)) ?? 0) + 1);
  if (size.size < 2) return null;
  // the two biggest stand at the ends, the rest between them
  const [first, last, ...between] = [...size.keys()].sort((a, b) => size.get(b) - size.get(a) || (a < b ? -1 : 1));
  const place = new Map([first, ...between, last].map((f, i) => [f, i]));

  const way = WAYS[Math.floor(hashU01(seed, 'arrange', 3, seedOffsets) * WAYS.length) % WAYS.length];
  const turned = hashU01(seed, 'arrange', 7, seedOffsets) < 0.5 ? -1 : 1;
  const along = new Float64Array(n);
  order(
    n,
    Float64Array.from({ length: n }, (_, k) => turned * way(x[k], y[k], w, h)),
  ).forEach((k, i) => (along[k] = i / n));
  const places = order(
    n,
    Float64Array.from({ length: n }, (_, k) => SORTED * along[k] + (1 - SORTED) * dice(k, 0)),
  );
  const hand = order(
    n,
    Float64Array.from({ length: n }, (_, k) => place.get(family(dealt[k])) + dice(k, 1)),
  );

  const to = new Array(n).fill(null);
  const at = new Float32Array(n);
  places.forEach((k, i) => {
    const a = dealt[hand[i]];
    if (family(a) !== family(dealt[k])) to[k] = a;
  });
  for (let k = 0; k < n; k++) {
    // inside its third, far enough from the stops to be whole there
    const third = Math.floor(dice(k, 2) * THIRDS);
    at[k] = (third + CLEAR * THIRDS + dice(k, 1) * (1 - 2 * CLEAR * THIRDS)) / THIRDS;
  }
  return { to, at, n };
}

/** How big mark k is while it changes: 1 when it is whole, next to nothing in the moment it changes. */
export function arrangeSize(arranged, k, amount) {
  if (!arranged.to[k]) return 1;
  const t = Math.min(1, Math.abs(amount - arranged.at[k]) / TURN);
  return Math.max(0.02, t * t * (3 - 2 * t));
}

export const hasTurned = (arranged, k, amount) => arranged.to[k] !== null && amount >= arranged.at[k];
