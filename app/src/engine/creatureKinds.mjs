// creatureKinds.mjs — #2709 creatures slice 1: the one creature-kind vocabulary every system reads.
//
// Mirrors fx/fxKinds.mjs (#2707) and pattern/patternKinds.mjs (#2709 patterns slice 1).
// Matt's ruling on #2709 (2026-12-08): the creature kinds are moth, dish and "assembled".
//   · moth, dish — the two live families of the pool's creature citizen (curator/creatureCitizen.js):
//     the citizen switch plus its family option say which may be born. They are born on formed pins at
//     run time, so a scene's reading is which families it ALLOWS, a pure function of the recipe.
//   · assembled — WetLab creature tiles (`user:cr-…`): banked records and creatures dealt onto the stage.
//   · Strandbeest counts under beasts, not here: a beast tile (`user:beast-…`) is never "assembled".
// Nothing here deals, adds or removes a creature; this file only names and reads kinds. No TASTE
// numerics yet: creature features join the v5 batch in a later slice.
import { creatureEnabled, creatureFamily } from '../curator/creatureCitizen.js';
import { isCreatureTileId } from './creatureTileId.js';

export const CREATURE_KIND_VOCAB = Object.freeze(['moth', 'dish', 'assembled']);

const KNOWN = new Set(CREATURE_KIND_VOCAB);

/** Whether `kind` is a creature kind the instrument knows. */
export function isCreatureKind(kind) {
  return KNOWN.has(kind);
}

/** The live kinds a citizen family option allows: 'both' → moth and dish. */
export function kindsOfFamily(family) {
  if (family === 'moth') return ['moth'];
  if (family === 'dish') return ['dish'];
  return ['moth', 'dish'];
}

/**
 * The creature kinds a scene carries, in vocabulary order. `input` is the recipe's pool state:
 * { enabledAssets, assetOptions } — the same maps the resolver reads.
 */
export function sceneCreatureKinds(input) {
  const on = new Set(creatureEnabled(input) ? kindsOfFamily(creatureFamily(input)) : []);
  const enabled = input?.enabledAssets;
  if (enabled && typeof enabled === 'object') {
    for (const [id, v] of Object.entries(enabled)) if (v && isCreatureTileId(id)) on.add('assembled');
  }
  return CREATURE_KIND_VOCAB.filter((k) => on.has(k));
}
