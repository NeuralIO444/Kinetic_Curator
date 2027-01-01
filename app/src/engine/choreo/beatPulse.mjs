// choreo/beatPulse.mjs — multi-channel organic per-mark beat mover on CHOREO's 'beat' layer (#3060, law 15). Pure.
//
// Matt, 2026-12-31: instead of zooming the entire canvas uniformly on every beat (metroBreath),
// each mark answers the beat across three staggered, weighted channels:
//   1. Scale  — light marks pop crisp on the beat; heavy marks swell gently with slight lag; ~25% stay anchored.
//   2. Tilt   — subtle organic rotation kick (±1.2..3.2 deg), alternating direction per mark.
//   3. Nudge  — tiny directional micro-displacement (0.3..0.9% of short side) that eases back cleanly.
//
// Reads raw `o.choreo.beatLift` (un-pre-multiplied by gains.beat), so CHOREO's `applyChoreo`
// applies `layerGain('beat', levels, presence)` exactly once (no double-scaling). Active only
// under `gardenLaw >= BEAT_GARDEN_LAW` (15), so all older takes replay byte-identically.
import { POSE_IDENTITY, registerMotionSource } from '../motionCore/index.js';
import { registerCostTier } from '../../gl/costTiers.mjs';
import { meanSize, weightOf } from '../gardenBreeze.mjs';
import { BEAT_GARDEN_LAW } from '../garden.js';
import { registerMover } from './index.mjs';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

/** Reference lift matching METRO_BREATH (0.035) — kept local to avoid an engine ↔ gl import cycle. */
export const BEAT_LIFT_REF = 0.035;

/** Tunable defaults for Matt's review (Choices for Matt). */
export const BEAT_ANCHOR_SHARE = 0.25;
export const BEAT_SCALE_MIN = 0.022;
export const BEAT_SCALE_MAX = 0.068;
export const BEAT_TILT_MIN_DEG = 1.2;
export const BEAT_TILT_MAX_DEG = 3.2;
export const BEAT_NUDGE_MIN = 0.003;
export const BEAT_NUDGE_MAX = 0.009;
export const BEAT_WEIGHT_LAG_BEATS = 0.16;

