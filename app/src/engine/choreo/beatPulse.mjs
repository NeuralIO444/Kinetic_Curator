// choreo/beatPulse.mjs — multi-channel organic per-mark beat mover on CHOREO's 'beat' layer (#3060, law 15). Pure.
//
// Matt, 2026-12-31: instead of zooming the entire canvas uniformly on every beat (metroBreath),
// each mark plugs into the shared 12-Principles feel layer (engine/feel.mjs, #2827) and the
// shared size-is-weight layer (engine/gardenBreeze.mjs) across three overlapping channels:
//   1. Slow In / Slow Out (Easy Ease), Anticipation (-30% wind-up), & 9% Overshoot — via feel.mjs `accentAt`.
//   2. Squash & Stretch       — volume-preserving anisotropic sx/sy (stretches on hit, squashes on coil/settle).
//   3. Follow-Through/Overlap — nudge leads, squash/stretch follows, tilt lags (longer on heavy marks).
//   4. Arcs                   — micro-nudge sweeps along a soft curved arc instead of a straight line.
//   5. Timing & Weight        — via gardenBreeze `weightOf`: small shapes move faster/earlier, large shapes slower/later.
//   6. Style Feel             — via feel.mjs `styleFeel`: tight styles (Swiss/Pixel) stay crisper, loose styles swing more.
//   7. Staging (Anchors)      — ~25% of marks stay completely still so motion reads against calm structure.
//
// Reads raw `o.choreo.beatLift` (un-pre-multiplied by gains.beat), so CHOREO's `applyChoreo`
// applies `layerGain('beat', levels, presence)` exactly once (no double-scaling). Active only
// under `gardenLaw >= BEAT_GARDEN_LAW` (15), so all older takes replay byte-identically.
import { POSE_IDENTITY, registerMotionSource } from '../motionCore/index.js';
import { registerCostTier } from '../../gl/costTiers.mjs';
import { FEEL_BAR_BEATS, accentAt, styleFeel } from '../feel.mjs';
import { meanSize, weightOf } from '../gardenBreeze.mjs';
import { BEAT_GARDEN_LAW } from '../garden.js';
import { registerMover } from './index.mjs';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x);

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

/** 12 Principles feel constants (Choices for Matt). */
export const BEAT_SQUASH_SHARE = 0.55; // share of scale pop expressed as volume-preserving squash & stretch
export const BEAT_SQUASH_CLAMP = 0.065; // keeps |sy/sx - 1| < 0.14 (safely inside construct STRETCH_TOLERANCE 0.15)
export const BEAT_OVERLAP_STRETCH = 0.04; // beats squash/stretch lags behind nudge
export const BEAT_OVERLAP_TILT = 0.09; // beats tilt/rotation lags behind nudge (overlapping action)
export const BEAT_ARC_CURVE = 0.35; // perpendicular arc swing on the micro-nudge path

/** Neutral reference values for normalizing feel.mjs `styleFeel` (keeps subtle Canon differences without silencing any style). */
const STYLE_STRETCH_REF = 0.065;
const STYLE_SWING_REF = 0.5;
const clampStyleMul = (x) => Math.min(1.45, Math.max(0.65, x));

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
  const uAxis = hash01(key, s ^ 0x7e1493c5);

  const anchor = uRole < BEAT_ANCHOR_SHARE;
  const scaleAmp = BEAT_SCALE_MIN + uScale * (BEAT_SCALE_MAX - BEAT_SCALE_MIN);
  const tiltDir = uTilt < 0.5 ? -1 : 1;
  const tiltAmp = BEAT_TILT_MIN_DEG + Math.abs(uTilt * 2 - 1) * (BEAT_TILT_MAX_DEG - BEAT_TILT_MIN_DEG);
  const nudgeAngle = uAngle * Math.PI * 2;
  const nudgeAmp = BEAT_NUDGE_MIN + uNudge * (BEAT_NUDGE_MAX - BEAT_NUDGE_MIN);
  const microLag = uPhase * 0.12;
  const stretchAxis = uAxis < 0.5 ? 1 : -1;
  const arcSign = (uAxis * 2) % 1 < 0.5 ? 1 : -1;

  return Object.freeze({
    anchor,
    scaleAmp,
    tiltDir,
    tiltAmp,
    nudgeAngle,
    nudgeAmp,
    microLag,
    stretchAxis,
    arcSign,
  });
}

/**
 * Evaluate the shared 12-Principles Easy-Ease beat curve (`feel.mjs` `accentAt`) on a 1-beat cycle:
 * Easy-Ease quick attack (`PUSH_BEATS`), slow settle with 9% overshoot (`OVERSHOOT`), and -30% anticipation wind-up.
 * Returns 0 for t <= 0 (anchor law).
 */
export function beatCurve(beatTime) {
  if (!(fin(beatTime) && beatTime > 0)) return 0;
  return accentAt(beatTime * FEEL_BAR_BEATS);
}

