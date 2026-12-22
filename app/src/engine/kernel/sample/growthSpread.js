// growthSpread.js — #2924: CORAL (dla), BLOOM (eden) and BRANCH (colonize) under layout law 1. Several seeds grow
// across the whole stage instead of one form in its centre. Law 0 (growth.js, colonize.js) is untouched, so a take, a
// project or a link made before this renders as it always did (data/layout-modes.js LAYOUT_LAW).
//
// WHY LAW 0 CLUMPS. A mark reads cell i, and the cells are kept in birth order. So 240 marks always show the 240 OLDEST
// cells, the ones around the zygote, however far the form has grown. Here the form is sized to the marks: the lattice
// cell (or the vein step) is chosen so that about as many cells as marks cover the stage, and every cell is shown.
//
// MOTION (Matt, 2026-12-20: always smooth, eased, no jitter). A mark owns one cell for the life of the form, so it never
// jumps between cells. The form is grown once, whole; a tick only REVEALS more of it. A mark whose cell is not out yet
// waits on the cell it will bud from, then eases out to its own place. Marks downstream ride along (overlapping action).
//
// DETERMINISM. The form is a pure function of (seed, mode, plate, count band, knobs). What a tick has revealed follows
// the audio drive, under the same contract as law 0: a cache miss replays the ticks with the drive it is given.
import { hashU32 } from '../rng.js';
import { mkRng } from '../../prng.js';
import { makeSmallCache } from '../cache.js';
import { writeSampleColumns } from './columns.js';
import { cellsPerTick, stickinessFor } from './growth.js';
import { poissonPointSet } from './poisson.js';
import { COLONIZE_BRANCH, COLONIZE_INFLUENCE, COLONIZE_KILL, COLONIZE_STEP } from './colonize.js';

/** A form is grown for a band of counts, so a count that breathes with the audio does not re-deal the stage. */
const COUNT_BANDS = [60, 120, 240, 400, 560, 800];
const MIN_SEEDS = 6;
const MAX_SEEDS = 9;
/** Share of the stage's lattice the grown cells fill: coral is open, bloom is a body. */
const FILL = { dla: 0.24, eden: 0.34 };
/** How far a cell may sit off its lattice point, in cells, so the form does not read as a grid. Fixed per cell. */
const OFF_GRID = 0.4;
/** Share of the form that already stands at tick 0. */
const STANDING = 0.35;
/** Ticks a mark takes from the cell it buds from to its own. */
const BUD_TICKS = 36;
const DLA_WALK_BUDGET = 6000;

const DX8 = [1, 1, 0, -1, -1, -1, 0, 1];
const DY8 = [0, 1, 1, 1, 0, -1, -1, -1];
/** Bloom: odds that an empty cell with 1, 2, 3 or 4 grown neighbours fills. Rising odds make dough; falling ones lichen. */
const LICHEN = [0, 1, 0.4, 0.14, 0.05];

export const countBand = (count) => COUNT_BANDS.find((b) => count <= b) ?? COUNT_BANDS[COUNT_BANDS.length - 1];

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

const seedCount = (rng) => MIN_SEEDS + Math.floor(rng() * (MAX_SEEDS - MIN_SEEDS + 1));

