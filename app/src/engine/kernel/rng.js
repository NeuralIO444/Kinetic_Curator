// Kernel K0 — channel RNG + index-stable unit floats (#58)
// Pure; no React. Channels isolate geometry / attributes / assets / color.

import { mkRng } from '../prng.js';

/** Channel ids (mix into hash). */
export const CH = Object.freeze({
  dens: 1,
  geo: 2,
  attr: 3,
  asset: 4,
  color: 5,
  noise: 6,
  dyn: 7,
  curate: 8,
});

/**
 * Sub-seed offset groups (#305). Each channel belongs to exactly one stream
 * a performer can re-roll independently of the master seed:
 *   spatial — dens/geo/attr placement channels, the dyn (swarm motion)
 *             channel, and the named density-field channels ('field', 'ca')
 *   color   — the colour channel
 *   asset   — the asset-pick channel
 *   noise   — the fBm displacement noise channel
 */
export const SEED_OFFSET_GROUPS = Object.freeze(['spatial', 'color', 'asset', 'noise']);

/** The identity offsets: every stream locked to the master seed. */
export function defaultSeedOffsets() {
  return { spatial: 0, color: 0, asset: 0, noise: 0 };
}

/**
 * Normalize a raw offsets object (saved state / project document). Unknown
 * keys are dropped; missing or non-numeric values become 0; values are
 * coerced to uint32 so the hash mix stays well-defined. The store keeps
 * these under the key `seedOffsets` exactly (#307 reads
 * `state.seedOffsets ?? {}`).
 */
export function normalizeSeedOffsets(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const g of SEED_OFFSET_GROUPS) {
    const v = Number(o[g]);
    out[g] = Number.isFinite(v) ? v >>> 0 : 0;
  }
  return out;
}

/**
 * #305 — the scalar seed a stream's scalar consumers initialize from (the
 * flow-field noise behind swarms and fBm displacement). A zero/missing noise
 * offset returns exactly the old `seed || 444` expression — bit-identical to
 * every existing seed; a non-zero offset derives deterministically from the
 * noise channel hash, so mutating the noise stream re-rolls the field while
 * the other streams stay locked.
 */
export function noiseSeedFor(seed, seedOffsets) {
  const offs = normalizeSeedOffsets(seedOffsets);
  if (!offs.noise) return seed || 444;
  return hashU32(seed >>> 0, CH.noise, 0, offs);
}

/**
 * Avalanche mix → uint32.
 * String channels are hashed to a stable uint32 first: the old
 * `channel | 0` coerced every string to 0, so the documented 'field' and
 * 'ca' sampling channels produced *identical* point streams and the
 * channel isolation this module promises was silently defeated.
 * Numeric channels (CH.*) are untouched — their streams are bit-identical.
 * @param {number} seed
 * @param {number|string} channel
 * @param {number} [index=0]
 * @param {{spatial:number,color:number,asset:number,noise:number}|null} [offsets=null]
 *   Per-stream seed offsets (#305). Mixed into the pre-avalanche hash; a
 *   zero/missing offset is the identity, so existing seeds are bit-identical.
 */
