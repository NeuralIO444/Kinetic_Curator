// patternAudio.mjs — apply the #1110 pattern.* route outputs to the RESOLVED pattern tracks.
//
// A route output is an offset added to each pattern track's own value, then clamped to that param's range
// by sanitizePattern. It is applied to the per-frame resolved block, which is replaced, never mutated:
// the stored `layer.pattern` is untouched, so a route never reaches a saved project (as hue does not).
// An empty or absent output returns the very same array, so the default table renders exactly as before.
// The offsets are non-finite-safe: junk is ignored, never poisons a frame.
import { sanitizePattern } from '../state/patternTrack.js';

/** @param {Array} resolved resolveLayers output  @param {object|undefined} offsets { drift?, mix?, hero?, grout?, density? } */
export function applyPatternAudio(resolved, offsets) {
  if (!offsets || !Array.isArray(resolved)) return resolved;
  const keys = Object.keys(offsets).filter((k) => Number.isFinite(offsets[k]) && offsets[k] !== 0);
  if (!keys.length) return resolved;
  for (const rl of resolved) {
    if (!rl || !rl.isPattern) continue;
    const next = { ...rl.pattern };
    // DRIFT is in how a LIVING track has grown, not in one frame of it: a route on it would restart the tissue at every zero
    const mine = next.mode === 'LIVING' ? keys.filter((k) => k !== 'drift') : keys;
    for (const k of mine) next[k] = (Number(next[k]) || 0) + offsets[k];
    rl.pattern = sanitizePattern(next);
  }
  return resolved;
}

/** How far a beat raises a LIVING track's cords at its top, on top of their RELIEF. */
export const LIVING_BEAT_LIFT = 0.35;
/** Seconds the cords take to rise with a beat and to sink after it: quick in, slow settle. */
const LIVING_RISE = 0.05;
const LIVING_SINK = 0.35;

/**
 * The cords of every LIVING track swell with the beat. Per frame and on the resolved block, like the routes above, so the
 * stored track is untouched. `update(resolved, pulse, dt)`; pulse is 0..1, or 0 with no beat.
 */
export function createLivingBeat() {
  let level = 0;
  return {
    update(resolved, pulse, dt) {
      const to = Math.min(1, Math.max(0, Number(pulse) || 0));
      level += (to - level) * (1 - Math.exp(-Math.max(0, dt) / (to > level ? LIVING_RISE : LIVING_SINK)));
      if (level < 0.002) return resolved;
      for (const rl of resolved ?? []) {
        if (!rl?.isPattern || rl.pattern?.mode !== 'LIVING') continue;
        rl.pattern = sanitizePattern({ ...rl.pattern, hero: rl.pattern.hero + LIVING_BEAT_LIFT * level });
      }
      return resolved;
    },
  };
}
