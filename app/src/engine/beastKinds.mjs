// beastKinds.mjs — #2709 beasts slice 1: the one beast-kind vocabulary every system reads.
//
// Mirrors fx/fxKinds.mjs, pattern/patternKinds.mjs and engine/creatureKinds.mjs.
// Matt's ruling on #2709 (2026-12-08): beasts are ONE kind, "strandbeest" — the Jansen linkage, on the stage
// (a beast tile, `user:beast-…`) and in the culture world (the strandbeest body plan, same string). Its variety
// is its measures, not kinds; leg count is the one measure every system may read here.
// Nothing here deals, adds or removes a beast. No TASTE numerics yet: beast presence and leg count join the
// v5 batch in a later slice. The category defect (a beast tile minted as "creature") is its own slice.
import { isBeastTileId } from './beastTile.js';
import { sanitizeMeasures } from './beastBuilder.js';

export const BEAST_KIND_VOCAB = Object.freeze(['strandbeest']);

const KNOWN = new Set(BEAST_KIND_VOCAB);

/** Whether `kind` is a beast kind the instrument knows. */
export function isBeastKind(kind) {
  return KNOWN.has(kind);
}

/** A beast tile's leg count, read from its linkage measures; null for anything that is not a beast tile. */
export function beastLegCount(asset) {
  if (!asset || !isBeastTileId(asset.id)) return null;
  const m = sanitizeMeasures(asset.rig?.linkage?.measures);
  return m ? m.legCount : null;
}

/** The enabled beast tile ids of a recipe's pool, sorted. */
function enabledBeastIds(input) {
  const enabled = input?.enabledAssets;
  if (!enabled || typeof enabled !== 'object') return [];
  return Object.keys(enabled)
    .filter((id) => enabled[id] && isBeastTileId(id))
    .sort();
}

/** The beast kinds a scene carries: ['strandbeest'] when any beast tile is enabled, else []. */
export function sceneBeastKinds(input) {
  return enabledBeastIds(input).length ? [...BEAST_KIND_VOCAB] : [];
}

/**
 * The leg counts of a scene's enabled beasts, in tile-id order. `assets` is the pool (overlay tiles included):
 * a beast whose tile is not in it has no readable measures and is skipped.
 */
export function sceneBeastLegCounts(input, assets) {
  const byId = new Map((Array.isArray(assets) ? assets : []).map((a) => [a?.id, a]));
  return enabledBeastIds(input)
    .map((id) => beastLegCount(byId.get(id)))
    .filter((n) => n != null);
}
