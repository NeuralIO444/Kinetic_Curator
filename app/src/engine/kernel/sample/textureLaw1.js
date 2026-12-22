// textureLaw1.js — #2928: VEIN, TILE and STREAM under layout law 1 (Matt's rulings, Dec 20, 2026): finer cracks, denser rivers, longer
// and more lines. Each is a pure function of (seed, index, plate, count), like the law 0 sampler of the same mode, which is untouched.
import { CH, hashU01, hashU32 } from '../rng.js';
import { mkRng } from '../../prng.js';
import { makeSmallCache } from '../cache.js';
import { writeSampleColumns } from './columns.js';
import { SHAPE_JITTER, spreadSeeds, structureSeed } from './shapesLaw1.js';
import {
  buildStreamlines,
  STREAMLINE_TRACES,
  STREAMLINE_STEPS,
  STREAMLINE_STEP,
  STREAMLINE_MAX_TRACES,
  STREAMLINE_MAX_STEPS,
} from './streamline.js';

const point = (ctx, x, y, t, rot01) => {
  if (writeSampleColumns(ctx, x, y, t, rot01)) return undefined;
  return { x, y, ...(t === undefined ? {} : { t }), ...(rot01 === undefined ? {} : { rot01 }) };
};
const jittered = ({ rng, jitter }, v) => v + (rng() - 0.5) * jitter * SHAPE_JITTER;
const _dealt = makeSmallCache(10);

/**
 * VEIN: the cracks themselves. Every border between two Voronoi cells is found as a line, and the marks stand evenly along those lines,
 * so the net closes round every cell and the cells stay empty. The cells follow the count, so a side always holds several marks.
 */
const MARKS_PER_CELL = 15;
const VEIN_CELLS = [4, 60];
/** The side that cells `a` and `b` share, cut to the stage by the other cells' borders, or null when they do not touch. */
function sharedSide(cells, a, b, w, h) {
  const [p, q] = [cells[a], cells[b]];
  const d = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  const [dx, dy] = [(p.y - q.y) / d, (q.x - p.x) / d];
  const [mx, my] = [(p.x + q.x) / 2, (p.y + q.y) / 2];
  let from = -Infinity;
  let to = Infinity;
  const cut = (nx, ny, c) => {
    const slope = nx * dx + ny * dy; // keep the part where n . point <= c
    const room = c - (nx * mx + ny * my);
    if (Math.abs(slope) < 1e-9) {
      if (room < 0) to = -Infinity;
    } else if (slope > 0) to = Math.min(to, room / slope);
    else from = Math.max(from, room / slope);
  };
  cut(-1, 0, 0);
  cut(1, 0, w);
  cut(0, -1, 0);
  cut(0, 1, h);
  for (let k = 0; k < cells.length && from < to; k++) {
    if (k === a || k === b) continue;
    const c = cells[k];
    cut(c.x - p.x, c.y - p.y, (c.x ** 2 + c.y ** 2 - p.x ** 2 - p.y ** 2) / 2);
  }
  return to > from ? { x: mx + dx * from, y: my + dy * from, dx, dy, length: to - from } : null;
}
function crackNet(rng, count, w, h) {
  const n = Math.max(VEIN_CELLS[0], Math.min(VEIN_CELLS[1], Math.round(count / MARKS_PER_CELL)));
  const cells = spreadSeeds(rng, n, w, h, 0);
  const sides = [];
  let length = 0;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++) {
      const side = sharedSide(cells, a, b, w, h);
      if (side) sides.push({ ...side, from: length, upTo: (length += side.length), t: a / (n - 1) });
    }
  return { sides, length };
}
export function voronoiFine(ctx) {
  const { i, count, w, h, seed, seedOffsets } = ctx;
  const key = `${seed >>> 0}:${seedOffsets?.spatial || 0}:${w}:${h}:${count}`;
  const net =
    _dealt.get(key) ?? _dealt.set(key, crackNet(mkRng(hashU32(seed, 'voronoi', 1, seedOffsets)), count, w, h));
  const at = ((i + 0.5) / count) * net.length;
  const side = net.sides.find((s) => at < s.upTo) ?? net.sides[net.sides.length - 1];
  ctx.size = 0.3; // one size, so the net shows
  const along = at - side.from;
  return point(ctx, jittered(ctx, side.x + side.dx * along), jittered(ctx, side.y + side.dy * along), side.t);
}

/** TILE: about ten marks a tile, so a river reads as a line. A seed deals one of two tile sets: arcs, or slashes in hard chevrons. */
const PER_TILE = 10;
const SLASH_ODDS = 0.4;
export const tileFamily = (seed, seedOffsets) =>
  hashU01(seed, CH.geo, 0x7c8000, seedOffsets) < SLASH_ODDS ? 'slash' : 'arc';
