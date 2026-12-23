// beatsLeans.mjs — #2709 (final half): the BEATS mood leans. What stands on the stage leans the Queen's beat shelf.
//
// The ruling (Matt, 2026-12-11, #2709 comment 7641590007 — drafted by Ember, approved family by family, no
// amendments): every content kind leans to one BEATS mood. The weights were already on record (2026-12-09):
// +0.1 per kind standing, +0.3 per mood match, as a scored input to the BEATS pattern choice (setLive.choosePattern).
//
// How the two weights combine (see docs/staging/agent2-2709-beats-leans.md):
//   a candidate pattern gains, for each DISTINCT mood it carries that at least one standing kind leans to,
//   0.3 (the mood match) + 0.1 × the number of standing kinds leaning to that mood —
//   and the total it gains is capped at +0.3 (Matt, 2026-12-11, #2709 comment 7644059052: a nudge, never a takeover).
// "Standing" is TASTE's reader: enabled counts as standing (#2709 comment 7644054338), so the creature citizen's
// moth and dish vote whenever it is enabled.
// A kind that is not standing votes nothing; a stage with no leanable kind standing adds exactly nothing, so the
// choice is the one it was before this slice.
//
// The shelf reads kinds as a mood input only; it never changes them (#2709 ruling, 2026-12-09). This module only
// reads: it names no new list (every kind comes from its family's shared list, through curator/contentFeatures.mjs,
// the same reader TASTE uses), writes nothing, keeps no state, and draws no dice. Pure: the same recorded stage gives
// the same votes, so a take replayed from its record leans the same way.
// Type is never a content kind — the poem system owns it.
import { contentNumerics, contentKindOfNumeric } from './contentFeatures.mjs';
import { PATTERN_TASTE_KINDS } from '../pattern/patternKinds.mjs';
import { CREATURE_KIND_VOCAB } from '../engine/creatureKinds.mjs';
import { BEAST_KIND_VOCAB } from '../engine/beastKinds.mjs';
import { MATH_KIND_VOCAB } from '../fx/mathKinds.mjs';
import { TRAIL_KIND_VOCAB } from '../engine/trailKinds.mjs';
import { FX_KIND_VOCAB } from '../fx/fxKinds.mjs';

/** The BEATS moods (the vibes the shelf's patterns carry), in a fixed order. */
export const BEATS_MOODS = Object.freeze(['drive', 'calm', 'sparse', 'shift', 'weird', 'lift']);

/** The ruled weights, in tenths so the sum stays exact: 3 tenths per mood match, 1 tenth per standing kind. */
export const LEAN_PER_MOOD = 0.3;
export const LEAN_PER_KIND = 0.1;
const MOOD_TENTHS = 3;
const KIND_TENTHS = 1;
/** The ruled cap on the total lean any pattern gains (#2709 comment 7644059052). */
export const LEAN_CAP = 0.3;
const CAP_TENTHS = 3;

// ── the ruled table, kind for kind (comment 7641590007) ─────────────────────────────────────────────────────────
// Spelled out, never generated, so the drift guard bites: a kind added to a shared list with no row here fails
// beatsLeans.selfcheck and must go back to Matt — it is never assigned a mood by the code.
export const KIND_MOOD = Object.freeze({
  creature: Object.freeze({ moth: 'lift', dish: 'calm', assembled: 'weird' }),
  beast: Object.freeze({ strandbeest: 'drive' }),
  // teamLab TL4.4 (#2745): the trail reads as a mood input only. Matt's 2026-12-11 map predates the trail kind, so this
  // row is the BUILDER'S DRAFT — a modest lean (the same +0.1 / +0.3, same cap) listed as a Choice for Matt to rule on.
  trail: Object.freeze({ line: 'shift' }),
  pattern: Object.freeze({
    QUILT: 'calm',
    TIDES: 'calm',
    GLYPH: 'weird',
    FIELD: 'sparse',
    REWRITE: 'shift',
    BLOCKS: 'drive',
    PICTURE: 'lift',
  }),
  math: Object.freeze({
    gain: 'drive',
    contrast: 'drive',
    lift: 'lift',
    saturate: 'lift',
    knee: 'calm',
    vignette: 'calm',
    threshold: 'sparse',
    levelsFixed: 'sparse',
    tempTint: 'shift',
    hueRotate: 'shift',
    quantize: 'weird',
    channelMix: 'weird',
  }),
  fx: Object.freeze({
    grade: 'calm',
    haze: 'calm',
    grain: 'calm',
    sharpen: 'drive',
    slice: 'drive',
    posterize: 'drive',
    halo: 'lift',
    bloom: 'lift', // #2736 — light added, like halo
    riso: 'lift',
    scanlines: 'sparse',
    dither: 'sparse',
    stipple: 'sparse',
    edge: 'sparse',
    displace: 'shift',
    gradientMap: 'shift',
    tear: 'shift',
    rgbSplit: 'weird',
    feedbackWarp: 'weird',
    invert: 'weird',
    solarize: 'weird',
  }),
});

