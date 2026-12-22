// stageLaw1.js — #2926: PHI, PHYLLO and FROND use the whole stage under layout law 1 (Matt's rulings, Dec 20, 2026).
// Each is a pure function of (seed, index, plate, count), like the law 0 sampler of the same mode, which is untouched.
import { CH, hashU32 } from '../rng.js';
import { mkRng } from '../../prng.js';
import { makeSmallCache } from '../cache.js';
import { writeSampleColumns } from './columns.js';
import { lsystemPlant, LSYS_MAX_DEPTH, LSYS_RULES } from './lsystem.js';

const TAU = Math.PI * 2;
const PHI = (1 + Math.sqrt(5)) / 2;
const jittered = ({ rng, jitter }, v) => v + (rng() - 0.5) * jitter;

/**
 * PHI and PHYLLO: the golden-angle spiral stretched to the stage. The disc becomes a rounded rectangle: near the middle the rings are
 * ellipses, and toward the edge they square off, so the corners fill. PHYLLO at divergence 0 is PHI exactly, as in law 0.
 */
const SQUARE = 6; // how square the outer ring is: 2 is an ellipse, higher is boxier
const REACH = 0.49;
function spiral(ctx, off) {
  const { i, count, w, h } = ctx;
  const angle = (TAU * i) / (PHI * PHI) + (i * off * Math.PI) / 180;
  const r = Math.sqrt((i + 0.5) / count);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const box = (Math.abs(c) ** SQUARE + Math.abs(s) ** SQUARE) ** (-1 / SQUARE); // 1 on the axes, near 1.26 toward a corner
  const stretch = 1 + (box - 1) * r * r;
  const x = jittered(ctx, w / 2 + c * r * stretch * w * REACH);
  const y = jittered(ctx, h / 2 + s * r * stretch * h * REACH);
  if (writeSampleColumns(ctx, x, y)) return undefined;
  return { x, y };
}
/** PHI never reads the PHYLLO dial, so the two stay two modes. */
export const phiFilled = (ctx) => spiral(ctx, 0);
export const phylloFilled = (ctx) => spiral(ctx, Number.isFinite(ctx.phylloDivergence) ? ctx.phylloDivergence : 0);

/**
 * FROND: a garden. Four to six plants stand along the ground, each with its own rule, size and lean. The small ones stand further
 * back and higher; the big ones are rooted below the edge, and they may grow off the stage.
 */
const _gardens = makeSmallCache(8);
function plantGarden(seed, seedOffsets, w, h) {
  const rng = mkRng(hashU32(seed, CH.geo, 0x7f0000, seedOffsets));
  const n = 4 + Math.floor(rng() * 3);
  const beds = Array.from({ length: n }, (_, k) => k);
  for (let k = n - 1; k > 0; k--) {
    const j = Math.floor(rng() * (k + 1));
    [beds[k], beds[j]] = [beds[j], beds[k]];
  }
  let all = 0;
  const plants = beds.map((bed, k) => {
    const near = n > 1 ? k / (n - 1) : 1; // 0 is the back row, 1 the front
    const tall = h * (0.55 + near * 0.6 + rng() * 0.15);
    const share = 0.6 + near;
    all += share;
    return {
      x: ((bed + 0.5 + (rng() - 0.5) * 0.6) / n) * w,
      y: h * (0.82 + near * 0.26),
      tall,
      lean: (rng() - 0.5) * 0.5,
      rule: Math.floor(rng() * LSYS_RULES.length),
      bend: 4 + rng() * 26, // wider than one plant alone, so the leaves reach into the gaps
      upTo: all,
    };
  });
  return plants.map((p, k) => ({ ...p, from: k ? plants[k - 1].upTo / all : 0, upTo: p.upTo / all }));
}
export function frondGarden(ctx) {
  const { i, count, w, h, seed, seedOffsets, lsysDepth, lsysAngle } = ctx;
  const key = `${seed >>> 0}:${seedOffsets?.spatial || 0}:${w}:${h}`;
  const garden = _gardens.get(key) ?? _gardens.set(key, plantGarden(seed, seedOffsets, w, h));
  const u = (i + 0.5) / count;
  const bed = garden.find((p) => u < p.upTo) ?? garden[garden.length - 1];
  const depth = Math.min(LSYS_MAX_DEPTH, Math.max(1, Math.round(Number(lsysDepth) || 4)));
  const plant = lsystemPlant(
    seed,
    seedOffsets,
    depth,
    (Number.isFinite(lsysAngle) ? lsysAngle : 25) + bed.bend,
    bed.rule,
  );
  // The marks step through the whole plant, tip included, however few of them it has.
  const k = Math.min(plant.n - 1, Math.floor(((u - bed.from) / (bed.upTo - bed.from)) * plant.n));
  const px = (plant.ux[k] - plant.ux[0]) * bed.tall;
  const py = (plant.uy[k] - plant.uy[0]) * bed.tall;
  const x = jittered(ctx, bed.x + px * Math.cos(bed.lean) - py * Math.sin(bed.lean));
  const y = jittered(ctx, bed.y + px * Math.sin(bed.lean) + py * Math.cos(bed.lean));
  if (writeSampleColumns(ctx, x, y, plant.ut[k])) return undefined;
  return { x, y, t: plant.ut[k] };
}