export function truchetDense(ctx) {
  const { i, count, w, h, seed, seedOffsets } = ctx;
  const wanted = Math.max(1, count / PER_TILE);
  const cols = Math.max(1, Math.round(Math.sqrt(wanted * (w / h))));
  const rows = Math.max(1, Math.round(wanted / cols));
  const along = ((i + 0.5) / count) * cols * rows; // the marks spread evenly over whole rows, so no tile is left bare
  const tile = Math.floor(along);
  const u = along - tile;
  const flip = hashU01(seed, CH.geo, 0x7c0000 + tile, seedOffsets) < 0.5;
  let ux;
  let uy;
  if (tileFamily(seed, seedOffsets) === 'slash') {
    ux = u;
    uy = flip ? u : 1 - u;
  } else {
    // two quarter arcs round opposite corners, so every arc meets the next at the middle of an edge
    const second = u >= 0.5;
    const a = ((u * 2) % 1) * Math.PI * 0.5;
    const ax = second === flip ? 0 : 1;
    ux = ax ? 1 - 0.5 * Math.cos(a) : 0.5 * Math.cos(a);
    uy = second ? 1 - 0.5 * Math.sin(a) : 0.5 * Math.sin(a);
  }
  const x = (((tile % cols) + ux) / cols) * w;
  const y = ((Math.floor(tile / cols) + uy) / rows) * h;
  return point(ctx, jittered(ctx, x), jittered(ctx, y));
}

/**
 * STREAM: more lines, and longer ones. The TRACES and STEPS dials still scale them, under the same two hard caps. The marks go to the
 * lines by length and stand evenly along each, so a line shows from end to end. (Law 0 showed only the first few steps of each.)
 */
const MORE_TRACES = 1.8;
const LONGER = 2.2;
const LINE_GAP = 0.85; // of the mean distance between marks, so the marks stand close along a line and the lines stand apart
const _lines = new WeakMap(); // keyed by the built traces, which streamline.js caches
/** Lines run together near a source. The longest are laid first, and each later one keeps only its longest stretch that is clear of them. */
function layLines(built, apart) {
  const laidIn = new Map();
  const bin = (v) => Math.floor(v / apart);
  const clear = (p) => {
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (const q of laidIn.get(`${bin(p.x) + x},${bin(p.y) + y}`) ?? [])
          if ((p.x - q.x) ** 2 + (p.y - q.y) ** 2 < apart * apart) return false;
    return true;
  };
  const lengthOf = (pts) => pts.slice(1).reduce((s, p, k) => s + Math.hypot(p.x - pts[k].x, p.y - pts[k].y), 0);
  const lines = [];
  let length = 0;
  for (const { pts } of [...built.traces].sort((a, b) => b.pts.length - a.pts.length)) {
    let kept = [];
    let run = [];
    for (const p of pts) {
      if (clear(p)) run.push(p);
      else run = [];
      if (run.length > kept.length) kept = run;
    }
    const own = lengthOf(kept);
    if (own < apart * SHORTEST && lines.length) continue;
    if (!kept.length) continue;
    for (const p of kept) {
      const key = `${bin(p.x)},${bin(p.y)}`;
      if (!laidIn.has(key)) laidIn.set(key, []);
      laidIn.get(key).push(p);
    }
    lines.push({ pts: kept, from: length, upTo: (length += own) });
  }
  const laid = { lines, length, apart };
  _lines.set(built, laid);
  return laid;
}
const SHORTEST = 2; // a line shorter than this many gaps is left out
export function streamLong(ctx) {
  const { i, count, w, h, seed, seedOffsets } = ctx;
  const dial = (v, fallback, more, max) =>
    Math.max(1, Math.min(max, Math.round((Number.isFinite(v) && v > 0 ? v : fallback) * more)));
  const traces = dial(ctx.streamlineTraces, STREAMLINE_TRACES, MORE_TRACES, STREAMLINE_MAX_TRACES);
  const steps = dial(ctx.streamlineSteps, STREAMLINE_STEPS, LONGER, STREAMLINE_MAX_STEPS);
  const step = Number.isFinite(ctx.streamlineStep) && ctx.streamlineStep > 0 ? ctx.streamlineStep : STREAMLINE_STEP;
  const built = buildStreamlines({ seed: structureSeed(seed, seedOffsets), w, h, traces, steps, step });
  const apart = Math.round(LINE_GAP * Math.sqrt((w * h) / count)); // more marks can show closer lines
  const known = _lines.get(built);
  const { lines, length } = known?.apart === apart ? known : layLines(built, apart);
  const at = ((i + 0.5) / count) * length;
  const line = lines.find((l) => at < l.upTo) ?? lines[lines.length - 1];
  const own = line.upTo - line.from;
  let left = at - line.from;
  let k = 0;
  for (; k < line.pts.length - 2; k++) {
    const reach = Math.hypot(line.pts[k + 1].x - line.pts[k].x, line.pts[k + 1].y - line.pts[k].y);
    if (left <= reach) break;
    left -= reach;
  }
  const p = line.pts[k];
  const q = line.pts[k + 1] ?? p;
  const f = Math.min(1, left / (Math.hypot(q.x - p.x, q.y - p.y) || 1));
  ctx.size = 0.35;
  return point(ctx, p.x + (q.x - p.x) * f, p.y + (q.y - p.y) * f, own > 0 ? (at - line.from) / own : 0.5, p.rot01);
}
