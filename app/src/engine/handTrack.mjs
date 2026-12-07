// handTrack.mjs — #2153: the pure geometry of the performer's hand.
// MediaPipe's hand landmarker (hooks/useHandInput.js) hands this module the
// 21 landmarks of one hand per video frame; everything here is a pure
// function of those landmarks and the caller's clock — no DOM, no camera,
// no globals — so the gesture law is pinned by a selfcheck, not by a webcam.
//
// THE RULINGS (Matt, 2026-11-12, on the issue):
//   · Index finger only. No whole-hand gesture vocabulary in this slice.
//   · Pinch lifts the pen: thumb tip touching the index tip = pen UP;
//     apart = pen DOWN, painting.
//   · A stroke writes wet, scent, or marks — all three, behind modes
//     (HAND_MODES); the dial (state.handMode) decides which the hand holds.
//   · The hand conducts too: presence alone (pen up or down) is the room
//     presence the loop stamps as the frame's attractor.
//
// COORDINATES. Landmarks arrive in camera-image space (x right, y down,
// 0..1). The performer faces the camera, so the stage reads the MIRROR:
// nx = 1 − x (the selfie view every camera instrument uses). ny rides
// as-is. The loop maps normalized → stage pixels against its own canvas
// size, the same space the pointer attractor lives in.
//
// PINCH. The thumb–index distance is read against the hand's own scale
// (wrist → middle-finger MCP, landmarks 0 → 9), so the threshold holds at
// any distance from the camera: pinch when dist(4, 8) / scale <
// HAND_PINCH_RATIO. The ratio is a tuning constant, stated here, Matt's
// to move after he plays it.
//
// SMOOTHING + VELOCITY. Raw landmarks jitter a few pixels a frame; the
// smoother is one exponential fold (HAND_SMOOTH per second of dt), and
// the velocity is the smoothed tip's own travel, in normalized units per
// second — the stroke's flow, which the marks mode pushes along and the
// wet/scent modes ignore. A hand that vanishes resets the smoother: a
// reappearing hand starts where it is, never streaks across the dish.

/** The stroke modes, in the dial's order (the issue's own order). */
export const HAND_MODES = Object.freeze(['wet', 'scent', 'marks']);

/** Landmark indices (MediaPipe hand topology): wrist, thumb tip, index tip, middle MCP. */
export const HAND_LM = Object.freeze({ wrist: 0, thumbTip: 4, indexTip: 8, middleMcp: 9 });

/** Pinch when thumb–index distance falls below this fraction of the hand's scale. Tuning constant. */
export const HAND_PINCH_RATIO = 0.38;

/** Exponential smoothing rate (per second) for the fingertip fold. Tuning constant. */
export const HAND_SMOOTH = 18;

/** A stroke's wet stamp amount: one stationary stamp on the wet field's own scale (dishMedium's MEDIUM_CONTACT_STAMP). */
export const HAND_WET_AMOUNT = 0.35;

/** Scent deposited per painted frame at the fingertip (the field clamps its reads at 4; organisms deposit by travel). */
export const HAND_SCENT_AMOUNT = 0.6;

/** A marks-press reach, in stage pixels: a fingertip's stir, the dish's other forces' size class. Tuning constant. */
export const HAND_PRESS_RADIUS = 90;

/**
 * How much of the stroke's flow becomes the marks' velocity per second of
 * contact. The swarm's own speed clamp stays the ceiling for hand-given
 * velocity, exactly as it is for field-given velocity (the culture hand's
 * law, engine/cultureHand.mjs). Tuning constant.
 */
export const HAND_PRESS_COUPLING = 0.9;

/**
 * The marks press, applied to one swarm system's columns: every living
 * body in the press's reach gains velocity ALONG the stroke's flow (the
 * press's vx/vy, stage px/sec), scaled by the gaussian falloff
 * exp(−(d/R)²) and the contact time — a current the marks feel, not a
 * pull toward the fingertip, so a body standing exactly on the fingertip
 * is pushed like any other (no singularity, no special case). A pure
 * function of the press and the system's state: the resolver calls it
 * from the recorded input, so a take replays the push exactly. Systems
 * without velocity columns (grids, patterns — marks that do not travel)
 * are refused quietly. Returns the number of bodies pushed.
 */
