// contentFeatures.mjs — #2709 / #2707: what a scene carries, as TASTE numerics (features v5, one batch).
//
// The five content families, each read from its own shared list — never a copy:
//   fx_<kind>          effects on the stack            fx/fxKinds.mjs        (#2707 slice 1, already v5)
//   pt_<MODE>          pattern modes on the stack      pattern/patternKinds.mjs
//   cr_<kind>          creature kinds the pool allows  engine/creatureKinds.mjs   (moth, dish, assembled)
//   beast_strandbeest  a beast tile stands             engine/beastKinds.mjs
//   beast_legs         its leg count, 6..12 → 0..1     engine/beastKinds.mjs + jansenMeasures' range
//   math_<op>          math ops on the stack           fx/mathKinds.mjs
//   trail_line         the TRAILS dial is up (> 0)     engine/trailKinds.mjs   (teamLab TL4.4, #2745 — still v5)
// Every kind is a 0/1 presence (both head shapes can weigh it); beast_legs is the one measure — the mean leg count
// of the standing beasts, scaled over the ruled 6..12 range, 0 when no beast stands or its legs are unknown.
//
// Persona and cost heads do not weigh content: withoutContentNumerics() is their side of that line.
// Type is never a content numeric — the poem system owns it.
import { fxNumerics, sceneFxLayers, FX_KIND_VOCAB } from '../fx/fxKinds.mjs';
import { PATTERN_TASTE_KINDS, scenePatternModes, scenePatternLayers } from '../pattern/patternKinds.mjs';
import { CREATURE_KIND_VOCAB, sceneCreatureKinds } from '../engine/creatureKinds.mjs';
import { BEAST_KIND_VOCAB, sceneBeastKinds, sceneBeastLegCounts } from '../engine/beastKinds.mjs';
import { MATH_KIND_VOCAB, sceneMathKinds, sceneMathLayers } from '../fx/mathKinds.mjs';
import { TRAIL_KIND_VOCAB, sceneTrailKinds } from '../engine/trailKinds.mjs';
import { MEASURE_RANGES } from '../engine/jansenMeasures.js';
import { sanitizeMeasures } from '../engine/beastBuilder.js';
import { isBeastTile } from '../engine/creatureTileId.js';
import { CREATURE_FAMILIES } from './creatureCitizen.js';

export const BEAST_LEGS_KEY = 'beast_legs';
const LEGS = MEASURE_RANGES.legCount;

// prefix → family, and the kinds that prefix may name
const FAMILIES = Object.freeze([
  { prefix: 'fx_', family: 'fx', vocab: FX_KIND_VOCAB },
  { prefix: 'pt_', family: 'pattern', vocab: PATTERN_TASTE_KINDS },
  { prefix: 'cr_', family: 'creature', vocab: CREATURE_KIND_VOCAB },
  { prefix: 'beast_', family: 'beast', vocab: BEAST_KIND_VOCAB },
  { prefix: 'math_', family: 'math', vocab: MATH_KIND_VOCAB },
  { prefix: 'trail_', family: 'trail', vocab: TRAIL_KIND_VOCAB },
]);

/** Every content numeric key, in family then vocabulary order (beast_legs after the beast kinds). */
export const CONTENT_NUMERIC_KEYS = Object.freeze(
  FAMILIES.flatMap((f) => [...f.vocab.map((k) => f.prefix + k), ...(f.family === 'beast' ? [BEAST_LEGS_KEY] : [])]),
);
const KEYS = new Set(CONTENT_NUMERIC_KEYS);

/** A cast (the enabled ids a keep records) as the enabled-assets map the shared readers take. */
function enabledOf({ enabledAssets, assets }) {
  if (enabledAssets && typeof enabledAssets === 'object') return enabledAssets;
  if (Array.isArray(assets))
    return Object.fromEntries(assets.filter((x) => typeof x === 'string').map((id) => [id, true]));
  return null; // unknown pool: creature and beast numerics read 0, nothing is assumed
}

/** The mean of the standing beasts' leg counts, scaled 6..12 → 0..1; 0 when none (or none is readable). */
function legsNumeric(legs) {
  const ok = (legs || []).filter((n) => Number.isFinite(n) && n >= LEGS.min && n <= LEGS.max);
  if (!ok.length) return 0;
  const mean = ok.reduce((s, n) => s + n, 0) / ok.length;
  return +((mean - LEGS.min) / (LEGS.max - LEGS.min)).toFixed(4);
}

/**
 * The content numerics of a scene. `scene`:
 *   layers         the layer stack (effects, patterns, math)
 *   enabledAssets  the pool's on/off map — or `assets`, a keep's cast list (enabled ids)
 *   assetOptions   the per-asset options (the creature citizen's family)
 *   customAssets   the overlay pool, where beast tiles carry their measures
 *   beastLegs      leg counts recorded with a keep — used when the tiles themselves are not at hand
 *   trails         the TRAILS dial (layoutParams.trails); absent / 0 = off. A one-kind presence like the rest.
 */
export function contentNumerics(scene = {}) {
  const layers = scene.layers;
  const enabled = enabledOf(scene);
  const pool = enabled ? { enabledAssets: enabled, assetOptions: scene.assetOptions } : null;
  const on = (vocab, have) => {
    const s = new Set(have);
    return vocab.map((k) => (s.has(k) ? 1 : 0));
  };
  const out = { ...fxNumerics(layers) };
  const put = (prefix, vocab, have) => on(vocab, have).forEach((v, i) => (out[prefix + vocab[i]] = v));
  put('pt_', PATTERN_TASTE_KINDS, scenePatternModes(layers));
  put('cr_', CREATURE_KIND_VOCAB, pool ? sceneCreatureKinds(pool) : []);
  put('beast_', BEAST_KIND_VOCAB, pool ? sceneBeastKinds(pool) : []);
  const legs = Array.isArray(scene.beastLegs)
    ? scene.beastLegs
    : pool
      ? sceneBeastLegCounts(pool, scene.customAssets)
      : [];
  out[BEAST_LEGS_KEY] = out.beast_strandbeest ? legsNumeric(legs) : 0;
  put('math_', MATH_KIND_VOCAB, sceneMathKinds(layers));
  put('trail_', TRAIL_KIND_VOCAB, sceneTrailKinds({ trails: scene.trails }));
  return out;
}

