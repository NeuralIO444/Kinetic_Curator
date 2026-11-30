// engine/creatureTraits.mjs — a moth's TRAITS: the small recorded set a persona may shift (Phase 4,
// #1356). Its own module (not creature.js) because creatureGenome.js imports it, and creature.js now
// imports creatureRig.js (#2168's Davis deal) whose graph reaches creatureGenome — keeping the traits
// here breaks that import cycle for every entry order. creature.js re-exports them.
/**
 * A moth's TRAITS: the small recorded set a persona may shift (Phase 4, #1356; Matt 2026-10-13, option B: shape and
 * colour). The defaults ARE today's moth: a creature with no traits looks exactly as before. Every value is clamped to
 * its range, so a hostile or drifting source can never make a moth that is not a moth (the base type never leaves).
 *   spread  degrees added to the fore wings' spread (the attachment angle); the hind pair follows at half
 *   wing    multiplier on the wings' size
 *   body    multiplier on the body's size
 *   swatch  which of the palette's swatches the wings take, most vivid first (0) to the fourth (3): "material bias"
 */
export const TRAIT_DEFAULTS = Object.freeze({ spread: 0, wing: 1, body: 1, swatch: 0 });
export const TRAIT_RANGES = Object.freeze({
  spread: Object.freeze({ min: -18, max: 18 }),
  wing: Object.freeze({ min: 0.8, max: 1.25 }),
  body: Object.freeze({ min: 0.85, max: 1.2 }),
  swatch: Object.freeze({ min: 0, max: 3 }),
});

/** Clamp anything to a valid trait set. Missing or non-finite fields read as the default; swatch is a whole number. */
export function normalizeTraits(raw) {
  const out = { ...TRAIT_DEFAULTS };
  if (!raw || typeof raw !== 'object') return out;
  for (const key of Object.keys(TRAIT_DEFAULTS)) {
    const v = raw[key];
    if (!Number.isFinite(v)) continue;
    const r = TRAIT_RANGES[key];
    out[key] = Math.min(r.max, Math.max(r.min, key === 'swatch' ? Math.round(v) : v));
  }
  return out;
}
