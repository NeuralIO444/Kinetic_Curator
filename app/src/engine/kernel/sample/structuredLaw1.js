// structuredLaw1.js — #2929: the structured modes under layout law 1 (Matt's rulings, Dec 20, 2026). GRID, ABACUS, Z, RAIL, CA.
// Each is a pure function of (seed, index, plate, count), like the law 0 sampler of the same mode, which is untouched.
import { CH, hashU01, hashU32 } from '../rng.js';
import { mkRng } from '../../prng.js';
import { makeSmallCache } from '../cache.js';
import { makeCaField } from '../field/index.js';
import { writeSampleColumns } from './columns.js';
import { SHAPE_JITTER } from './shapesLaw1.js';

const point = (ctx, x, y, t) => {
  if (writeSampleColumns(ctx, x, y, t)) return undefined;
  return t === undefined ? { x, y } : { x, y, t };
};
const jittered = ({ rng, jitter }, v) => v + (rng() - 0.5) * jitter * SHAPE_JITTER;

/** Per-seed structures. Each mode has its own stream, so a deal never shifts a per-item draw. */
const _dealt = makeSmallCache(12);
function dealt(ctx, name, build, extra = '') {
  const { seed, seedOffsets, w, h } = ctx;
  const key = `${name}:${seed >>> 0}:${seedOffsets?.spatial || 0}:${w}:${h}:${extra}`;
  return _dealt.get(key) ?? _dealt.set(key, build(mkRng(hashU32(seed >>> 0, CH.geo, ID[name], seedOffsets)), w, h));
}
/** Hash indices for the deals above, clear of the per-item ones. */
const ID = { grid: 0x7d0003, abacus: 0x7d0000, layers: 0x7d0001, rails: 0x7d0002 };

/** GRID: a brick pattern. A seed deals the bond (every other row sits a half, a third or a quarter brick over) and how long a brick is. */
const BONDS = [1 / 2, 1 / 3, 1 / 4];
/** The number of columns near `wanted` that leaves the last row fullest. */
function fullRows(count, wanted) {
  let best = 1;
  let bare = Infinity;
  for (let cols = Math.max(1, Math.round(wanted) - 2); cols <= Math.round(wanted) + 2; cols++) {
    const left = Math.ceil(count / cols) * cols - count;
    if (left < bare) [best, bare] = [cols, left];
  }
  return best;
}
export function gridBrick(ctx) {
  const { i, count, w, h } = ctx;
  const { bond, long } = dealt(ctx, 'grid', (deal) => ({
    bond: BONDS[Math.floor(deal() * BONDS.length)],
    long: 0.75 + deal() * 0.5,
  }));
  const cols = fullRows(count, Math.sqrt(count * (w / h)) / long);
  const rows = Math.ceil(count / cols);
  const row = Math.floor(i / cols);
  const x = (((i % cols) + (row % 2 ? 0 : bond)) / cols) * w;
  return point(ctx, jittered(ctx, x + ((1 - bond) / 2) * (w / cols)), jittered(ctx, ((row + 0.5) / rows) * h));
}

/** ABACUS: beads touch, and slide along their wire in groups. The slack of a wire is dealt into the gaps between groups. */
const WIRES = 8;
const BEAD_FILL = 0.62; // share of a wire its beads cover
export function abacusSlid(ctx) {
  const { i, count, w, h, rng } = ctx;
  const beads = Math.ceil(count / WIRES);
  const wires = dealt(
    ctx,
    'abacus',
    (deal) =>
      Array.from({ length: WIRES }, () => {
        const groups = Math.min(beads, 2 + Math.floor(deal() * 3));
        const cuts = Array.from({ length: groups - 1 }, () => 1 + Math.floor(deal() * (beads - 1))).sort(
          (a, b) => a - b,
        );
        const gaps = Array.from({ length: groups + 1 }, () => 0.1 + deal() ** 2);
        const all = gaps.reduce((a, b) => a + b, 0);
        let slid = 0;
        const slack = gaps.map((g) => (slid += (g / all) * (1 - BEAD_FILL)));
        return { cuts, slack };
      }),
    beads,
  );
  const row = i % WIRES;
  const bead = Math.floor(i / WIRES);
  const { cuts, slack } = wires[row];
  const group = cuts.filter((c) => bead >= c).length;
  const x = (slack[group] + ((bead + 0.5) / beads) * BEAD_FILL) * w;
  return point(ctx, x, ((row + 0.5) / WIRES) * h + (rng() - 0.5) * 4);
}

/**
 * Z: five layers stacked down the stage, some thick and some thin. Each is one straight row. A thick layer is a row of big marks set
 * wide, a thin one a row of small marks set close, so the weights read against each other.
 */
