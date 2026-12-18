/**
 * paletteMix.mjs — VJ MIX palette crossfade state machine (#278).
 *
 * Why a frame crossfade instead of blending palette tokens: instance tints
 * are baked into the atlas texture (one SVG rasterization per
 * asset|tint|accent combo), so per-frame token blending would need a full
 * atlas rebake every frame — the loop would hold frames for the whole mix.
 * The smooth-by-construction primitive is therefore two-deck: the outgoing
 * palette's last rendered frame is snapshotted into a persistent GPU target,
 * the incoming palette renders live, and the existing composite shader
 * dissolves between them over the MIX duration. Per-frame cost during a
 * mix is one fullscreen composite pass plus the normal render — no
 * per-frame allocations, no rebake churn, and the mixed frame feeds the
 * ACCUM feedback path exactly like any other frame.
 *
 * Pure logic, no GL: the live loop (liveLoop.mjs) owns the GPU targets and
 * drives this machine once per buildFrame(). Unit-tested in
 * paletteMix.selfcheck.mjs.
 */

import { LIVE_MOTION_LAW, lawFor, mixFloorSecondsFor } from '../engine/motionLaw.mjs'; // teamLab TL1.2 (#2733)

export const MIX_MIN = 0;
export const MIX_MAX = 8;
export const MIX_DEFAULT = 2;

/** Clamp a MIX slider value to the 0–8s range; non-numeric falls back to default. */
export function sanitizeMixSeconds(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return MIX_DEFAULT;
  return Math.min(MIX_MAX, Math.max(MIX_MIN, n));
}

/**
 * teamLab TL1.2 (#2733) — a MIX value as the store keeps it under the motion law: sanitized to 0–8 s, then floored at
 * the law's shortest transition, max(1 beat, 0.75 s) under v1 (the BEAT clock's tempo sets the beat). The setters
 * (the MIX action, the BEAT clock) store this; the resolver floors again at play, so a value set before the law, or
 * a voice MIX, can never cut either. Under v0 the floor is 0 and this is sanitizeMixSeconds exactly.
 */
export function lawStoredMixSeconds(v, beatBpm, law = lawFor(LIVE_MOTION_LAW)) {
  const bpm = Number(beatBpm);
  return Math.max(sanitizeMixSeconds(v), mixFloorSecondsFor(law, bpm > 0 ? 60000 / bpm : null));
}

/**
 * Smootherstep easing for the dissolve: eases in and out so the crossfade
 * never reads as a mechanical linear wipe.
 */
export function mixEase(t) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
}

/**
 * Always Alive Protocol: smooth ease-in / ease-out for item morph (chip clicks).
 * Kernel-owned (#1239): lives in app/src/engine/kernel/easing.mjs and is
 * re-exported here so the live loop's import path is unchanged while the
 * dependency arrow points gl→kernel.
 */
import { morphEase } from '../engine/kernel/easing.mjs';
export { morphEase };

/**
 * Create the crossfade state machine.
 *
 * Palette identity is compared by REFERENCE (paletteId, paletteOverrides,
 * userPalettes) — the store replaces those references on every edit rather
 * than mutating them, so identity is exact and costs nothing per frame.
 *
 * update() returns one of:
 * - { kind: 'none' }              — palette unchanged, no dissolve running
 * - { kind: 'cut' }               — change with MIX=0, or no previous frame:
 *                                  hard cut, render normally
 * - { kind: 'start', dur, retarget } — begin (or retarget) a dissolve. The
 *                                  caller snapshots the outgoing frame into
 *                                  the hold target unless retarget is true
 *                                  (a rapid successive switch re-uses the
 *                                  original held frame and just retargets
 *                                  the incoming palette — the DJ re-base, so
 *                                  the blend always converges and allocations
 *                                  never stack).
 * - { kind: 'arming' }            — dissolve armed, waiting for the incoming
 *                                  palette's atlas bake (bakeReady=false)
 * - { kind: 'mix', t }            — dissolve running, t eased in [0,1)
 * - { kind: 'done' }              — dissolve completed; caller renders the
 *                                  pure incoming frame from here on
 */
