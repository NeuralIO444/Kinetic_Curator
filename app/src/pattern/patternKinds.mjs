// patternKinds.mjs — #2709 patterns slice 1: the one pattern-kind vocabulary every system reads.
//
// Mirrors the FX surface (fx/fxKinds.mjs, #2707 slice 1). The list is every mode the instrument
// knows (state/patternTrack.js PATTERN_MODES), not only the dealt menu: a performer can pick the
// others by hand, and a scene that carries one carries it.
//
// Matt's rulings on #2709 (2026-12-08) bound this slice:
//   · "Patterns on request" stands — no system may add the first pattern track. Nothing here deals,
//     adds, or removes a track; this file only names and reads kinds.
//   · All 7 modes are on the shared list now; TIDES, REWRITE, BLOCKS and PICTURE stay OUT of the
//     default KIN/CURATOR deal until Matt unparks each one (PATTERN_HAND_ONLY_MODES). That is the
//     default deal only (PATTERN_DEAL_MODES): TIDES remains dealable through HYBRID's owned deal
//     (HYBRID_PATTERN_MODES in curator/hybrid.mjs), and no other hand-only mode has such a path.
//     Existing seeds and replays deal exactly what they deal today (PATTERN_DEAL_MODES is unchanged).
//   · This file exports no numerics: TASTE reads pattern modes through curator/contentFeatures.mjs
//     (the v5 batch, #2709). DAVIS's pull still never learns from a pattern keep (curator/director.js).
import {
  PATTERN_KIND_VOCAB,
  PATTERN_TASTE_KINDS,
  PATTERN_DEAL_MODES,
  PATTERN_HAND_ONLY_MODES,
  sanitizePattern,
} from '../state/patternTrack.js';

export { PATTERN_KIND_VOCAB, PATTERN_TASTE_KINDS, PATTERN_DEAL_MODES, PATTERN_HAND_ONLY_MODES };

const KNOWN = new Set(PATTERN_KIND_VOCAB);
const DEALT = new Set(PATTERN_DEAL_MODES);
const HAND_ONLY = new Set(PATTERN_HAND_ONLY_MODES);

const isPatternLayer = (l) => !!l && l.type === 'pattern';

/** Whether `mode` is a pattern kind the instrument knows. */
export function isPatternKind(mode) {
  return KNOWN.has(mode);
}

/**
 * Whether the default KIN/CURATOR deal may deal `mode` today (PATTERN_DEAL_MODES, the unchanged
 * deal subset). This is the default deal only: TIDES is not in it, yet remains dealable through
 * HYBRID's owned deal (HYBRID_PATTERN_MODES in curator/hybrid.mjs).
 */
export function isDealtPatternMode(mode) {
  return DEALT.has(mode);
}

/**
 * Whether `mode` is on the shared list but hand-only — out of the default KIN/CURATOR deal
 * (PATTERN_DEAL_MODES) until Matt unparks it. Exception: TIDES, though hand-only here, remains
 * dealable only through HYBRID's owned deal (HYBRID_PATTERN_MODES in curator/hybrid.mjs).
 */
export function isHandOnlyPatternMode(mode) {
  return HAND_ONLY.has(mode);
}

/** The visible PATTERN layers of a stack, reduced to what a re-render needs: each layer's sanitized pattern block. */
export function scenePatternLayers(layers) {
  const out = [];
  for (const l of Array.isArray(layers) ? layers : []) {
    if (!isPatternLayer(l) || l.visible === false) continue;
    out.push({
      id: l.id,
      type: 'pattern',
      visible: true,
      layerBlendMode: l.layerBlendMode ?? 'normal',
      layerOpacity: l.layerOpacity ?? 1,
      pattern: sanitizePattern(l.pattern),
    });
  }
  return out;
}

/** The pattern modes a scene carries: unique, in vocabulary order. */
export function scenePatternModes(layers) {
  const on = new Set(scenePatternLayers(layers).map((l) => l.pattern.mode));
  return PATTERN_KIND_VOCAB.filter((m) => on.has(m));
}
