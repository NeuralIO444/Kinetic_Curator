// curator/restageFeatures.mjs — #2569: the restage-prediction feature universe.
//
// The K-deal heads walk an assembled record (kDealFeatures.mjs); the T4 cost head walks one
// recipe (hooks/costHead.mjs). The restage head (expansion draft #2) judges a whole DEALT
// SCENE: its composition at deal time — recipe mix, node/creature counts, the Look, the FX
// stack — plus the T4 per-recipe cost predictions as features, and predicts which rung of
// the never-pause ladder (#2536, ruled 2026-11-25) the scene will settle on. That is a
// fourth input kind, so it gets its own universe, named and versioned here.
//
// This module is the ONE definition: the app walks restage heads over exactly the vectors
// this function builds, and the offline trainer (studio/train_restage_head.py) binds its
// columns to restageFeatureNames() and encodes its training rows through the same shape —
// a feature a train row has but a live scene lacks (or the reverse) would teach the head
// a world that does not exist.
//
// Encoding law (the walker's conventions, shared with the recipe, decision and K-deal
// universes):
//   - categoricals live at the top level; an absent one fails every '=' split test,
//   - numerics live in the `num` block under their full name; an absent one walks as 0.
// The extractor always emits every numeric (counts and cost aggregates are facts of the
// scene, 0 when the scene carries none), so a readable scene always yields a full vector.
//
// Bump RESTAGE_FEATURES_VERSION whenever a name, a meaning or an encoding rule changes:
// heads declare the features they split on, validation binds those names to this universe,
// and a stale head's names falling out of the universe neutralizes the artifact rather
// than walking a lie.

/** The restage feature-universe version. The trainer stamps it into every artifact it trains. */
export const RESTAGE_FEATURES_VERSION = 1;

/** Categorical scene features (top level of the vector): the bindings the performer chose. */
export const RESTAGE_CATEGORICALS = Object.freeze(['look', 'voice']);
/** Numeric scene features (the vector's `num` block, by bare key): the composition counts,
 * then the T4 per-recipe cost predictions aggregated over the scene's recipes. */
export const RESTAGE_NUMERICS = Object.freeze([
  'recipes',
  'recipeKinds',
  'nodes',
  'creatures',
  'constructs',
  'tiles',
  'fxCount',
  'fxKinds',
  'costPredMean',
  'costPredMax',
  'costPredSum',
]);

/** The feature names a restage head may declare, in binding order: the categoricals, then
 * `num.<key>` for each numeric. The trainer binds its columns to exactly this universe;
 * anything outside it is a head the app cannot score honestly. */
export function restageFeatureNames() {
  return [...RESTAGE_CATEGORICALS, ...RESTAGE_NUMERICS.map((k) => `num.${k}`)];
}

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const list = (x) => (Array.isArray(x) ? x : []);
const countOf = (arr, n) => (Array.isArray(arr) ? arr.length : finite(n) && n >= 0 ? Math.floor(n) : 0);

/** One recipe's T4 cost prediction (ms), under any of the names the cost path stamps. */
function recipeCostPrediction(r) {
  if (!r || typeof r !== 'object') return null;
  for (const k of ['costPredictionMs', 'costPredMs', 'predictedMs', 'costMs']) if (finite(r[k])) return r[k];
  return null;
}

/**
 * One dealt scene → its feature vector, in the walker's shape ({ ...categoricals, num: {...} }).
 *
 * The scene is the deal-time composition record, in any of the shapes the stage already
 * carries it: `look`/`lookId` (and `voice`/`voiceId`) as strings; `recipes` as the dealt
 * recipe list (each optionally carrying `nodes` and its T4 cost prediction — see
 * recipeCostPrediction) or `recipeMix` as an { id: count } map; `creatures` / `constructs`
 * as the dealt records or `creatureCount` / `constructCount` as counts; `nodeCount` (or the
 * recipes' summed `nodes`); `tiles` / `tileCount`; and the FX stack as `fx` / `fxStack`
 * (names, or objects with an `id`/`name`). Every field is optional; absence reads as the
 * empty scene, never as an invented one.
 */
export function sceneFeatures(scene) {
  const s = scene && typeof scene === 'object' ? scene : {};
  const out = { num: {} };
  const look =
    typeof s.look === 'string' && s.look ? s.look : typeof s.lookId === 'string' && s.lookId ? s.lookId : null;
  if (look) out.look = look;
  const voice =
    typeof s.voice === 'string' && s.voice ? s.voice : typeof s.voiceId === 'string' && s.voiceId ? s.voiceId : null;
  if (voice) out.voice = voice;

  const recipes = list(s.recipes);
  let recipeCount = recipes.length;
  let recipeKinds = new Set(recipes.map((r) => r && r.id).filter((id) => typeof id === 'string')).size;
  if (!recipeCount && s.recipeMix && typeof s.recipeMix === 'object') {
    const mix = Object.entries(s.recipeMix).filter(([, n]) => finite(n) && n > 0);
    recipeCount = mix.reduce((a, [, n]) => a + n, 0);
    recipeKinds = mix.length;
  }
  out.num.recipes = recipeCount;
  out.num.recipeKinds = recipeKinds;

  const recipeNodes = recipes.reduce((a, r) => a + (r && finite(r.nodes) ? r.nodes : 0), 0);
  out.num.nodes = finite(s.nodeCount) ? s.nodeCount : finite(s.nodes) ? s.nodes : recipeNodes;
  out.num.creatures = countOf(s.creatures, s.creatureCount);
  out.num.constructs = countOf(s.constructs, s.constructCount);
  out.num.tiles = countOf(s.tiles, s.tileCount);

  const fx = list(s.fx).length ? list(s.fx) : list(s.fxStack);
  out.num.fxCount = fx.length;
  out.num.fxKinds = new Set(
    fx.map((f) => (typeof f === 'string' ? f : f && typeof f === 'object' ? f.id || f.name : null)).filter(Boolean),
  ).size;

  const preds = recipes.map(recipeCostPrediction).filter((v) => v !== null);
  const extra = list(s.costPredictions).filter(finite);
  const all = [...preds, ...extra];
  out.num.costPredSum = all.reduce((a, b) => a + b, 0);
  out.num.costPredMean = all.length ? out.num.costPredSum / all.length : 0;
  out.num.costPredMax = all.length ? Math.max(...all) : 0;
  return out;
}
