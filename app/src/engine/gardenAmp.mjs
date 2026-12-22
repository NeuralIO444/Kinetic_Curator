// gardenAmp.mjs — GARDEN (spec docs/design/garden-spec.md §3): the amplitude multipliers, in their one order. Pure.
//
//   lifecycle (GD5) → season (GD7) → LOIS damp (GD7) → QUEEN tap swell (GD4) → governor relax (GD8)
//
// Each is a factor ≥ 0; an absent one is 1, so a slice that has not landed changes nothing. The names match GD5's
// (engine/gardenCouplings.mjs on its branch), which can import these from here when both land.
export const AMP_ORDER = Object.freeze(['lifecycle', 'season', 'damp', 'swell', 'relax']);

/** The factors multiplied in spec order; junk and absent read as 1, a negative one as 0. */
export function gardenAmpScale(m) {
  let s = 1;
  for (const k of AMP_ORDER) if (m && typeof m[k] === 'number' && Number.isFinite(m[k])) s *= Math.max(0, m[k]);
  return s;
}
