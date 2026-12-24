// dialWeight.mjs — the dials that bend the marks themselves move with weight: easy-ease, a small overshoot, and a
// settle (Matt, 2026-12-22: "easy ease 12 principles of animation. Weight, over shoots etc").
//
// There is no wind-up here: on the artist's own tap that reads as lag (Matt, same day), so a persona's move carries its own.
//
// The loop runs it where the other dials are damped, so every hand gets it: the artist's tap, KINETIC, a Look, a persona,
// an undo. The document always holds the value that was chosen; only the picture travels. A take records what was drawn.

/** The dials with weight. `interlock` and `arrange` take a share of work done once, `chrome` rides on the marks, the rest read straight into the shader. */
export const WEIGHTED_DIALS = Object.freeze(['crooked', 'squash', 'clearing', 'interlock', 'arrange', 'chrome']);

/** How quickly a dial gets there (radians a second) and how much of the swing it keeps: about 9% past, then home. */
export const WEIGHT_SPEED = 7;
/** Size is weight (Matt): the ride the biggest marks take, so small ones go first and big ones settle last. */
export const WEIGHT_SPEED_BIG = 4.2;
/** ARRANGE changes the whole stage mark by mark: slow enough that each one is seen to shrink, change and grow back. */
const OWN_SPEED = { arrange: 2 };
export const WEIGHT_DAMPING = 0.6;
const STEP = 1 / 240;
const MAX_DT = 0.1;
const REST = 1e-3;

/** One per loop. step(key, target, dt) gives the value to draw; clear() forgets, so the next value is taken as it is. */
export function createDialWeight() {
  const held = new Map(); // key -> { x, v }
  return {
    step(key, target, dt, speed = OWN_SPEED[key] ?? WEIGHT_SPEED, floor = 0) {
      let d = held.get(key);
      if (!d) held.set(key, (d = { x: target, v: 0, to: target }));
      d.to = target;
      let left = Math.min(MAX_DT, Math.max(0, Number(dt) || 0));
      while (left > 1e-9) {
        const h = Math.min(STEP, left);
        d.v += (speed * speed * (target - d.x) - 2 * WEIGHT_DAMPING * speed * d.v) * h;
        d.x += d.v * h;
        left -= h;
      }
      if (Math.abs(target - d.x) < REST && Math.abs(d.v) < REST * speed) {
        d.x = target;
        d.v = 0;
      }
      return Math.max(floor, d.x); // 0 is the mark as it was made: there is nothing on the other side of it
    },
    /** The picture was moved by something else (a take playing, smoothing off): ride on from there, at rest. */
    hold(key, value) {
      held.set(key, { x: value, v: 0, to: value });
    },
    /** While the stage is paused: where the ride stands, or the chosen value as soon as the choice changes. */
    still(key, target, floor = 0) {
      const d = held.get(key);
      return d && d.to === target ? Math.max(floor, d.x) : target;
    },
    /** A paused still was shown at this value: if it is not where the ride stood, the ride is over and stays here. */
    shown(key, value) {
      const d = held.get(key);
      if (!d || (d.x !== value && Math.max(0, d.x) !== value)) this.hold(key, value);
    },
    clear: () => held.clear(),
    /** A held frame steps the dials and then takes the step back, so the ride waits for the next frame that is shown. */
    save: () => [...held].map(([k, d]) => [k, { ...d }]),
    restore(saved) {
      held.clear();
      for (const [k, d] of saved) held.set(k, d);
    },
  };
}
