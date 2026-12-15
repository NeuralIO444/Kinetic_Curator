// governorRelax — the Governor's cut 6 RELAXES instead of freezing (teamLab TL1.4, #2735, epic #2717, slice #2718).
//
// Under the v0 law, cut 6 (`slowRender`, source 'cut6') holds the whole instrument: the loop rolls its clock back and the
// resolver steps nothing. Under the v1 law (engine/motionLaw.mjs: relaxBeats 2, driftFloor 0.25) the same cut is a
// RELAX: the sim's speed eases from 1 down to driftFloor over relaxBeats, then drifts at driftFloor — never zero — and
// the recovery eases back the same way. A driver dropping out relaxes the piece (the 2026-09-30 principle; P6: flow
// dies away). Cut 7 (the watchdog's hard stop) and the artist's PAUSE are unchanged: they still freeze.
//
// One dt scale. `scale` is the sim's speed multiplier (1 → driftFloor). The loop advances the sim by `scale × dt` of
// loop time, so the motion's average speed IS the scale. The COST shed is the cadence: a relaxed tick is either LIVE
// (the sim steps by the dt the debt has built, and the frame is presented) or HELD (nothing advances: the loop resolves
// a dt-0 frame — an exact no-op — and presents nothing, so the canvas keeps the last live frame, as a paused tick does).
// A held tick is NOT the slowRender frame: that path pins static layouts to their seed pose, so alternating it with live
// ticks would flicker between two pictures (the capture found it: a clock-driven scene changed ~10× more on a live tick
// than on a normal one). Live ticks are every round(1/scale)-th tick, so at the floor the sim steps and the stage
// renders one tick in four. The cadence is never denser than 1/scale, so a relaxed tick never costs more than an uncut
// one, and the steady drift costs about driftFloor of a full tick's work.
//
// Pure: no store, no clock, no DOM. The loop owns the state and passes the frame in; this module only decides
// (frozen | live, how much loop time). Nothing here is recorded — a take records each frame's resolver input
// (slowRender, dtSec, loopTimeMs), so a relaxed frame replays from its recorded input and a v0 take replays frozen
// exactly as recorded. Off (law v0: relaxBeats 0 / driftFloor 0) is an early return to the legacy path.
import { lawFor, LIVE_MOTION_LAW, easeTransition, beatSecondsOf } from './motionLaw.mjs';

/** The loop's dt ceiling (liveLoop's [8, 50] ms clamp): a live relaxed tick never advances the sim more than this. */
export const RELAX_MAX_STEP_MS = 50;

/**
 * The beat a relax is counted in when the BEAT clock is unknown (no tempo set): 120 BPM. A Choice for Matt — the
 * law's relaxBeats is in beats, and a stage with no tempo still has to have a beat to count.
 */
export const RELAX_DEFAULT_BEAT_MS = 500;

/** True when the law relaxes cut 6 at all (v0 freezes). */
export function lawRelaxes(law) {
  return !!law && law.relaxBeats > 0 && law.driftFloor > 0;
}

/**
 * The relax's cadence: a relaxed tick is live once every `cadenceFor(scale)` ticks — round(1/scale), at most
 * round(1/driftFloor). Pure so the selfcheck reads the cost law directly.
 */
export function cadenceFor(law, scale) {
  const s = Number(scale);
  if (!(s > 0)) return Math.max(1, Math.round(1 / law.driftFloor));
  return Math.min(Math.max(1, Math.round(1 / s)), Math.max(1, Math.round(1 / law.driftFloor)));
}

/**
 * The relax's state machine. `step` is called once per loop tick with the tick's facts and answers how that tick
 * runs. Returns:
 *   { active: false }                                  — no relax: run the tick exactly as before (live, full dt)
 *   { active: true, live: false, scale }               — a HELD relaxed tick: dt 0, nothing advances, nothing is presented
 *   { active: true, live: true,  scale, dtMs }         — a LIVE relaxed tick: the sim advances dtMs and the frame is presented
 *
 * @param {{ law?: object }} [opts] law: the table the relax reads (default: the live law)
 */
export function createGovernorRelax({ law = lawFor(LIVE_MOTION_LAW) } = {}) {
  let scale = 1; // the sim's speed multiplier, 1 → driftFloor and back
  let from = 1; // where the current ease started
  let target = 1; // where it is going
  let progress = 1; // 0..1 along the current ease (1 = arrived)
  let debtMs = 0; // loop time owed to the sim (scale × real dt), paid out on live ticks
  let sinceLive = 0; // ticks since the sim last stepped

  const reset = () => {
    scale = 1;
    from = 1;
    target = 1;
    progress = 1;
    debtMs = 0;
    sinceLive = 0;
  };

  return {
    reset,
    /** The speed multiplier right now (1 = no relax). */
    get scale() {
      return scale;
    },
    /**
     * @param {object} f
     * @param {boolean} f.slowRender   the store's slowRender
     * @param {string|null} f.source   the store's slowRenderSource ('cut6' | 'watchdog' | null)
     * @param {boolean} f.running      false while the artist has paused
     * @param {number|null} f.beatMs    the BEAT clock's beat length in ms, or null
     * @param {number} f.dtMs           the tick's real (clamped) frame delta in ms
     */
    step({ slowRender, source, running = true, beatMs = null, dtMs }) {
      if (!lawRelaxes(law)) return { active: false }; // v0: the legacy freeze path, untouched
      // A watchdog stop is a hard stop and a pause is the artist's: both freeze whole, and the relax forgets itself —
      // a resume starts from full speed, like every other hard stop (#264 manual resume).
      if ((slowRender && source !== 'cut6') || running === false) {
        reset();
        return { active: false };
      }
      const wantTarget = slowRender ? law.driftFloor : 1;
      if (wantTarget !== target) {
        from = scale;
        target = wantTarget;
        progress = 0;
      }
      if (progress >= 1 && scale === target && target === 1) {
        // Fully recovered and not cut: the instrument runs as it always has.
        reset();
        return { active: false };
      }
      const dt = Math.max(0, Number(dtMs) || 0);
      const beatSec = beatSecondsOf(beatMs) || RELAX_DEFAULT_BEAT_MS / 1000;
      const durationMs = law.relaxBeats * beatSec * 1000;
      if (progress < 1) {
        progress = durationMs > 0 ? Math.min(1, progress + dt / durationMs) : 1;
        scale = from + (target - from) * easeTransition(progress, law);
        if (progress >= 1) scale = target; // arrive exactly
      }
      debtMs += scale * dt;
      sinceLive += 1;
      if (sinceLive < cadenceFor(law, scale)) return { active: true, live: false, scale };
      sinceLive = 0;
      const dtLive = Math.min(debtMs, RELAX_MAX_STEP_MS);
      // The excess past one step is dropped, never banked: a long hold must not burst out as a lump on the next live
      // tick (the same discipline as the loop's own dt clamp).
      debtMs = 0;
      return { active: true, live: true, scale, dtMs: dtLive };
    },
  };
}
