// growthSpread.js — #2924: CORAL (dla), BLOOM (eden) and BRANCH (colonize) under layout law 1. Each is the organism
// of its own spec, grown to the size of the stage: CORAL spindly and dendritic, BLOOM a compact colony (#720), BRANCH a
// tree that forks toward empty ground (#1197). Law 0 (growth.js, colonize.js) is untouched, so a take, a project or a link
// made before this renders as it always did (data/layout-modes.js LAYOUT_LAW).
//
// WHY LAW 0 CLUMPS. A mark reads cell i, and the cells are kept in birth order. So 240 marks always show the 240 OLDEST
// cells, the ones around the zygote, however far the form has grown. Here one form is grown with about as many
// cells as marks, then sized to the stage, so every cell is shown.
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
const COUNT_BANDS = [30, 60, 90, 120, 160, 200, 250, 320, 400, 500, 640, 800];
/** CORAL: a walker settles only where it touches this many cells of the form. */
const ARM_WIDTH = 1;
/** BLOOM: how lobed the colony is, and how many free places each new cell chooses from (more is smoother). */
const LOBE = 0.16;
const CHOICES = 5;
/** How far a cell may sit off its lattice point, in cells, so the form does not read as a grid. Fixed per cell. */
const OFF_GRID = 0.3;
/** Share of the form that already stands at tick 0. */
const STANDING = 0.35;
/** Share of JITTER a grown form takes: past this the arms fall apart. */
const SOFT_JITTER = 0.3;
/** Ticks a mark takes from the cell it buds from to its own. */
const BUD_TICKS = 36;
const DLA_WALK_BUDGET = 6000;

const DX8 = [1, 1, 0, -1, -1, -1, 0, 1];
const DY8 = [0, 1, 1, 1, 0, -1, -1, -1];

export const countBand = (count) => COUNT_BANDS.find((b) => count <= b) ?? COUNT_BANDS[COUNT_BANDS.length - 1];

/** The form moved and scaled so that it fills the plate inside `margin`. `stretch` caps how far one axis may outrun the other. */
function fitToPlate(cells, w, h, margin, stretch) {
  // Turn the form first, so that its long side lies along the stage's long side.
  let [xx, yy, xy, mx, my] = [0, 0, 0, 0, 0];
  for (const c of cells) {
    mx += c.x / cells.length;
    my += c.y / cells.length;
  }
  for (const c of cells) {
    xx += (c.x - mx) ** 2;
    yy += (c.y - my) ** 2;
    xy += (c.x - mx) * (c.y - my);
  }
  const turn = -0.5 * Math.atan2(2 * xy, xx - yy) + (h > w ? Math.PI / 2 : 0);
  for (const c of cells) {
    const [x, y] = [c.x, c.y];
    c.x = x * Math.cos(turn) - y * Math.sin(turn);
    c.y = x * Math.sin(turn) + y * Math.cos(turn);
  }
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const c of cells) {
    const r = c.r ?? 0.5;
    x0 = Math.min(x0, c.x - r);
    x1 = Math.max(x1, c.x + r);
    y0 = Math.min(y0, c.y - r);
    y1 = Math.max(y1, c.y + r);
  }
  const fx = (w * (1 - 2 * margin)) / (x1 - x0);
  const fy = (h * (1 - 2 * margin)) / (y1 - y0);
  const sx = Math.min(fx, fy * stretch);
  const sy = Math.min(fy, fx * stretch);
  for (const c of cells) {
    c.x = w / 2 + (c.x - (x0 + x1) / 2) * sx;
    c.y = h / 2 + (c.y - (y0 + y1) / 2) * sy;
  }
  return cells;
}

/**
 * CORAL: diffusion-limited aggregation (#720), one organism from one seed. Walkers wander in and stick. A walker takes a cell only
 * where the form is thin, so the arms stay one or two cells wide: spindly, never a ball.
 */
