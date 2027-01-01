// dripField.mjs — DR2 (#2765): deterministic drip trail simulator & ACCUM deposit packer.
//
// Phase DR2 of the drip program (docs/design/loot-gaps-spec.md §3, parent #2412).
// Consumes DR1's pure emitter (engine/dripEmitter.mjs) and packs moving slime beads
// into a lightweight premultiplied RGBA8 deposit texture `{ n, rgba }` that
// gl/accum.mjs composites into the ACCUM buffer via its existing source-over pass,
// so drip trails are ordinary ACCUM content and fade on ACCUM's own spectral fade.
//
// Browser-safe (pure ESM, no Node imports).
//
// Rulings carried (2026-11-29, + L3 2026-12-09):
//   - The mark stays whole (zero mark deformation, zero mutation of input marks).
//   - Armed per Look (scanography precedent): unarmed Looks and scanography-armed
//     Looks immediately return `{ dripStep: 0, dripDep: null }` with zero allocations.
//   - Wetness sets the rate inside an armed Look and never arms an unarmed Look.
//   - Drip direction: canvas down (90°, +y) by default, or per-Look `dripAngle`.
//   - Deterministic: seeded via engine/prng.js mkRng — no Math.random, no wall clock.
import { mkRng } from '../engine/prng.js';
import {
  DRIP_DEFAULT_ANGLE_DEG,
  DRIP_MIN_WETNESS,
  dripConfigFromLayout,
  emitDripSites,
} from '../engine/dripEmitter.mjs';
import { srgb2lin3 } from './filmCurve.mjs';
import { registerCostTier } from './costTiers.mjs';

/** Square RGBA8 deposit pack resolution (192×192×4 ≈ 147 KB, bilinear on GPU). */
export const DRIP_FIELD_GRID = 192;

/** Hard cap on simultaneously active drip beads on stage (Choice for Matt). */
export const DRIP_MAX_ACTIVE_DROPS = 96;

/** Spawn cadence in steps so beads form organic individual runs (Choice for Matt). */
export const DRIP_SPAWN_EVERY = 3;

/** Initial run speed in canvas px per step (Choice for Matt). */
export const DRIP_BASE_SPEED_PX = 2.4;

/** Gravity acceleration in canvas px per step² (Choice for Matt). */
export const DRIP_ACCEL_PX = 0.14;

/** Terminal viscous run speed in canvas px per step (Choice for Matt). */
export const DRIP_MAX_SPEED_PX = 9.5;

/** Maximum lifetime of one drip bead in steps (Choice for Matt). */
export const DRIP_DROP_LIFE_STEPS = 42;

/** Base premultiplied opacity of each slime deposit bead into ACCUM (Choice for Matt). */
export const DRIP_DEPOSIT_ALPHA = 0.72;

const OFF_RESULT = Object.freeze({ dripStep: 0, dripDep: null });

registerCostTier('gl/drip-field', {
  tier: 0,
  memoryBytes: DRIP_FIELD_GRID * DRIP_FIELD_GRID * 4,
  timeMs: 0.25,
  notes: 'DR2 (#2765) drip trail simulator & RGBA8 deposit pack into ACCUM (zero cost when unarmed).',
});

const clamp01 = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
};

/** Parse `#rgb` or `#rrggbb` into `[r, g, b]` in 0..1; falls back to acid slime green on invalid. */
function hexToRgb01(hex) {
  if (typeof hex !== 'string') return [0.78, 0.85, 0.23];
  const s = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) {
    return [parseInt(s.slice(1, 3), 16) / 255, parseInt(s.slice(3, 5), 16) / 255, parseInt(s.slice(5, 7), 16) / 255];
  }
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    const r = parseInt(s[1], 16);
    const g = parseInt(s[2], 16);
    const b = parseInt(s[3], 16);
    return [(r * 17) / 255, (g * 17) / 255, (b * 17) / 255];
  }
  return [0.78, 0.85, 0.23];
}

/**
 * Convert transformed GL instances (from `contract.instances`) into read-only
 * mark descriptors for DR1's `emitDripSites`, without mutating instances.
 */
