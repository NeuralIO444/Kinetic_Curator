// engine/garden.js — GARDEN GD0 (#2836, spec docs/design/garden-spec.md §2): the `kc-behave/1` record.
//
// teamLab owns the world, Davis owns the moves (G1). A behaviour is one of the families (G2 — oscillators, follow,
// layout morphs; the family table stays OPEN, so WEAVE's `weave` (#2903, Choice C-F) joins as one more entry, never a
// rewrite). This module is the record and nothing else: the sanitizer (the door), the content id, the bank, the pool
// derivation (Canon style, cast role) with stable pool ids, the seeded `garden` channel, and the `garden` take stamp.
// NOTHING ON STAGE READS IT (GD1 #2837 puts oscillators on stage). Pure: no clock, no Math.random, no store, no GL.
import { hashU01 } from './kernel/rng.js';
import { canonicalJson } from './gait.js';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';

export const BEHAVE_KIND = 'kc-behave/1';
/** The registered string channel every GARDEN draw rides (kernel/rng.js STRING_CHANNEL_GROUPS, the noise stream). */
export const GARDEN_CHANNEL = 'garden';
export const MAX_BEHAVE_RECORDS = 64;

// ── the laws a record obeys (G3, G13) ─────────────────────────────────────────────────────────────────────────────
/** G3 — wild in shape, slow in time: every period is at least one beat. */
export const MIN_PERIOD_BEATS = 1;
export const MAX_PERIOD_BEATS = 64;
/** G13 — rounded edges: a square or saw edge eases over at least an eighth of a beat. */
export const MIN_EDGE_BEATS = 0.125;
export const WAVES = Object.freeze(['sine', 'triangle', 'square', 'saw']);
export const SPREAD_BY = Object.freeze(['centre-distance', 'index']);
/**
 * The oscillator channels and each one's amount range (Choices for Matt — units are modest defaults):
 *   x, y   fractions of the mark's own box (1 = one box width)       0..2
 *   rot    degrees                                                    0..180
 *   scale  a fraction of the mark's scale (0.2 = ±20%)                0..1
 *   hue    degrees around the palette wheel                           0..180
 *   alpha  a fraction of the mark's opacity                           0..1
 */
export const TARGET_RANGES = Object.freeze({ x: 2, y: 2, rot: 180, scale: 1, hue: 180, alpha: 1 });
export const LEADER_PATHS = Object.freeze(['wander', 'orbit', 'lissajous']); // G14: the leader wanders on a slow path
export const MORPH_LAYOUTS = Object.freeze(['grid', 'circle', 'spiral', 'scatter']); // G10
/** G12 — every phrase ends home: out + hold + back fits one phrase (4 bars of 4). */
export const PHRASE_BEATS = 16;

const NAME_MAX = 40;
const BEHAVE_ID_RE = /^behave:[0-9a-f]{16}$/;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r4 = (n) => Math.round(n * 10000) / 10000;
const beats = (v, lo, hi, dflt) => (fin(v) ? r4(clamp(v, lo, hi)) : dflt);

// ── the families (an OPEN table: a new family is one more entry) ─────────────────────────────────────────────────
function sanitizeTargets(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [ch, max] of Object.entries(TARGET_RANGES)) {
    const v = fin(raw[ch]) ? r4(clamp(raw[ch], 0, max)) : 0;
    if (v > 0) out[ch] = v; // a channel that clamps to nothing moves nothing, so it is not carried
  }
  return out;
}
function sanitizeSpread(raw) {
  const s = isObj(raw) ? raw : {};
  return { by: SPREAD_BY.includes(s.by) ? s.by : SPREAD_BY[0], beats: beats(s.beats, 0, PHRASE_BEATS, 1) };
}
function sanitizeWave(raw) {
  return {
    wave: WAVES.includes(raw.wave) ? raw.wave : WAVES[0],
    edgeBeats: beats(raw.edgeBeats, MIN_EDGE_BEATS, 4, MIN_EDGE_BEATS),
    periodBeats: beats(raw.periodBeats, MIN_PERIOD_BEATS, MAX_PERIOD_BEATS, 4),
    spread: sanitizeSpread(raw.spread),
  };
}
/** Each family's body: what its record carries beyond kind / name / canon / family. */
export const BEHAVE_FAMILIES = Object.freeze({
  oscillate: (raw) => {
    const targets = sanitizeTargets(raw.targets);
    return Object.keys(targets).length ? { targets, ...sanitizeWave(raw) } : null; // an oscillator that moves nothing is not one
  },
  follow: (raw) => {
    const f = isObj(raw.follow) ? raw.follow : {};
    return {
      ...sanitizeWave(raw),
      follow: {
        leaderPath: LEADER_PATHS.includes(f.leaderPath) ? f.leaderPath : LEADER_PATHS[0],
        lagBeats: beats(f.lagBeats, 0, 8, 1),
        homeSpring: fin(f.homeSpring) ? r4(clamp(f.homeSpring, 0, 1)) : 0.5,
      },
    };
  },
  morph: (raw) => {
    const m = isObj(raw.morph) ? raw.morph : {};
    let out = beats(m.outBeats, MIN_PERIOD_BEATS, PHRASE_BEATS, 4);
    let hold = beats(m.holdBeats, 0, PHRASE_BEATS, 4);
    let back = beats(m.backBeats, MIN_PERIOD_BEATS, PHRASE_BEATS, 4);
    // G12: the trip fits the phrase — over-long, hold gives way first, then out and back share what is left
    if (out + hold + back > PHRASE_BEATS) hold = r4(Math.max(0, PHRASE_BEATS - out - back));
    if (out + back > PHRASE_BEATS) {
      out = r4(PHRASE_BEATS / 2);
      back = r4(PHRASE_BEATS / 2);
      hold = 0;
    }
    return {
      morph: {
        layout: MORPH_LAYOUTS.includes(m.layout) ? m.layout : MORPH_LAYOUTS[0],
        outBeats: out,
        holdBeats: hold,
        backBeats: back,
      },
    };
  },
  // WEAVE (#2903, Choice C-F): strands cross in paint order. span = the front's trip from the stage centre to its corner,
  // edge = one strand's slide over or under. The bounds keep every pass inside its phrase, a late start included.
  weave: (raw) => {
    const w = isObj(raw.weave) ? raw.weave : {};
    return { weave: { spanBeats: beats(w.spanBeats, 1, 4, 4), edgeBeats: beats(w.edgeBeats, MIN_EDGE_BEATS, 3, 2) } };
  },
});
export const BEHAVE_FAMILY_IDS = Object.freeze(Object.keys(BEHAVE_FAMILIES));

