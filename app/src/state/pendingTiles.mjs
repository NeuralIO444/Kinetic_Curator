// #2493 (A15) slice 2 — the pending-tile derivation (Matt's ruling,
// 2026-11-26, option 1: PENDING MARK on the target tile).
//
// While a layout/MOTION dissolve is in flight, the pressed state keeps
// naming the COMMITTED layout/motion (it stays truthful — layoutParams is
// untouched until commitVoiceMix lands the mix), and the TARGET tile wears
// a distinct pending treatment until commit. The mark is a pure derivation
// from the standing voiceMix, so it dies naturally on every exit from the
// mix: commit (voiceMix → null as the target lands), cancel (✕ / any
// write that clears the mix), and retarget (a fresh press replaces the
// mix wholesale, so the mark moves to the new target).
//
// Scope, as corrected in the slice-1 QA fix round: layout + MOTION tiles
// ONLY. Voice chips are excluded — a voice press sets activeVoiceId in the
// same set() that opens its mix, so a voice chip already names its target
// at press. Voice dissolves are therefore excluded here too: a mix with a
// targetVoiceId is a voice's road, never a layout/MOTION tile's pending
// mark, even when its target params happen to carry a different mode or
// motion. Params mixes (loadStubMode / loadMotion / applyPreset) all open
// through openParamsMix, which stamps targetVoiceId: null.
import { MOTION_MODES, isMotionActive } from '../data/voices.js';

function paramsMix(state) {
  const mix = state?.voiceMix;
  if (!mix || mix.targetVoiceId != null || !mix.to?.params) return null;
  return mix;
}

/** The layout tile the in-flight params dissolve is heading to, or null. */
export function pendingLayoutId(state) {
  const mix = paramsMix(state);
  if (!mix) return null;
  const mode = mix.to.params.mode;
  if (typeof mode !== 'string' || !mode) return null;
  return mode !== state.layoutParams?.mode ? mode : null;
}

/** The MOTION tile the in-flight params dissolve is heading to, or null. */
export function pendingMotionId(state) {
  const mix = paramsMix(state);
  if (!mix) return null;
  const target = MOTION_MODES.find((m) => isMotionActive(mix.to.params, m));
  if (!target) return null;
  return isMotionActive(state.layoutParams, target) ? null : target.id;
}

/** Both pending targets at once: { layoutId, motionId } (either may be null). */
export function pendingTileTargets(state) {
  return { layoutId: pendingLayoutId(state), motionId: pendingMotionId(state) };
}