export function marksFromInstances(instances) {
  if (!Array.isArray(instances) || instances.length === 0) return [];
  const out = [];
  for (let i = 0; i < instances.length; i += 1) {
    const it = instances[i];
    if (!it || !Number.isFinite(it.x) || !Number.isFinite(it.y)) continue;
    const sx = Number.isFinite(it.scaleX) ? Math.abs(it.scaleX) : Number.isFinite(it.scale) ? Math.abs(it.scale) : 1;
    const sy = Number.isFinite(it.scaleY) ? Math.abs(it.scaleY) : sx;
    out.push({
      key: it.key ?? `${it.asset ?? 'm'}:${i}`,
      x: it.x,
      y: it.y,
      w: 100 * sx,
      h: 100 * sy,
      scale: 1,
      color: typeof it.tint === 'string' ? it.tint : typeof it.color === 'string' ? it.color : null,
    });
  }
  return out;
}

/**
 * Rasterize a list of active drip beads into a square premultiplied RGBA8 pack `{ n, rgba }`
 * in GL texture orientation (row 0 = bottom of canvas y = H, row n-1 = top y = 0), so
 * `accum.mjs`'s `OVER_FS` samples it directly at exact canvas coordinates.
 */
export function packDripDeposits(drops, width, height, { n = DRIP_FIELD_GRID, linear = false } = {}) {
  const rgba = new Uint8Array(n * n * 4);
  if (!Array.isArray(drops) || drops.length === 0 || !(width > 0) || !(height > 0)) {
    return { n, rgba };
  }
  const scaleX = (n - 1) / width;
  const scaleY = (n - 1) / height;

  const splat = (cx, cy, radPx, rgb, alpha) => {
    if (!(alpha > 0.004)) return;
    const gx = cx * scaleX;
    // GL texture row 0 = bottom of canvas (y = height), row n-1 = top (y = 0)
    const gy = (1 - cy / height) * (n - 1);
    const grX = Math.max(1.15, (radPx / width) * n);
    const grY = Math.max(1.15, (radPx / height) * n);
    const x0 = Math.max(0, Math.floor(gx - grX));
    const x1 = Math.min(n - 1, Math.ceil(gx + grX));
    const y0 = Math.max(0, Math.floor(gy - grY));
    const y1 = Math.min(n - 1, Math.ceil(gy + grY));
    const invRx2 = 1 / (grX * grX);
    const invRy2 = 1 / (grY * grY);

    for (let y = y0; y <= y1; y += 1) {
      const dy = y - gy;
      const dy2 = dy * dy * invRy2;
      const row = y * n;
      for (let x = x0; x <= x1; x += 1) {
        const dx = x - gx;
        const d2 = dx * dx * invRx2 + dy2;
        if (d2 >= 1) continue;
        // Soft glossy droplet profile: fuller core, smooth edge
        const fall = 1 - d2;
        const sa = Math.min(1, alpha * fall * fall);
        const sr = rgb[0] * sa;
        const sg = rgb[1] * sa;
        const sb = rgb[2] * sa;
        const idx = (row + x) * 4;
        const da = rgba[idx + 3] / 255;
        const dr = rgba[idx] / 255;
        const dg = rgba[idx + 1] / 255;
        const db = rgba[idx + 2] / 255;
        const invSa = 1 - sa;
        rgba[idx] = Math.min(255, Math.round((sr + dr * invSa) * 255));
        rgba[idx + 1] = Math.min(255, Math.round((sg + dg * invSa) * 255));
        rgba[idx + 2] = Math.min(255, Math.round((sb + db * invSa) * 255));
        rgba[idx + 3] = Math.min(255, Math.round((sa + da * invSa) * 255));
      }
    }
  };

  for (let i = 0; i < drops.length; i += 1) {
    const d = drops[i];
    const life = 1 - d.age / Math.max(1, d.maxAge);
    if (!(life > 0)) continue;
    const baseRgb = linear ? srgb2lin3(d.rgb) : d.rgb;
    const alpha = clamp01(DRIP_DEPOSIT_ALPHA * d.strength * (0.35 + 0.65 * life));
    const headRad = d.radius * (0.65 + 0.55 * life);
    // Bridge prev -> cur with 1 midpoint neck splat so fast runs stay continuous
    const midX = (d.prevX + d.x) * 0.5;
    const midY = (d.prevY + d.y) * 0.5;
    splat(midX, midY, headRad * 0.72, baseRgb, alpha * 0.75);
    splat(d.x, d.y, headRad, baseRgb, alpha);
  }

  return { n, rgba };
}

/**
 * Stateful, deterministic per-session drip trail simulator for ACCUM (#2765).
 * Unarmed Looks and scanography-armed Looks return `{ dripStep: 0, dripDep: null }`
 * immediately with zero allocations.
 */
