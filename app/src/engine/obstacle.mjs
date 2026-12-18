// obstacle.mjs — teamLab TL6.1 (#2752, epic #2717, slice #2723): the performer as a rock in the stream, pure.
//
// R7 (Matt, 2026-12-09): one OBSTACLE dial blends the pointer's pull into parting. At 0 the pointer is today's
// attractor, bit for bit; at 1 it is a rock the flow goes round; between, force = lerp(attract, part, d).
//
// PART IS A DEFLECTION, NOT A PUSH (research update 2026-12-09; the radial push already exists as flee, #584).
//   · The stream is `u`, handed in by the caller. In the swarm it is the body's OWN velocity, wind and flocking together
//     (Matt's stream ruling, 2026-12-16, #2753), so the rock parts any moving swarm, with or without wind.
//   · APPROACH ONLY (Matt, 2026-12-16, #2753): near the rock, motion TOWARD its centre is turned tangent, so the body keeps
//     its speed and goes round on the side it was already passing. Motion away from it is left alone. TL6.1 turned both;
//     with a body's own velocity as the stream that held slow swarms against the pointer instead of parting them.
//     Dead ahead, where neither side is nearer, the rock's seeded side decides.
//   · In the wake (downstream only) a tangential curl is added. Its side alternates every SHED_STEPS, starting from a
//     seeded parity, and it swells and fades inside each turn, so the rock sheds one side after the other.
//   · Both fall off as a gaussian over RADIUS: exp(-(r/R)²), the dish's standing force falloff.
//   · A body is CARRIED round: it relaxes toward that deflected current through dishCurrents.advectAxis, by inverse mass.
//
// NO STREAM, NO ROCK. The relaxation scales with the current's speed, so still water is a term that is absent, not a
// brake (dishCurrents' own rule for wind 0).
//
// A FORCE, NEVER A BODY: no disc, no contacts, no mass, nothing for a solver to see. It returns an acceleration.
//
// d = 0 IS A BRANCH, NOT A LERP WITH WEIGHT 0: (1-0)·a + 0·b can differ from a (a -0, or a NaN in b). The branch does not
// read the current at all. The call returns false when there is nothing to add, so a caller adds nothing at all then —
// adding 0 would turn a -0 into 0.
//
// Pure: no clock (the caller passes its step), no dice, no state, no store. The swarm reads it (particles.js, the OBSTACLE and RADIUS dials).
// Taste values were retuned on the real swarm in TL6.2 and approved by Matt (2026-12-16).

import { advectAxis, CURRENT_SPEED, NO_CURRENTS } from './dishCurrents.mjs';

/** The default RADIUS, scene units (1000 x 700): the gaussian's reach. */
export const OBSTACLE_RADIUS = 120;
/** How fast a body takes the deflected current: the share of the velocity gap closed per step at the rock's centre, mass 1. */
export const OBSTACLE_COUPLING = 0.6;
/** The most of that gap any body closes in one step, after its mass: a light body must not overshoot the turn. */
export const OBSTACLE_MAX_SHARE = 0.5;
/** The wake curl's peak, as a fraction of the stream's speed. */
export const WAKE_CURL = 0.8;
/** Steps the wake curls to one side before it changes (60 a second). */
export const SHED_STEPS = 90;

/** The shedding's seed salt: its own stream. */
const SHED_SALT = 0x0b57ac1e;

/** The dial read honestly: 0..1; anything not a finite positive number is off. */
export function clampObstacle(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(1, n) : 0;
}

/** The rock's seeded parity, 0 or 1: which side sheds first. */
function shedParity(seed) {
  let h = ((seed | 0) ^ SHED_SALT) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2545f491) >>> 0;
  return (h ^ (h >>> 13)) & 1;
}

/** No rock, frozen: what a dial at 0 resolves to. */
export const NO_OBSTACLE = Object.freeze({ on: false, d: 0, radius: 0, side: 1, swell: 0 });

/**
 * The rock for one system-step: { on, d, radius, side, swell }. `side` (±1) is the shedding side now and `swell` (0..1) how
 * far into its turn it is. `dial` is OBSTACLE, `radius` RADIUS (junk or <= 0 reads as the default), `seed` the layer's seed,
 * `step` the swarm's own step counter.
 */
