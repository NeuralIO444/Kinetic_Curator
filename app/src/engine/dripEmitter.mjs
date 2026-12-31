// dripEmitter.mjs — DR1 (#2764): the pure, deterministic drip emitter.
//
// Phase DR1 of the drip program (docs/design/loot-gaps-spec.md §3, parent issue
// 2412). Foundation only: DR2 (#2765) injects these deposits into ACCUM; DR3
// (#2766) adds the Canon record, TASTE batch visibility, and the arming Look.
//
// Rulings carried (2026-11-29, + L3 2026-12-09):
//   - The mark stays whole: no deformation of the mark itself (itemDistort melt
//     is a separate per-glyph quad deformation and is out of scope here).
//   - The Look arms drip (the scanography precedent, gl/scanography.mjs): an
//     unarmed Look emits nothing whatever the wetness; wetness sets the rate
//     only inside an armed Look.
//   - Drip stands down under scanography: if scanography is armed on the Look,
//     drip emits nothing (the two never coexist).
//   - Drip direction: canvas down by default (90 deg, +y in screen space), with
//     an optional per-Look `dripAngle` constant (ruling L3). No global gravity.
//   - Hard-capped and deterministic (seeded via engine/prng.js mkRng — no
//     unseeded randomness, no timers, no mutation of input marks).
import { mkRng } from './prng.js';
import { scanoKnobsFromLayout } from '../gl/scanography.mjs';

/** Default drip direction: canvas down in screen space (+y, 90 degrees). */
export const DRIP_DEFAULT_ANGLE_DEG = 90;

/** Hard cap on emitted drip sites per individual mark in one emission step (Choice for Matt). */
export const DRIP_MAX_SITES_PER_MARK = 4;

/** Hard cap on total emitted drip sites across the stage per step (Choice for Matt). */
export const DRIP_MAX_SITES_PER_FRAME = 64;

/** Minimum wetness required inside an armed Look before any drip site emits (Choice for Matt). */
export const DRIP_MIN_WETNESS = 0.05;

/** Modest default rate multiplier inside an armed Look (Choice for Matt). */
export const DRIP_BASE_RATE = 1.0;

/** Default half-extent (px) when a mark carries no explicit size/width/height. */
const DEFAULT_MARK_RADIUS = 24;

const clamp01 = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
};

/** Normalize a drip angle in degrees into [0, 360); invalid falls back to canvas down (90). */
export function sanitizeDripAngle(angleDeg) {
  const n = Number(angleDeg);
  if (!Number.isFinite(n)) return DRIP_DEFAULT_ANGLE_DEG;
  return ((n % 360) + 360) % 360;
}

/** Unit direction vector `{ dx, dy }` in screen space for `angleDeg` (90° → { dx: 0, dy: 1 }). */
export function dripDirection(angleDeg = DRIP_DEFAULT_ANGLE_DEG) {
  const deg = sanitizeDripAngle(angleDeg);
  if (deg === 90) return Object.freeze({ dx: 0, dy: 1 });
  if (deg === 270) return Object.freeze({ dx: 0, dy: -1 });
  if (deg === 0) return Object.freeze({ dx: 1, dy: 0 });
  if (deg === 180) return Object.freeze({ dx: -1, dy: 0 });
  const rad = (deg * Math.PI) / 180;
  return Object.freeze({ dx: Math.cos(rad), dy: Math.sin(rad) });
}