// ── the content id ──────────────────────────────────────────────────────────────────────────────────────────────
const FNV64_OFFSET = 0xcbf29ce484222325n;
const FNV64_PRIME = 0x100000001b3n;
const MASK64 = 0xffffffffffffffffn;
function fnv64(str) {
  let h = FNV64_OFFSET;
  for (let i = 0; i < str.length; i++) {
    h ^= BigInt(str.charCodeAt(i));
    h = (h * FNV64_PRIME) & MASK64;
  }
  return h.toString(16).padStart(16, '0');
}
/** The content id: everything but the id, canonically (the gait door's law). Same behaviour, same id. */
export function behaveIdFor(rec) {
  const body = isObj(rec) ? { ...rec } : {};
  delete body.id;
  return `behave:${fnv64(canonicalJson(body))}`;
}

// ── the door ────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Validate one behaviour: a normalized copy with only known fields and its id recomputed, or null when it is not one
 * (wrong kind, no name, an unknown family, an oscillator that moves nothing). Inside a record the door is forgiving
 * (an out-of-range value clamps, an unknown enum defaults), so an older or hand-edited record loads as the nearest
 * honest behaviour; the id is ALWAYS recomputed.
 */
export function sanitizeBehave(raw) {
  if (!isObj(raw) || raw.kind !== BEHAVE_KIND) return null;
  if (typeof raw.name !== 'string' || !raw.name.trim()) return null;
  const family = Object.prototype.hasOwnProperty.call(BEHAVE_FAMILIES, raw.family) ? raw.family : null;
  if (!family) return null;
  const fam = BEHAVE_FAMILIES[family](raw);
  if (!fam) return null;
  const body = {
    kind: BEHAVE_KIND,
    name: raw.name.trim().slice(0, NAME_MAX),
    canon: typeof raw.canon === 'string' && CANON_STYLE_IDS.includes(raw.canon) ? raw.canon : null,
    parent: typeof raw.parent === 'string' && BEHAVE_ID_RE.test(raw.parent) ? raw.parent : null,
    family,
    ...fam,
  };
  return { id: behaveIdFor(body), ...body };
}
/** A list of behaviours: each re-validated, de-duplicated by id (first wins), capped (newest kept). */
export function sanitizeBehaveRecords(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const r of raw) {
    const b = sanitizeBehave(r);
    if (!b || seen.has(b.id)) continue;
    seen.add(b.id);
    out.push(b);
  }
  return out.slice(-MAX_BEHAVE_RECORDS);
}
/** Bank one behaviour: the new list, or the SAME list when nothing changes (not a behaviour, or already banked). */
export function bankBehaveRecord(bank, rec) {
  const cur = Array.isArray(bank) ? bank : [];
  const b = sanitizeBehave(rec);
  if (!b || cur.some((r) => r && r.id === b.id)) return cur;
  return [...cur, b].slice(-MAX_BEHAVE_RECORDS);
}

