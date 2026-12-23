// lookDeal.mjs — a Look is dealt once, and the marks travel there (Matt, 2026-12-22: "Everything smooth").
//
// A Look change blends its dials over the MIX. The dials that decide how many marks there are and where they stand have no
// smooth half-way: at 240 marks, 239, 238 ... every one of them is dealt a new place, so the stage was reshuffled many
// times on its way. Those dials now go to the new Look on the first frame, and every mark glides once from where it is
// to its place there (engine/kernel/itemMorph.mjs, the same glide a new mode or seed takes). All the others still blend.
//
// Each layer has a number in the resolver's input (`lookDeal`): it goes up when that layer's marks are to glide. A take
// without it is played as it was recorded.
import { isLiveSwarmMode } from '../data/layout-modes.js';

/** The dials the deal reads. */
export const DEAL_DIALS = Object.freeze([
  'mode',
  'count',
  'scale',
  'rotate',
  'alpha',
  'zTiers',
  'jitter',
  'density',
  'overlap',
  'bleed',
  'heroes',
  'packScale',
  'symmetry',
  'mirror',
  'gaussianSigma',
  'attractorCount',
  'attractorRadius',
  'lsysDepth',
  'lsysAngle',
  'streamlineTraces',
  'streamlineSteps',
  'streamlineStep',
  'colonizeInfluence',
  'colonizeKill',
  'colonizeBranch',
  'colonizeStep',
  'brushSize',
  'brushSpacing',
  'fieldScale',
  'trailCount',
  'phylloDivergence',
  'layoutLaw',
  'phylloForm',
  'phylloDrift',
  'fillShape',
  'totemSense',
]);
/** Any of these differing makes the way there a reshuffle; without one the dials blend smoothly by themselves. */
const RESHUFFLES = Object.freeze([
  'count',
  'zTiers',
  'overlap',
  'density',
  'symmetry',
  'mirror',
  'lsysDepth',
  'trailCount',
  'layoutLaw',
  'attractorCount',
  'streamlineTraces',
]);

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** The Look a running MIX deals at once, or null: a hand on the MIX slider and a swarm (its marks are born and die) blend. */
export function dealtLook(mix) {
  const from = mix?.auto ? mix.from?.params : null;
  const to = mix?.to?.params;
  if (!from || !to || isLiveSwarmMode(to.mode) || isLiveSwarmMode(from.mode)) return null;
  return RESHUFFLES.some((k) => !same(from[k], to[k])) ? to : null;
}

/**
 * One per loop. step(mix, params, layerId) → the dials to draw as they are on the layer in hand, or null. ids() → the
 * numbers by layer, for the resolver's input, or null while none was dealt; a new object each time one goes up. No clock.
 */
export function createLookDeal() {
  let ids = null;
  let last = null; // the Look being dealt, and the layer it is on
  let on = null;
  const glide = (layer) => {
    ids = { ...ids, [layer]: (ids?.[layer] || 0) + 1 };
  };
  // a dial the new Look does not have is dealt as absent, not left at the old one's
  const pick = (look, params) =>
    Object.fromEntries(DEAL_DIALS.filter((k) => k in look || k in params).map((k) => [k, look[k]]));
  return {
    ids: () => ids,
    step(mix, params, layerId) {
      const to = dealtLook(mix);
      // the hand went to another layer: the one it left goes back to its own dials, and glides there too
      const moved = last !== null && layerId !== on;
      if (moved) glide(on);
      if (to) {
        if (to !== last || moved) glide(layerId);
        last = to;
        on = layerId;
        return pick(to, params);
      }
      if (last === null) return null;
      // The MIX is over. Landed: the stage stands on that Look already. Taken back or dropped: one glide to what is there now.
      const landed = moved || DEAL_DIALS.every((k) => same(last[k], params[k]));
      last = null;
      if (!landed) glide(layerId);
      return pick(params, params);
    },
  };
}
