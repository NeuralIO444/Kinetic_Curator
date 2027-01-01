// kineticSweep.mjs — #1772 (epic #1766, slice 6): the KINETIC tap as a filter sweeping left to right.
//
//   tap 1 — LOOK pass:    a fresh Look (S4's 64) + a pool coherent with its categories/styles (S1/S3). Structure.
//   tap 2 — VOICE pass:   a fresh voice (S5's 64) over the standing look: motion + palette, and the glow ONLY when
//                         the voice declares accumulation (S2's law, #1768). Costume.
//   tap 3+ — CURATOR:     Davis nudges a few params by a capped amount, or passes when nothing beats the piece as it
//                         stands. Small percentage — scaled by the run's heat since #2452 (Matt's law: hit it a
//                         lot, it changes more, not less): the cap runs from NUDGE_SPREAD calm to NUDGE_SPREAD_HOT
//                         at full heat, and at/above the CHAOS line the pass may NOT keep — a hot press always
//                         moves something real.
//   hammering — CHAOS:    the full kineticRoll (#942), unchanged — Matt's ruling 2026-10-27: hammering still
//                         reaches it; #2452: at every scope, not only KOZ.
//
// Each pass owns its axes and leaves the others alone, so a param-diff audit can name what a tap moved
// (kineticSweep.selfcheck). The ceiling over the sweep is the ARMED ROLL SCOPE (#964), per Matt 2026-10-27: an armed
// MODE keeps the standing look (the look pass re-deals its pool only); an armed MOTION pins the motion numbers through
// every pass. lockedParams hold everywhere. START stays launch-only (#946).
//
// Pure: no store, no clock, no Math.random — every pass takes its rng. The store actions (layoutSlice) pass the
// slice's honest die; replay comes from the stored result, like every KIN pass (#710).
import { COMPOSITION_PRESETS } from '../data/presets.js';
import { liveScene } from '../curator/contentFeatures.mjs';
import { VOICE_DECK } from '../data/voiceDeck.js';
import { resolveVoiceState } from '../data/voices.js';
import { getCatalogPalette } from '../data/palettes.js';
import {
  validateLayoutParams,
  SCANO_KEYS,
  OVERLAP_KEYS,
  DRIP_KEYS,
  withLayoutLaw,
  POLES_KEYS,
  DEFAULT_LAYOUT_PARAMS,
} from '../data/layout-modes.js';
import { RANDOMIZABLE_KEYS } from './paramUtils.js';
import { REFINE_RANGES, mutateKey } from '../curator/refineMutate.js';
import { MOTION_KEYS, pinRollScope } from './rollScope.mjs';
import { dealPoolFor, poolToEnabled, isComplexAsset } from './rollPool.mjs';
import { leadWithConstructs } from '../engine/constructLead.js'; // #2108: constructs lead (the CONSTRUCTS gate)
import { KINETIC_CHAOS_HEAT } from '../panels/layout/kineticHeat.mjs'; // #2452: the line a hot curator answers to

/** The curator pass's cap: at most this many params move, each by at most the spread of its dice range. */
export const NUDGE_MAX_KEYS = 3;
/** The calm spread: a cool run's nudge moves each param by at most this fraction of its dice range. */
export const NUDGE_SPREAD = 0.08;
/**
 * #2452 — the spread at full heat: hitting KINETIC a lot must change MORE, not less, so the cap scales with
 * the run's heat from NUDGE_SPREAD (calm) to this (heat 1) — 2.5× the calm cap. The issue's ask was ~0.30;
 * the mutation door itself (curator/refineMutate.js) trims every mutation to its MAX_SPREAD of 0.2 — Matt's
 * #1144 lock, set so a single mutation can never be a "jump" — so 0.2 is the widest spread the door can
 * lawfully deliver, and the cap the curator weighs against is stated at the true delivered number rather
 * than an ask the door would silently trim. Raising the door's own cap is a separate ruling.
 */