export function createDripField({ gridSize = DRIP_FIELD_GRID } = {}) {
  let drops = [];
  let steps = 0;
  let lastPack = null;
  let lastSeed = null;
  let lastW = 0;
  let lastH = 0;

  function reset() {
    drops = [];
    steps = 0;
    lastPack = null;
    lastSeed = null;
    lastW = 0;
    lastH = 0;
  }

  function step({
    layoutParams = null,
    marks = [],
    wetness,
    seed = 1,
    width = 0,
    height = 0,
    freeze = false,
    linear = false,
  } = {}) {
    const cfg = dripConfigFromLayout(layoutParams);
    if (!cfg.armed || !(width > 0) || !(height > 0)) {
      if (drops.length > 0 || lastPack !== null) reset();
      return OFF_RESULT;
    }

    const lp = layoutParams && typeof layoutParams === 'object' ? layoutParams : {};
    const w = clamp01(wetness !== undefined ? wetness : (lp.accumulationWetness ?? lp.wetness ?? 0));
    if (w < DRIP_MIN_WETNESS) {
      if (drops.length > 0 || lastPack !== null) reset();
      return OFF_RESULT;
    }

    if (freeze) {
      return lastPack ? { dripStep: 1, dripDep: lastPack } : OFF_RESULT;
    }

    const seedInt = Number(seed) | 0;
    if (lastSeed !== null && (lastSeed !== seedInt || lastW !== width || lastH !== height)) {
      reset();
    }
    lastSeed = seedInt;
    lastW = width;
    lastH = height;

    steps += 1;
    const rng = mkRng(((Number(seed) | 0) ^ (steps * 0x9e3779b9)) >>> 0 || 1);

    // Advance existing drops along their drip direction with gravity + viscous wobble
    const alive = [];
    for (let i = 0; i < drops.length; i += 1) {
      const d = drops[i];
      const nextAge = d.age + 1;
      if (nextAge >= d.maxAge) continue;
      const speed = Math.min(DRIP_MAX_SPEED_PX, d.speed + DRIP_ACCEL_PX * (0.6 + 0.8 * w));
      const wobble = Math.sin(nextAge * 0.35 + d.phase) * 0.35;
      const perpX = -d.dy;
      const perpY = d.dx;
      const nx = d.x + d.dx * speed + perpX * wobble;
      const ny = d.y + d.dy * speed + perpY * wobble;
      if (nx < -24 || nx > width + 24 || ny < -24 || ny > height + 24) continue;
      alive.push({
        ...d,
        prevX: d.x,
        prevY: d.y,
        x: nx,
        y: ny,
        speed,
        age: nextAge,
      });
    }

    // Spawn new drip beads along marks' lower edges via DR1's pure emitter
    if ((steps === 1 || steps % DRIP_SPAWN_EVERY === 0) && alive.length < DRIP_MAX_ACTIVE_DROPS) {
      const room = DRIP_MAX_ACTIVE_DROPS - alive.length;
      const sites = emitDripSites({
        marks,
        layoutParams,
        wetness: w,
        seed,
        step: steps,
        maxSites: Math.min(room, cfg.cap),
      });
      for (let i = 0; i < sites.length && alive.length < DRIP_MAX_ACTIVE_DROPS; i += 1) {
        const s = sites[i];
        alive.push({
          prevX: s.x,
          prevY: s.y,
          x: s.x,
          y: s.y,
          dx: s.dx,
          dy: s.dy,
          radius: Math.max(2, s.radius * 1.35),
          rgb: hexToRgb01(s.color),
          strength: s.strength,
          speed: DRIP_BASE_SPEED_PX * (0.65 + rng() * 0.7),
          phase: rng() * Math.PI * 2,
          age: 0,
          maxAge: Math.max(12, Math.round(DRIP_DROP_LIFE_STEPS * (0.65 + rng() * 0.7))),
        });
      }
    }

    drops = alive;
    if (drops.length === 0) {
      lastPack = null;
      return OFF_RESULT;
    }

    lastPack = packDripDeposits(drops, width, height, { n: gridSize, linear });
    return { dripStep: 1, dripDep: lastPack };
  }

  return {
    step,
    reset,
    activeCount: () => drops.length,
    stepCount: () => steps,
  };
}

export { DRIP_DEFAULT_ANGLE_DEG };