const BANDS = 5;
export function layersUneven(ctx) {
  const { i, count } = ctx;
  const bands = dealt(ctx, 'layers', (deal, w, h) => {
    const thick = Array.from({ length: BANDS }, (_, k) => (k % 2 ? 0.12 + deal() * 0.1 : 0.6 + deal() * 0.4));
    for (let k = BANDS - 1; k > 0; k--) {
      const j = Math.floor(deal() * (k + 1));
      [thick[k], thick[j]] = [thick[j], thick[k]];
    }
    const all = thick.reduce((a, b) => a + b + 0.25, 0);
    const marks = thick.map((t) => 1 / (0.35 + t));
    const allMarks = marks.reduce((a, b) => a + b, 0);
    let top = 0;
    let upTo = 0;
    return thick.map((t, k) => {
      const y = ((top + (t + 0.25) / 2) / all) * h;
      top += t + 0.25;
      const from = upTo;
      upTo += marks[k] / allMarks;
      return { y, from, upTo, size: t ** 1.5, w };
    });
  });
  const u = (i + 0.5) / count;
  const k = Math.max(
    0,
    bands.findIndex((b) => u < b.upTo),
  );
  const band = bands[k];
  ctx.size = band.size;
  const x = ((u - band.from) / (band.upTo - band.from)) * band.w;
  return point(ctx, jittered(ctx, x), jittered(ctx, band.y), k / (BANDS - 1)); // one colour a band
}

/** RAIL: six rails at one angle per seed, each running edge to edge. */
const RAILS = 6;
const RAIL_ANGLES = [18, 32, 45, 58, 90, 122, 135, 148, 162]; // degrees; 90 is the upright rail of law 0. Flat rows are Z and ABACUS
export function railsAngled(ctx) {
  const { i, count } = ctx;
  const rails = dealt(ctx, 'rails', (deal, w, h) => {
    const a = (RAIL_ANGLES[Math.floor(deal() * RAIL_ANGLES.length)] * Math.PI) / 180;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    const reach = (Math.abs(dy) * w + Math.abs(dx) * h) / 2; // the plate's half width, seen along the rails
    const out = [];
    for (let k = 0; k < RAILS; k++) {
      const off = (((k + 0.5) / RAILS) * 2 - 1) * reach;
      const cx = w / 2 - dy * off;
      const cy = h / 2 + dx * off;
      // where the rail enters and leaves the plate
      const ends = [
        [dx, cx, w],
        [dy, cy, h],
      ].filter(([d]) => Math.abs(d) > 1e-6);
      const from = Math.max(...ends.map(([d, c, size]) => Math.min(-c / d, (size - c) / d)));
      const to = Math.min(...ends.map(([d, c, size]) => Math.max(-c / d, (size - c) / d)));
      out.push({ x: cx + dx * from, y: cy + dy * from, dx, dy, long: Math.max(0, to - from) });
    }
    const all = out.reduce((s, r) => s + r.long, 0);
    let upTo = 0;
    return out.map((r) => ({ ...r, from: upTo / all, upTo: (upTo += r.long) / all }));
  });
  const u = (i + 0.5) / count; // a rail gets marks by its length, so a short corner rail is not crowded
  const r = rails.find((q) => u < q.upTo) ?? rails[RAILS - 1];
  const t = (u - r.from) / (r.upTo - r.from);
  return point(ctx, jittered(ctx, r.x + r.dx * r.long * t), jittered(ctx, r.y + r.dy * r.long * t), t);
}

/**
 * CA: the board of the automaton, one mark to a dead cell, so the living colonies are the empty figure. The board has a few more cells
 * than there are marks, and the cells nearest to life stay empty. No grid yet: random, as in law 0.
 */
const DEAD_SHARE = 0.7;
const _boards = new WeakMap(); // keyed by the grid itself, which is a new array on every step
function deadCells(ctx) {
  const { caGrid, count, w, h, seed, seedOffsets } = ctx;
  let boards = _boards.get(caGrid);
  if (!boards) _boards.set(caGrid, (boards = new Map()));
  const key = `${count}:${w}:${h}:${seed >>> 0}:${seedOffsets?.spatial || 0}`;
  const hit = boards.get(key);
  if (hit) return hit;
  const alive = makeCaField(caGrid, { softness: 1 });
  const cells = count / DEAD_SHARE;
  const cols = Math.max(1, Math.round(Math.sqrt(cells * (w / h))));
  const rows = Math.max(1, Math.ceil(cells / cols));
  const all = Array.from({ length: cols * rows }, (_, c) => {
    const x = ((c % cols) + 0.5) / cols;
    const y = (Math.floor(c / cols) + 0.5) / rows;
    return { x: x * w, y: y * h, life: alive.sample(x, y), order: hashU01(seed, CH.geo, 0x7e0000 + c, seedOffsets) };
  }).sort((a, b) => a.order - b.order);
  const dead = new Set([...all].sort((a, b) => a.life - b.life || a.order - b.order).slice(0, count));
  // Every mark has a home cell for good. While its home is alive it stands on the nearest free dead cell, so it steps aside and comes
  // back, and does not cross the stage.
  const free = all.slice(count).filter((c) => dead.has(c));
  const out = all.slice(0, count).map((c) => {
    if (dead.has(c)) return c;
    let near = 0;
    for (let k = 1; k < free.length; k++)
      if (Math.hypot(free[k].x - c.x, free[k].y - c.y) < Math.hypot(free[near].x - c.x, free[near].y - c.y)) near = k;
    return free.splice(near, 1)[0];
  });
  boards.set(key, out);
  return out;
}
export function caInverted(ctx) {
  const { i, w, h, rng, caGrid } = ctx;
  if (!caGrid) return point(ctx, rng() * w, rng() * h);
  const c = deadCells(ctx)[i];
  ctx.size = 0.5; // one size, so the board shows
  return point(ctx, jittered(ctx, c.x), jittered(ctx, c.y));
}
