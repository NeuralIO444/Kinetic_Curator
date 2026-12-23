// rollSafety.js — what a random roll may and may not do to the picture. Pure.
//
// The KIN hammer's CHAOS roll (kineticRoll) is meant to be wild, but never a dead frame. Measured on
// 25 rolls (headless GL, luminance of every frame): 12 came out washed out, flat or black. Three causes:
//
//   1. The BOTTOM content layer composites over the bare canvas, so a random blend mode (screen over a
//      light ground, overlay / soft-light / difference over a dark one) goes white, black or flat.
//      -> the lowest content layer stays NORMAL in a roll.
//   2. INVERT turns the whole picture into its negative (a dark scene reads 0.25 -> 0.69).
//      -> a roll never picks it.
//   3. HAZE at its default strength (0.35 / lift 0.5) halves the contrast and doubles the brightness
//      (0.25 -> 0.47, range 0.67 -> 0.33): the pale veil.
//      -> a rolled haze is a gentle one (0.15 / 0.1 keeps 87% of the contrast).
//   4. A TINY dealt scale (top end at or under 0.3 — DITHER's [0.1, 0.3]) deals marks too small to
//      carry a frame: measured at the hunt's render width, DITHER on persona-reas AND on its own
//      home palette (glitch) both render coverage 0.04, under the 0.05 dead-frame line, while the
//      same scene at [0.2, 0.5] renders 0.12.
//      -> a roll lifts a tiny dealt scale to [0.2, 0.5]. (Matt's ruling, 2026-12-15: keep the
//      0.05 floor, guard the roll.)
//   5. A THRESHOLD on a math track at its default is a hard cut at half brightness: a dark scene has almost nothing above
//      it and goes black (GLITCH and MEGACITY: coverage 0.21-0.29 -> 0.01-0.04).
//      -> a rolled threshold is a soft, low one.
//
// These are limits on what a ROLL deals. Anything the player chooses by hand is untouched.

import { defaultFxParams } from './fxFilters.js';
import { defaultMathParams } from './mathFilters.js';

/** FX kinds a roll never deals. */
export const ROLL_EXCLUDED_FX = Object.freeze(['invert']);

/** Param overrides for kinds whose defaults wash the picture out. */
// #2737 — bloom's default intensity is 0 (identity, inert until placed), so a dealt bloom needs a lit one or the
// deal would hand out a dead effect. 1 is a modest taste value (Choices for Matt).
const ROLL_FX_PARAMS = Object.freeze({
  haze: Object.freeze({ amount: 0.15, lift: 0.1 }),
  bloom: Object.freeze({ intensity: 1 }),
});

/** The kinds a roll may pick from. */
export const rollFxKinds = (menuKinds) => menuKinds.filter((k) => !ROLL_EXCLUDED_FX.includes(k));

/** Default params for a rolled effect: the usual defaults, softened where they would wash the picture out. */
export const rollFxParams = (kind) => ({ ...defaultFxParams(kind), ...(ROLL_FX_PARAMS[kind] || null) });

const ROLL_MATH_PARAMS = Object.freeze({
  threshold: Object.freeze({ level: 0.3, softness: 0.5 }),
});

/** Default params for a rolled math op, softened the same way. */
export const rollMathParams = (kind) => ({ ...defaultMathParams(kind), ...(ROLL_MATH_PARAMS[kind] || null) });

/**
 * Blend mode a roll gives a content layer. The lowest content layer is always 'normal'.
 * @param {boolean} isBottom is this the lowest content layer
 * @param {() => string} pickBlend draws a random blend mode
 */
export const rollBlend = (isBottom, pickBlend) => (isBottom ? 'normal' : pickBlend());

/** A dealt scale whose top end is at or under this deals marks too small to carry a frame. */
export const ROLL_SCALE_MAX = 0.3;
/** The scale a roll lifts a tiny dealt range to (measured: coverage 0.04 -> 0.12 on the DITHER scene). */
export const ROLL_SCALE_LIFT = Object.freeze([0.2, 0.5]);

/** The scale a roll deals: a tiny range is lifted, anything else is exactly as dealt. */
export const rollScale = (scale) => (Array.isArray(scale) && scale[1] <= ROLL_SCALE_MAX ? [...ROLL_SCALE_LIFT] : scale);