export function applyHandPress(system, press, dtSec) {
  if (!system || !press) return 0;
  const X = system.x;
  const Y = system.y;
  const VX = system.vx;
  const VY = system.vy;
  const ALIVE = system.alive;
  const n = system.n;
  if (!X || !Y || !VX || !VY || !ALIVE || !Number.isFinite(n)) return 0;
  if (!Number.isFinite(press.x) || !Number.isFinite(press.y)) return 0;
  const fx = Number.isFinite(press.vx) ? press.vx : 0;
  const fy = Number.isFinite(press.vy) ? press.vy : 0;
  if (fx === 0 && fy === 0) return 0;
  const dt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 1 / 60;
  const R = HAND_PRESS_RADIUS;
  const reach2 = 9 * R * R; // exp(−9) ≈ 0.0001: beyond 3R the push is nothing
  let pushed = 0;
  for (let i = 0; i < n; i++) {
    if (!ALIVE[i]) continue;
    const dx = X[i] - press.x;
    const dy = Y[i] - press.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= reach2) continue;
    const f = Math.exp(-d2 / (R * R)) * HAND_PRESS_COUPLING * dt;
    VX[i] += fx * f;
    VY[i] += fy * f;
    pushed++;
  }
  return pushed;
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * One frame's read of a landmark set: { tip: {nx, ny}, pinchRatio, penDown }
 * in mirrored stage-normalized coordinates, or null when the set is not a
 * usable hand (missing points, degenerate scale). Pure.
 */
export function readHand(landmarks) {
  if (!landmarks || landmarks.length <= HAND_LM.middleMcp) return null;
  const wrist = landmarks[HAND_LM.wrist];
  const thumb = landmarks[HAND_LM.thumbTip];
  const index = landmarks[HAND_LM.indexTip];
  const mcp = landmarks[HAND_LM.middleMcp];
  if (!wrist || !thumb || !index || !mcp) return null;
  for (const p of [wrist, thumb, index, mcp]) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  }
  const scale = dist(wrist, mcp);
  if (!(scale > 1e-6)) return null;
  const pinchRatio = dist(thumb, index) / scale;
  return {
    tip: { nx: clamp01(1 - index.x), ny: clamp01(index.y) },
    pinchRatio,
    penDown: pinchRatio >= HAND_PINCH_RATIO,
  };
}

/**
 * The fingertip smoother + velocity estimator. `push(read, dtSec)` folds one
 * readHand result in and returns the loop-facing sample:
 *   { present, penDown, nx, ny, vx, vy }
 * with velocity in normalized units per second (the smoothed tip's travel).
 * `push(null)` (or a non-positive dt) reports absence and resets the fold.
 */
export function createHandSmoother() {
  let tip = null; // {nx, ny} smoothed
  let vel = { vx: 0, vy: 0 };
  return {
    push(read, dtSec) {
      if (!read || !(dtSec > 0)) {
        tip = null;
        vel = { vx: 0, vy: 0 };
        return { present: false, penDown: false, nx: 0, ny: 0, vx: 0, vy: 0 };
      }
      if (!tip) {
        tip = { nx: read.tip.nx, ny: read.tip.ny };
        vel = { vx: 0, vy: 0 };
      } else {
        const k = 1 - Math.exp(-HAND_SMOOTH * dtSec);
        const px = tip.nx;
        const py = tip.ny;
        tip = { nx: tip.nx + (read.tip.nx - tip.nx) * k, ny: tip.ny + (read.tip.ny - tip.ny) * k };
        // The velocity is the smoothed travel, itself folded so one jitter
        // spike cannot shove the dish.
        const ivx = (tip.nx - px) / dtSec;
        const ivy = (tip.ny - py) / dtSec;
        vel = { vx: vel.vx + (ivx - vel.vx) * k, vy: vel.vy + (ivy - vel.vy) * k };
      }
      return { present: true, penDown: !!read.penDown, nx: tip.nx, ny: tip.ny, vx: vel.vx, vy: vel.vy };
    },
    reset() {
      tip = null;
      vel = { vx: 0, vy: 0 };
    },
  };
}