/** Grow the whole form. Cells come out in birth order, each with the index of the cell it budded from (-1 for a seed). */
export function growForm({ seed, seedOffsets = null, mode, w, h, band, stickiness = stickinessFor(0.8) }) {
  const rng = mkRng(hashU32(seed >>> 0, 'growth', mode === 'dla' ? 2 : 3, seedOffsets));
  const cellPx = Math.sqrt((w * h * FILL[mode]) / band);
  const cols = Math.max(8, Math.round(w / cellPx));
  const rows = Math.max(8, Math.round(h / cellPx));
  const at = new Int32Array(cols * rows).fill(-1);
  const cells = [];
  const put = (gx, gy, parent) => {
    at[gy * cols + gx] = cells.length;
    const x = ((gx + 0.5 + (rng() - 0.5) * OFF_GRID) / cols) * w;
    const y = ((gy + 0.5 + (rng() - 0.5) * OFF_GRID) / rows) * h;
    cells.push({ gx, gy, x, y, parent });
  };
  const inside = (x, y) => x >= 0 && x < cols && y >= 0 && y < rows;
  for (const p of spreadSeeds(rng, seedCount(rng), cols, rows)) {
    const gx = Math.floor(p.x);
    const gy = Math.floor(p.y);
    if (at[gy * cols + gx] < 0) put(gx, gy, -1);
  }
  const target = Math.min(band, Math.floor(cols * rows * 0.6));
  if (mode === 'eden') {
    const edge = [];
    const queued = new Uint8Array(cols * rows);
    const push = (gx, gy) => {
      for (let d = 0; d < 8; d += 2) {
        const x = gx + DX8[d];
        const y = gy + DY8[d];
        if (!inside(x, y) || at[y * cols + x] >= 0 || queued[y * cols + x]) continue;
        queued[y * cols + x] = 1;
        edge.push(y * cols + x);
      }
    };
    for (const c of cells) push(c.gx, c.gy);
    while (cells.length < target && edge.length) {
      const k = Math.floor(rng() * edge.length);
      const gx = edge[k] % cols;
      const gy = Math.floor(edge[k] / cols);
      const near = [];
      for (let d = 0; d < 8; d += 2) {
        const x = gx + DX8[d];
        const y = gy + DY8[d];
        if (inside(x, y) && at[y * cols + x] >= 0) near.push(at[y * cols + x]);
      }
      if (rng() >= LICHEN[near.length]) continue;
      edge[k] = edge[edge.length - 1];
      edge.pop();
      put(gx, gy, near[Math.floor(rng() * near.length)]);
      push(gx, gy);
    }
  } else {
    // Walkers start anywhere on the stage, not on a ring around one form, so every seed draws growth.
    while (cells.length < target) {
      let gx = Math.floor(rng() * cols);
      let gy = Math.floor(rng() * rows);
      let stuck = false;
      for (let step = 0; step < DLA_WALK_BUDGET && !stuck; step++) {
        if (at[gy * cols + gx] < 0) {
          let near = -1;
          for (let d = 0; d < 8 && near < 0; d++) {
            const x = gx + DX8[d];
            const y = gy + DY8[d];
            if (inside(x, y)) near = at[y * cols + x];
          }
          if (near >= 0 && rng() < stickiness) {
            put(gx, gy, near);
            stuck = true;
          }
        }
        if (!stuck) {
          const d = Math.floor(rng() * 8);
          gx = Math.min(cols - 1, Math.max(0, gx + DX8[d]));
          gy = Math.min(rows - 1, Math.max(0, gy + DY8[d]));
        }
      }
      if (!stuck) break;
    }
  }
  return { cells, cols, rows };
}

const ease = (p) => p * p * p * (p * (p * 6 - 15) + 10); // zero speed and zero acceleration at both ends

const _forms = makeSmallCache(8);

/** The form at `tick`: revealed that far, every cell with its place this tick. */
export function spreadFormAt(ctx, mode) {
  const { count, w, h, seed, seedOffsets, growthRate, growthBranch } = ctx;
  const tick = Math.max(0, Math.floor(Number(ctx.growthTick) || 0));
  const audio = ctx.audioEnergy == null ? null : Number(ctx.audioEnergy);
  const band = countBand(count);
  const stickiness = mode === 'dla' ? stickinessFor(growthBranch) : 0;
  const key = [seed >>> 0, seedOffsets?.spatial || 0, mode, w, h, band, stickiness].join(':');
  let f = _forms.get(key);
  if (!f || f.tick > tick) {
    const { cells } = f ?? growForm({ seed, seedOffsets, mode, w, h, band, stickiness });
    const standing = Math.ceil(cells.length * STANDING);
    f = {
      cells,
      tick: 0,
      out: standing,
      born: Float64Array.from(cells, (_, k) => (k < standing ? -BUD_TICKS : Infinity)),
      x: new Float64Array(cells.length),
      y: new Float64Array(cells.length),
      placed: -1,
    };
    _forms.set(key, f);
  }
  const perTick = (cellsPerTick(growthRate, audio) * band) / 240; // a dense stage takes as long to grow as a sparse one
  while (f.tick < tick && f.out < f.cells.length) {
    f.tick++;
    const next = Math.min(f.cells.length, f.out + perTick);
    for (let k = Math.ceil(f.out); k < next; k++) f.born[k] = f.tick;
    f.out = next;
  }
  f.tick = tick;
  if (f.placed !== tick) {
    for (let k = 0; k < f.cells.length; k++) {
      const c = f.cells[k];
      const p = ease(Math.min(1, Math.max(0, (tick - f.born[k]) / BUD_TICKS)));
      const fromX = c.parent < 0 ? c.x : f.x[c.parent]; // a parent is always earlier in the list
      const fromY = c.parent < 0 ? c.y : f.y[c.parent];
      f.x[k] = fromX + (c.x - fromX) * p;
      f.y[k] = fromY + (c.y - fromY) * p;
    }
    f.placed = tick;
  }
  return f;
}

export function sampleSpreadGrowth(ctx, mode) {
  const f = spreadFormAt(ctx, mode);
  const k = ctx.i % f.cells.length;
  const { rng, jitter } = ctx;
  const x = f.x[k] + (rng() - 0.5) * jitter;
  const y = f.y[k] + (rng() - 0.5) * jitter;
  const t = 1 - k / f.cells.length; // as in law 0, the oldest cells sit at 1; here a mark keeps its colour
  if (writeSampleColumns(ctx, x, y, t)) return;
  return { x, y, t };
}

const _nets = makeSmallCache(6);

/** Longer steps to try, shortest first, until the network has reached the whole stage with the nodes it may use. */
const STEP_STRETCH = [1, 1.15, 1.3, 1.5, 1.75, 2, 2.4, 3];
/** Share of the food a network must eat to count as having reached the stage. */
const REACHED = 0.94;

