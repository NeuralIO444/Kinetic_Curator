// stageLaw1.js — #2926: PHI, PHYLLO and FROND use the whole stage under layout law 1 (Matt's rulings, Dec 20, 2026).
// Each is a pure function of (seed, index, plate, count), like the law 0 sampler of the same mode, which is untouched.
import { CH, hashU01, hashU32 } from '../rng.js';
import { mkRng } from '../../prng.js';
import { makeSmallCache } from '../cache.js';
import { writeSampleColumns } from './columns.js';
import { SHAPE_JITTER } from './shapesLaw1.js';
import { lsystemPlant, LSYS_MAX_DEPTH, LSYS_RULES } from './lsystem.js';

const TAU = Math.PI * 2;
const PHI = (1 + Math.sqrt(5)) / 2;
const jittered = ({ rng, jitter }, v) => v + (rng() - 0.5) * jitter * SHAPE_JITTER;

/**
 * PHI: the golden-angle spiral stretched to the stage. The disc becomes a rounded rectangle: near the middle the rings are ellipses, and
 * toward the edge they square off, so the corners fill.
 */
const SQUARE = 6; // how square the outer ring is: 2 is an ellipse, higher is boxier
const REACH = 0.49;
export function phiFilled(ctx) {
  const { i, count, w, h } = ctx;
  const turned = hashU01(ctx.seed, CH.geo, 0x7e0002, ctx.seedOffsets) * TAU; // a seed turns the whole spiral
  const angle = (TAU * i) / (PHI * PHI) + turned;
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

/**
 * PHYLLO: the seed head. A plant that turns a little more or less than the golden angle shows its spiral arms, and their number is always
 * a Fibonacci number. A seed deals 5, 8 or 13 arms and which way they curl; the DIVERGENCE dial turns on from there. The marks grow
 * from the heart to the rim, as florets do. #2931: three presets fix the angle instead: SUNFLOWER is the golden angle itself, with no arm
 * standing out; PINWHEEL keeps the dealt arms and sweeps them round; SPOKES lets them run straight out.
 */
const ARMS = [5, 8, 13];
const CURL = 75; // degrees an arm sweeps from the heart to the rim
const SWEEP = Object.freeze({ pinwheel: 200, spokes: 0 });
const dealtArms = (seed, seedOffsets) => ARMS[Math.floor(hashU01(seed, CH.geo, 0x7e0000, seedOffsets) * ARMS.length)];
/** Which way the arms curl: -1 or 1. The drift (engine/phylloDrift.mjs) starts against it. */
export const phylloCurl = (seed, seedOffsets) => (hashU01(seed, CH.geo, 0x7e0001, seedOffsets) < 0.5 ? -1 : 1);
export function phylloArms(ctx) {
  const { i, count, w, h, seed, seedOffsets } = ctx;
  const arms = dealtArms(seed, seedOffsets);
  const curl = phylloCurl(seed, seedOffsets) * (SWEEP[ctx.phylloForm] ?? CURL);
  const golden = 360 / (PHI * PHI);
  const straight = (Math.round((golden * arms) / 360) * 360) / arms; // the turn at which every `arms`-th mark lines up in a spoke
  const dial = Number.isFinite(ctx.phylloDivergence) ? ctx.phylloDivergence : 0;
  const step = ctx.phylloForm === 'sunflower' ? golden : straight + curl / count;
  const angle = (i * (step + dial) * Math.PI) / 180;
  const r = Math.sqrt((i + 0.5) / count);
  const reach = Math.min(w, h) * REACH;
  ctx.size = 0.1 + 0.8 * r;
  const x = jittered(ctx, w / 2 + Math.cos(angle) * r * reach);
  const y = jittered(ctx, h / 2 + Math.sin(angle) * r * reach);
  const t = (i % arms) / Math.max(1, arms - 1);
  if (writeSampleColumns(ctx, x, y, t)) return undefined;
  return { x, y, t };
}

/**
 * FROND: two or three whole plants, each rooted on the ground with its own rule, height and lean (#588: "branching fronds that fork, fork
 * again, and stop"). A plant forks only as often as its marks can draw, and the marks stand evenly along its stems, so every stem is a
 * closed line and the space between the stems stays clear. The DEPTH dial still caps the forks.
 */
const _gardens = makeSmallCache(8);
const MARKS_PER_SEGMENT = 1.4;
const FOREST = 3;
const LONG_BRANCHES = 0.9; // against 0.62 in law 0, so a plant opens up and its forks can be told apart
const WIDER = 13; // degrees on top of the ANGLE dial, for the same reason
function plantGarden(seed, seedOffsets, w, h, count, maxDepth, angle) {
  const rng = mkRng(hashU32(seed, CH.geo, 0x7f0000, seedOffsets));
  const n = Math.max(1, Math.min(FOREST, Math.round((w / h) * (1.2 + rng() * 0.8))));
  const tallest = Math.floor(rng() * n);
  const plants = Array.from({ length: n }, (_, k) => {
    const rule = Math.floor(rng() * LSYS_RULES.length);
    const tall = h * (k === tallest ? 1 : 0.7 + rng() * 0.2);
    const bend = (rng() - 0.5) * 8;
    let plant = null;
    for (let depth = maxDepth; depth >= 1; depth--) {
      plant = lsystemPlant(seed, seedOffsets, depth, angle + WIDER + bend, rule, LONG_BRANCHES);
      if (plant.n * MARKS_PER_SEGMENT <= count / n) break;
    }
    const upTo = new Float64Array(plant.n);
    let length = 0;
    for (let s = 0; s < plant.n; s++)
      upTo[s] = length += Math.hypot(plant.ux[s] - plant.fx[s], plant.uy[s] - plant.fy[s]);
    const x = ((k + 0.5 + (rng() - 0.5) * 0.3) / n) * w;
    return { plant, tall, upTo, length, x, lean: (rng() - 0.5) * 0.3 };
  });
  let all = 0;
  for (const p of plants) p.end = all += p.length * p.tall; // the marks stand as close on a small plant as on a big one
  return { plants, all };
}
export function frondGarden(ctx) {
  const { i, count, w, h, seed, seedOffsets, lsysDepth, lsysAngle } = ctx;
  const maxDepth = Math.min(LSYS_MAX_DEPTH, Math.max(1, Math.round(Number(lsysDepth) || 4)));
  const angle = Number.isFinite(lsysAngle) ? lsysAngle : 25;
  const key = `${seed >>> 0}:${seedOffsets?.spatial || 0}:${w}:${h}:${count}:${maxDepth}:${angle}`;
  const garden = _gardens.get(key) ?? _gardens.set(key, plantGarden(seed, seedOffsets, w, h, count, maxDepth, angle));
  const at = ((i + 0.5) / count) * garden.all;
  const bed = garden.plants.find((p) => at < p.end) ?? garden.plants[garden.plants.length - 1];
  const { plant, upTo, tall, lean } = bed;
  const along = Math.min(bed.length, bed.length - (bed.end - at) / tall);
  let lo = 0;
  let hi = plant.n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (upTo[mid] < along) lo = mid + 1;
    else hi = mid;
  }
  const start = lo ? upTo[lo - 1] : 0;
  const f = Math.max(0, (along - start) / (upTo[lo] - start || 1));
  const px = (plant.fx[lo] + (plant.ux[lo] - plant.fx[lo]) * f - plant.fx[0]) * tall;
  const py = (plant.fy[lo] + (plant.uy[lo] - plant.fy[lo]) * f - plant.fy[0]) * tall;
  ctx.size = 0.55 * (1 - plant.ut[lo]) ** 1.2 + 0.08; // thick stems, fine tips
  const x = jittered(ctx, bed.x + px * Math.cos(lean) - py * Math.sin(lean));
  const y = jittered(ctx, h * 1.01 + px * Math.sin(lean) + py * Math.cos(lean));
  if (writeSampleColumns(ctx, x, y, plant.ut[lo])) return undefined;
  return { x, y, t: plant.ut[lo] };
}
