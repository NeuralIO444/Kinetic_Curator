// calmFlight.mjs — #2925: HYPE and DEEP fly at half speed, and every change of motion eases in and out.
//
// Matt, Dec 20 2026: "Calmer slower and no jitter animations. smooth, apply 12 principles of animation"; Dec 22: easy ease
// curves, half of today's speed, DEEP follows HYPE. Two parts, both under layout law 1 (data/layout-modes.js), so an old
// take, link or keep flies as it was made:
//
//   HALF SPEED  the layer's own clock runs at half rate. Same paths, same flock, half the pace: flight, turns and wingbeat.
//   EASY EASE   a bird does not take its push at once. The push is followed through a short lag, so speed builds and lets go
//               along a curve (slow in, slow out), turns become arcs, and noise that changes from frame to frame averages out.
//               At the edges HYPE used to bounce like a ball; it now feels the wall coming and rolls away from it.
//
// Pure: no clock, no dice. The state is one eased push per bird, kept on its system and in the resolver's snapshot.

export const CALM_RATE = 0.5;
/** The lag of the push, in the layer's own seconds (twice this on the wall clock). */
export const CALM_LAG_SEC = 0.25;
/** How far from the edge a moth starts to roll away (px), and how hard at the edge itself (px per frame²). */
export const CALM_EDGE_PX = 150;
export const CALM_EDGE_PUSH = 0.05;

const CALM_MODES = new Set(['hype', 'murmuration']);
/** Does this layer fly calm? */
export const fliesCalm = (lp) => !!lp && lp.layoutLaw >= 1 && CALM_MODES.has(lp.mode);

/** A factory voice's params as a load lands them: HYPE and DEEP arrive under the calm flight, SWARM under the wide roam (#2926,
 *  engine/wideRoam.mjs), every other voice as it is. */
export const landCalm = (params) =>
  CALM_MODES.has(params.mode) || params.mode === 'swarm' ? { ...params, layoutLaw: 1 } : params;

/** The share of the way the eased push moves toward the real one in a step of `dtSec`. */
export const calmShare = (dtSec) => 1 - Math.exp(-dtSec / CALM_LAG_SEC);

/** The roll away from the edges at `p` on an axis `size` long: 0 inside, rising along a smoothstep to the edge. */
export function edgeRoll(p, size) {
  const at = (d) => {
    const u = Math.min(1, Math.max(0, 1 - d / CALM_EDGE_PX));
    return u * u * (3 - 2 * u);
  };
  return CALM_EDGE_PUSH * (at(p) - at(size - p));
}

/** The eased pushes for a system of `cap` birds: the standing pair, grown when the population has. */
export function calmPushes(push, cap) {
  if (push && push.x.length >= cap) return push;
  const next = { x: new Float64Array(cap), y: new Float64Array(cap) };
  if (push) {
    next.x.set(push.x);
    next.y.set(push.y);
  }
  return next;
}