// ── pools (G4) ──────────────────────────────────────────────────────────────────────────────────────────────────
export const CAST_POOL_ROLES = Object.freeze(['lead', 'supporting', 'ground']);
/** A pool's stable id: by Canon style, or by cast role. Locks and the take log name pools by it. */
export const stylePoolId = (style) => `pool:style:${style}`;
export const rolePoolId = (role) => `pool:role:${role}`;
/** The cast role a stage item stands in: the lead hero, a supporting hero, or the ground (every other mark). */
export function castRoleOf(item) {
  if (item && item.castLead === true) return 'lead';
  if (item && item.castSlot !== undefined && item.castSlot !== null) return 'supporting';
  return 'ground';
}
/**
 * The frame's pools, derived from the stage: every item joins its Canon style's pool and its cast role's pool.
 * `styleOf(item)` names the item's Canon style (the caller reads it off the asset — data/assetStyle.js assetStyle);
 * an item with no key or an unknown style joins no style pool. Members are item keys, sorted, so a pool is the same
 * set however the stage was ordered; pools come back sorted by id. Pure.
 * @returns {Array<{ id: string, by: 'style'|'role', name: string, members: string[] }>}
 */
export function gardenPools(items, styleOf) {
  const pools = new Map();
  const join = (id, by, name, key) => {
    if (!pools.has(id)) pools.set(id, { id, by, name, members: [] });
    pools.get(id).members.push(key);
  };
  for (const it of Array.isArray(items) ? items : []) {
    if (!it || typeof it.key !== 'string') continue;
    const style = typeof styleOf === 'function' ? styleOf(it) : null;
    if (CANON_STYLE_IDS.includes(style)) join(stylePoolId(style), 'style', style, it.key);
    const role = castRoleOf(it);
    join(rolePoolId(role), 'role', role, it.key);
  }
  return [...pools.values()]
    .map((p) => ({ ...p, members: [...new Set(p.members)].sort() }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

// ── the seeded draw ─────────────────────────────────────────────────────────────────────────────────────────────
/** A GARDEN draw in [0, 1): one per (seed, index) on the registered `garden` channel. No clock, no Math.random. */
export const gardenDraw = (seed, index = 0) => hashU01(seed >>> 0, GARDEN_CHANNEL, index >>> 0);

// ── the take stamp (§3: beside clockLaw and motionLaw; absent = off) ────────────────────────────────────────────
/** The newest GARDEN law this build knows. 0 = off (absent); GD1 (#2837) adds law 1, the garden on stage. */
/** 10 (#2986) = + the water's carry; and the trails' look back over a beat no longer restarts a mark's couplings. */
export const WATER_GARDEN_LAW = 10;
/** 11 (#2980) = + stacked waves: a slow wave swells an oscillator, or its top is cut flat (engine/gardenStack.mjs). */
export const STACK_GARDEN_LAW = 11;
/** 12 = one gentle breeze over the whole stage in place of the oscillators, the follow and the layout morph (engine/gardenBreeze.mjs). */
export const BREEZE_GARDEN_LAW = 12;
/** 13 = one idle motion: DRIFT, BREATH and LIFE are the breeze's own dials, and loudness lifts it (engine/gardenBreeze.mjs). */
export const IDLE_GARDEN_LAW = 13;
/** 14 = the wind reaches the flocks and the creatures of the dish, in place of a hover of their own (engine/choreo/flockWind.mjs). */
export const FLOCK_GARDEN_LAW = 14;
/** 15 = multi-channel per-mark beat mover on CHOREO's beat layer, replacing the uniform whole-canvas lift zoom (engine/choreo/beatPulse.mjs). */
export const BEAT_GARDEN_LAW = 15;
export const GARDEN_LAW_VERSION = 15; // GD2 (#2838): 2 = + follow; GD3 (#2839): 3 = + layout morphs; GD4 (#2840): 4 = + the QUEEN's taps; GD5 (#2841): 5 = + centre waves and lifecycle; GD6 (#2842): 6 = + trails and bloom tags; GD7 (#2843): 7 = + TASTE judge, LOIS damp, seasons, still; GD8 (#2844): 8 = + the governor's relax rung; WEAVE (#2903): 9 = + strands crossing in paint order
/** The law the stage runs: 0 until a slice puts the garden on stage, so no take claims motion it did not play. */
export const LIVE_GARDEN_LAW = 15;
/** The garden law WEAVE runs under (W11: the weave law rides the `garden` stamp). */
export const WEAVE_GARDEN_LAW = 9;
/** The garden law GD8's relax rung runs under (landing order). Bloom and trails shed under GD6's law. */
export const SHED_GARDEN_LAW = 8;
/** The garden law GD6's trails and bloom tags run under (landing order). */
export const TRAILS_GARDEN_LAW = 6;
export function isGardenLawVersion(v) {
  return Number.isInteger(v) && v >= 0 && v <= GARDEN_LAW_VERSION;
}
/** The take header fields for a GARDEN law: none for 0 (absent = off). */
export function gardenStamp(version = LIVE_GARDEN_LAW) {
  if (!isGardenLawVersion(version)) throw new Error(`garden ${String(version)} is not a known GARDEN law`);
  return version === 0 ? {} : { garden: version };
}
/** The take door (fail-closed): absent reads as 0 (off); a present stamp must be a stampable law — none yet. */
export function checkGardenStamp(garden) {
  if (garden === undefined) return 0;
  if (!isGardenLawVersion(garden) || garden === 0 || garden > LIVE_GARDEN_LAW)
    throw new Error(`garden ${JSON.stringify(garden)} is not a stampable GARDEN law`);
  return garden;
}
