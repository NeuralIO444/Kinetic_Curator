// curator/personaAdjustFeatures.mjs — #2362 slice 2: the PER-PERSONA ADJUSTMENT feature
// universes — one per director, disjoint by ruling 5 (domain law, no arbitration).
//
// The per-persona heads (spec #2362, Matt's five rulings, 2026-11-29) rank a persona's own
// candidate stage adjustments. A candidate is one adjustment of the shape slice 1's
// attributed action record writes into the take (personaActionRecord.mjs):
//   { parameter, before, after, context? }
// `parameter` names the stage parameter the adjustment moves; `before` / `after` are the
// values standing immediately around the act (null where a value appears or is removed);
// `context` is the stage reading at judgment time — every field optional, supplied by the
// caller from the same stage state the persona was judging. This module is the ONE
// definition of both universes: the app walks a persona's head over exactly the vectors
// this function builds, and the future offline trainer binds its columns to these names
// and encodes its rows through this same function — the A2 law: a feature exists only if
// both sides compute it the same way.
//
// DOMAIN LAW (ruling 5) is structural here, not a comment: LOIS's universe speaks the
// DISCRETE domain (density, composition pressure, type crowding — the layout side) and
// DAVIS's speaks the CONTINUOUS domain (motion continuity, decay, shimmer — the marks /
// routes / traits side). The two universes share only the candidate's own shape
// (parameter, family, direction, before/after/delta); their context numerics never mix,
// and tasteHead.js's validator binds each persona's head to its OWN universe — a LOIS
// head declaring a DAVIS feature (or the reverse) is a malformed file, refused whole.
//
// Encoding law (the walker's conventions, shared with the decision, voice, K-deal and
// poem-fit universes): categoricals live at the top level (an absent one fails every '='
// split test); numerics live in the `num` block under their full name (an absent one
// walks as 0). Any readable subset of a candidate yields a valid vector, and absence is
// one consistent fact on both sides of the train/walk boundary.
//
// Bump PERSONA_ADJUST_FEATURES_VERSION whenever a name, a meaning or an encoding rule
// changes: heads declare the features they split on, validation binds those names to
// these universes, and a stale head's names falling out of its universe neutralizes the
// adjust section rather than walking a lie.

/** The persona-adjustment feature-universe version. The trainer stamps it into every adjust entry it trains. */
export const PERSONA_ADJUST_FEATURES_VERSION = 1;

/** The personas that hold an adjustment head — the two directors, in cast order. The band
 * seats hold decision heads in the `personas` section (A1); these are the stage-adjustment
 * heads of #2362, a different surface with a different universe. */
export const PERSONA_ADJUST_IDS = Object.freeze(['lois', 'davis']);

/** Categorical features, shared shape (top level of the vector): the parameter adjusted,
 * its family inside the persona's domain, and the move's direction. */
const CATEGORICALS = Object.freeze(['parameter', 'family', 'direction']);

/** The candidate's own numerics (the vector's `num` block, by bare key): the values around
 * the act and the move's size, present only when the act moves a number. */
const MOVE_NUMERICS = Object.freeze(['before', 'after', 'delta', 'absDelta']);

/** LOIS's context numerics — the discrete domain (ruling 5): the stage's density, its
 * composition pressure, its type crowding, and the population standing on it. */
export const LOIS_ADJUST_CONTEXT_NUMERICS = Object.freeze([
  'density',
  'compositionPressure',
  'typeCrowding',
  'population',
]);
/** DAVIS's context numerics — the continuous domain (ruling 5): the stage's motion
 * continuity, its decay, its shimmer. */
export const DAVIS_ADJUST_CONTEXT_NUMERICS = Object.freeze(['motionContinuity', 'decay', 'shimmer']);

export const LOIS_ADJUST_NUMERICS = Object.freeze([...MOVE_NUMERICS, ...LOIS_ADJUST_CONTEXT_NUMERICS]);
export const DAVIS_ADJUST_NUMERICS = Object.freeze([...MOVE_NUMERICS, ...DAVIS_ADJUST_CONTEXT_NUMERICS]);

/** The feature names a LOIS adjustment head may declare, in binding order: the
 * categoricals, then `num.<key>` for each numeric of HER universe. */
export function loisAdjustFeatureNames() {
  return [...CATEGORICALS, ...LOIS_ADJUST_NUMERICS.map((k) => `num.${k}`)];
}

/** The feature names a DAVIS adjustment head may declare, in binding order — HIS universe. */
export function davisAdjustFeatureNames() {
  return [...CATEGORICALS, ...DAVIS_ADJUST_NUMERICS.map((k) => `num.${k}`)];
}

