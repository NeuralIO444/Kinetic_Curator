// routeDepthExplain.mjs — #2507 (stress B14): what a STIMULI route depth
// actually means, in words, at the control.
//
// A route depth is NOT a universal multiplier. It is a number in the
// TARGET's own units (gl/audioRoutes.mjs: "depth is in the target's natural
// units"), and each target's units differ: alpha depths run to ±60, hue
// depths are degrees to ±180, accum depths are hundredths of trail keep to
// 40, scale depths are a size change added to 1×. So AUTO's depth 16 for
// alpha, 6 for accum trails and 20 for hue rotate are not comparable as
// bare numbers — "16" does not mean sixteen times "1".
//
// What a route actually applies is its EFFECTIVE gain: the depth folded
// through the master knobs — exactly the convention audioMatrixRows uses
// for its rows (depth × the target's master modifier × master DEPTH), so
// this explanation can never drift from what the panel's LIVE column and
// the live loop render. Pure and explanatory only: nothing here changes a
// gain, a depth, or a route.

import { ROUTE_TARGETS } from '../../gl/audioRoutes.mjs';
import { routeDepthRange } from '../../data/audioRoutes.js';

/** The unit a target's depth is counted in, per target id. */
export const ROUTE_TARGET_UNITS = Object.freeze({
  'render.scale': 'size change, added to 1×',
  'render.alpha': 'alpha-boost units',
  'render.breath': 'breath amount',
  'render.glow': 'frame-glow amount',
  'render.hue': 'degrees of hue rotation',
  'color.hue': 'degrees of hue rotation',
  'render.squash': 'squash amount',
  'render.kineme': 'kineme-rate amount',
  'clock.kinemeRate': 'kineme-rate amount',
  'render.accum': 'hundredths of trail keep (6 → +0.06 keep)',
  'render.sun': 'light-intensity amount',
  'light.intensity': 'light-intensity amount',
  'pattern.drift': 'drift offset',
  'pattern.mix': 'mix offset',
  'pattern.hero': 'hero offset',
  'pattern.grout': 'grout offset',
  'pattern.density': 'density offset, in tiles',
});

/** The unit phrase for a target id; falls back to the honest generic. */
export function routeTargetUnit(target) {
  return ROUTE_TARGET_UNITS[target] ?? 'units of that target';
}

/**
 * The gain a route actually applies: route depth × the target's master
 * modifier (ALPHA for alpha routes, SCALE for the beat → scale route, 1
 * otherwise) × the master DEPTH. The same formula audioMatrixRows uses for
 * its row depths, so the words and the LIVE column agree.
 */
export function effectiveGain(route, masters = {}) {
  const depth = Number(masters.depth);
  const mod =
    route?.target === 'render.alpha'
      ? Number(masters.alphaMod)
      : route?.input === 'beat' && route?.target === 'render.scale'
        ? Number(masters.scaleMod)
        : 1;
  const d = Number(route?.depth);
  if (!Number.isFinite(d) || !Number.isFinite(depth) || !Number.isFinite(mod)) return NaN;
  return d * mod * depth;
}

const fmtGain = (v) => (Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(3));
const fmtBound = (v) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 1000) / 1000));

/**
 * The one-line explanation shown at a route's depth control, e.g.
 * "alpha-boost units · range −60…60 · effective gain ×2.600 after the
 * DEPTH / SCALE / ALPHA masters". Unknown targets still explain themselves
 * generically (their clamp range comes from ROUTE_TARGETS).
 */
export function routeDepthExplanation(route, masters = {}) {
  const target = route?.target;
  const unit = routeTargetUnit(target);
  // The range the CONTROL offers (routeDepthRange: ± the target's ceiling) —
  // not the output clamp, which for e.g. scale is the folded 0.5…3 result.
  const range = ROUTE_TARGETS[target]
    ? (() => {
        const { min, max } = routeDepthRange(target);
        return `range ${fmtBound(min)}…${fmtBound(max)}`;
      })()
    : null;
  const gain = effectiveGain(route, masters);
  const gainText = Number.isFinite(gain)
    ? `effective gain ×${fmtGain(gain)} after the DEPTH / SCALE / ALPHA masters`
    : 'effective gain follows the DEPTH / SCALE / ALPHA masters';
  return [unit, range, gainText].filter(Boolean).join(' · ');
}

/** The slider bounds text for a target, from the same range the control enforces. */
export function routeDepthRangeText(target) {
  if (!ROUTE_TARGETS[target]) return '';
  const { min, max } = routeDepthRange(target);
  return `${fmtBound(min)}…${fmtBound(max)}`;
}
