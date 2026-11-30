// disturbTilt.mjs — PATTERN × dish, slice 3 (#1796): the ground's dents as one signal among several.
//
// Spec: docs/design/pattern-dish-spec-2026-11-29.md, ruling 2 — pattern state joins the dish's signals as ONE input
// among several: it tilts, it never dictates, and there is no trample-veto on formation. So each tilt is a bounded,
// additive nudge on a signal that keeps its own source:
//
//   FERTILITY (formation attraction + the spawn half's home probe) — trampled ground is a little less inviting:
//             fertility − FERTILITY_TILT × dent. A pin on rich ground still forms on trampled ground; a marginal one
//             may not. Nothing is refused outright.
//   PRESSURE  (formation density at a pin) — the ground remembers the crowd: density + PRESSURE_TILT × dent.
//
// Both clamp to 0..1. A dent of 0 is the identity, exactly (the sampler is null when no ground is dented, and the
// callers skip the tilt entirely, so a clean stage is the pre-slice frame bit for bit).
import { groundAt } from './disturbanceStage.mjs';

/**
 * Fertility lost at a fully dented tile. Kept at the narrowest gap between the formation bands' fertility bars
 * (curator/formation.js: 0.47 / 0.55 / 0.61 — gaps 0.08 and 0.06), so a full dent moves a pin by at most one band's
 * worth of fertility: it tilts which marginal ground forms, it never closes the dish (an independent review measured
 * 0.15 leaving only ~3% of the dish formable in TIGHTEN — near a veto).
 */
export const FERTILITY_TILT = 0.06;
/** Pressure added at a fully dented tile (the same modest share). */
export const PRESSURE_TILT = 0.06;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Fertility v (0..1) tilted by dent d (0..1). */
export function tiltFertility(v, d) {
  return d > 0 ? clamp01(v - FERTILITY_TILT * d) : v;
}

/** Pressure v (0..1) tilted by dent d (0..1). */
export function tiltPressure(v, d) {
  return d > 0 ? clamp01(v + PRESSURE_TILT * d) : v;
}

/**
 * The ground under a scene point: the deepest dent among the stage's PATTERN tracks there (the ground is shared;
 * any track's dent is ground that was pressed). Returns null when no track holds a dent — the callers' hard gate.
 * @param ledgers  the stage's ledgers (disturbanceStage ledgerFor over its tracks)
 */
export function groundSampler(ledgers, W, H) {
  const dented = (ledgers || []).filter((l) => l && l.level.some((v) => v > 0));
  if (!dented.length || !(W > 0) || !(H > 0)) return null;
  return (x, y) => {
    let d = 0;
    for (const l of dented) {
      const v = groundAt(l, x, y, W, H); // through the track's own layout and rotation
      if (v > d) d = v;
    }
    return d;
  };
}