export function obstacleFor({ dial = 0, radius = OBSTACLE_RADIUS, seed = 0, step = 0 } = {}) {
  const d = clampObstacle(dial);
  if (d === 0) return NO_OBSTACLE;
  const R = Number(radius);
  const s = Number.isFinite(step) && step > 0 ? Math.floor(step) : 0;
  const phase = (s % SHED_STEPS) / SHED_STEPS;
  return {
    on: true,
    d,
    radius: Number.isFinite(R) && R > 0 ? R : OBSTACLE_RADIUS,
    side: (Math.floor(s / SHED_STEPS) + shedParity(seed)) % 2 === 0 ? 1 : -1,
    swell: 1 - Math.abs(2 * phase - 1),
  };
}

/**
 * The stream at (rx, ry) from the rock's centre, deflected where it approaches: writes the velocity into `out` and returns the falloff there
 * (0..1). (ux, uy) is the undisturbed current.
 */
export function deflectStream(rock, rx, ry, ux, uy, out) {
  const speed = Math.sqrt(ux * ux + uy * uy);
  if (!(speed > 0)) {
    out.x = 0;
    out.y = 0;
    return 0;
  }
  const r = Math.sqrt(rx * rx + ry * ry);
  // the outward normal; on the very centre there is none, so the stream meets the rock head on
  const nx = r > 0 ? rx / r : -ux / speed;
  const ny = r > 0 ? ry / r : -uy / speed;
  const tx = -ny;
  const ty = nx;
  const q = r / rock.radius;
  const fall = Math.exp(-q * q);
  const un = ux * nx + uy * ny;
  const ut = ux * tx + uy * ty;
  const keep = un < 0 ? un * (1 - fall) : un; // approach only: what is left toward the rock; leaving is untouched
  const round = Math.sqrt(ut * ut + (un * un - keep * keep)); // the rest goes round, at the same speed
  const way = ut > 0 ? 1 : ut < 0 ? -1 : rock.side;
  const wake = un > 0 ? rock.side * rock.swell * WAKE_CURL * un * fall : 0; // downstream only, strongest straight behind
  const along = way * round + wake;
  out.x = nx * keep + tx * along;
  out.y = ny * keep + ty * along;
  return fall;
}

const flow = { x: 0, y: 0 }; // per-call scratch, never read across calls

/**
 * The pointer's acceleration on one body. Writes `out` and returns true, or returns false when there is nothing to add.
 *
 *   rock  obstacleFor(...), once per system-step
 *   well  the pointer or hand: { x, y, pulls, strength, drift, currents } or null.
 *         pulls     the attractor's gate (gravityWells > 0 && attractMul > 0)
 *         strength  gravityWells * attractMul * ATTRACTOR_GAIN * seekMul
 *         drift     ATTRACTOR_DRIFT_SPEED * attractorDriftSign(seekMul)
 *         currents  the dish's attractor currents (NO_CURRENTS outside the dish)
 *   x, y, vx, vy, m   the body
 *   ux, uy    the stream, px/step: in the swarm, the body's own velocity (not read when the rock is off)
 */
export function pointerForce(rock, well, x, y, vx, vy, m, ux, uy, out) {
  if (!well || !Number.isFinite(well.x) || !Number.isFinite(well.y)) return false;
  // ── attract: particles.js's attractor term, operation for operation ──
  let pulled = false;
  const dx = well.x - x;
  const dy = well.y - y;
  if (well.pulls) {
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > 5) {
      const cur = well.currents || NO_CURRENTS;
      if (cur.on) {
        out.x = advectAxis((dx / d) * well.drift, vx, cur.coupling, m);
        out.y = advectAxis((dy / d) * well.drift, vy, cur.coupling, m);
      } else {
        const forceMag = well.strength / Math.max(20, d * 0.05);
        out.x = ((dx / d) * forceMag) / m;
        out.y = ((dy / d) * forceMag) / m;
      }
      pulled = true;
    }
  }
  if (!rock.on) return pulled; // d = 0: today's attractor, untouched

  // ── part: the body is carried round the rock ──
  const pull = 1 - rock.d;
  const ax = pulled ? out.x * pull : 0;
  const ay = pulled ? out.y * pull : 0;
  const speed = Math.sqrt(ux * ux + uy * uy);
  if (!Number.isFinite(speed)) {
    out.x = ax;
    out.y = ay;
    return pulled;
  }
  const fall = deflectStream(rock, -dx, -dy, ux, uy, flow);
  const share = OBSTACLE_COUPLING * fall * Math.min(1, speed / CURRENT_SPEED);
  const coupling = Math.min(share, OBSTACLE_MAX_SHARE * m) * rock.d; // advectAxis divides by m
  if (coupling === 0) {
    out.x = ax;
    out.y = ay;
    return pulled;
  }
  out.x = ax + advectAxis(flow.x, vx, coupling, m);
  out.y = ay + advectAxis(flow.y, vy, coupling, m);
  return true;
}
