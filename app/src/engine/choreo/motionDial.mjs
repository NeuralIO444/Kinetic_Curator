// choreo/motionDial.mjs — MOTION, the one dial over everything that moves by itself (#3060, step 7). Pure.
//
//   0      STILL    the movers coast to a stop and the breeze dies down. The beat, the persona moves and the hand stay.
//   1/3    BREEZE   the stage as made
//   1      WILD     the breeze goes further. Never faster: bigger, as when the music lifts it.
//
// (Matt's card answers, 2026-12-23: "Still, breeze, wild"; MOTION at Still keeps "The beat and your hand".)
//
// The dial is the scene's own (state.stageMotion). What it does on a frame is recorded in input.choreo, so a take plays it
// back, whatever the dial says that day:
//
//   levels.breeze   how far the breeze goes, times whatever else was asked for
//   pace            how fast the movers go, 0..1 (absent = 1). The loop's coast carries it to the movers' clock.
//   lostMs          the time the slow movers (a phyllo head, the ground's pattern) have missed so far (absent = none)

export const MOTION_STILL = 0;
export const MOTION_BREEZE = 1 / 3;
export const MOTION_WILD = 1;
/** How much further the breeze goes at the top. The limit on a mark's whole motion stands over it (choreo/index.mjs). */
export const WILD_REACH = 5;
/** The dial is followed twice over, so a stop starts gently and ends gently: about two seconds, as when the music stops. */
const FOLLOW_MS = 450;
const SNAP = 0.001;

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

/** The dial read honestly: 0..1, anything else is the breeze. */
export const sanitizeMotion = (v) => (fin(v) ? Math.min(1, Math.max(0, v)) : MOTION_BREEZE);
/** Is it where a fresh stage has it? A project says nothing then. */
export const isBreeze = (v) => Math.abs(sanitizeMotion(v) - MOTION_BREEZE) < 0.005;

/** How far the breeze goes: nothing at STILL, as made at BREEZE, WILD_REACH at the top. */
export function reachOf(dial) {
  const m = sanitizeMotion(dial);
  if (isBreeze(m)) return 1;
  return m < MOTION_BREEZE
    ? m / MOTION_BREEZE
    : 1 + ((WILD_REACH - 1) * (m - MOTION_BREEZE)) / (1 - MOTION_BREEZE);
}

/** How fast the movers go: they slow down below BREEZE and stand at STILL. */
export const paceOf = (dial) => Math.min(1, reachOf(dial));

export const MOTION_AS_MADE = Object.freeze({ reach: 1, pace: 1, lostMs: 0 });

/** The dial as the stage follows it. One per loop. */
export function createMotionFollow() {
  let near = null;
  let at = null;
  let lostMs = 0;
  let lastMs = null;
  return {
    /** `nowMs` = the loop's time: a held or rejected frame takes it back, and is not counted twice. */
    step(dial, { nowMs, dtMs }) {
      const to = sanitizeMotion(dial);
      if (at === null) near = at = to;
      const k = 1 - Math.exp(-Math.max(0, dtMs || 0) / FOLLOW_MS);
      near += (to - near) * k;
      at += (near - at) * k;
      if (Math.abs(at - to) < SNAP && Math.abs(near - to) < SNAP) near = at = to;
      const pace = paceOf(at);
      if (lastMs !== null && nowMs < lastMs - 250) lastMs = null; // the loop's time started over
      if (lastMs !== null && nowMs > lastMs && pace < 1) lostMs += (nowMs - lastMs) * (1 - pace);
      lastMs = lastMs === null ? nowMs : Math.max(lastMs, nowMs);
      const reach = reachOf(at);
      return reach === 1 && lostMs === 0 ? MOTION_AS_MADE : { reach, pace, lostMs };
    },
  };
}

/** The frame's score with the dial in it. */
export function withMotion(input, { reach, pace, lostMs }) {
  if (reach === 1 && pace === 1 && !(lostMs > 0)) return input;
  const { levels: { breeze: asked = 1, ...others } = {}, ...rest } = input.choreo ?? {};
  const breeze = asked * reach;
  const levels = breeze === 1 ? others : { ...others, breeze };
  return {
    choreo: {
      ...(Object.keys(levels).length ? { levels } : {}),
      ...rest,
      ...(pace < 1 ? { pace } : {}),
      ...(lostMs > 0 ? { lostMs } : {}),
    },
  };
}
