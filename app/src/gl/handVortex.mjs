// handVortex.mjs — teamLab TL10.1 (#2758, epic #2717, slice #2723; spec docs/design/teamlab-spec.md §11): movement makes vortices,
// the pure emitter.
//
// The performer's hand (the recorded attractor: pointer or camera hand) MOVING emits vorton pairs for the wet field; a hand that is
// present but still emits nothing, and once it stops the field's own VORTEX_DECAY lets the flow die away (teamLab: movement creates
// flow; when movement stops, the flow disappears). TL10.2 (#2759) feeds these to the wet field behind WETNESS > 0 (gl/wetFrame.mjs).
//
// THE HAND IS A FORCE, NEVER A BODY. Unlike emitFromInstances, nothing here stamps water or pigment: only circulation.
//
// gl/vortex.mjs conventions: a PAIR, + then −, perpendicular to the motion, VORTEX_PAIR_SEP apart, so the net circulation is 0; strength
// VORTEX_GAMMA_PER_SPEED per scene unit per 60th of a second; no pair stronger than a stroke at SMEAR_MAX_SPEED.
//
// DETERMINISTIC FROM RECORDED TIME, NOT THE FRAME RATE. A pair goes out at most once per VORTEX_DT of loop time, and carries the whole
// path since the last one: 60, 120 or 30 fps lay down the same circulation along the same stroke. A gap longer than HAND_VORTEX_GAP_MS
// (a dropped hand, a stalled tab) starts the stroke over rather than emitting its jump.
//
// Pure: loop time is an argument. No wall clock, no dice, no store, no GL.

import { VORTEX_DT, VORTEX_GAMMA_PER_SPEED, VORTEX_PAIR_SEP } from './vortex.mjs';
import { SMEAR_MAX_SPEED } from './velocitySmear.mjs';

/** Below this the hand is still, scene units per second: a tremor stirs nothing. A Choice for Matt. */
export const HAND_VORTEX_FLOOR = 120;
/** A longer gap between frames starts the stroke over, ms. A Choice for Matt. */
export const HAND_VORTEX_GAP_MS = 250;
/** Each pair's strength against a mark's moving at the same speed: the hand stirs harder than one mark. A Choice for Matt. */
export const HAND_VORTEX_GAIN = 1.5;
/** The most a pair may carry: the circulation of a stroke at SMEAR_MAX_SPEED. The emission cap, with one pair per VORTEX_DT. */
export const HAND_VORTEX_MAX_GAMMA = VORTEX_GAMMA_PER_SPEED * SMEAR_MAX_SPEED * HAND_VORTEX_GAIN;

const PERIOD_MS = VORTEX_DT * 1000;
const NONE = Object.freeze([]);
const isPoint = (p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);

/**
 * One emitter per stage.
 *   input({ hand, loopMs }) → a frozen list of vortons { x, y, gamma }: none, or one pair
 *   reset()                 → forget the stroke
 */
export function createHandVortex({
  floor = HAND_VORTEX_FLOOR,
  gapMs = HAND_VORTEX_GAP_MS,
  gain = HAND_VORTEX_GAIN,
} = {}) {
  let from = null; // where the stroke since the last pair began { x, y, t }
  let last = null; // the last frame { x, y, t }
  let path = 0; // scene units travelled since `from`
  const begin = (p) => {
    from = { ...p };
    last = { ...p };
    path = 0;
  };
  return {
    reset() {
      from = null;
      last = null;
      path = 0;
    },
    input({ hand = null, loopMs } = {}) {
      if (!isPoint(hand) || !Number.isFinite(loopMs)) {
        if (!isPoint(hand)) this.reset();
        return NONE;
      }
      const p = { x: hand.x, y: hand.y, t: loopMs };
      if (!last || p.t < last.t || p.t - last.t > gapMs) {
        begin(p);
        return NONE;
      }
      path += Math.hypot(p.x - last.x, p.y - last.y);
      last = p;
      const span = p.t - from.t;
      if (span < PERIOD_MS - 1e-9) return NONE;
      const dx = p.x - from.x;
      const dy = p.y - from.y;
      const perFrame = (path / span) * PERIOD_MS; // scene units per 60th: vortex.mjs's speed
      const chord = Math.hypot(dx, dy);
      const mid = { x: (p.x + from.x) / 2, y: (p.y + from.y) / 2 };
      begin(p);
      if ((perFrame * 1000) / PERIOD_MS < floor || chord < 1e-6) return NONE;
      // the circulation of the whole span, at the field's rate per 60th: frame-rate free
      const gamma = Math.min(HAND_VORTEX_MAX_GAMMA, VORTEX_GAMMA_PER_SPEED * perFrame * gain * (span / PERIOD_MS));
      const px = -dy / chord;
      const py = dx / chord;
      const half = VORTEX_PAIR_SEP / 2;
      return Object.freeze([
        Object.freeze({ x: mid.x + px * half, y: mid.y + py * half, gamma }),
        Object.freeze({ x: mid.x - px * half, y: mid.y - py * half, gamma: -gamma }),
      ]);
    },
  };
}
