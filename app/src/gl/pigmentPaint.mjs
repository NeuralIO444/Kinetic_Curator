// pigmentPaint.mjs — PG1 (#2761): the pure paint mix over the KM core.
//
// Phase PG1 of the pigment program (docs/design/loot-gaps-spec.md §2,
// parent issue 2361; site census in docs/design/pigment-survey.md).
// This module is the FOUNDATION ONLY: it is not wired into any live
// rendering site. PG2 (#2762) wires mixPaint at the survey's proof
// site (applyLean, engine/kernel/color/index.js); PG3 (#2763) declares
// PAINT / LIGHT per system in the strata record. Nothing that imports
// nothing here changes how the instrument renders today.
//
// The law (rulings 2026-11-18, carried in the spec §2):
//   - PAINT mixes spectrally (Kubelka–Munk, gl/pigmentKM.mjs); LIGHT
//     adds as light. Declared per system, never a global switch — so
//     this module is an opt-in pure function, not a replacement for
//     any existing lerp.
//   - Pigment strength is a per-style named constant, house default
//     1.0; styles override DOWNWARD only. Mind/MegaMind propose
//     through the constants — they never silently edit them — so the
//     override table below is data only: no code path in this slice
//     writes it, and no consumer reads it yet (PG2 reads it at the
//     proof site).
//
// mixPaint(a, b, t, strength):
//   - a, b are hex colours, parsed with the canonical lenient parser
//     (engine/colorHex.mjs hexToRgb255 — the same parser applyLean
//     uses, so the strength-0 path below is applyLean's arithmetic,
//     not a lookalike).
//   - t is b's share, clamped to [0, 1]. t <= 0 returns `a` exactly
//     as passed and t >= 1 returns `b` exactly as passed (the
//     dishCreature mixHex endpoint convention): an endpoint is the
//     input colour, never a re-encoded approximation of it.
//   - strength is clamped to [0, PIGMENT_STRENGTH] — the downward-
//     only law enforced at the function, not just in the table.
//     A non-finite strength falls back to PIGMENT_STRENGTH; a
//     non-finite t behaves as t = 0 (applyLean's `!(lean > 0)` rule).
//   - strength = 0 is the OLD LERP, exactly: per channel
//     a + (b − a) · t in 0..255 space, encoded by rgb255ToHex —
//     byte-for-byte the output applyLean produces today (pinned).
//   - strength = 1 is the full KM mix: the R∞ pigment identity of
//     the (1 − t, t) mixture from pigmentKM's mixturePigmentColor.
//     The R∞ form is used, not the finite-layer mixColorsRgb,
//     because mixPaint answers "what colour is this mixed paint",
//     not "how does a finite wash of it render over paper" — the
//     paper/thickness question belongs to the deposit sites, which
//     already call mixColorsRgb themselves (vortex, accum). The R∞
//     identity is thickness-independent and round-trips a single
//     pigment's colour to within 5/255 (measured in the selfcheck).
//   - Between, the result is the channel-wise blend of the lerp and
//     the KM colour by strength — strength is literally how much of
//     the spectral mix replaces the RGB average.
//
// Reference pair (pinned in pigmentPaint.selfcheck.mjs): blue
// #002185 + yellow #FCD200 at equal factors. The source reference
// (loot-gaps-spec §2) reads green #3D933E. pigmentKM does NOT
// reproduce that value: it produces #045f1f — the same green hue
// family (green channel dominant) but darker and more saturated,
// a per-channel delta of (−57, −52, −31) against #3D933E. The
// selfcheck pins what pigmentKM actually produces AND the delta,
// so the difference is on record, not hidden. See the staging
// report (docs/staging/ember-2761-pg1-pigment-strength.md).

import { hexToRgb255, rgb255ToHex } from '../engine/colorHex.mjs';
import { mixturePigmentColor } from './pigmentKM.mjs';

/** The house pigment strength: full spectral mixing (rulings, spec §2). */
export const PIGMENT_STRENGTH = 1.0;

/**
 * Per-style downward overrides of PIGMENT_STRENGTH, by canon style id.
 * Data only: Mind/MegaMind propose entries through the constants
 * process; nothing edits this table at runtime and no live path reads
 * it in this slice. Every value must satisfy 0 <= v <= PIGMENT_STRENGTH
 * (pigmentStrengthForStyle clamps to that range regardless, and the
 * selfcheck pins every key against the canon style ids).
 *
 * Empty by design in PG1: no style has a ruled override yet, and
 * inventing per-style taste values is a ruling for Matt, not a
 * builder default (listed as a Choice for Matt in the PR).
 */
export const PIGMENT_STRENGTH_BY_STYLE = Object.freeze({});

const clampStrength = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return PIGMENT_STRENGTH;
  return Math.min(PIGMENT_STRENGTH, Math.max(0, n));
};

/**
 * The pigment strength for one style: its downward override when the
 * table carries one, else the house default. `table` is injectable
 * for tests; production callers pass only the style id.
 */
export function pigmentStrengthForStyle(styleId, table = PIGMENT_STRENGTH_BY_STYLE) {
  if (table && Object.prototype.hasOwnProperty.call(table, styleId)) return clampStrength(table[styleId]);
  return PIGMENT_STRENGTH;
}

/** The old lerp, exactly: applyLean's per-channel arithmetic and encoder. */
function lerpPaint([r1, g1, b1], [r2, g2, b2], t) {
  return rgb255ToHex([r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t]);
}

/**
 * Mix two paints: hex in, hex out, pure and deterministic.
 * @param {string} a hex colour at t = 0
 * @param {string} b hex colour at t = 1
 * @param {number} t b's share, clamped to [0, 1]
 * @param {number} [strength] spectral share, clamped to [0, PIGMENT_STRENGTH]
 * @returns {string} '#rrggbb' (endpoints return the input string as passed)
 */
export function mixPaint(a, b, t, strength = PIGMENT_STRENGTH) {
  if (!(t > 0)) return a;
  if (t >= 1) return b;
  const ca = hexToRgb255(a);
  const cb = hexToRgb255(b);
  const lerp = lerpPaint(ca, cb, t);
  const s = clampStrength(strength);
  if (s <= 0) return lerp;
  const km = mixturePigmentColor([
    { rgb: [ca[0] / 255, ca[1] / 255, ca[2] / 255], c: 1 - t },
    { rgb: [cb[0] / 255, cb[1] / 255, cb[2] / 255], c: t },
  ]);
  if (!km) return lerp;
  const lp = hexToRgb255(lerp);
  return rgb255ToHex([
    lp[0] + (km[0] * 255 - lp[0]) * s,
    lp[1] + (km[1] * 255 - lp[1]) * s,
    lp[2] + (km[2] * 255 - lp[2]) * s,
  ]);
}
