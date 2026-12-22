// textureLaw1.js — #2928: VEIN, TILE and STREAM under layout law 1 (Matt's rulings, Dec 20, 2026): finer cracks, denser rivers, longer
// and more lines. Each is a pure function of (seed, index, plate, count), like the law 0 sampler of the same mode, which is untouched.
import { CH, hashU01, hashU32 } from '../rng.js';
import { mkRng } from '../../prng.js';
import { makeSmallCache } from '../cache.js';
import { writeSampleColumns } from './columns.js';
import { spreadSeeds } from './growthSpread.js';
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
const jittered = ({ rng, jitter }, v) => v + (rng() - 0.5) * jitter;
const _dealt = makeSmallCache(10);

/** VEIN: about twice the cells of law 0, so the cracks run finer and closer. Distances are in px, so a crack is as wide on every side. */
const VEIN_CELLS = 26;
const VEIN_WIDTH = 0.05; // share of the shorter side
const VEIN_TRIES = 40;
const R2_X = 0.7548776662466927;
const R2_Y = 0.5698402909980532;
export function voronoiFine(ctx) {
  const { i, count, w, h, seed, seedOffsets } = ctx;
  const key = `${seed >>> 0}:${seedOffsets?.spatial || 0}:${w}:${h}`;
  const cells =
    _dealt.get(key) ??
    _dealt.set(key, spreadSeeds(mkRng(hashU32(seed, 'voronoi', 1, seedOffsets)), VEIN_CELLS, w, h, 0));
  // Tries walk the R2 sequence, which covers the plate evenly, so a cell fills all over and its cracks can be seen.
  const from = hashU01(seed, 'voronoi', 2, seedOffsets);
  const vein = VEIN_WIDTH * Math.min(w, h);
  let best = null;
  for (let k = 0; k < VEIN_TRIES; k++) {
    const n = i + k * count;
    const x = ((from + n * R2_X) % 1) * w;
    const y = ((from * 7 + n * R2_Y) % 1) * h;
    let d1 = Infinity;
    let d2 = Infinity;
    for (const c of cells) {
      const d = Math.hypot(x - c.x, y - c.y);
      if (d < d1) {
        d2 = d1;
        d1 = d;
      } else if (d < d2) d2 = d;
    }
    if (!best || d2 - d1 > best.gap) best = { x, y, gap: d2 - d1 };
    if (best.gap >= vein) break;
  }
  return point(ctx, jittered(ctx, best.x), jittered(ctx, best.y));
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
const LINE_GAP = 0.55; // of the mean distance between marks
const _lines = new WeakMap(); // keyed by the built traces, which streamline.js caches
/** Lines run together near a source. Where one meets a line already laid it stops, so no stretch is drawn twice. */
function layLines(built, apart) {
  const taken = new Map();
  const cell = (x, y) => `${Math.round(x / apart)},${Math.round(y / apart)}`;
  const lines = [];
  let length = 0;
  for (const { pts } of [...built.traces].sort((a, b) => b.pts.length - a.pts.length)) {
    const own = lines.length;
    const end = pts.findIndex((p) => {
      const key = cell(p.x, p.y);
      if (taken.has(key) && taken.get(key) !== own) return true;
      taken.set(key, own);
      return false;
    });
    const kept = end < 0 ? pts : pts.slice(0, end);
    if (kept.length < 4 && lines.length) continue;
    lines.push({ pts: kept, from: length, upTo: (length += kept.length) });
  }
  const laid = { lines, length, apart };
  _lines.set(built, laid);
  return laid;
}
export function streamLong(ctx) {
  const { i, count, w, h, seed, seedOffsets } = ctx;
  const dial = (v, fallback, more, max) =>
    Math.max(1, Math.min(max, Math.round((Number.isFinite(v) && v > 0 ? v : fallback) * more)));
  const traces = dial(ctx.streamlineTraces, STREAMLINE_TRACES, MORE_TRACES, STREAMLINE_MAX_TRACES);
  const steps = dial(ctx.streamlineSteps, STREAMLINE_STEPS, LONGER, STREAMLINE_MAX_STEPS);
  const step = Number.isFinite(ctx.streamlineStep) && ctx.streamlineStep > 0 ? ctx.streamlineStep : STREAMLINE_STEP;
  const built = buildStreamlines({ seed, seedOffsets, w, h, traces, steps, step });
  const apart = Math.round(LINE_GAP * Math.sqrt((w * h) / count)); // more marks can show closer lines
  const known = _lines.get(built);
  const { lines, length } = known?.apart === apart ? known : layLines(built, apart);
  const at = ((i + 0.5) / count) * length;
  const line = lines.find((l) => at < l.upTo) ?? lines[lines.length - 1];
  const k = Math.min(line.pts.length - 1, Math.floor(at - line.from));
  const p = line.pts[k];
  return point(ctx, p.x, p.y, line.pts.length > 1 ? k / (line.pts.length - 1) : 0.5, p.rot01);
}
