// castRecast.mjs — Casting C9 (#2604): the QUEEN recasts on a phrase, not mid-phrase. Pure: the caller hands in each
// bar; a phrase boundary (bar % PHRASE_BARS === 0, a phrase not already played) is the only moment a recast can land, and
// it is her call whether this phrase recasts. Presses (ROLL, KINETIC, a Look, a chapter landing) recast the cast by
// themselves (their seed / layout moves), immediately — they only restart her phrase count here, so she does not recast on
// the very next boundary. The epoch is the count of her recasts: the cast's seed folds it in (engine/castLive castSeedFor).
export const PHRASE_BARS = 4;
/** She recasts every CAST_RECAST_EVERY-th phrase by default (modest — a Choice for Matt). */
export const CAST_RECAST_EVERY = 2;

/**
 * @param every  recast every N phrases (≥ 1)
 * @param call   optional ({ phrase, sincePress }) => boolean — her call; absent → the every-N rule
 */
export function createCastRecaster({ every = CAST_RECAST_EVERY, call = null } = {}) {
  const n = Math.max(1, Math.floor(every) || CAST_RECAST_EVERY);
  let epoch = 0;
  let lastPhrase = -1;
  let since = 0; // phrases since her last recast or the last press
  return {
    /** A bar arrived. → { recast, epoch }. Off a boundary, or a phrase already played, nothing moves. */
    onBar(bar) {
      if (!Number.isFinite(bar) || bar % PHRASE_BARS !== 0) return { recast: false, epoch };
      const phrase = bar / PHRASE_BARS;
      if (phrase === lastPhrase) return { recast: false, epoch };
      lastPhrase = phrase;
      since += 1;
      const want = typeof call === 'function' ? !!call({ phrase, sincePress: since }) : since >= n;
      if (!want) return { recast: false, epoch };
      since = 0;
      epoch += 1;
      return { recast: true, epoch };
    },
    /** A press recast the cast already: restart her count. */
    press() {
      since = 0;
    },
    epoch: () => epoch,
    reset() {
      epoch = 0;
      lastPhrase = -1;
      since = 0;
    },
  };
}