export function growCoral({ seed, seedOffsets = null, w, h, band, stickiness = stickinessFor(0.8) }) {
  const rng = mkRng(hashU32(seed >>> 0, 'growth', 2, seedOffsets));
  const size = 2 * Math.ceil(8 + band * 0.4) + 1;
  const mid = (size - 1) / 2;
  const at = new Int32Array(size * size).fill(-1);
  const cells = [];
  const wide = Math.sqrt(w / h); // walkers arrive from an oval of the stage's shape, so the form grows to that shape
  let reach = 1;
  const put = (gx, gy, parent) => {
    at[gy * size + gx] = cells.length;
    reach = Math.max(reach, Math.hypot((gx - mid) / wide, (gy - mid) * wide));
    cells.push({ gx, gy, x: gx + (rng() - 0.5) * OFF_GRID, y: gy + (rng() - 0.5) * OFF_GRID, parent });
  };
  put(mid, mid, -1);
  while (cells.length < band) {
    const a = rng() * Math.PI * 2;
    let gx = Math.round(mid + Math.cos(a) * (reach + 4) * wide);
    let gy = Math.round(mid + (Math.sin(a) * (reach + 4)) / wide);
    let stuck = false;
    for (let step = 0; step < DLA_WALK_BUDGET && !stuck; step++) {
      if (gx < 1 || gy < 1 || gx > size - 2 || gy > size - 2) break;
      if (Math.hypot((gx - mid) / wide, (gy - mid) * wide) > reach + 14) break;
      if (at[gy * size + gx] < 0) {
        let near = -1;
        let touching = 0;
        for (let d = 0; d < 8; d++) {
          const k = at[(gy + DY8[d]) * size + gx + DX8[d]];
          if (k < 0) continue;
          touching++;
          near = Math.max(near, k);
        }
        if (touching && touching <= ARM_WIDTH && rng() < stickiness) {
          put(gx, gy, near);
          stuck = true;
        }
      }
      if (!stuck) {
        const d = Math.floor(rng() * 8);
        gx += DX8[d];
        gy += DY8[d];
      }
    }
  }
  return fitToPlate(cells, w, h, 0.05, 1.3);
}

/**
 * BLOOM: the Eden model (#720), one colony from one cell. Every new cell divides off an older one and sits against it, so the body
 * is packed solid, with no holes. Growth runs further in some directions than others, and the rim is ragged: lichen, not dough.
 */
export function growBloom({ seed, seedOffsets = null, w, h, band }) {
  const rng = mkRng(hashU32(seed >>> 0, 'growth', 3, seedOffsets));
  const lobes = Array.from({ length: 3 }, (_, k) => ({ n: k + 2, at: rng() * Math.PI * 2, by: LOBE * (0.5 + rng()) }));
  const wide = Math.sqrt(w / h);
  /** How far out a place is, against how far growth has a right to run in that direction. */
  const depth = (x, y) => {
    const a = Math.atan2(y * wide, x / wide);
    return Math.hypot(x / wide, y * wide) / lobes.reduce((s, l) => s + l.by * Math.cos(l.n * (a - l.at)), 1);
  };
  const cells = [{ x: 0, y: 0, r: 1, parent: -1 }];
  while (cells.length < band) {
    const r = 1 - 0.5 * (cells.length / band); // the young cells at the rim are the small ones
    let best = null;
    for (let tries = 0, found = 0; tries < 4000 && found < CHOICES; tries++) {
      const parent = Math.floor(rng() * cells.length);
      const p = cells[parent];
      const a = rng() * Math.PI * 2;
      const x = p.x + Math.cos(a) * (p.r + r);
      const y = p.y + Math.sin(a) * (p.r + r);
      if (cells.some((c) => (c.x - x) ** 2 + (c.y - y) ** 2 < ((c.r + r) * 0.97) ** 2)) continue;
      found++;
      const d = depth(x, y);
      if (!best || d < best.d) best = { x, y, r, parent, d };
    }
    if (!best) break;
    cells.push(best);
  }
  return fitToPlate(cells, w, h, 0.04, 1.2);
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
    const cells = f?.cells ?? (mode === 'dla' ? growCoral : growBloom)({ seed, seedOffsets, w, h, band, stickiness });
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
  const x = f.x[k] + (rng() - 0.5) * jitter * SOFT_JITTER;
  const y = f.y[k] + (rng() - 0.5) * jitter * SOFT_JITTER;
  ctx.size = mode === 'eden' ? (f.cells[k].r - 0.5) * 1.2 : 0.05 + 0.3 * (1 - k / f.cells.length) ** 2; // CORAL: thin arms, a stouter foot
  const t = 1 - k / f.cells.length; // as in law 0, the oldest cells sit at 1; here a mark keeps its colour
  if (writeSampleColumns(ctx, x, y, t)) return;
  return { x, y, t };
}

