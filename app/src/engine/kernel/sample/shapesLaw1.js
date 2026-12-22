// shapesLaw1.js — #2931: the shape family under layout law 1 (Matt's rulings, Dec 20, 2026). RAD, PACK, CELL, ORBIT, FLOW.
// Each is a pure function of (seed, index, plate, count), like the law 0 sampler of the same mode, which is untouched.
import { hashU32, rngForIndex } from '../rng.js';
import { mkRng } from '../../prng.js';
import { createNoise } from '../../noise.js';
import { makeSmallCache } from '../cache.js';
import { writeSampleColumns } from './columns.js';
import { circlepack } from './circlepack.js';
import { nearestSeed } from './voronoiCells.js';
import { spreadSeeds } from './growthSpread.js';

const TAU = Math.PI * 2;

const point = (ctx, x, y, t) => {
  if (writeSampleColumns(ctx, x, y, t)) return undefined;
  return t === undefined ? { x, y } : { x, y, t };
};
const jittered = ({ rng, jitter }, v) => v + (rng() - 0.5) * jitter;

/** RAD: ring k holds k shares of the marks, so the outer rings are as dense as the inner ones. */
export function radialEven(ctx) {
  const { i, count, w, h } = ctx;
  const rings = Math.max(1, Math.round(Math.sqrt(count / Math.PI)));
  const upTo = (k) => Math.round((count * k * (k + 1)) / (rings * (rings + 1)));
  let ring = Math.floor((Math.sqrt(1 + (4 * i * rings * (rings + 1)) / count) - 1) / 2);
  while (i >= upTo(ring + 1)) ring++;
  while (ring > 0 && i < upTo(ring)) ring--;
  const first = upTo(ring);
  const angle = ((i - first) / (upTo(ring + 1) - first)) * TAU + ring * 0.3;
  const radius = ((ring + 1) / rings) * Math.min(w, h) * 0.44;
  return point(ctx, jittered(ctx, w / 2 + Math.cos(angle) * radius), jittered(ctx, h / 2 + Math.sin(angle) * radius));
}

/** PACK: the sizes sit in the middle of the SCALE range and fall off almost evenly. */
const SOFT_SIZES = [0.15, 0.6, 1.1];
export const packSofter = (ctx) => circlepack(ctx, SOFT_SIZES);

/** Per-seed structures. The stream is the mode's own, so it never shifts a per-item draw. */
const _dealt = makeSmallCache(12);
function dealt(ctx, name, build) {
  const { seed, seedOffsets, w, h } = ctx;
  const key = `${name}:${seed >>> 0}:${seedOffsets?.spatial || 0}:${w}:${h}`;
  return _dealt.get(key) ?? _dealt.set(key, build(mkRng(hashU32(seed >>> 0, name, 1, seedOffsets)), w, h));
}

/** CELL: a few lone seeds own big territories; the rest crowd into small ones round two or three knots. */
const LONE_CELLS = 5;
const KNOT_CELLS = 5;
function unevenCells(rng, w, h) {
  const knots = 2 + Math.floor(rng() * 2);
  const at = spreadSeeds(rng, LONE_CELLS + knots, w, h, 0.08);
  const pts = at.slice(knots);
  const reach = Math.min(w, h) * 0.17;
  for (const c of at.slice(0, knots))
    for (let k = 0; k < KNOT_CELLS; k++) {
      const a = (k / KNOT_CELLS + rng() * 0.12) * TAU;
      const r = reach * (0.45 + rng() * 0.55);
      pts.push({
        x: Math.min(w, Math.max(0, c.x + Math.cos(a) * r)),
        y: Math.min(h, Math.max(0, c.y + Math.sin(a) * r)),
      });
    }
  return { x: Float64Array.from(pts, (p) => p.x), y: Float64Array.from(pts, (p) => p.y), n: pts.length };
}
/** The R2 sequence fills the plate evenly, so a big territory gets as many marks as its area asks for. */
/** Marks lean toward their seed by this much, so the borders between territories can be seen. */
const CELL_PULL = 0.84;
/** Neighbouring seed numbers land far apart in `t`, so the big territories do not all take one colour. */
const GOLDEN = 0.6180339887498949;
const R2_X = 0.7548776662466927;
const R2_Y = 0.5698402909980532;
export function cellsUneven(ctx) {
  const { i, w, h } = ctx;
  const seeds = dealt(ctx, 'voronoi-cells', (rng, ...plate) => ({
    ...unevenCells(rng, ...plate),
    ox: rng(),
    oy: rng(),
  }));
  const x = ((seeds.ox + i * R2_X) % 1) * w;
  const y = ((seeds.oy + i * R2_Y) % 1) * h;
  const k = nearestSeed(seeds, x, y);
  const px = seeds.x[k] + (x - seeds.x[k]) * CELL_PULL;
  const py = seeds.y[k] + (y - seeds.y[k]) * CELL_PULL;
  return point(ctx, jittered(ctx, px), jittered(ctx, py), (k * GOLDEN) % 1);
}

