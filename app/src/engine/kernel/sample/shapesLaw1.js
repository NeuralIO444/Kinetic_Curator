// shapesLaw1.js — #2931: the shape family under layout law 1 (Matt's rulings, Dec 20, 2026). RAD, PACK, CELL, ORBIT, FLOW.
// Each is a pure function of (seed, index, plate, count), like the law 0 sampler of the same mode, which is untouched.
import { CH, hashU32, rngForIndex } from '../rng.js';
import { mkRng } from '../../prng.js';
import { createNoise } from '../../noise.js';
import { makeSmallCache } from '../cache.js';
import { writeSampleColumns } from './columns.js';
import { circlepack, packDepth, PACK_UNIT_PX } from './circlepack.js';
import { nearestSeed } from './voronoiCells.js';

const TAU = Math.PI * 2;

const point = (ctx, x, y, t) => {
  if (writeSampleColumns(ctx, x, y, t)) return undefined;
  return t === undefined ? { x, y } : { x, y, t };
};
/** JITTER moves a mark on a drawn shape at this share: at full, the default 24 px breaks a ring or a wave into scatter. */
export const SHAPE_JITTER = 0.3;
const jittered = ({ rng, jitter }, v) => v + (rng() - 0.5) * jitter * SHAPE_JITTER;

/**
 * The seed a structure is dealt from, with the spatial offset mixed in. A named hash channel that rng.js does not list (as 'orbit',
 * 'flow', 'brush' and 'nodes' are not) ignores the offset, so a tap on the tile (#2927) would leave those layouts standing still.
 */
export const structureSeed = (seed, seedOffsets) =>
  seedOffsets?.spatial ? hashU32(seed >>> 0, CH.geo, 0x7b0000, seedOffsets) : seed >>> 0;

/** `n` well-spread points on the plate (Mitchell's best candidate), kept off the edge by `margin` of each side. */
export function spreadSeeds(rng, n, w, h, margin = 0.1) {
  const pts = [];
  for (let k = 0; k < n; k++) {
    let best = null;
    let bestD = -1;
    for (let c = 0; c < 24; c++) {
      const x = w * (margin + rng() * (1 - 2 * margin));
      const y = h * (margin + rng() * (1 - 2 * margin));
      let d = Infinity;
      for (const p of pts) d = Math.min(d, (p.x - x) ** 2 + (p.y - y) ** 2);
      if (d > bestD) {
        bestD = d;
        best = { x, y };
      }
    }
    pts.push(best);
  }
  return pts;
}

/**
 * RAD: ring k holds k shares of the marks, so the outer rings are as dense as the inner ones. The marks stand twice as close along a
 * ring as the rings stand to each other, so it reads as rings. A seed deals one ring more or fewer, and how far each ring is turned.
 */
export function radialEven(ctx) {
  const { i, count, w, h } = ctx;
  const deal = dealt(ctx, 'radial', (rng) => ({ more: Math.floor(rng() * 3) - 1, twist: 0.3 + rng() * TAU }));
  const rings = Math.max(1, Math.round(Math.sqrt(count / TAU)) + deal.more);
  const upTo = (k) => Math.round((count * k * (k + 1)) / (rings * (rings + 1)));
  let ring = Math.floor((Math.sqrt(1 + (4 * i * rings * (rings + 1)) / count) - 1) / 2);
  while (i >= upTo(ring + 1)) ring++;
  while (ring > 0 && i < upTo(ring)) ring--;
  const first = upTo(ring);
  const angle = ((i - first) / (upTo(ring + 1) - first)) * TAU + (ring + 1) * deal.twist;
  const radius = ((ring + 1) / rings) * Math.min(w, h) * 0.46;
  return point(ctx, jittered(ctx, w / 2 + Math.cos(angle) * radius), jittered(ctx, h / 2 + Math.sin(angle) * radius));
}

/**
 * PACK: circles nested against each other until the stage is full (#1195, "fill negative space, high density"). The sizes fall off almost
 * evenly from big to small. The SCALE range sets how far big and small are apart; when it is too small to fill the stage, every circle
 * is drawn larger by one factor. Law 0 keeps small circles small, and they huddle in a few clumps with bare stage between.
 */
const SOFT_SIZES = [0.1, 0.8, 1.2];
const PACK_FILL = 0.74;
function packGrowth({ count, w, h, zTiers, packScale }) {
  const [lo, hi] = packScale;
  let area = 0;
  for (let k = 0; k < count; k++) {
    const u = SOFT_SIZES[0] + SOFT_SIZES[1] * ((count - k) / count) ** SOFT_SIZES[2];
    area += Math.PI * (PACK_UNIT_PX * (lo + (hi - lo) * u) * packDepth(k, zTiers || 1)) ** 2;
  }
  return Math.max(1, Math.sqrt((PACK_FILL * w * h) / area));
}
export function packSofter(ctx) {
  const [a, b] = Array.isArray(ctx.packScale) ? ctx.packScale : [0.4, 1.6];
  if (!ctx.packGrowth) {
    ctx.packScale = [Math.min(a, b), Math.max(a, b)]; // ctx is fresh for each placement call
    ctx.packGrowth = packGrowth(ctx);
    ctx.packUnitPx = PACK_UNIT_PX * ctx.packGrowth;
  }
  const p = circlepack({ ...ctx, out: null }, SOFT_SIZES);
  const [lo, hi] = ctx.packScale;
  // circlepack.js returns the size draw in `t`. Grown by the factor it may lie past the range, and the drawn circle is the packed one.
  ctx.size = hi > lo ? ((lo + (hi - lo) * p.t) * ctx.packGrowth - lo) / (hi - lo) : p.t;
  return point(ctx, p.x, p.y, Math.min(1, Math.max(0, p.t)));
}