export function hashU32(seed, channel, index = 0, offsets = null) {
  const ch = resolveChannel(channel);
  const off = offsetForChannel(ch, offsets);
  let h = (seed | 0) ^ Math.imul(ch, 0x9e3779b9) ^ Math.imul(index | 0, 0x85ebca6b) ^ Math.imul(off, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h = (h ^ (h >>> 16)) >>> 0;
  return h || 1;
}

/**
 * K2 slice 2 (#2187) — the pre-avalanche word of hashU32 for (seed, channel) with no seed offsets, i.e. everything in the
 * hash that does not depend on the index: hashU32(seed, channel, i) = avalanche(base ^ imul(i, 0x85ebca6b)). A GPU kernel
 * takes this as one uniform and runs the same integer avalanche per cell, so its draws are bit-identical to hashU32's.
 */
export function hashBase(seed, channel) {
  return ((seed | 0) ^ Math.imul(resolveChannel(channel), 0x9e3779b9)) >>> 0;
}

/** FNV-1a → uint32: stable string→channel mix. */
function hashChannel(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * #1238 — test-only observation of string channels. `null` in production:
 * the string path behaves exactly as before (pure, no side effects). The
 * rng selfcheck installs an observer, exercises the kernel's string-channel
 * paths, then asserts every observed name is registered in
 * STRING_CHANNEL_GROUPS — so a future sampler that hashes an unregistered
 * channel fails CI instead of silently locking to offset 0 (the old
 * 'field'/'ca' identical-streams bug class).
 */
let stringChannelObserver = null;

/** Record a string channel name when an observer is installed. */
function resolveChannel(channel) {
  if (typeof channel === 'number') return channel | 0;
  const name = String(channel);
  if (stringChannelObserver) stringChannelObserver.add(name);
  return hashChannel(name);
}

/**
 * #1238 — start recording every string channel name passed to the hash
 * functions. Returns the live set; pass it back to
 * endStringChannelObservation to stop and collect. Selfcheck-only.
 */
export function startStringChannelObservation() {
  stringChannelObserver = new Set();
  return stringChannelObserver;
}

/**
 * #1238 — stop recording; returns the recorded names, sorted.
 * Selfcheck-only.
 */
export function endStringChannelObservation() {
  const names = stringChannelObserver ? [...stringChannelObserver].sort() : [];
  stringChannelObserver = null;
  return names;
}

/**
 * Channel → sub-seed stream (#305). Channels not listed here stay locked to
 * the master seed (offset 0). The named density-sampling channels ('field',
 * 'ca') place points, so they ride the spatial stream.
 */
/** Named (string) sampling channels → seed-offset group.
 *  Add new density/sampler channels here so they pick up the spatial stream
 *  (or another group) instead of silently locking to offset 0. */
export const STRING_CHANNEL_GROUPS = Object.freeze({
  field: 'spatial',
  ca: 'spatial',
  // Audit fix 1 — the CA grid's initial fill (engine/ca-engine.js) is placement: a fresh
  // grid is dealt from the take seed, so it rides the spatial stream on its own channel
  // (distinct from the 'ca' sampler stream, which reads the dealt grid to place points).
  'ca-grid': 'spatial',
  // #587 — the Voronoi mask places points, so it rides the spatial stream:
  // re-rolling SPATIAL must move the veins, and re-rolling colour must not.
  voronoi: 'spatial',
  // #1193 — the Poisson-disc scatter places points, so it rides the spatial
  // stream too: re-rolling SPATIAL re-rolls the scatter, colour must not.
  poisson: 'spatial',
  // #1206 — a creature's parts scattered on a surface (hierarchy.js) are placement: the spatial stream.
  hierarchy: 'spatial',
  // ARRANGE (engine/arrange.mjs, #3023) — which mark stands where: a new cast arranges anew, a new colour does not.
  arrange: 'asset',
  // Phase 2 S1 — a creature's skeleton (engine/skeleton.js) is placement: its seeded bone jitter rides the
  // spatial stream, so re-rolling SPATIAL re-grows the frame and colour never does.
  skeleton: 'spatial',
  // Phase 2 S8 — the glitch's corruption (engine/glitch.js) displaces a creature's material, so its seeded
  // per-frame draws ride the spatial stream too: re-rolling SPATIAL re-rolls the corruption pattern, and
  // re-rolling colour never does (the channel split derives from the item's own colours, not a choice).
  glitch: 'spatial',
  // #1194 — the Gaussian mixture places points, so it rides the spatial stream too.
  gaussian: 'spatial',
  // #1195 — circle packing places points on the spatial stream.
  circlepack: 'spatial',
  // #2980 — where the first mark stands on the shape's outline (FILL) is placement: the spatial stream.
  fill: 'spatial',
  // #1196 — true Voronoi cells place points, so they ride the spatial stream.
  'voronoi-cells': 'spatial',
  // #720 — the DLA/Eden aggregate places points, so it rides the spatial
  // stream too: re-rolling SPATIAL regrows the organism, colour must not.
  growth: 'spatial',
  // #1200 — attractor points and hero selection place/break placement, so
  // both ride the spatial stream: re-rolling spatial moves the pools and
  // the heroes; re-rolling colour must not.
  attractor: 'spatial',
  poles: 'spatial',
  hero: 'spatial',
  // #1183 palette snap — which marks take the tile's colours is a COLOUR decision: re-rolling colour reshuffles
  // the snapped set, re-rolling spatial does not.
  snap: 'color',
  // #1365 — which of a persona's three palettes explore deals: a COLOUR decision.
  paletteFamily: 'color',
  // The colour field's points (kernel/color/colorField.js): a COLOUR decision, so re-rolling spatial never moves them.
  colorfield: 'color',
  // Audit fix 3c — buildHarmony's per-slot jitter is dealt from (baseHex, scheme) on this
  // channel when no rng is injected: a COLOUR decision (re-rolling colour may re-deal the
  // jitter, spatial never does). buildHarmony passes no offsets, so the group offset is
  // the identity for its draws.
  harmony: 'color',
  // #1917 — the Director's FIELD poet deal (curator/director.js) is dealt per
  // Director tick off a construction-fixed seed, accompanying the curate
  // press: a SPATIAL decision. The Director passes no offsets, so the group
  // offset is the identity for its draws; the registration keeps the name
  // accounted for (the #1238 rule).
  'field-deal': 'spatial',
  // #1923 — DISH LIFE's random test/seed fill (engine/dishLife.mjs seedRandom) is placement: the spatial
  // stream. The rule itself draws nothing, so a culture is a pure function of its seeded grid.
  'dish-life': 'spatial',
  // #1997 — the ferrofluid's inoculation deal (engine/dishFluid.mjs createFluid) is placement:
  // the spatial stream. The step itself draws nothing, so a fluid is a pure function of its
  // seeded grid and stamped inputs.
  'dish-fluid': 'spatial',
  // #1997 — the fluid's bias on the culture's births (engine/dishFluidCouple.mjs) is a spatial
  // decision dealt per cell per generation, like the seed fill above.
  'dish-fluid-birth': 'spatial',
  // #2108 — the construct assembler's deal (engine/constructAssembler.js): which of a style's primitives
  // join, where, at what turn and scale. A construct is a shape, so the deal is an ASSET decision. The
  // assembler passes no offsets, so the group offset is the identity for its draws; its own channel keeps
  // a construct deal from re-keying a creature deal that shares the seed.
  construct: 'asset',
  // #2328 — a gait wearer's phase (engine/gait.js gaitPhase): one draw per wearer, a motion decision, so it rides
  // the noise stream; re-rolling colour or placement never moves a gait.
  gait: 'noise',
  // GARDEN GD0 (#2836) — every GARDEN draw (engine/garden.js gardenDraw): motion decisions, so the noise stream; re-rolling
  // colour or placement never re-deals the garden.
  garden: 'noise',
  // #2330 — a gait break-up's drift heading per piece (engine/gaitBreakup.js): a motion decision, so the noise stream
  // too; re-rolling colour or placement never changes how a construct scatters.
  'gait-scatter': 'noise',
  // teamLab TL3.3 (#2741) — which kind a touched citizen regrows as is an ASSET choice: re-rolling ASSET re-deals it.
  'lifecycle-kind': 'asset',
  // #2387 — the band's draws (personas/band.mjs): who solos, whether a call is traded, each answerer's verdict. A
  // decision about motion, not placement or colour, so it rides the noise stream like the gait. band.mjs passes no
  // offsets, so the group offset is the identity for its draws; the registration keeps the name accounted for (#1238).
  band: 'noise',
  // #2389 — the beat composer's mutations (curator/beatLibrary.js composePattern): which steps of a pattern she varies,
  // inside its vibe. A rhythm decision (motion), so the noise stream; no offsets are passed (identity), and the
  // composer only runs while the band is on, so no existing draw moves.
  'beat-compose': 'noise',
  // CULTURE Phase 5A — the Lab's cast (engine/cultureLab.mjs): where each citizen enters the dish, its heading and its
  // body's scale. Placement, so the spatial stream. The Lab passes no offsets (identity); it only runs behind the
  // cultureDish gate, so no existing draw moves.
  'culture-cast': 'spatial',
  // CULTURE Phase 5A — DAVIS's recipe deal (engine/cultureLab.mjs): each dial's lean and the stroke's birth phase. A
  // motion decision, so the noise stream, like the gait; no offsets are passed (identity).
  'culture-recipe': 'noise',
  // CULTURE Phase 5A — the wander drive (engine/cultureMotion.mjs): a citizen's seeded drift, a motion decision on the
  // noise stream; no offsets are passed (identity).
  'culture-wander': 'noise',
  // CULTURE Phase 5C — KINETIC's measure genes for a linkage body (engine/cultureLab.mjs): each of the thirteen Jansen
  // measures leaned off the wild type. The body's build, like its scale on 'culture-cast' — but a channel of its own,
  // so the dish and moth casts' draws do not move; spatial, the build's stream. No offsets are passed (identity).
  'culture-linkage': 'spatial',
  // CULTURE Phase 6A — where a beat lands in the dish as a morsel (engine/cultureEcology.mjs landCultureMorsel): placement,
  // so the spatial stream, keyed by the morsel's serial at the world seed. A channel of its own, so no cast, recipe,
  // wander or linkage draw moves; it only runs behind the cultureDish gate. No offsets are passed (identity).
  'culture-morsel': 'spatial',
  // CULTURE Phase 6B — a bred child's deal (engine/cultureBreed.mjs cultureBabyPreview): the per-part coin flips (which
  // parent each part's look and size come from), the linkage's flip, the stroke's birth phase and the heading it is born
  // facing, keyed by the birth's serial at the world seed. A body's build, like 'culture-linkage', so the spatial stream; a
  // channel of its own, so no cast, recipe, wander, linkage or morsel draw moves; behind the gate. No offsets (identity).
  'culture-breed': 'spatial',
  // Casting C2 (#2597) — who the casting step casts as a hero (engine/castStage.js): a shape decision, so the ASSET
  // stream, like the construct deal. Spots spend no draw (a greedy pass over the spatial stream's own points). A
  // channel of its own, so no mark's pick moves; nothing calls it until CAST is wired (C3/C4).
  cast: 'asset',
});

const OFFSET_GROUP_OF = new Map([
  [CH.dens, 'spatial'],
  [CH.geo, 'spatial'],
  [CH.attr, 'spatial'],
  [CH.dyn, 'spatial'],
  [CH.curate, 'spatial'],
  [CH.asset, 'asset'],
  [CH.color, 'color'],
  [CH.noise, 'noise'],
  ...Object.entries(STRING_CHANNEL_GROUPS).map(([name, group]) => [hashChannel(name), group]),
]);

/**
 * The numeric offset mixed into one channel's hash. Takes the already
 * hash-resolved channel id. Returns 0 (the identity) when offsets are
 * missing, the channel has no group, or the group's offset is 0/missing.
 */
function offsetForChannel(ch, offsets) {
  if (!offsets) return 0;
  const group = OFFSET_GROUP_OF.get(ch);
  if (!group) return 0;
  const v = Number(offsets[group]);
  return Number.isFinite(v) ? v >>> 0 : 0;
}

/**
 * Public form of offsetForChannel: takes the (number|string) channel.
 * @returns {number} the uint32 offset (0 = identity)
 */
export function channelSeedOffset(channel, offsets) {
  return offsetForChannel(resolveChannel(channel), offsets);
}

/** Uniform [0, 1). */
export function hashU01(seed, channel, index = 0, offsets = null) {
  return hashU32(seed, channel, index, offsets) / 0x100000000;
}

/**
 * Sequential PRNG dedicated to one (seed, channel, index) — for mode fns
 * that call rng() several times per placement without leaking across indices.
 */
export function rngForIndex(seed, channel, index, offsets = null) {
  return mkRng(hashU32(seed, channel, index, offsets));
}

/**
 * #1250 — scratch stream: one reseedable RNG object for a whole placement
 * call, replacing the per-point `rngForIndex` allocation in hot samplers
 * (`ca` / `voronoi` / `sampleFieldPoint`).
 *
 * `reseed(seed, channel, index, offsets)` reseeds the internal state with
 * exactly the hash `rngForIndex` uses, so the `draw` sequence after
 * reseeding is bit-identical to a fresh
 * `rngForIndex(seed, channel, index, offsets)`. The hoist only saves
 * allocation — the sequence math is unchanged.
 *
 * HARD RULE: reseed per index before drawing. Consuming one stream across
 * indices without reseeding draws in a different order and breaks
 * index-stable placement (the `rngForIndex` contract is "pure hash to a
 * fresh stream" — never a shared sequential stream).
 *
 * The stream is NOT shared across placement calls: `computeGeometrySoA`
 * creates one per call and it is never stored, so concurrent callers
 * cannot stomp each other.
 */
export function makeScratchStream() {
  let s = 1;
  const stream = {
    /** One unit draw — the mkRng xorshift32 step, verbatim. */
    draw() {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      const v = (s >>> 0) / 0xffffffff;
      // Same 1.0 clamp as mkRng (see prng.js): Math.floor(rng() * len) would
      // otherwise index one past the end.
      return v === 1 ? 1 - Number.EPSILON : v;
    },
    /** Reseed to (seed, channel, index): same state as rngForIndex. */
    reseed(seed, channel, index, offsets = null) {
      s = hashU32(seed, channel, index, offsets) | 0 || 1;
      return stream;
    },
  };
  return stream;
}

/** Sequential stream for a whole channel (no index) — rare; prefer index-stable. */
export function rngForChannel(seed, channel, offsets = null) {
  return mkRng(hashU32(seed, channel, 0, offsets));
}

/**
 * Index-stable weighted pick (does not advance a shared stream).
 * @param {Array} assets
 * @param {number[]} weights
 * @param {number} totalWeight
 * @param {number} seed
 * @param {number} index
 * @param {{spatial:number,color:number,asset:number,noise:number}|null} [offsets=null]
 */
export function pickWeightedIndexStable(assets, weights, totalWeight, seed, index, offsets = null) {
  if (!assets.length) return null;
  let r = hashU01(seed, CH.asset, index, offsets) * totalWeight;
  for (let i = 0; i < assets.length; i++) {
    r -= weights[i];
    if (r <= 0) return assets[i];
  }
  return assets[assets.length - 1];
}

/**
 * Index-stable unit stream for color strategies that need multiple draws.
 * draw 0,1,2… via hashU01(seed, CH.color, index * 8 + k)
 */
export function colorRngForIndex(seed, index, offsets = null) {
  let k = 0;
  return () => hashU01(seed, CH.color, index * 8 + k++, offsets);
}
