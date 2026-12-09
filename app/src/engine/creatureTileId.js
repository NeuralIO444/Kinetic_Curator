// engine/creatureTileId.js — #1850: what a wet-lab creature tile is, by id and by record. Tiny on purpose: the deal
// filter (state/rollPool.mjs) and the store's pool actions read it without pulling in the assembler's decks.

/** The pool id a record's tile takes: the overlay's `user:` namespace + the record id. */
export const creatureTileId = (recordId) => `user:${recordId}`;
/** True for a creature tile's pool id. */
export const isCreatureTileId = (id) => typeof id === 'string' && /^user:cr-[0-9a-f]{8}$/.test(id);
/** The record id behind a tile id, or null. */
export const recordIdOfTile = (id) => (isCreatureTileId(id) ? id.slice('user:'.length) : null);
/**
 * True for a wet-lab creature tile as a POOL RECORD — by what it is (category + source), not by its id, so the test
 * survives anything that could move an id. The one place this matters is dealing: a creature is never dealt.
 */
export const isCreatureTile = (asset) => !!asset && asset.category === 'creature' && asset.source === 'wetlab';

// #2709 — a beast tile is its own category, not "creature" (Matt's ruling). Its id lives here, beside the creature
// tile's, so the overlay door can read it without pulling in the linkage solver.
export const BEAST_CATEGORY = 'beast';
/** The categories a wet-lab tile carries: a creature, or a beast. */
export const WETLAB_TILE_CATEGORIES = Object.freeze(['creature', BEAST_CATEGORY]);
const BEAST_ID_RE = /^user:beast-[0-9a-f]{8}$/;
/** True for a beast tile's pool id. */
export const isBeastTileId = (id) => typeof id === 'string' && BEAST_ID_RE.test(id);
/**
 * True for ANY wet-lab tile as a pool record — a creature or a beast. Every reader that, before #2709, reached a beast
 * through the creature category reads this instead. It also admits a legacy beast record still carrying "creature"
 * (one that never passed the overlay door), so an old take renders as it did.
 */
export const isWetlabTile = (asset) =>
  !!asset && asset.source === 'wetlab' && WETLAB_TILE_CATEGORIES.includes(asset.category);
/** True for a beast tile as a pool record (new category, or a legacy one by its id). */
export const isBeastTile = (asset) =>
  isWetlabTile(asset) && (asset.category === BEAST_CATEGORY || isBeastTileId(asset.id));