/**
 * #2868 (motion law 2: the dissolve is the live stage's transition) — the board key: the values that move the item
 * morph's signature but not palette/mode/assets — seed, seed offsets, mirror, symmetry, asset weights (liveLoop passes
 * them in that order). Compared element by element by identity (the store replaces references on edit), so a
 * seed-only roll, a mirror or symmetry press and a weight edit each dissolve like a palette switch. An absent board
 * (a caller that passes none, or a resync that named none) is adopted, never a change.
 */
function boardOf(board) {
  return Array.isArray(board) ? board.slice() : undefined;
}
function boardChanged(prev, next) {
  if (prev === undefined || !Array.isArray(next)) return false;
  if (prev.length !== next.length) return true;
  for (let i = 0; i < next.length; i++) if (!Object.is(prev[i], next[i])) return true;
  return false;
}

export function createPaletteMix() {
  let seen = null; // { id, overrides, user } — identity of the last update
  let dissolve = null; // null | { start: -1 (arming) | ms timestamp, dur }

  function update({
    id,
    overrides,
    userPalettes,
    mode,
    assetsKey,
    board,
    mixSeconds,
    now,
    canDissolve,
    bakeReady,
    scrubT,
  }) {
    const changed =
      !seen ||
      id !== seen.id ||
      overrides !== seen.overrides ||
      userPalettes !== seen.user ||
      mode !== seen.mode ||
      assetsKey !== seen.assetsKey ||
      boardChanged(seen.board, board);
    if (changed) {
      const retarget = dissolve !== null;
      seen = { id, overrides, user: userPalettes, mode, assetsKey, board: boardOf(board) };
      const dur = sanitizeMixSeconds(mixSeconds);
      if (!canDissolve || (dur <= 0 && scrubT == null)) {
        dissolve = null;
        return { kind: 'cut', retarget: false };
      }
      dissolve = { start: -1, dur };
      return { kind: 'start', dur, retarget };
    }
    if (seen.board === undefined) seen.board = boardOf(board); // #2868: a resync's board, adopted silently
    if (dissolve) {
      if (dissolve.start < 0) {
        // The incoming palette/mode combos are still baking — the loop
        // holds frames meanwhile, so the dissolve must not start early.
        if (!bakeReady) return { kind: 'arming' };
        dissolve.start = now;
        return { kind: 'mix', t: scrubT != null ? mixEase(scrubT) : 0 };
      }
      if (scrubT != null) {
        if (scrubT >= 1) {
          dissolve = null;
          return { kind: 'done' };
        }
        return { kind: 'mix', t: mixEase(scrubT) };
      }
      const t = (now - dissolve.start) / (dissolve.dur * 1000);
      if (t >= 1) {
        dissolve = null;
        return { kind: 'done' };
      }
      return { kind: 'mix', t: mixEase(t) };
    }
    return { kind: 'none' };
  }

  /** True while a dissolve is armed or running. */
  function isDissolving() {
    return dissolve !== null;
  }

  /**
   * Abandon any dissolve (context loss, dispose, snapshot failure). The
   * next update() treats the palette as freshly seen — a hard cut, never a
   * composite against a dead target.
   */
  function cancel() {
    dissolve = null;
  }

  /**
   * Silently adopt {id, overrides, mode, behave, assetsKey} as "already
   * seen", with no cut and no dissolve. For a caller-known non-visual
   * identity swap — e.g. the live loop's active-layer editing focus
   * changing, which swaps which layer's config populates these same top-
   * level fields without changing anything actually on screen (the layer
   * being left renders on from its own snapshot with the same values; the
   * layer becoming active already had these values). Without this, the
   * next update() sees id/mode/behave change and fires a cut or dissolve
   * for a frame that never visually changed.
   */
  function resync({ id, overrides, userPalettes, mode, assetsKey, board }) {
    seen = { id, overrides, user: userPalettes, mode, assetsKey, board: boardOf(board) };
    dissolve = null;
  }

  return { update, isDissolving, cancel, resync };
}
