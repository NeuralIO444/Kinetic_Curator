// swarmClock.mjs — Beat clock BC5 (#2817, spec docs/design/beat-clock-spec.md C7 and C8): the swarm's fixed step. Pure.
//
// The swarm used to take one step per drawn frame, as long as the frame took (8 to 50 ms), so the same scene moved differently
// at 30, 60 and 120 fps. Under clock law SWARM_STEP_LAW it takes steps of one fixed length, counted off the frames' recorded
// deltas: 60 fps takes one per frame, 30 fps two, 120 fps one every other frame. The time left over (part of a step) is the
// `lead`: marks are drawn that far along their own velocity, so motion stays even when a frame takes no step, or two.
//
// A step is taken a quarter step early (EARLY). Steady screens at 30, 60 and 120 fps land on whole and half steps, a quarter step
// (4 ms) clear of the decision, so timer noise there cannot flip one step per frame into none and two. A stall can still leave a
// screen near the decision; then such frames happen, and the lead keeps the motion even through them.
//
// The steps sit on a grid of loop time, so the noise a step reads does not depend on the frame rate either.
import { LIVE_CLOCK_LAW, SWARM_STEP_LAW } from './clockLaw.mjs';

/** Steps per second. The swarm's own counters (a flight, a bond, a trail, a merge) are written in steps of this length. */
export const SWARM_HZ = 60;
export const SWARM_STEP_SEC = 1 / SWARM_HZ;
/** The most steps one frame may take (the CULTURE dish's cap); a longer stall is dropped, never chased. */
export const SWARM_CATCHUP_MAX_STEPS = 4;
/** How early a step may be taken, in steps; the lead runs from -EARLY to 1 - EARLY. */
export const EARLY = 0.25;

/** Does this law step the swarm on the fixed clock? Absent = the live law. */
export function swarmOnFixedStep(law = LIVE_CLOCK_LAW) {
  return law >= SWARM_STEP_LAW;
}

export function createSwarmClock() {
  let accSec = 0;
  return {
    /**
     * One frame. Returns { steps, lead, timeOf(j) }: how many steps are due, how far past the last one the frame stands (in
     * steps, -0.25 to 0.75), and the loop time in ms of due step j. A held frame owes nothing and keeps its lead: the same picture.
     */
    frame({ dtSec, loopTimeMs = 0, held = false }) {
      const dt = !held && Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0;
      accSec += dt;
      const due = Math.floor(accSec / SWARM_STEP_SEC + EARLY);
      const steps = Math.min(due, SWARM_CATCHUP_MAX_STEPS);
      accSec -= due * SWARM_STEP_SEC;
      const left = accSec;
      return {
        steps,
        lead: left / SWARM_STEP_SEC,
        timeOf: (j) => loopTimeMs - (left + (steps - 1 - j) * SWARM_STEP_SEC) * 1000,
      };
    },
    reset() {
      accSec = 0;
    },
    snapshotState: () => accSec,
    restoreState(v) {
      accSec = isSwarmClockSnapshot(v) ? v : 0;
    },
  };
}

export function isSwarmClockSnapshot(v) {
  return Number.isFinite(v) && Math.abs(v) < SWARM_STEP_SEC;
}