/** A persona's adjustment-feature names, or null for any other id. */
export function personaAdjustFeatureNames(persona) {
  return persona === 'lois' ? loisAdjustFeatureNames() : persona === 'davis' ? davisAdjustFeatureNames() : null;
}

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

/** The parameter's family inside LOIS's domain, from the tap sites' own naming (slice 1):
 * the review ladder's transform fields ride `review.*`, the standing form's piece rides
 * `fieldForm.*`, and every other key is a layout parameter of the dealt hand. */
export function loisAdjustFamily(parameter) {
  if (typeof parameter !== 'string' || !parameter) return null;
  if (parameter.startsWith('review.')) return 'review';
  if (parameter.startsWith('fieldForm.')) return 'form';
  return 'layout';
}

/** The parameter's family inside DAVIS's domain, from the tap sites' own naming (slice 1):
 * route ops ride `route:<input>><target>`, birth shifts ride `trait.<key>`, and every
 * other key is a marks (spectrum) dial. */
export function davisAdjustFamily(parameter) {
  if (typeof parameter !== 'string' || !parameter) return null;
  if (parameter.startsWith('route:')) return 'route';
  if (parameter.startsWith('trait.')) return 'trait';
  return 'marks';
}

/** A candidate's parameter family under a persona's naming, or null. */
export function personaAdjustFamily(persona, parameter) {
  return persona === 'lois' ? loisAdjustFamily(parameter) : persona === 'davis' ? davisAdjustFamily(parameter) : null;
}

/** The move's direction, from the values around the act: a value appearing or removed, a
 * number raised / lowered / held, a switch turned on or off, anything else swapped. */
export function adjustDirection(before, after) {
  if (before === null || before === undefined) return after === null || after === undefined ? 'hold' : 'appear';
  if (after === null || after === undefined) return 'removed';
  if (finite(before) && finite(after)) return after > before ? 'raise' : after < before ? 'lower' : 'hold';
  if (typeof before === 'boolean' && typeof after === 'boolean')
    return before === after ? 'hold' : after ? 'on' : 'off';
  return before === after ? 'hold' : 'swap';
}

/**
 * Can this persona's head score this candidate at all? Ruling 5's edge: a candidate
 * stamped for the other persona, or one whose parameter belongs to the other persona's
 * distinctive families (LOIS's `review.` / `fieldForm.` prefixes; DAVIS's `route:` /
 * `trait.` prefixes), is outside this head's domain — the head cannot score it, and
 * ruling 4 leaves it to the rules. A candidate with no parameter cannot be scored either.
 */
const isLoisDistinctive = (p) => p.startsWith('review.') || p.startsWith('fieldForm.');
const isDavisDistinctive = (p) => p.startsWith('route:') || p.startsWith('trait.');

export function personaAdjustCanScore(persona, candidate) {
  const c = candidate && typeof candidate === 'object' ? candidate : null;
  if (!c || typeof c.parameter !== 'string' || !c.parameter) return false;
  if (c.persona !== undefined && c.persona !== null && c.persona !== persona) return false;
  if (persona === 'lois') return !isDavisDistinctive(c.parameter);
  if (persona === 'davis') return !isLoisDistinctive(c.parameter);
  return false;
}

/**
 * One candidate adjustment → its feature vector in the PERSONA's universe, in the
 * walker's shape ({ ...categoricals, num: {...} }). The parameter and family read in the
 * persona's own naming; the context numerics read ONLY that persona's context keys — a
 * DAVIS vector never carries a density, a LOIS vector never carries a shimmer, whatever
 * the caller handed in. Every field is optional; what is absent stays absent (the
 * encoding law). An unknown persona yields the empty vector.
 */
export function personaAdjustFeatures(persona, candidate) {
  const out = { num: {} };
  const names = personaAdjustFeatureNames(persona);
  if (!names) return out;
  const c = candidate && typeof candidate === 'object' ? candidate : {};
  if (typeof c.parameter === 'string' && c.parameter) {
    out.parameter = c.parameter;
    const family = personaAdjustFamily(persona, c.parameter);
    if (family) out.family = family;
  }
  out.direction = adjustDirection(c.before, c.after);
  if (finite(c.before)) out.num.before = c.before;
  if (finite(c.after)) out.num.after = c.after;
  if (finite(c.before) && finite(c.after)) {
    out.num.delta = c.after - c.before;
    out.num.absDelta = Math.abs(c.after - c.before);
  }
  const ctx = c.context && typeof c.context === 'object' ? c.context : {};
  const contextKeys = persona === 'lois' ? LOIS_ADJUST_CONTEXT_NUMERICS : DAVIS_ADJUST_CONTEXT_NUMERICS;
  for (const k of contextKeys) if (finite(ctx[k])) out.num[k] = ctx[k];
  return out;
}
