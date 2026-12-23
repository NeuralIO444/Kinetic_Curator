// fx/mathRoll.mjs — what KINETIC and CURATOR do to MATH tracks (#2709 math slice 2).
//
// Matt's ruling on #2709 (2026-12-09, superseding the same day's "on request" answer): math deals
// FREELY. KINETIC may re-deal the ops and settings of a math track, and may ADD a math track too —
// at most one added track per roll, and only on some rolls (CHAOS_ADD_CHANCE below, a modest
// default in the ruling's own terms, Matt's to tune). The standing caps hold: the track cap
// (MAX_MATH_TRACKS = 1 in state/slices/layersSlice.js — a roll adds only into an empty math
// stratum) and the chain cap (MAX_MATH_OPS, enforced by sanitizeMathEffects). The hue-rotate
// ceiling is the renderer's own wet clamp (mathTrackWetCeiling in mathFilters.js): it reads the
// chain, so no deal can break it.
//
// The kinds come from the one shared vocabulary (fx/mathKinds.mjs, #2709 math slice 1) — the deal
// reads the same list Canon and TASTE read. A dealt chain carries DEFAULT params (the rollSafety
// law for FX: a roll deals defaults, never range-rolled extremes), and a re-deal keeps a mod map
// where the op at that position keeps its kind (mod routing is performance wiring, the way
// patternRoll's deal keeps DROP).
//
// Kinds mirror patternRoll.js: chaos and curate deal a fresh chain; rules re-steps the settings of
// the standing chain (same ops, each param nudged one step); weather drifts the settings a little
// (same ops, the air changes). Only chaos adds. Pure: it takes an rng (a () => [0,1) function) and
// returns the new layer list; the caller owns the undo entry.
import { MATH_KIND_VOCAB } from './mathKinds.mjs';
import { MATH_EFFECT_DEFS, MAX_MATH_OPS, isMathLayer, sanitizeMathEffects } from './mathFilters.js';
import { MAX_LAYERS } from '../state/projectNormalize.js';
import { rollMathParams } from './rollSafety.js';
import { fxBeforeMath } from '../state/layerOrder.js';

/** The chance a chaos roll with no math track standing adds one. A modest default, Matt's to tune. */
export const CHAOS_ADD_CHANCE = 0.25;

const isMath = isMathLayer;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** One op's params nudged by `move(key, paramDef, value)` per param, then sanitized (ranges clamp). */
function withMovedParams(fx, move) {
  const def = MATH_EFFECT_DEFS[fx.kind];
  if (!def) return fx;
  const params = {};
  for (const [key, p] of Object.entries(def.params)) {
    const v = Number(fx.params && fx.params[key]);
    params[key] = move(p, Number.isFinite(v) ? v : p.def);
  }
  return { ...fx, params };
}

/** A fresh chain: 1–3 ops drawn without replacement from the shared vocabulary, default params (a rolled THRESHOLD is a soft one). */
export function dealMathChain(rng) {
  const pool = [...MATH_KIND_VOCAB];
  const n = Math.min(pool.length, MAX_MATH_OPS, 1 + Math.floor(rng() * 3));
  const out = [];
  for (let i = 0; i < n; i++) {
    const kind = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    out.push({ kind, params: rollMathParams(kind), mod: {} });
  }
  return out;
}

/** CHAOS / CURATE: a freshly dealt chain. A mod map survives where the op at its position keeps its kind. */
export function dealMath(prev, rng) {
  const before = sanitizeMathEffects(prev && prev.effects);
  const chain = dealMathChain(rng).map((fx, i) =>
    before[i] && before[i].kind === fx.kind ? { ...fx, mod: before[i].mod } : fx,
  );
  return { ...prev, effects: sanitizeMathEffects(chain) };
}

/** RULES tap: the same ops, each setting nudged one step either way (patternRoll's reseed, for settings). */
export function reseedMath(prev, rng) {
  const chain = sanitizeMathEffects(prev && prev.effects).map((fx) =>
    withMovedParams(fx, (p, v) => v + (rng() < 0.5 ? -1 : 1) * (p.step || (p.max - p.min) / 20)),
  );
  return { ...prev, effects: sanitizeMathEffects(chain) };
}

/** WEATHER tap: the same ops, each setting drifted a little — the air changes, the picture holds. */
export function weatherMath(prev, rng) {
  const chain = sanitizeMathEffects(prev && prev.effects).map((fx) =>
    withMovedParams(fx, (p, v) => v + (rng() - 0.5) * 0.1 * (p.max - p.min)),
  );
  return { ...prev, effects: sanitizeMathEffects(chain) };
}

const BY_KIND = { chaos: dealMath, curate: dealMath, rules: reseedMath, weather: weatherMath };

/**
 * Apply a roll of `kind` to a layer list. Returns { layers, changed } — the input array itself when
 * nothing moved. `canAdd` is the caller's pre-flight (tape not full) and only matters for chaos;
 * `makeId` names an added track from the roll. An added track lands in the math stratum (the fold
 * order fxBeforeMath keeps: FX before MATH, math last).
 */
export function rollMathLayers(
  layers,
  kind,
  rng,
  { canAdd = true, makeId = () => 'mt-roll', addChance = CHAOS_ADD_CHANCE } = {},
) {
  const fn = BY_KIND[kind];
  if (!fn || !Array.isArray(layers)) return { layers, changed: false };
  let changed = false;
  const out = layers.map((l) => {
    if (!isMath(l)) return l;
    changed = true;
    return fn(l, rng);
  });
  if (kind === 'chaos' && canAdd && !out.some(isMath)) {
    // draw the dice unconditionally, so the rest of the stream does not depend on the cap
    const roll = rng();
    if (roll < addChance && out.length < MAX_LAYERS) {
      const layer = {
        id: makeId(),
        name: `M ${out.filter(isMath).length + 1}`,
        type: 'math',
        visible: true,
        effects: dealMathChain(rng),
        layerBlendMode: 'normal',
        layerOpacity: 1,
      };
      return { layers: fxBeforeMath([...out, layer]).layers, changed: true };
    }
  }
  return { layers: changed ? out : layers, changed };
}