export const NUDGE_SPREAD_HOT = 0.2;

/** The curator's spread for a run at `heat` ∈ [0, 1]: NUDGE_SPREAD calm, NUDGE_SPREAD_HOT at full heat. */
export function nudgeSpreadForHeat(heat) {
  const h = Number.isFinite(heat) ? Math.min(1, Math.max(0, heat)) : 0;
  return NUDGE_SPREAD + (NUDGE_SPREAD_HOT - NUDGE_SPREAD) * h;
}
/** Candidates the curator weighs: the piece as it stands (index 0) + nudged variants. */
export const NUDGE_CANDIDATES = 6;

/** The glow/wake keys — dealt only by a look or voice that declares them (#1768). */
export const ACCUM_KEYS = Object.freeze([
  'accumulation',
  'accumulationFade',
  'accumulationOptics',
  'accumulationTunnel',
  'accumulationPrism',
  'accumulationFlow',
  'accumulationWetness',
]);

const pickIndex = (rng, n) => Math.min(n - 1, Math.floor(rng() * n));
const pickOther = (items, currentId, rng) => {
  const pool = items.filter((x) => x.id !== currentId);
  const src = pool.length ? pool : items;
  return src[pickIndex(rng, src.length)];
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** The keys whose values differ between two layoutParams objects (the param-diff audit). */
export function paramDiff(before, after) {
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  return [...keys].filter((k) => !same(before?.[k], after?.[k])).sort();
}

/**
 * LOOK pass. Returns { layoutParams, enabledAssets, lookId, coherent }.
 * `dealLean` weighs the pool by record (the season's content lean, engine/seasonArc.mjs); a curated set is dealt whole, so it never leans.
 * Moves: composition + the look's structural params (never motion — that is the voice's axis) and the asset pool.
 */
export function lookPass(
  state,
  rng,
  { looks = COMPOSITION_PRESETS, records, pool: poolKind = 'library', sets = [], kitContext, dealLean = null } = {},
) {
  const lp = state.layoutParams || {};
  const locked = state.lockedParams || {};
  const standing = looks.find((p) => p.id === lp.composition) || null;
  const hold = !!state.armedMode || !!locked.composition; // #964: an armed MODE keeps the look
  const look = hold ? standing : pickOther(looks, lp.composition, rng);
  let merged = { ...lp };
  if (!hold && look) {
    merged.composition = look.id;
    for (const [k, v] of Object.entries(look.params)) {
      if (MOTION_KEYS.includes(k) || locked[k]) continue;
      merged[k] = v;
    }
    // #2252: the dealt Look alone arms scanography — scano keys a previous Look
    // left standing are removed when this one does not declare them (the #2102
    // reset, on the deal road). Locked keys survive.
    for (const k of SCANO_KEYS) if (!(k in look.params) && !locked[k]) delete merged[k];
    // #2770 OV1: same reset for the overlap mode — overprint is the dealt
    // Look's alone; a leaked 'overprint' on a dark ground is a dead frame.
    for (const k of [...OVERLAP_KEYS, ...POLES_KEYS, ...DRIP_KEYS])
      if (!(k in look.params) && !locked[k]) delete merged[k];
    // #2102, completed on the deal road: accumulation keys the dealt Look
    // does not declare return to defaults — applyPreset has always done
    // this; the sweep road missed it, so a dealt Look inherited the
    // previous Look's trail. Locked keys survive.
    for (const k of ACCUM_KEYS) if (!(k in look.params) && !locked[k]) merged[k] = DEFAULT_LAYOUT_PARAMS[k];
  }
  merged = withLayoutLaw(pinRollScope(merged, state.armedMode, state.armedMotion), locked);
  // START: OFF deals the pre-#1767 pool — one curated 4-shape set — instead of a library pool (kineticScope.mjs)
  const pool =
    poolKind === 'sets' && sets.length
      ? { ids: [...sets[pickIndex(rng, sets.length)]], coherent: false }
      : dealPoolFor(records, rng, {
          ...(look || {}),
          // #1944 — the artist's standing triad wins; otherwise the Look's own kits; otherwise today's deal
          kits: Array.isArray(state.kitTriad) && state.kitTriad.length ? state.kitTriad : look && look.kits,
          kitContext,
          lean: dealLean, // teamLab TL7.2 (#2750): the season's content lean; null = the deal as before
        });
  // #2108 — the CONSTRUCTS gate: on, the style in play's house constructs lead the pool (engine/constructLead.js).
  // Off, this is skipped and the deal is exactly as it was.
  // The library cut applies to a curated set too: complex assets are never dealt with the gate on.
  const poolIds = state.constructLead
    ? leadWithConstructs(
        pool.ids.filter((id) => !isComplexAsset(id)),
        look?.styles?.[0] ?? null,
        look?.id || 'standing',
      )
    : pool.ids;
  return {
    layoutParams: validateLayoutParams(merged).params, // #1550: rolled values land through the validating door
    enabledAssets: poolToEnabled(poolIds),
    lookId: look ? look.id : null,
    coherent: pool.coherent,
    ...(pool.notes && pool.notes.length ? { kitNotes: pool.notes } : {}), // #1944: a kit that dealt nothing is named
  };
}

/**
 * VOICE pass. Returns { layoutParams, paletteId, paletteOverrides, voiceId }.
 * Moves: the motion keys + the palette, and the ACCUM keys only when the voice declares accumulation. Composition,
 * structure and the asset pool hold — the look owns them.
 */
export function voicePass(state, rng, { deck = VOICE_DECK } = {}) {
  const lp = state.layoutParams || {};
  const locked = state.lockedParams || {};
  // a voice whose sky is the one already up would read as no costume change: deal from the others when there are any
  const fresh = deck.filter((v) => !(state.paletteOverrides == null && v.def.paletteId === state.paletteId));
  const voice = pickOther(fresh.length ? fresh : deck, state.kineticVoiceId, rng);
  const st = resolveVoiceState(voice.def); // validated costume (glow clamped to the slider's own cap)
  const merged = { ...lp };
  for (const k of MOTION_KEYS) if (st.params[k] !== undefined && !locked[k]) merged[k] = st.params[k];
  if (voice.accumulation) {
    for (const k of ACCUM_KEYS) if (voice.def.params[k] !== undefined && !locked[k]) merged[k] = st.params[k];
  }
  const pinned = pinRollScope(merged, null, state.armedMotion); // the armed MOTION wins over the voice's motion
  const catalog = voice.def.paletteId && getCatalogPalette(voice.def.paletteId);
  return {
    layoutParams: validateLayoutParams(pinned).params,
    paletteId: catalog ? voice.def.paletteId : state.paletteId,
    paletteOverrides: catalog ? null : { bg: st.palette.bg, ink: st.palette.ink, swatches: [...st.palette.swatches] },
    voiceId: voice.id,
  };
}

const step = (spec) => (spec.int ? 1 : spec.dec != null ? 10 ** -spec.dec : 0);
const ranges = (spec) => (spec.pair ? spec.pair : [[spec.lo, spec.hi]]);
/**
 * A key whose smallest possible move (one integer / one rounding step) is already bigger than the cap can never be
 * nudged by a small percentage — at the calm spread zTiers (1 step = 11% of its range) and damping (12.5%) sit out
 * the curator pass; a hot run's wider spread (#2452) admits them, because at that spread their smallest move fits.
 */
export function nudgeFits(key, spread = NUDGE_SPREAD) {
  const spec = REFINE_RANGES[key];
  return !!spec && ranges(spec).every(([lo, hi]) => step(spec) <= spread * (hi - lo));
}

/** The cap, exactly: each element moved ≤ spread of its dice range, plus half the key's rounding step. */
export function nudgeWithinCap(key, from, to, spread = NUDGE_SPREAD) {
  const spec = REFINE_RANGES[key];
  if (!spec) return false;
  const a = spec.pair ? from : [from];
  const b = spec.pair ? to : [to];
  return ranges(spec).every(([lo, hi], i) => Math.abs(b[i] - a[i]) <= spread * (hi - lo) + step(spec) / 2 + 1e-9);
}

/** The keys the curator may nudge right now: dice-rollable, fine-grained enough, unlocked, not armed, usable. */
export function nudgeableKeys(state, spread = NUDGE_SPREAD) {
  const lp = state.layoutParams || {};
  const locked = state.lockedParams || {};
  return RANDOMIZABLE_KEYS.filter((k) => {
    if (locked[k] || !nudgeFits(k, spread)) return false;
    if (state.armedMotion && MOTION_KEYS.includes(k)) return false;
    const v = lp[k];
    return Number.isFinite(v) || (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite));
  });
}

