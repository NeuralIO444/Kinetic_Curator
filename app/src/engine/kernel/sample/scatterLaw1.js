// scatterLaw1.js — #2930: STRAT and POIS under layout law 1 (Matt's rulings, Dec 20, 2026). Both sets hold exactly `count` points and
// are a pure function of (seed, count, plate). The law 0 samplers, and the poissonPointSet that CELL and BRANCH build on, are untouched.
//   STRAT  one point per cell, relaxed: neighbours push each other apart. Even all over, with no strict minimum distance.
//   POIS   a strict minimum distance that breathes: it is short in some regions and long in others.
import { hashU32 } from '../rng.js';
import { mkRng } from '../../prng.js';
import { createNoise } from '../../noise.js';
import { makeSmallCache } from '../cache.js';
import { writeSampleColumns } from './columns.js';
import { SHAPE_JITTER } from './shapesLaw1.js';

const _sets = makeSmallCache(8);
function setFor(ctx, name, build) {
  const { seed, seedOffsets, count, w, h } = ctx;
  const n = Math.max(1, count | 0);
  const key = `${name}:${seed >>> 0}:${seedOffsets?.spatial || 0}:${n}:${w}:${h}`;
  return (
    _sets.get(key) ??
    _sets.set(key, build(hashU32(seed >>> 0, 'poisson', name === 'strat' ? 1 : 2, seedOffsets), n, w, h))
  );
}
const deal = (ctx, set) => {
  const p = set[ctx.i % set.length];
  if (p.size !== undefined) ctx.size = p.size;
  if (writeSampleColumns(ctx, p.x, p.y)) return undefined;
  return { x: p.x, y: p.y };
};

/** Points hashed into square cells of side `r`, so a neighbour search reads nine cells. */
function hashGrid(w, h, r) {
  const cols = Math.max(1, Math.ceil(w / r));
  const rows = Math.max(1, Math.ceil(h / r));
  const cells = new Map();
  const at = (x, y) => [
    Math.min(cols - 1, Math.max(0, Math.floor(x / r))),
    Math.min(rows - 1, Math.max(0, Math.floor(y / r))),
  ];
  return {
    add(p) {
      const [cx, cy] = at(p.x, p.y);
      const k = cy * cols + cx;
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(p);
    },
    *near(x, y) {
      const [cx, cy] = at(x, y);
      for (let gy = Math.max(0, cy - 1); gy <= Math.min(rows - 1, cy + 1); gy++)
        for (let gx = Math.max(0, cx - 1); gx <= Math.min(cols - 1, cx + 1); gx++)
          yield* cells.get(gy * cols + gx) ?? [];
    },
  };
}

const RELAX_ROUNDS = 8;
const RELAX_PUSH = 0.32;
function relaxedSet(seed, n, w, h) {
  const rng = mkRng(seed);
  const cols = Math.ceil(Math.sqrt(n * (w / h)));
  const rows = Math.ceil(n / cols);
  // The last row may be short: its cells are wider, so the plate has no empty corner.
  let pts = Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? n - row * cols : cols;
    return { x: (((i % cols) + rng()) / inRow) * w, y: ((row + rng()) / rows) * h };
  });
  const room = Math.sqrt((w * h) / n) * 1.05;
  for (let round = 0; round < RELAX_ROUNDS; round++) {
    const grid = hashGrid(w, h, room);
    for (const p of pts) grid.add(p);
    pts = pts.map((p) => {
      let dx = 0;
      let dy = 0;
      for (const q of grid.near(p.x, p.y)) {
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        if (q === p || d >= room || d === 0) continue;
        dx += ((p.x - q.x) / d) * (room - d);
        dy += ((p.y - q.y) / d) * (room - d);
      }
      return {
        x: Math.min(w, Math.max(0, p.x + dx * RELAX_PUSH)),
        y: Math.min(h, Math.max(0, p.y + dy * RELAX_PUSH)),
      };
    });
  }
  return pts;
}
export const stratRelaxed = (ctx) => {
  ctx.size = 0.35; // one size: STRAT is the calm, even field
  return deal(ctx, setFor(ctx, 'strat', relaxedSet));
};

/** The local spacing, as a multiple of the mean: a slow noise over the plate, pushed toward its two ends. */
const TIGHT = 0.42;
const LOOSE = 2.1;
export function breathingSpacing(seed, w, h) {
  const noise = createNoise(seed);
  const scale = 2.4 / Math.max(w, h);
  return (x, y) => {
    const u = Math.min(1, Math.max(0, 0.5 + noise.noise3D(x * scale, y * scale, 1.7) * 0.95));
    const s = u * u * (3 - 2 * u);
    return TIGHT * (LOOSE / TIGHT) ** s;
  };
}
const DARTS = 60;
const EASE_OFF = 0.96;
/** @returns the points, with `spacing`: point k stands at least spacing times its own `r` from every point before it. */
export function breathingSet(seed, n, w, h) {
  const rng = mkRng(seed);
  const local = breathingSpacing(seed, w, h);
  let spacing = 0.8 * Math.sqrt((w * h) / n);
  const grid = hashGrid(w, h, spacing * LOOSE);
  const pts = [];
  while (pts.length < n) {
    let placed = false;
    for (let k = 0; k < DARTS && !placed; k++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = local(x, y);
      let free = true;
      for (const q of grid.near(x, y))
        if (Math.hypot(q.x - x, q.y - y) < spacing * r) {
          free = false;
          break;
        }
      if (!free) continue;
      // A mark is as big as its room, so the crowds are fine grain and the clearings hold big marks.
      const p = { x, y, r, size: ((r - TIGHT) / (LOOSE - TIGHT)) ** 1.3 };
      grid.add(p);
      pts.push(p);
      placed = true;
    }
    if (!placed) spacing *= EASE_OFF; // the plate is full at this spacing: every later point may stand a little closer
  }
  return Object.assign(pts, { spacing });
}
export const poissonBreathing = (ctx) => deal(ctx, setFor(ctx, 'pois', breathingSet));

/**
 * NOISE: the grid as a net. The marks stand close along a few threads that run both across and down, so the warp (placement.js) shows as
 * a net pulled out of shape. The threads start and end past the stage, so the warp leaves no bare edge.
 */
const MESH = 52; // marks for each thread that runs across
const OVERSCAN = 0.05;
export function noiseNet(ctx) {
  const { i, count, w, h, rng, jitter } = ctx;
  const across = Math.max(1, Math.round(Math.sqrt(count / MESH) * Math.sqrt(h / w) * 2.2));
  const down = Math.max(1, Math.round((across * w) / h));
  const share = (across * w) / (across * w + down * h);
  const first = Math.round(count * share); // the marks of the threads that run across; the rest run down
  const flat = i < first;
  const [k, n, lines] = flat ? [i, first, across] : [i - first, count - first, down];
  const line = k % lines;
  const inLine = Math.floor((n - line - 1) / lines) + 1;
  const along = -OVERSCAN + ((Math.floor(k / lines) + 0.5) / inLine) * (1 + 2 * OVERSCAN);
  const at = (line + 0.5) / lines;
  const x = (flat ? along : at) * w + (rng() - 0.5) * jitter * SHAPE_JITTER;
  const y = (flat ? at : along) * h + (rng() - 0.5) * jitter * SHAPE_JITTER;
  ctx.size = 0.55; // one size, big enough for the threads to close
  if (writeSampleColumns(ctx, x, y, at)) return undefined;
  return { x, y, t: at };
}