/** ORBIT: two to six planets, dealt per seed. Marks go to a planet by the length of its orbit. */
function dealPlanets(rng, w, h) {
  const n = 2 + Math.floor(rng() * 5);
  const size = Math.min(w, h) * (0.42 / Math.sqrt(n));
  let end = 0;
  const planets = spreadSeeds(rng, n, w, h, 0.2).map((p) => {
    const r = size * (0.55 + rng() * 0.9);
    end += r;
    return { ...p, r, end, from: rng() * TAU };
  });
  return planets.map((p) => ({ ...p, share: p.r / end, end: p.end / end }));
}
export function orbitDealt(ctx) {
  const { i, count, rng } = ctx;
  const u = (i + 0.5) / count;
  const planets = dealt(ctx, 'orbit', dealPlanets);
  const p = planets.find((q) => u < q.end) ?? planets[planets.length - 1];
  const angle = p.from + ((u - (p.end - p.share)) / p.share) * TAU;
  const r = p.r * (1 + rng() * 0.3);
  return point(ctx, p.x + Math.cos(angle) * r, p.y + Math.sin(angle) * r);
}

/** FLOW: three to five waves stacked down the stage, each with its own length, height and phase. */
function dealWaves(rng, w, h) {
  const n = 3 + Math.floor(rng() * 3);
  return Array.from({ length: n }, (_, k) => ({
    y: ((k + 0.5) / n) * h,
    amp: (h / n) * (0.35 + rng() * 0.45),
    turns: 0.8 + rng() * 1.6,
    phase: rng() * TAU,
  }));
}
export function flowStacked(ctx) {
  const { i, count, w, seed, seedOffsets } = ctx;
  const waves = dealt(ctx, 'flow', dealWaves);
  const wave = waves[i % waves.length];
  const per = Math.ceil(count / waves.length);
  const t = per > 1 ? Math.floor(i / waves.length) / (per - 1) : 0.5;
  const band = (rngForIndex(seed, 'flow', i, seedOffsets)() - 0.5) * wave.amp * 0.3; // the ribbon has a little width
  const y = wave.y + Math.sin(t * wave.turns * TAU + wave.phase) * wave.amp + band;
  return point(ctx, jittered(ctx, t * w), jittered(ctx, y), t);
}

/**
 * BRUSH: a drunker hand. The hand steers: its heading leans toward the field a little at a time and sways as it goes, so the
 * line staggers in wide bends, every stamp aims along it, and it turns back before the edge. WOBBLE AMP and FREQ add to the
 * sway. Traced once per placement call (ctx is fresh for each, as in the law 0 brush).
 */
const DRUNK_SWAY = 1.1; // radians at WOBBLE AMP 0
const DRUNK_GAIN = 0.03; // radians per px of WOBBLE AMP
const DRUNK_STEER = 0.22; // share of the way to the wanted heading, per stamp
const DRUNK_TURN = 0.42; // radians, the sharpest bend between two stamps
const EDGE = 90; // px
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function traceDrunk(ctx, trails, per) {
  const { w, h, seed, seedOffsets } = ctx;
  const fieldScale = ctx.fieldScale ?? 0.004;
  const stepLen = Math.max(0.5, (ctx.brushSpacing ?? 0.5) * (ctx.brushSize ?? 24));
  const sway = DRUNK_SWAY + (ctx.wobbleAmp ?? 0) * DRUNK_GAIN;
  const pace = 0.05 + (ctx.wobbleFreq ?? 0.5) * 0.12;
  const noise = createNoise(hashU32(seed, 'brush', 1, seedOffsets));
  const starts = spreadSeeds(mkRng(hashU32(seed, 'brush', 2, seedOffsets)), trails, w, h);
  return starts.map((start, k) => {
    let { x, y } = start;
    const field = () => noise.noise3D(x * fieldScale, y * fieldScale, 7.3) * TAU;
    let heading = field();
    const pts = [];
    for (let s = 0; s < per; s++) {
      let want = field() + noise.noise3D(s * pace, k * 13.7 + 5, 3.1) * sway * 1.6;
      const near = Math.min(x, w - x, y, h - y);
      if (near < EDGE) {
        const home = Math.atan2(h / 2 - y, w / 2 - x);
        want += wrapAngle(home - want) * Math.min(1, (EDGE - near) / (EDGE * 0.6));
      }
      heading += Math.min(DRUNK_TURN, Math.max(-DRUNK_TURN, wrapAngle(want - heading) * DRUNK_STEER));
      x = Math.min(w, Math.max(0, x + Math.cos(heading) * stepLen));
      y = Math.min(h, Math.max(0, y + Math.sin(heading) * stepLen));
      pts.push({ x, y, rot01: (((((heading * 180) / Math.PI) % 360) + 540) % 360) / 360 });
    }
    return pts;
  });
}
export function brushDrunk(ctx) {
  const trails = Math.max(1, Math.round(ctx.trailCount ?? 6));
  const per = Math.max(1, Math.ceil(ctx.count / trails));
  ctx._drunk ??= traceDrunk(ctx, trails, per);
  const step = ctx.i % per;
  const p = ctx._drunk[Math.floor(ctx.i / per) % trails][step];
  const t = per > 1 ? step / (per - 1) : 0.5;
  if (writeSampleColumns(ctx, p.x, p.y, t, p.rot01)) return undefined;
  return { x: p.x, y: p.y, t, rot01: p.rot01 };
}