/** Fast deterministic 32-bit FNV-1a hash of a mark key + seed → [0, 1). */
function hash01(key, salt) {
  let h = (2166136261 ^ (salt | 0)) >>> 0;
  const s = String(key ?? '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507) >>> 0;
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/**
 * Deterministic per-mark beat personality derived solely from mark key + seed.
 * Pure, repeatable across takes and reloads.
 */
export function markBeatTraits(key, seed = 1) {
  const s = seed | 0;
  const uRole = hash01(key, s ^ 0x13579bdf);
  const uScale = hash01(key, s ^ 0x2468ace0);
  const uTilt = hash01(key, s ^ 0x369cf258);
  const uAngle = hash01(key, s ^ 0x48be269d);
  const uNudge = hash01(key, s ^ 0x5ad04c1f);
  const uPhase = hash01(key, s ^ 0x6cf271a3);

  const anchor = uRole < BEAT_ANCHOR_SHARE;
  const scaleAmp = BEAT_SCALE_MIN + uScale * (BEAT_SCALE_MAX - BEAT_SCALE_MIN);
  const tiltDir = uTilt < 0.5 ? -1 : 1;
  const tiltAmp = BEAT_TILT_MIN_DEG + Math.abs(uTilt * 2 - 1) * (BEAT_TILT_MAX_DEG - BEAT_TILT_MIN_DEG);
  const nudgeAngle = uAngle * Math.PI * 2;
  const nudgeAmp = BEAT_NUDGE_MIN + uNudge * (BEAT_NUDGE_MAX - BEAT_NUDGE_MIN);
  const microLag = uPhase * 0.12;

  return Object.freeze({ anchor, scaleAmp, tiltDir, tiltAmp, nudgeAngle, nudgeAmp, microLag });
}

/**
 * Compute one mark's multi-channel beat pose (scale, tilt, micro-nudge).
 * Obeys Motion Core's anchor law: returns POSE_IDENTITY when beatT <= 0 or non-finite, or energy <= 0.
 * @param {number} energy    normalized beat energy 0..2 (1.0 ≈ BEAT_LIFT_REF)
 * @param {number} beatT     beat clock position (beats, > 0)
 * @param {{ key: string|number, weight: number, unitPx: number, seed: number }} mark
 */
export function beatPoseForMark(energy, beatT, mark) {
  if (!(fin(energy) && energy > 0) || !(fin(beatT) && beatT > 0)) return POSE_IDENTITY;
  const traits = markBeatTraits(mark?.key, mark?.seed);
  if (traits.anchor) return POSE_IDENTITY;

  const e = Math.min(2, energy);
  const w = fin(mark?.weight) ? Math.min(1, Math.max(0, mark.weight)) : 0.5;
  const lag = BEAT_WEIGHT_LAG_BEATS * w + traits.microLag;
  const phase = (((beatT - lag) % 1) + 1) % 1;
  const stagger = 0.55 + 0.45 * Math.cos(phase * Math.PI * 2);
  const weightScale = 1 - 0.52 * w;
  const amt = e * stagger * weightScale;
  if (!(amt > 1e-5)) return POSE_IDENTITY;

  const s = 1 + traits.scaleAmp * amt;
  const dRot = traits.tiltDir * traits.tiltAmp * amt * (1 - 0.35 * w);
  const dist = traits.nudgeAmp * (fin(mark?.unitPx) && mark.unitPx > 0 ? mark.unitPx : 1) * amt;
  const dx = Math.cos(traits.nudgeAngle) * dist;
  const dy = Math.sin(traits.nudgeAngle) * dist;
  return { dx, dy, dRot, sx: s, sy: s, dAlpha: 0 };
}

registerCostTier('engine/choreo-beat', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.04,
  notes: 'CHOREO multi-channel beat (#3060, law 15): staggered per-mark scale, tilt, and micro-nudge on the beat layer.',
});

export const CHOREO_BEAT_SOURCE_ID = 'choreo:beat';
registerMotionSource({
  id: CHOREO_BEAT_SOURCE_ID,
  family: 'driver',
  layer: 'beat',
  kind: 'free',
  timeBase: 'bars',
  costTier: 'engine/choreo-beat',
  evaluate: (node, t, ctx = {}) => beatPoseForMark(ctx.energy ?? 0, t, ctx),
});

export const beatMover = registerMover({
  id: 'beat',
  source: CHOREO_BEAT_SOURCE_ID,
  says: 'Staggered multi-channel beat response: light marks pop on the beat, heavy marks lag and swell, anchors stay still.',
  prepare(items, o) {
    if ((o.gardenLaw | 0) < BEAT_GARDEN_LAW) return null;
    if (!(fin(o.t) && o.t > 0)) return null;
    // Positive beat lift only (negative post-hit settle swing from settleHit rests cleanly).
    const beatLift = fin(o.choreo?.beatLift) ? o.choreo.beatLift : 0;
    if (!(beatLift > 0)) return null;
    const energy = Math.min(2, beatLift / BEAT_LIFT_REF);
    const unitPx = Math.min(o.W, o.H);
    const mean = meanSize(items);
    const seed = o.seed | 0;
    const beatT = o.t;
    const idxOf = new Map();
    for (let i = 0; i < items.length; i += 1) idxOf.set(items[i], i);
    return {
      pose(it) {
        if (o.idle?.still?.has(it.assetId)) return POSE_IDENTITY;
        const weight = weightOf(fin(it.scale) ? Math.abs(it.scale) / mean : 1);
        const key = it.key ?? `${it.assetId ?? 'm'}:${it.index ?? idxOf.get(it) ?? 0}`;
        return beatPoseForMark(energy, beatT, { key, weight, unitPx, seed });
      },
    };
  },
});
