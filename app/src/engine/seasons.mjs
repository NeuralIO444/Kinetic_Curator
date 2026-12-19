// seasons.mjs — teamLab TL7.1 (#2749, epic #2717, slice #2724; spec docs/design/teamlab-spec.md §8 + §11): the pure arc.
//
// A SET has a length (the SET dial: off / 20 / 40 / 60 / 90 minutes, R8). Across it one slow season turns: SET length and loop time
// in, a season phase 0..1 out, and from the phase a few bounded LEANS. A lean is a number a later slice applies; this module moves
// nothing. Not wired: TL7.2 (#2750) puts the dial in BUILD and performs the arc.
//
// THE LOOK NEVER CHANGES. That is law (Matt: the Look itself changes only by his hand), not a default:
//   · temperature leans how strongly the standing palette's OWN swatches weigh, by each one's warmth. No hex is made or altered,
//     and no swatch that carries weight is silenced.
//   · the content lean multiplies the deal weight of the standing chapter's own styles and families. It lands no chapter.
//   · every function returns new values; what it is handed is never written.
//
// THE CURVES. A year has a warm half and a cool half: `year` is 0 at the start, +1 a quarter in, 0 at the middle, -1 at three
// quarters, 0 at the end. `swell` is 0, 1 at the middle, 0. Both are built from the house smootherstep (no trig, so every engine
// computes the same bits) and are flat where they turn. Both START AND END AT 0, so a set opens on the Look exactly as it stands and
// the end of a set, held or cycled, has no step.
//   temperature, density, bloom follow `year`: the warm half is warmer, fuller and brighter, the cool half the reverse.
//   content follows `swell`: what grows belongs most to the chapter in the middle of the set.
//
// OFF IS ZERO, EXACTLY. SET off returns the one frozen NO_SEASON before any arithmetic, and a lean of 0 hands every value back as it
// came: the legacy path.
//
// Pure: loop time is an argument. No clock, no dice, no store, no stage.

import { morphEase } from './kernel/easing.mjs';
import { swatchWarmth, swatchWeights } from '../data/swatchWeights.js';

/** The SET dial's stops, in minutes; 0 = off (R8). */
export const SET_MINUTES = Object.freeze([0, 20, 40, 60, 90]);

/** What a set does when its length is spent: 'hold' stays on the last phase, 'cycle' begins the year again. A Choice for Matt. */
export const SEASON_ENDS = Object.freeze(['hold', 'cycle']);
export const SEASON_END_DEFAULT = 'hold';

/**
 * The most each lean may reach, as a share of what it leans. Modest defaults, Choices for Matt.
 *   temperature  a fully warm or cool swatch's weight, up or down
 *   density      a count, up or down
 *   bloom        a standing bloom's intensity, up or down
 *   content      the deal weight of the chapter's own material, up only
 */
export const SEASON_CAPS = Object.freeze({ temperature: 0.2, density: 0.12, bloom: 0.2, content: 0.5 });

/** No season: what SET off reads as. Every lean is exactly 0. */
export const NO_SEASON = Object.freeze({ on: false, phase: 0, temperature: 0, density: 0, bloom: 0, content: 0 });

/** The dial read honestly: one of SET_MINUTES; anything else is off. */
export function sanitizeSet(v) {
  return SET_MINUTES.includes(v) ? v : 0;
}

/**
 * The season phase, 0..1. `loopMs` is loop time since the set began; before it (or junk) is the beginning. At the end 'hold' stays
 * at 1 and 'cycle' starts over at 0. SET off is 0.
 */
export function seasonPhase(setMinutes, loopMs, atEnd = SEASON_END_DEFAULT) {
  const minutes = sanitizeSet(setMinutes);
  if (minutes === 0 || !(loopMs > 0)) return 0;
  const turns = loopMs / (minutes * 60000);
  if (turns < 1) return turns;
  return atEnd === 'cycle' && Number.isFinite(turns) ? turns % 1 : 1;
}

const unit = (p) => (p > 0 ? Math.min(1, p) : 0); // NaN reads as 0

/** 0 at both ends, 1 in the middle, flat at all three. */
export function seasonSwell(phase) {
  const p = unit(phase);
  return morphEase(p < 0.5 ? 2 * p : 2 - 2 * p);
}