function hashString(str) {
  let h = 2166136261 >>> 0;
  const s = String(str);
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function mixSeed(seed, keyHash, step) {
  let h = (Number(seed) | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (keyHash >>> 0), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ ((Number(step) | 0) + 0x27d4eb2d), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0 || 1;
}

function sanitizeCap(v, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  const i = Math.floor(n);
  if (i <= 0) return 0;
  return Math.min(DRIP_MAX_SITES_PER_FRAME, i);
}

/**
 * Read drip arming and per-Look constants from a layer's layoutParams, following
 * the scanography pattern (gl/scanography.mjs scanoKnobsFromLayout).
 *
 * - An unarmed Look always returns `armed: false` regardless of wetness.
 * - A Look with scanography armed always returns `armed: false` (standDownReason: 'scanography').
 */
export function dripConfigFromLayout(layoutParams) {
  const lp = layoutParams && typeof layoutParams === 'object' ? layoutParams : {};
  const scano = scanoKnobsFromLayout(lp);
  const dripObj = lp.drip && typeof lp.drip === 'object' ? lp.drip : null;
  const lookArmed = lp.dripArmed === true || dripObj?.armed === true;
  const angleDeg = sanitizeDripAngle(lp.dripAngle ?? dripObj?.angle ?? DRIP_DEFAULT_ANGLE_DEG);
  const rateRaw = lp.dripRate ?? dripObj?.rate;
  const rate = rateRaw == null ? DRIP_BASE_RATE : clamp01(rateRaw);
  const cap = sanitizeCap(lp.dripCap ?? dripObj?.cap, DRIP_MAX_SITES_PER_FRAME);

  if (scano.armed) {
    return Object.freeze({
      armed: false,
      standDownReason: 'scanography',
      angleDeg,
      rate: 0,
      cap: 0,
    });
  }
  if (!lookArmed || rate <= 0 || cap <= 0) {
    return Object.freeze({
      armed: false,
      standDownReason: 'unarmed',
      angleDeg,
      rate: 0,
      cap: 0,
    });
  }
  return Object.freeze({
    armed: true,
    standDownReason: null,
    angleDeg,
    rate,
    cap,
  });
}

function markExtents(mark) {
  const scale = Number.isFinite(mark.scale) && mark.scale !== 0 ? Math.abs(mark.scale) : 1;
  const baseW = Number.isFinite(mark.w)
    ? mark.w
    : Number.isFinite(mark.width)
      ? mark.width
      : Number.isFinite(mark.size)
        ? mark.size
        : DEFAULT_MARK_RADIUS * 2;
  const baseH = Number.isFinite(mark.h)
    ? mark.h
    : Number.isFinite(mark.height)
      ? mark.height
      : Number.isFinite(mark.size)
        ? mark.size
        : DEFAULT_MARK_RADIUS * 2;
  return {
    halfW: Math.max(1, (baseW * scale) / 2),
    halfH: Math.max(1, (baseH * scale) / 2),
  };
}

/**
 * Emit deterministic drip sites along a single mark's lower edge (the edge facing
 * the drip direction). Never mutates `mark`.
 */
export function emitMarkDripSites(
  mark,
  {
    seed = 1,
    step = 0,
    index = 0,
    wetness = 0,
    angleDeg = DRIP_DEFAULT_ANGLE_DEG,
    rate = DRIP_BASE_RATE,
    maxPerMark = DRIP_MAX_SITES_PER_MARK,
  } = {},
) {
  if (!mark || typeof mark !== 'object') return [];
  if (!Number.isFinite(mark.x) || !Number.isFinite(mark.y)) return [];
  const w = clamp01(wetness);
  const r = clamp01(rate);
  if (w < DRIP_MIN_WETNESS || r <= 0) return [];
  const cap = Math.min(DRIP_MAX_SITES_PER_MARK, Math.max(0, Math.floor(Number(maxPerMark) || 0)));
  if (cap <= 0) return [];

  const effRate = w * r;
  const markKey = mark.key != null ? String(mark.key) : `mark-${index}`;
  const rng = mkRng(mixSeed(seed, hashString(markKey), step));

  // Rate determines how many candidate sites on the lower edge fire this step.
  const expected = effRate * cap;
  let count = Math.floor(expected);
  if (rng() < expected - count) count += 1;
  count = Math.min(cap, count);
  if (count <= 0) return [];

  const { dx, dy } = dripDirection(angleDeg);
  const { halfW, halfH } = markExtents(mark);
  // Collect the actual lower-facing bounding-box edges (outward normal dot dir > 0),
  // weighted by projected length along the edge so sites always sit ON the mark's
  // boundary for both cardinal and diagonal dripAngle values (ruling L3).
  const edges = [];
  if (dy > 1e-9) edges.push({ axis: 'h', coord: mark.y + halfH, weight: dy * 2 * halfW });
  else if (dy < -1e-9) edges.push({ axis: 'h', coord: mark.y - halfH, weight: -dy * 2 * halfW });
  if (dx > 1e-9) edges.push({ axis: 'v', coord: mark.x + halfW, weight: dx * 2 * halfH });
  else if (dx < -1e-9) edges.push({ axis: 'v', coord: mark.x - halfW, weight: -dx * 2 * halfH });
  const totalWeight = edges.reduce((acc, e) => acc + e.weight, 0) || 1;

  const sites = [];
  for (let i = 0; i < count; i += 1) {
    let pick = rng() * totalWeight;
    let edge = edges[edges.length - 1];
    for (const e of edges) {
      if (pick <= e.weight) {
        edge = e;
        break;
      }
      pick -= e.weight;
    }
    const along = (rng() * 2 - 1) * 0.75;
    const siteX = edge.axis === 'h' ? mark.x + along * halfW : edge.coord;
    const siteY = edge.axis === 'v' ? mark.y + along * halfH : edge.coord;
    const radius = Math.max(1, (1.5 + rng() * 2.5) * (0.5 + 0.5 * w));
    const strength = clamp01(effRate * (0.65 + rng() * 0.35));
    sites.push(
      Object.freeze({
        markKey,
        x: siteX,
        y: siteY,
        dx,
        dy,
        radius,
        color: typeof mark.color === 'string' ? mark.color : null,
        strength,
        rate: effRate,
      }),
    );
  }
  return sites;
}

/**
 * Pure, deterministic drip emitter for a set of marks on stage (#2764).
 *
 * - Unarmed Look → `[]` (whatever the wetness).
 * - Scanography armed → `[]` (the two never coexist).
 * - Hard-capped at `min(maxSites, cfg.cap, DRIP_MAX_SITES_PER_FRAME)`.
 * - Marks and layoutParams are never mutated.
 */
export function emitDripSites({
  marks = [],
  layoutParams = null,
  wetness,
  seed = 1,
  step = 0,
  maxSites = DRIP_MAX_SITES_PER_FRAME,
} = {}) {
  const cfg = dripConfigFromLayout(layoutParams);
  if (!cfg.armed) return [];
  if (!Array.isArray(marks) || marks.length === 0) return [];

  const lp = layoutParams && typeof layoutParams === 'object' ? layoutParams : {};
  const w = clamp01(wetness !== undefined ? wetness : (lp.wetness ?? lp.wet ?? 0));
  if (w < DRIP_MIN_WETNESS) return [];

  const hardCap = Math.min(cfg.cap, sanitizeCap(maxSites, DRIP_MAX_SITES_PER_FRAME));
  if (hardCap <= 0) return [];

  const out = [];
  for (let i = 0; i < marks.length && out.length < hardCap; i += 1) {
    const sites = emitMarkDripSites(marks[i], {
      seed,
      step,
      index: i,
      wetness: w,
      angleDeg: cfg.angleDeg,
      rate: cfg.rate,
      maxPerMark: DRIP_MAX_SITES_PER_MARK,
    });
    for (let j = 0; j < sites.length && out.length < hardCap; j += 1) {
      out.push(sites[j]);
    }
  }
  return out;
}