/**
 * Compute one mark's 12-Principles Easy-Ease multi-channel beat pose (squash/stretch, tilt, arced micro-nudge).
 * Obeys Motion Core's anchor law: returns POSE_IDENTITY when beatT <= 0 or non-finite, or energy <= 0.
 * @param {number} energy    normalized beat energy 0..2 (1.0 ≈ BEAT_LIFT_REF)
 * @param {number} beatT     beat clock position (beats, > 0)
 * @param {{ key: string|number, weight: number, unitPx: number, seed: number, style?: string }} mark
 */
export function beatPoseForMark(energy, beatT, mark) {
  if (!(fin(energy) && energy > 0) || !(fin(beatT) && beatT > 0)) return POSE_IDENTITY;
  const traits = markBeatTraits(mark?.key, mark?.seed);
  if (traits.anchor) return POSE_IDENTITY;

  const e = Math.min(2, energy);
  const w = clamp01(fin(mark?.weight) ? mark.weight : 0.5);
  const lag = BEAT_WEIGHT_LAG_BEATS * w + traits.microLag;
  const tBase = beatT - lag;
  if (!(tBase > 0)) return POSE_IDENTITY;

  const weightScale = 1 - 0.52 * w;
  const gain = e * weightScale;

  // Optional Canon style feel from shared engine/feel.mjs
  const sf = mark?.style ? styleFeel(mark.style) : null;
  const stretchStyleMul = sf ? clampStyleMul(sf.stretch / STYLE_STRETCH_REF) : 1;
  const swingStyleMul = sf ? clampStyleMul(sf.swing / STYLE_SWING_REF) : 1;

  // Overlapping action: nudge leads, squash/stretch follows, tilt lags (longer follow-through on heavy marks)
  const heavyCascade = 1 + 0.5 * w;
  const cNudge = beatCurve(tBase);
  const cStretch = beatCurve(tBase - BEAT_OVERLAP_STRETCH * heavyCascade);
  const cTilt = beatCurve(tBase - BEAT_OVERLAP_TILT * heavyCascade);

  if (Math.abs(cNudge) < 1e-5 && Math.abs(cStretch) < 1e-5 && Math.abs(cTilt) < 1e-5) {
    return POSE_IDENTITY;
  }

  // Volume-preserving squash & stretch (sx * sy = iso^2), clamped safely inside construct STRETCH_TOLERANCE
  const pop = traits.scaleAmp * gain * stretchStyleMul * cStretch;
  const iso = Math.max(0.75, 1 + pop * (1 - BEAT_SQUASH_SHARE * 0.5));
  const rawAniso = pop * BEAT_SQUASH_SHARE * traits.stretchAxis;
  const aniso = Math.max(-BEAT_SQUASH_CLAMP, Math.min(BEAT_SQUASH_CLAMP, rawAniso));
  const sx = Math.max(0.75, iso * (1 + aniso));
  const sy = Math.max(0.75, iso / (1 + aniso));

  // Overlapping rotation tilt with follow-through
  const dRot = traits.tiltDir * traits.tiltAmp * gain * swingStyleMul * cTilt * (1 - 0.35 * w);

  // Arced micro-displacement: primary push along nudgeAngle + curved perpendicular arc swing
  const unitPx = fin(mark?.unitPx) && mark.unitPx > 0 ? mark.unitPx : 1;
  const dist = traits.nudgeAmp * unitPx * gain * cNudge;
  const arc = Math.abs(dist) * BEAT_ARC_CURVE * traits.arcSign * Math.sin((tBase % 1) * Math.PI * 2);
  const cosA = Math.cos(traits.nudgeAngle);
  const sinA = Math.sin(traits.nudgeAngle);
  const dx = cosA * dist - sinA * arc;
  const dy = sinA * dist + cosA * arc;

  return { dx, dy, dRot, sx, sy, dAlpha: 0 };
}

registerCostTier('engine/choreo-beat', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.05,
  notes: 'CHOREO 12-Principles Easy-Ease beat (#3060, law 15): plugs into feel.mjs + gardenBreeze weightOf.',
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
  says: 'Easy-Ease 12-Principles beat via feel.mjs: anticipation coil, volume-preserving squash & stretch, overlapping tilt, arced nudge, weight timing, and quiet anchors.',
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
    const styleOf = typeof o.styleOf === 'function' ? o.styleOf : null;
    const idxOf = new Map();
    for (let i = 0; i < items.length; i += 1) idxOf.set(items[i], i);
    return {
      pose(it) {
        if (o.idle?.still?.has(it.assetId)) return POSE_IDENTITY;
        const weight = weightOf(fin(it.scale) ? Math.abs(it.scale) / mean : 1);
        const key = it.key ?? `${it.assetId ?? 'm'}:${it.index ?? idxOf.get(it) ?? 0}`;
        const style = styleOf ? styleOf(it) : null;
        return beatPoseForMark(energy, beatT, { key, weight, unitPx, seed, style });
      },
    };
  },
});