/** Per-seed structures. The stream is the mode's own, so it never shifts a per-item draw. */
const _dealt = makeSmallCache(12);
function dealt(ctx, name, build) {
  const { seed, seedOffsets, w, h } = ctx;
  const key = `${name}:${seed >>> 0}:${seedOffsets?.spatial || 0}:${w}:${h}`;
  return (
    _dealt.get(key) ??
    _dealt.set(key, build(mkRng(hashU32(structureSeed(seed, seedOffsets), name.split(':')[0], 1)), w, h))
  );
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
/** Neighbouring seed numbers land far apart in `t`, so the big territories do not all take one colour. */
const GOLDEN = 0.6180339887498949;
/** The clear seam between two territories, in lattice steps. */
const SEAM = 0.62;
/**
 * Every territory is tiled to its borders (#1196, "gapless cellular fill") with rows at a tilt of its own, like the grains of a metal. One
 * lattice step serves the whole stage, so a big territory gets as many marks as its area asks for.
 */
function tileCells(rng, w, h, count) {
  const seeds = unevenCells(rng, w, h);
  const grains = Array.from({ length: seeds.n }, () => ({ tilt: (rng() * Math.PI) / 3, ox: rng(), oy: rng() }));
  const reach = Math.hypot(w, h);
  const fill = (step) => {
    const out = [];
    const row = (step * Math.sqrt(3)) / 2;
    for (let k = 0; k < seeds.n; k++) {
      const { tilt, ox, oy } = grains[k];
      const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
      let far = 0; // the territory's reach: no lattice point past its farthest border is looked at
      for (let a = 0; a < 24; a++) {
        let d = 0;
        const [dx, dy] = [Math.cos((a / 24) * TAU), Math.sin((a / 24) * TAU)];
        while (d < reach) {
          const [x, y] = [seeds.x[k] + dx * d, seeds.y[k] + dy * d];
          if (x < 0 || y < 0 || x > w || y > h || nearestSeed(seeds, x, y) !== k) break;
          d += 20;
        }
        far = Math.max(far, d);
      }
      const n = Math.ceil((far * 1.3) / row) + 1;
      for (let r = -n; r <= n; r++)
        for (let q = -n; q <= n; q++) {
          const u = (q + ox + (r & 1) / 2) * step;
          const v = (r + oy) * row;
          const x = seeds.x[k] + u * c - v * s;
          const y = seeds.y[k] + u * s + v * c;
          if (x < 4 || y < 4 || x > w - 4 || y > h - 4) continue;
          let clear = true;
          for (let o = 0; o < seeds.n && clear; o++) {
            if (o === k) continue;
            const [ex, ey] = [seeds.x[o] - seeds.x[k], seeds.y[o] - seeds.y[k]];
            const gap = Math.hypot(ex, ey);
            // distance from the point to the border it shares with territory o
            clear = gap / 2 - ((x - seeds.x[k]) * ex + (y - seeds.y[k]) * ey) / gap > step * SEAM;
          }
          if (clear) out.push({ x, y, k });
        }
    }
    return out;
  };
  let step = Math.sqrt((w * h) / count);
  let marks = fill(step);
  for (let tries = 0; marks.length < count && tries < 40; tries++) marks = fill((step *= 0.97));
  // One or two marks: the lattice can miss every territory. They stand on the seeds instead.
  if (marks.length < Math.min(count, 3))
    marks = Array.from({ length: count }, (_, k) => ({
      x: seeds.x[k % seeds.n],
      y: seeds.y[k % seeds.n],
      k: k % seeds.n,
    }));
  for (let k = 0; k < marks.length; k++) marks[k].d = Math.hypot(marks[k].x - w / 2, marks[k].y - h / 2);
  // The few marks too many come off the outside, so no territory is torn in the middle.
  return marks
    .sort((a, b) => a.d - b.d)
    .slice(0, count)
    .sort((a, b) => a.k - b.k);
}
export function cellsUneven(ctx) {
  const marks = dealt(ctx, `voronoi-cells:${ctx.count}`, (rng, w, h) => tileCells(rng, w, h, ctx.count));
  const m = marks[ctx.i % marks.length];
  ctx.size = 0.5; // one size, so the tiling shows
  return point(ctx, jittered(ctx, m.x), jittered(ctx, m.y), (m.k * GOLDEN) % 1);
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
  const r = p.r * (1 + rng() * 0.08);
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
  const band = (rngForIndex(seed, 'flow', i, seedOffsets)() - 0.5) * wave.amp * 0.12; // the ribbon has a little width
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
  const { w, h } = ctx;
  const seed = structureSeed(ctx.seed, ctx.seedOffsets);
  const fieldScale = ctx.fieldScale ?? 0.004;
  const stepLen = Math.max(0.5, (ctx.brushSpacing ?? 0.5) * (ctx.brushSize ?? 24));
  const sway = DRUNK_SWAY + (ctx.wobbleAmp ?? 0) * DRUNK_GAIN;
  const pace = 0.05 + (ctx.wobbleFreq ?? 0.5) * 0.12;
  const noise = createNoise(hashU32(seed, 'brush', 1));
  const starts = spreadSeeds(mkRng(hashU32(seed, 'brush', 2)), trails, w, h);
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
