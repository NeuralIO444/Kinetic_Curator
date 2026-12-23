// markSeed.mjs — the number a mark's hand-made look is dealt from: which way CROOKED bends it, which ink OPEN gives it,
// where its glass noise sits, which way the spectrum pushes it.
//
// Until mark law 1 the shaders hashed the mark's live position, so a mark that moved was dealt a new look on every frame:
// it jittered. Under law 1 the number belongs to the mark (its key), so it keeps its look wherever it goes. A take
// recorded before the law plays under law 0, exactly as it was painted.

/**
 * The law live play and stills draw under. Law 2 (Matt, 2026-12-22) adds how a mark moves: BREATH grows it the same both
 * ways and PULSE stretches it tall, then squashes and settles (engine/kineme.js), and a mark on its way to a new layout
 * travels a gentle arc (engine/kernel/itemMorph.mjs). Law 3 (Matt, 2026-12-23): line marks draw themselves and carry a slow
 * wave (gl/growLaw.mjs). Law 4 (2026-12-23): the other families do too (data/growMarks.mjs). Law 5 (2026-12-23): the
 * stamps count bars (gl/countLaw.mjs).
 */
export const LIVE_MARK_LAW = 5;
/** The first law whose marks move that way. */
export const MARK_MOTION_LAW = 2;

const CACHE_MAX = 20000;
const cache = new Map();

/** How finely a mark's hand can loosen (gl/shaders.mjs divides by the same number). */
export const LOOSE_STEPS = 64;

/** What the packer writes: the mark's number, plus how far its hand has let go (whole steps) while a morph swaps it for
 *  another mark (engine/kernel/itemMorph.mjs). It straightens, swaps, and bends the new way: no re-bend in one frame. */
export function markWord(it) {
  const seed = markSeed(it);
  return seed > 0 && it.loose > 0 ? seed + Math.round(Math.min(1, it.loose) * LOOSE_STEPS) : seed;
}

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
