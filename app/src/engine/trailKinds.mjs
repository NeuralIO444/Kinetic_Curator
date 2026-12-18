// trailKinds.mjs — teamLab TL4.4 (#2745): the one trail-kind vocabulary every system reads (#2709's integration law).
//
// Mirrors engine/beastKinds.mjs, fx/mathKinds.mjs and pattern/patternKinds.mjs. A trail is ONE kind, `line` — the
// per-citizen `kc-trail/1` line (engine/trail.mjs, TL4.1), drawn by the TRAILS dial (TL4.2) and signed for a beast
// from the solver's own foot curve (TL4.3). So the namespaced id is `trail:line` (the Canon record id, the BEATS lean
// row, and the TASTE numeric `trail_line`). Its variety is its amount and its citizens, not kinds.
// Nothing here draws, deals or removes a trail: TASTE and BEATS read it through curator/contentFeatures.mjs, Canon
// derives from it (data/canon/content.js, rule 1: NO NEW LIST), KINETIC's deal is state/trailRoll.mjs.
export const TRAIL_KIND_VOCAB = Object.freeze(['line']);

const KNOWN = new Set(TRAIL_KIND_VOCAB);

/** Whether `kind` is a trail kind the instrument knows. */
export function isTrailKind(kind) {
  return KNOWN.has(kind);
}

/** The TRAILS dial's amount in a layout, or 0: absent, non-numeric or non-positive all read as off. */
export function trailsAmount(layoutParams) {
  const v = layoutParams && typeof layoutParams === 'object' ? layoutParams.trails : undefined;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(1, v) : 0;
}

/** The trail kinds a scene carries: ['line'] while the TRAILS dial is above 0, else []. */
export function sceneTrailKinds(layoutParams) {
  return trailsAmount(layoutParams) > 0 ? [...TRAIL_KIND_VOCAB] : [];
}