/** The year, -1..1: a warm swell across the first half, a cool one across the second. */
export function seasonYear(phase) {
  const p = unit(phase);
  return p <= 0.5 ? seasonSwell(2 * p) : 0 - seasonSwell(2 * p - 1);
}

/**
 * The season now: { on, phase, temperature, density, bloom, content }, frozen.
 *   setMinutes  the SET dial
 *   loopMs      loop time since the set began
 *   atEnd       'hold' | 'cycle'
 *   bloomInStack  a bloom stands in the FX stack; without one `bloom` is 0
 *   chapter     the standing chapter's record (data/chapters.js) or null; without one, or on the chapter that claims the whole
 *               library (no style of its own), `content` is 0
 */
export function seasonAt({
  setMinutes = 0,
  loopMs = 0,
  atEnd = SEASON_END_DEFAULT,
  bloomInStack = false,
  chapter = null,
} = {}) {
  if (sanitizeSet(setMinutes) === 0) return NO_SEASON;
  const phase = seasonPhase(setMinutes, loopMs, atEnd);
  const year = seasonYear(phase);
  return Object.freeze({
    on: true,
    phase,
    temperature: year * SEASON_CAPS.temperature,
    density: year * SEASON_CAPS.density,
    bloom: bloomInStack === true ? year * SEASON_CAPS.bloom : 0,
    content: chapter && chapter.style ? seasonSwell(phase) * SEASON_CAPS.content : 0,
  });
}

/** A lean no caller can push past its cap; junk is no lean. */
const capped = (lean, cap) => (Number.isFinite(lean) ? Math.min(cap, Math.max(-cap, lean)) : 0);

/**
 * The standing palette's swatch weights under a temperature lean: a new array, one 0..1 weight per swatch, in order. A warm swatch
 * gains what a cool one loses; a neutral one stays. The palette is not touched. At 0 it is swatchWeights(palette).
 */
export function leanSwatchWeights(palette, temperature) {
  const weights = swatchWeights(palette);
  const t = capped(temperature, SEASON_CAPS.temperature);
  if (t === 0) return weights;
  return weights.map((w, i) => {
    const warm = swatchWarmth(palette.swatches[i]);
    return warm === null ? w : Math.min(1, w * (1 + t * (2 * warm - 1)));
  });
}

/**
 * A count (marks, particles, cast heroes) under a density lean, a whole number held inside [min, max]: the caller's own cast range or
 * governor cap. A count already outside them comes back as it is — bringing it in is the cap's job, not the season's.
 */
export function leanCount(count, density, { min = 0, max } = {}) {
  const d = capped(density, SEASON_CAPS.density);
  if (d === 0 || !Number.isFinite(count) || !(max >= min) || count < min || count > max) return count;
  return Math.min(Math.floor(max), Math.max(Math.ceil(min), Math.round(count * (1 + d))));
}

/** A standing bloom's intensity under its lean, inside the effect's own range [0, max]. A bloom at 0 is unlit and stays so. */
export function leanBloom(intensity, bloom, max = 2) {
  const b = capped(bloom, SEASON_CAPS.bloom);
  if (b === 0 || !(intensity > 0) || intensity > max) return intensity;
  return Math.min(max, intensity * (1 + b));
}

/**
 * What an asset's deal weight is multiplied by: above 1 for material of the standing chapter (its styles or families), 1 for all else.
 * Never below 1: the season favours the chapter, it bans nothing. `record` is data/assetStyle.js assetRecord().
 */
export function seasonDealWeight(record, chapter, content) {
  const c = Math.max(0, capped(content, SEASON_CAPS.content));
  if (c === 0 || !record || !chapter || !chapter.style) return 1;
  const own = chapter.assetStyles?.includes(record.style) || chapter.assetFamilies?.includes(record.family);
  return own ? 1 + c : 1;
}

/**
 * Where the season stands along an ordered list of chapters: { index, local } — which one, and how far through its share (0..1). Null
 * for an empty list. A reading only: the arc never lands a chapter (§11); TL7.2 may propose one from it.
 */
export function seasonChapter(phase, count) {
  if (!Number.isInteger(count) || count <= 0) return null;
  const at = unit(phase) * count;
  const index = Math.min(count - 1, Math.floor(at));
  return { index, local: at - index };
}
