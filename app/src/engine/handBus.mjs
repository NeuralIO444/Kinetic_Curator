// handBus.mjs — #2153: the hand's pending-sample slot. The dishLifeTouch
// pattern (engine/dishLifeTouch.mjs): wall-clock events land here the
// instant they happen; the live loop CONSUMES the latest sample once per
// frame and stamps the recorded input from it — the event never reaches
// the resolver directly, so what a take records is a frame-boundary
// decision, and the log stays the authority.
//
// The writer is hooks/useHandInput.js (the camera's rAF) — and, for tests
// and screenshots, the window.__KC_HAND__ seam the hook registers, which
// publishes through this same slot. One consumable slot: the latest
// sample wins; a consumed sample is gone (the loop asks every frame, the
// camera answers at its own rate, and a stale hand is no hand — the hook
// republishes every video frame while tracking, and publishes absence
// when the hand is lost, so the loop never paints from a frozen
// fingertip).
//
// Beside the consumable slot sits a MIRROR for the performer's eye: the
// stage's fingertip ring peeks at the latest sample whether or not the
// loop has consumed it yet. Freshness is the ring's own call, made with
// its own clock — every publish builds a fresh sample object, so a
// sample whose identity stops changing is a hand the tracker stopped
// reporting. (No clock is read in here: the determinism law keeps engine
// modules free of wall time, and the bus is never part of a replay.)

let pending = null;
let mirror = null; // the latest published sample object (null after an absence publish)

/** A hand sample arrived: { present, penDown, nx, ny, vx, vy } (handTrack's shape). */
export function publishHandSample(sample) {
  pending =
    sample && typeof sample === 'object'
      ? {
          present: !!sample.present,
          penDown: !!sample.penDown,
          nx: Number(sample.nx) || 0,
          ny: Number(sample.ny) || 0,
          vx: Number(sample.vx) || 0,
          vy: Number(sample.vy) || 0,
        }
      : null;
  mirror = pending;
}

/** Take the pending sample (or null) and clear it. Called once per frame by the loop. */
export function consumeHandSample() {
  const p = pending;
  pending = null;
  return p;
}

/** The latest published sample, consumed or not (the fingertip ring's read). */
export function peekHandSample() {
  return mirror;
}

/** Drop any pending sample without delivering it (a loop being disposed / a test). */
export function clearHandSample() {
  pending = null;
  mirror = null;
}
