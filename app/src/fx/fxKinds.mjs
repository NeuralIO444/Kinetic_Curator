// fxKinds.mjs — #2707: the one effect-kind vocabulary CURATOR and TASTE read.
//
// The list is every kind the renderer knows (FX_EFFECT_DEFS), not only the dealt menu: a performer can
// add the others by hand, and a scene that carries one carries it. MATH ops are not effect kinds.
import { FX_EFFECT_KINDS, isFxLayer } from './fxFilters.js';

export const FX_KIND_VOCAB = FX_EFFECT_KINDS;

const KNOWN = new Set(FX_KIND_VOCAB);
const FX_NUM_PREFIX = 'fx_';

/** The visible FX layers of a stack, reduced to what a re-render needs: each known effect's kind and params. */
export function sceneFxLayers(layers) {
  const out = [];
  for (const l of Array.isArray(layers) ? layers : []) {
    if (!isFxLayer(l) || l.visible === false) continue;
    const effects = (l.effects || [])
      .filter((e) => e && KNOWN.has(e.kind))
      .map((e) => ({ kind: e.kind, params: { ...(e.params || {}) } }));
    if (!effects.length) continue;
    out.push({
      id: l.id,
      type: 'fx',
      visible: true,
      layerBlendMode: l.layerBlendMode ?? 'normal',
      layerOpacity: l.layerOpacity ?? 1,
      effects,
    });
  }
  return out;
}

/** The effect kinds a scene carries: unique, in vocabulary order. */
export function sceneFxKinds(layers) {
  const on = new Set(sceneFxLayers(layers).flatMap((l) => l.effects.map((e) => e.kind)));
  return FX_KIND_VOCAB.filter((k) => on.has(k));
}

/** One 0/1 numeric per kind (`fx_slice`, …): a shape both the linear head and the tree head can weigh. */
export function fxNumerics(layers) {
  const on = new Set(sceneFxKinds(layers));
  return Object.fromEntries(FX_KIND_VOCAB.map((k) => [FX_NUM_PREFIX + k, on.has(k) ? 1 : 0]));
}

/** The kind a numeric key names, or null when it is not an effect numeric. */
export function fxKindOfNumeric(key) {
  const k = typeof key === 'string' && key.startsWith(FX_NUM_PREFIX) ? key.slice(FX_NUM_PREFIX.length) : null;
  return k && KNOWN.has(k) ? k : null;
}

/** A numeric block without the effect keys — for the heads whose feature universe does not carry effects. */
export function withoutFxNumerics(num) {
  return Object.fromEntries(Object.entries(num || {}).filter(([k]) => !fxKindOfNumeric(k)));
}