/**
 * BRANCH: venation by space colonization (#1197), one tree from one root. Food is scattered over the stage; a shoot turns toward the
 * food ahead of it, eats what it passes, and at the end of its internode it forks. Each fork is shorter than the one before, and
 * a shoot with no food ahead stops. So the stage fills with one trunk that forks again and again, and the branches keep clear of
 * each other. The knobs scale it: influence is how far a shoot sees, kill how wide a lane it clears, step the gap between marks.
 */
const _nets = makeSmallCache(6);
/** Marks along a branch sit this far apart at first, in px on a 1000 x 700 stage; wider ones are tried until the tree fits. */
const STEPS = [9, 11, 13, 15, 17, 19, 22, 25, 29, 34, 40, 48, 58, 70];
/** The first internode, as a share of the stage's shorter side, and how much shorter each fork is. */
const INTERNODE = 0.3;
const SHORTER = 0.8;
/** The sharpest a shoot may turn, in radians for each px it grows. */
const TURN = 0.0045;
/** How far to each side of its heading a shoot sees food, in radians. */
const SEES = 1.2;

/** How wide a lane each branch keeps clear: finer for more marks. */
const laneOf = (side, band, kill) =>
  side * 0.12 * (kill / COLONIZE_KILL) * Math.min(1.7, Math.max(0.6, Math.sqrt(240 / band)));

export function branchTree(spec) {
  const { seed, seedOffsets = null, w, h, band, influence, kill, branch, step } = spec;
  const key = [seed >>> 0, seedOffsets?.spatial || 0, w, h, band, influence, kill, branch, step].join(':');
  const hit = _nets.get(key);
  if (hit) return hit;
  let tree = null;
  const scale = Math.sqrt((w * h) / 700000) * (step / COLONIZE_STEP);
  const atLeast = (0.55 * w * h) / (laneOf(Math.min(w, h), band, kill) * band); // shorter steps than this never fit
  for (const px of STEPS) {
    if (px * scale < atLeast && px !== STEPS[STEPS.length - 1]) continue;
    tree = growTree(spec, px * scale);
    if (tree.done) break;
  }
  return _nets.set(key, tree);
}

/** The root stands on one edge of the stage, near the middle of it, and faces in. */
function rootOf(rng, w, h) {
  const along = 0.38 + rng() * 0.24;
  const edge = Math.floor(rng() * 4);
  if (edge === 0) return { x: w * along, y: h - 6, head: -Math.PI / 2 };
  if (edge === 1) return { x: w * along, y: 6, head: Math.PI / 2 };
  return edge === 2 ? { x: 6, y: h * along, head: 0 } : { x: w - 6, y: h * along, head: Math.PI };
}

const turnTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

