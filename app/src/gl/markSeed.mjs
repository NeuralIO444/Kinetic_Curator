// markSeed.mjs — the number a mark's hand-made look is dealt from: which way CROOKED bends it, which ink OPEN gives it,
// where its glass noise sits, which way the spectrum pushes it.
//
// Until mark law 1 the shaders hashed the mark's live position, so a mark that moved was dealt a new look on every frame:
// it jittered. Under law 1 the number belongs to the mark (its key), so it keeps its look wherever it goes. A take
// recorded before the law plays under law 0, exactly as it was painted.

/** The law live play and stills draw under. */
export const LIVE_MARK_LAW = 1;

const CACHE_MAX = 20000;
const cache = new Map();

/** A mark's own number in (0, 1), or 0 for an item without a key (the shader then falls back to the position). */
export function markSeed(it) {
  if (!it || !it.key) return 0;
  const id = `${it.layer ?? ''}/${it.key}`;
  let v = cache.get(id);
  if (v === undefined) {
    let h = 0x811c9dc5;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
    h ^= h >>> 15; // neighbours in a list differ by one character: spread them
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    v = ((h >>> 0) % 4093) / 4096 + 1 / 4096;
    if (cache.size >= CACHE_MAX) cache.clear();
    cache.set(id, v);
  }
  return v;
}