/**
 * BRANCH: space colonization from several roots, so the networks grow into each other. The step is as short as it can be
 * while about as many nodes as marks still reach the whole stage. The four knobs scale it; at their defaults they do
 * nothing.
 */
export function spreadNetwork(spec) {
  const { seed, seedOffsets = null, w, h, band, influence, kill, branch, step } = spec;
  const key = [seed >>> 0, seedOffsets?.spatial || 0, w, h, band, influence, kill, branch, step].join(':');
  const hit = _nets.get(key);
  if (hit) return hit;
  let net = null;
  for (const stretch of STEP_STRETCH) {
    net = growNetwork(spec, stretch);
    if (net.eaten >= net.want * REACHED) break;
  }
  return _nets.set(key, net);
}

function growNetwork({ seed, seedOffsets = null, w, h, band, influence, kill, branch, step }, stretch) {
  const rng = mkRng(hashU32(seed >>> 0, 'colonize', 1, seedOffsets));
  const want = Math.round(band * 0.26);
  const food = poissonPointSet(seed, want, w, h, seedOffsets).slice(0, want);
  const gap = Math.sqrt((w * h) / want);
  const stepPx = gap * 0.22 * stretch * (step / COLONIZE_STEP);
  const killPx = Math.max(stepPx * 0.75, gap * 0.3 * (kill / COLONIZE_KILL));
  const reach = gap * 3 * (influence / COLONIZE_INFLUENCE);
  const forkOdds = Math.min(1, branch * 2); // branchier than law 0 at the same knob
  const nodes = spreadSeeds(rng, seedCount(rng), w, h).map((p) => ({ ...p, parent: -1, dist: 0 }));
  // Each food point keeps its nearest node; only nodes added since the last round can be nearer.
  let live = food.map((a) => ({ x: a.x, y: a.y, node: -1, d: Infinity }));
  let seen = 0;
  while (nodes.length < band) {
    for (const a of live)
      for (let n = seen; n < nodes.length; n++) {
        const d = (a.x - nodes[n].x) ** 2 + (a.y - nodes[n].y) ** 2;
        if (d < a.d) {
          a.d = d;
          a.node = n;
        }
      }
    seen = nodes.length;
    live = live.filter((a) => a.d >= killPx * killPx);
    if (!live.length) break;
    let pulling = live.filter((a) => a.d <= reach * reach);
    if (!pulling.length) pulling = [live.reduce((m, a) => (a.d < m.d ? a : m))]; // nothing in reach: still cross the gap
    const pull = new Map();
    for (const a of pulling) {
      if (!pull.has(a.node)) pull.set(a.node, []);
      pull.get(a.node).push(a);
    }
    for (const [n, list] of pull) {
      const from = nodes[n];
      let sx = 0;
      let sy = 0;
      for (const a of list) {
        const d = Math.sqrt(a.d) || 1;
        sx += (a.x - from.x) / d;
        sy += (a.y - from.y) / d;
      }
      const base = Math.atan2(sy, sx);
      const fork = list.length > 1 && rng() < forkOdds ? 0.35 + rng() * 0.3 : 0;
      for (const angle of fork ? [base - fork, base + fork] : [base]) {
        if (nodes.length >= band) break;
        const x = Math.min(w - 4, Math.max(4, from.x + Math.cos(angle) * stepPx));
        const y = Math.min(h - 4, Math.max(4, from.y + Math.sin(angle) * stepPx));
        nodes.push({ x, y, parent: n, dist: from.dist + stepPx });
      }
    }
  }
  let far = 1;
  for (const n of nodes) far = Math.max(far, n.dist);
  return { nodes, far, eaten: want - live.length, want };
}

const knob = (v, fallback) => (Number.isFinite(v) && v > 0 ? v : fallback);

export function sampleSpreadBranch(ctx) {
  const { nodes, far } = spreadNetwork({
    seed: ctx.seed,
    seedOffsets: ctx.seedOffsets,
    w: ctx.w,
    h: ctx.h,
    band: countBand(ctx.count),
    influence: knob(ctx.colonizeInfluence, COLONIZE_INFLUENCE),
    kill: knob(ctx.colonizeKill, COLONIZE_KILL),
    step: knob(ctx.colonizeStep, COLONIZE_STEP),
    branch: Number.isFinite(ctx.colonizeBranch) ? Math.min(1, Math.max(0, ctx.colonizeBranch)) : COLONIZE_BRANCH,
  });
  const n = nodes[ctx.i % nodes.length];
  // More marks than nodes: the second pass sits halfway back along each vein, so the vein gets finer, not doubled.
  const back = ctx.i >= nodes.length && n.parent >= 0 ? nodes[n.parent] : n;
  const x = (n.x + back.x) / 2;
  const y = (n.y + back.y) / 2;
  const t = (n.dist + back.dist) / 2 / far;
  if (writeSampleColumns(ctx, x, y, t)) return;
  return { x, y, t };
}