function growTree({ seed, seedOffsets = null, w, h, band, influence, kill, branch }, stepPx) {
  const rng = mkRng(hashU32(seed >>> 0, 'colonize', 1, seedOffsets));
  const side = Math.min(w, h);
  const lane = laneOf(h < w ? h : w, band, kill);
  const sight = side * 0.5 * (influence / COLONIZE_INFLUENCE);
  const wantFood = Math.min(600, Math.round((w * h) / (lane * lane * 1.6)));
  let food = poissonPointSet(seed, wantFood, w, h, seedOffsets).slice(0, wantFood);
  const root = rootOf(rng, w, h);
  const nodes = [{ x: root.x, y: root.y, parent: -1, dist: 0 }];
  let tips = [{ node: 0, head: root.head, left: side * INTERNODE, gen: 0, from: 0 }];
  /** Each food point feeds one shoot, the nearest that sees it ahead, so two shoots never chase the same ground. */
  const scents = () => {
    const pull = tips.map(() => ({ x: 0, y: 0, any: false }));
    for (const f of food) {
      let best = -1;
      let bestD = sight;
      tips.forEach((tip, k) => {
        const n = nodes[tip.node];
        const d = Math.hypot(f.x - n.x, f.y - n.y);
        if (d < bestD && Math.abs(turnTo(tip.head, Math.atan2(f.y - n.y, f.x - n.x))) < SEES) {
          bestD = d;
          best = k;
        }
      });
      if (best < 0) continue;
      const n = nodes[tips[best].node];
      const d = Math.max(1, bestD);
      pull[best].x += (f.x - n.x) / d;
      pull[best].y += (f.y - n.y) / d;
      pull[best].any = true;
    }
    return pull;
  };
  /** True when a shoot would grow into a branch that is not its own. Just after a fork the two sides are still close, so it waits. */
  const crowded = (x, y, tip) => {
    if (nodes[tip.node].dist - tip.from < lane * 1.2) return false;
    const own = new Set();
    for (let k = tip.node, back = 0; k >= 0 && back < lane * 1.5; k = nodes[k].parent, back += stepPx) own.add(k);
    return nodes.some((n, k) => !own.has(k) && Math.hypot(n.x - x, n.y - y) < lane * 0.62);
  };
  while (tips.length && nodes.length < band) {
    const pull = scents();
    const next = [];
    for (const [k, tip] of tips.entries()) {
      if (nodes.length >= band) break;
      const from = nodes[tip.node];
      if (!pull[k].any && tip.gen > 0) continue;
      const turn = pull[k].any ? turnTo(tip.head, Math.atan2(pull[k].y, pull[k].x)) : 0;
      const head = tip.head + Math.max(-TURN * stepPx, Math.min(TURN * stepPx, turn));
      const x = from.x + Math.cos(head) * stepPx;
      const y = from.y + Math.sin(head) * stepPx;
      if (x < 4 || y < 4 || x > w - 4 || y > h - 4 || crowded(x, y, tip)) continue;
      const node = nodes.length;
      nodes.push({ x, y, parent: tip.node, dist: from.dist + stepPx });
      const left = tip.left - stepPx;
      if (left > 0) {
        next.push({ ...tip, node, head, left });
        continue;
      }
      const gen = tip.gen + 1;
      const length = Math.max(lane * 0.9, side * INTERNODE * SHORTER ** gen);
      const open = 0.42 + rng() * 0.3;
      const lean = (rng() - 0.5) * 0.3;
      const ways = [head - open + lean, head + open + lean];
      if (rng() < branch * 0.6) ways.push(head + lean); // now and then a fork of three
      for (const way of ways)
        next.push({ node, head: way, left: length * (0.8 + rng() * 0.4), gen, from: from.dist + stepPx });
    }
    const grown = nodes.slice(-next.length - 1);
    food = food.filter((f) => grown.every((n) => (f.x - n.x) ** 2 + (f.y - n.y) ** 2 > lane * lane * 0.5));
    tips = next;
  }
  let far = 1;
  for (const n of nodes) {
    far = Math.max(far, n.dist);
    n.load = 1;
  }
  // Every node carries what grows beyond it, so the trunk is thick and each fork thins out toward its tips.
  for (let k = nodes.length - 1; k > 0; k--) nodes[nodes[k].parent].load += nodes[k].load;
  for (const n of nodes) n.size = (n.load / nodes.length) ** 0.4;
  return { nodes, far, done: !tips.length };
}

const knob = (v, fallback) => (Number.isFinite(v) && v > 0 ? v : fallback);

export function sampleSpreadBranch(ctx) {
  const { nodes, far } = branchTree({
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
  ctx.size = n.size * 0.8;
  if (writeSampleColumns(ctx, x, y, t)) return;
  return { x, y, t };
}
