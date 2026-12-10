// mathKinds.mjs — #2709 math slice 1: the one math-op vocabulary every system reads.
//
// Mirrors fx/fxKinds.mjs (#2707) and pattern/patternKinds.mjs. The list is every tone op the catalog knows
// (MATH_OP_KINDS in fx/mathFilters.js) — the canonical list itself, not a copy. Math ops are not FX kinds:
// fx/fxKinds.mjs leaves them out, and this file is their side of that line.
// Matt's ruling on #2709 (2026-12-09): KINETIC may deal math freely — add a track as well as re-deal one.
// That deal is a later slice; nothing here deals, adds or removes a track. TASTE reads the ops through
// curator/contentFeatures.mjs (the v5 batch, #2709).
import { MATH_OP_KINDS, isMathLayer, sanitizeMathEffects } from './mathFilters.js';

export const MATH_KIND_VOCAB = MATH_OP_KINDS;

const KNOWN = new Set(MATH_KIND_VOCAB);

/** Whether `kind` is a math op the instrument knows. */
export function isMathKind(kind) {
  return KNOWN.has(kind);
}

/** The visible MATH layers of a stack, reduced to what a re-render needs: each layer's sanitized ops. */
export function sceneMathLayers(layers) {
  const out = [];
  for (const l of Array.isArray(layers) ? layers : []) {
    if (!isMathLayer(l) || l.visible === false) continue;
    const effects = sanitizeMathEffects(l.effects);
    if (!effects.length) continue;
    out.push({
      id: l.id,
      type: 'math',
      visible: true,
      layerBlendMode: l.layerBlendMode ?? 'normal',
      layerOpacity: l.layerOpacity ?? 1,
      effects,
    });
  }
  return out;
}

/** The math ops a scene carries: unique, in vocabulary order. */
export function sceneMathKinds(layers) {
  const on = new Set(sceneMathLayers(layers).flatMap((l) => l.effects.map((e) => e.kind)));
  return MATH_KIND_VOCAB.filter((k) => on.has(k));
}
