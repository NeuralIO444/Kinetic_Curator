// dishMath.mjs — #2474 (one-dish remainder): the connection between a MATH layer and the marks below it.
//
// Mirrors gl/dishRift.mjs. For a content layer whose MATH dial is above 0 and that has a MATH layer
// ABOVE it carrying at least one DECLARED op (Matt's per-op split ruling, 2026-12-09 — the
// declarations live in fx/mathFilters.js beside the op list), mathArgs() returns
// { dishMath: { ops, strength } }, which buildPlacements retints the marks with (engine/dishMath.mjs);
// for every other layer it returns the same frozen empty object, so nothing is passed and the frame
// is byte-identical. The MATH layer's post-pass fold over the finished picture is untouched — this
// seam is what the ops additionally do to the marks themselves.
//
// The dial lives at layoutParams.dishMath and is NOT in DEFAULT_LAYOUT_PARAMS (the riftShear
// precedent): a document that never touched it carries no key, so every hash and golden is
// unchanged by construction.
//
// Which MATH layer is a layer's math: the NEAREST visible MATH layer above it (stack order is
// depth, as for the ground, the weather and the rift). A MATH layer whose chain holds no declared
// op (e.g. vignette alone, pending Matt's ruling) is not a seam source — but it does not block a
// higher MATH layer that carries a declared op, exactly as a haze-less FX layer does not block
// the weather.
import { isMathLayer } from '../fx/mathFilters.js';
import { declaredMathEffects } from '../fx/mathKinds.mjs';

const NONE = Object.freeze({});
const clamp01 = (v) => (Number.isFinite(Number(v)) ? Math.min(1, Math.max(0, Number(v))) : 0);

/** The layer-param key of the MATH dial. */
export const MATH_KEY = 'dishMath';

/**
 * The nearest MATH layer above `layerId` (bottom -> top order) whose sanitized chain holds at
 * least one declared op: `{ layer, ops }` with the DECLARED ops only (chain order), or null.
 * Hidden MATH layers are not sources.
 */
export function nearestMathAbove(layers, layerId) {
  if (!Array.isArray(layers)) return null;
  const at = layers.findIndex((l) => l && l.id === layerId);
  if (at < 0) return null;
  for (let i = at + 1; i < layers.length; i++) {
    const l = layers[i];
    if (!l || typeof l !== 'object' || !isMathLayer(l) || l.visible === false) continue;
    const ops = declaredMathEffects(l.effects);
    if (ops.length) return { layer: l, ops };
  }
  return null;
}

/** Extra buildPlacements arguments for one content layer, or the frozen empty object when the dial is 0 or no MATH layer above carries a declared op. */
export function mathArgs({ layers, layerId, math }) {
  const strength = clamp01(math);
  if (!(strength > 0)) return NONE;
  const src = nearestMathAbove(layers, layerId);
  if (!src) return NONE;
  return { dishMath: { ops: src.ops, strength } };
}