/**
 * CURATOR pass. `pick` is curate.js's pickCurated (injected so the pure module stays engine-free).
 * Returns { layoutParams, moves: [{ key, from, to }], index } — or { layoutParams: null, moves: [], index } when the
 * curator keeps the piece as it stands (index 0) or nothing is nudgeable: the pass can pass.
 *
 * #2452 — `heat` is the run's standing heat (the button publishes it; the store action reads it in). The
 * nudge spread scales with it (nudgeSpreadForHeat), and at/above the CHAOS line the curator may NOT keep:
 * if the weighed pick is the standing piece, the nudged candidates are weighed again without it, and the
 * landed nudge is guaranteed real (a weighed candidate that rounds to no move falls through to the first
 * candidate that moves). Nothing nudgeable is still a pass — there is nothing lawful to move.
 */
export function curatorPass(state, curator, rng, pick, { heat = 0 } = {}) {
  const lp = state.layoutParams || {};
  const spread = nudgeSpreadForHeat(heat);
  const keys = nudgeableKeys(state, spread);
  if (!keys.length) return { layoutParams: null, moves: [], index: 0 };
  const candidates = [{ ...lp }];
  for (let n = 1; n < NUDGE_CANDIDATES; n++) {
    const rp = { ...lp };
    const left = [...keys];
    const m = 1 + pickIndex(rng, Math.min(NUDGE_MAX_KEYS, left.length));
    for (let i = 0; i < m; i++) {
      const k = left.splice(pickIndex(rng, left.length), 1)[0];
      rp[k] = mutateKey(k, lp[k], rng, spread);
    }
    candidates.push(rp);
  }
  const opts = { refine: true, layers: state.layers, scene: liveScene(state) }; // #2707/#2709: the standing scene
  let { index } = pick(candidates, curator, rng, opts);
  const hot = heat >= KINETIC_CHAOS_HEAT;
  if (hot && !(index > 0) && candidates.length > 1) {
    // the keep is not on the table at this heat: weigh the nudges alone
    const sub = pick(candidates.slice(1), curator, rng, opts);
    index = (Number.isInteger(sub?.index) && sub.index >= 0 && sub.index < candidates.length - 1 ? sub.index : 0) + 1;
  }
  if (!(index > 0)) return { layoutParams: null, moves: [], index: Math.max(0, index | 0) };
  let landed = validateLayoutParams(candidates[index]).params;
  let moves = paramDiff(lp, landed).map((key) => ({ key, from: lp[key], to: landed[key] }));
  if (hot && !moves.length) {
    // the weighed nudge rounded to nothing: a hot press still lands — take the first candidate that moves
    for (let i = 1; i < candidates.length && !moves.length; i++) {
      const alt = validateLayoutParams(candidates[i]).params;
      const altMoves = paramDiff(lp, alt).map((key) => ({ key, from: lp[key], to: alt[key] }));
      if (altMoves.length) {
        landed = alt;
        moves = altMoves;
        index = i;
      }
    }
  }
  return moves.length ? { layoutParams: landed, moves, index } : { layoutParams: null, moves: [], index };
}