/** Which content family and kind a numeric key names ({ family, kind }), or null. beast_legs reads { family: 'beast', kind: 'legs' }. */
export function contentKindOfNumeric(key) {
  if (key === BEAST_LEGS_KEY) return { family: 'beast', kind: 'legs' };
  if (!KEYS.has(key)) return null;
  const f = FAMILIES.find((x) => key.startsWith(x.prefix));
  return { family: f.family, kind: key.slice(f.prefix.length) };
}

/** A numeric block without any content key — for the heads whose feature universe carries none. */
export function withoutContentNumerics(num) {
  return Object.fromEntries(Object.entries(num || {}).filter(([k]) => !contentKindOfNumeric(k)));
}

/** The stack's effect, math and pattern tracks, in stack order — what a re-render of a keep carries. */
export function sceneTrackLayers(layers) {
  const keep = new Set([
    ...sceneFxLayers(layers).map((l) => l.id),
    ...sceneMathLayers(layers).map((l) => l.id),
    ...scenePatternLayers(layers).map((l) => l.id),
  ]);
  const byId = new Map(
    [...sceneFxLayers(layers), ...sceneMathLayers(layers), ...scenePatternLayers(layers)].map((l) => [l.id, l]),
  );
  return (Array.isArray(layers) ? layers : []).filter((l) => l && keep.has(l.id)).map((l) => byId.get(l.id));
}

/**
 * A scene argument as recipeFeatures' inputs: an array is a bare layer stack (#2707's call shape); an object is
 * { layers, enabledAssets, assetOptions, customAssets, beastLegs }. The pool fields feed only the content numerics —
 * never the cast features, which keep reading `assets`.
 */
export function sceneInputs(scene) {
  if (Array.isArray(scene)) return { layers: scene };
  if (!scene || typeof scene !== 'object') return {};
  const { layers, enabledAssets, assetOptions, customAssets, beastLegs, trails } = scene;
  return { layers, content: { enabledAssets, assetOptions, customAssets, beastLegs, trails } };
}

/** The live scene from the store's state: the standing stack and the pool, as TASTE reads it. */
export function liveScene(state) {
  return {
    layers: state?.layers,
    trails: state?.layoutParams?.trails,
    enabledAssets: state?.enabledAssets,
    assetOptions: state?.assetOptions,
    customAssets: state?.customAssets,
  };
}

// ── what a keep records of its pool (#2709) ─────────────────────────────────────────────────────────────────────
// A keep's cast already names its creature and beast tiles. Two facts the cast cannot carry ride beside it, small
// and exact: the creature citizen's family option (only when one is set — absent is the default, both), and the
// measures of each enabled beast (a beast tile's id is the hash of its measures, so these ARE the tile; the
// re-render mints it back from them). Legacy keeps carry neither, and none is invented for them.
const MAX_KEPT_BEASTS = 8;

// a stored measure set is trusted only whole: sanitizeMeasures fills a missing gene with the wild type, which would
// invent a beast out of a scrap — so every gene it returns must already be on the record
export function isMeasureSet(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return false;
  const full = sanitizeMeasures(m);
  return !!full && Object.keys(full).every((k) => Number.isFinite(m[k]));
}

/** The pool facts a keep records, from the store's state: { creatureFamily?, beasts? }. */
export function keptPool(state) {
  const enabled = state?.enabledAssets || {};
  const fam = state?.assetOptions?.creature?.family;
  const beasts = (Array.isArray(state?.customAssets) ? state.customAssets : [])
    .filter((a) => a && enabled[a.id] && isBeastTile(a))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((a) => sanitizeMeasures(a.rig?.linkage?.measures))
    .filter(Boolean)
    .slice(0, MAX_KEPT_BEASTS);
  return {
    ...(enabled.creature !== false && CREATURE_FAMILIES.includes(fam) ? { creatureFamily: fam } : {}),
    ...(beasts.length ? { beasts } : {}),
  };
}

/** The same two facts as a stored record trusts them: a known family, sane measures, bounded. */
export function sanitizeKeptPool(raw) {
  const fam = raw?.creatureFamily;
  const beasts = (Array.isArray(raw?.beasts) ? raw.beasts : [])
    .filter(isMeasureSet)
    .map((m) => sanitizeMeasures(m))
    .filter(Boolean)
    .slice(0, MAX_KEPT_BEASTS);
  return {
    ...(CREATURE_FAMILIES.includes(fam) ? { creatureFamily: fam } : {}),
    ...(beasts.length ? { beasts } : {}),
  };
}

/** A kept recipe as a scene: its tracks, its cast as the pool, its family option and its beasts' legs. */
export function keptScene({ layers, assets, creatureFamily, beasts } = {}) {
  const fam = CREATURE_FAMILIES.includes(creatureFamily) ? creatureFamily : null;
  return {
    layers,
    ...(Array.isArray(assets) ? { enabledAssets: Object.fromEntries(assets.map((id) => [id, true])) } : {}),
    ...(fam ? { assetOptions: { creature: { family: fam } } } : {}),
    beastLegs: (Array.isArray(beasts) ? beasts : []).map((m) => m && m.legCount),
  };
}