/** Each family's shared list — the source the table must cover exactly. */
export const LEAN_FAMILY_VOCABS = Object.freeze({
  creature: CREATURE_KIND_VOCAB,
  beast: BEAST_KIND_VOCAB,
  trail: TRAIL_KIND_VOCAB,
  pattern: PATTERN_TASTE_KINDS, // the stage is read through TASTE's features, so a kind they do not name cannot vote
  math: MATH_KIND_VOCAB,
  fx: FX_KIND_VOCAB,
});

/** The kinds on a shared list with no row in the table, as `family:kind` (the drift guard: must be empty). */
export function unmappedKinds() {
  const out = [];
  for (const [family, vocab] of Object.entries(LEAN_FAMILY_VOCABS))
    for (const kind of vocab) if (!Object.hasOwn(KIND_MOOD[family] || {}, kind)) out.push(`${family}:${kind}`);
  return out;
}

/** The mood a kind leans to, or null (unknown kinds lean nowhere). */
export function moodOfKind(family, kind) {
  const row = KIND_MOOD[family];
  return row && Object.hasOwn(row, kind) ? row[kind] : null;
}

/**
 * The kinds standing on a stage, as `family:kind`, in TASTE's content order. `scene` is the stage as TASTE reads
 * it ({ layers, enabledAssets, assetOptions, customAssets } — contentFeatures.liveScene). beast_legs is a measure,
 * not a kind, and never votes.
 */
export function standingKinds(scene) {
  if (!scene || typeof scene !== 'object') return [];
  const out = [];
  for (const [key, v] of Object.entries(contentNumerics(scene))) {
    if (v !== 1) continue;
    const k = contentKindOfNumeric(key);
    if (k && k.kind !== 'legs') out.push(`${k.family}:${k.kind}`);
  }
  return out;
}

/**
 * The mood votes of a stage: { mood: count of standing kinds leaning to it }, only moods with a vote, in
 * BEATS_MOODS order. Frozen; an empty object when nothing leanable stands.
 */
export function moodVotes(scene) {
  const tally = Object.fromEntries(BEATS_MOODS.map((m) => [m, 0]));
  for (const id of standingKinds(scene)) {
    const i = id.indexOf(':');
    const mood = moodOfKind(id.slice(0, i), id.slice(i + 1));
    if (mood && Object.hasOwn(tally, mood)) tally[mood] += 1;
  }
  return Object.freeze(Object.fromEntries(BEATS_MOODS.filter((m) => tally[m] > 0).map((m) => [m, tally[m]])));
}

/**
 * The lean a candidate pattern gains from a stage's votes: over its distinct vibes that the stage leans to,
 * 0.3 + 0.1 × votes each, the total capped at +0.3 (LEAN_CAP). 0 when `votes` is empty or absent, or nothing matches.
 */
export function leanFor(vibes, votes) {
  if (!votes || typeof votes !== 'object' || !Array.isArray(vibes)) return 0;
  let tenths = 0;
  for (const m of new Set(vibes)) {
    const n = Object.hasOwn(votes, m) ? votes[m] | 0 : 0;
    if (n > 0) tenths += MOOD_TENTHS + KIND_TENTHS * n;
  }
  return Math.min(tenths, CAP_TENTHS) / 10;
}
