// fill.js — the FILL layout (#2980; HYPE's HShapeLayout): marks fill the outline of a shape.
//
// The shape is laid as large as the stage allows, centred. One mark in EDGE_EVERY walks its outline at even steps, turned
// along it, so the shape reads; the rest are an even scatter (the poisson set) kept inside, a little off the edge. The
// marks are drawn small enough for their gaps (fillScale, read by buildPlacements).
//
// `ctx.fillShape` is the outline as plain numbers (engine/fillShape.mjs); with none, a circle is filled.
// Deterministic: the scatter rides the poisson set's own spatial stream; no jitter, no ctx.rng.
import { poissonPointSet } from './poisson.js';
import { writeSampleColumns } from './columns.js';
import { rngForChannel } from '../rng.js';

/** One mark in this many walks the outline. Choice for Matt. */
export const EDGE_EVERY = 3;
/** The share of the stage's height (and at most its width) the shape takes. Choice for Matt. */
export const FILL_SPAN = 0.86;
/** The gap between the inner marks and the outline, in spacings. */
const INSET = 0.45;
/** A mark's drawn width in stage px at scale 1. */
export const MARK_PX = 100;
/** How much of its gap a mark takes. Choice for Matt. */
const MARK_FILL = 0.95;
const CACHE_MAX = 8;
const cache = new Map();

const CIRCLE = Object.freeze({
  key: 'circle',
  x: 0,
  y: 0,
  w: 100,
  h: 100,
  parts: [
    {
      evenOdd: false,
      rings: [
        Array.from({ length: 64 }, (_, i) => [50 + 50 * Math.cos(i * 0.09817477), 50 + 50 * Math.sin(i * 0.09817477)]),
      ],
    },
  ],
});

/** Is (x, y) inside one part? Nonzero winding, or even-odd when the mark says so. */
function insidePart(part, x, y) {
  let wind = 0;
  let cross = 0;
  for (const r of part.rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, ay] = r[j];
      const [bx, by] = r[i];
      if (ay > y === by > y) continue;
      if (x < ax + ((y - ay) / (by - ay)) * (bx - ax)) {
        cross++;
        wind += by > ay ? 1 : -1;
      }
    }
  return part.evenOdd ? cross % 2 === 1 : wind !== 0;
}
export const insideShape = (parts, x, y) => parts.some((p) => insidePart(p, x, y));

/** Every edge of the outline that is really an edge: an edge buried inside another part is not. */
function edgesOf(parts) {
  const out = [];
  parts.forEach((part, k) => {
    const others = parts.filter((_, o) => o !== k);
    for (const r of part.rings)
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [ax, ay] = r[j];
        const [bx, by] = r[i];
        const len = Math.hypot(bx - ax, by - ay);
        if (!(len > 1e-6)) continue;
        // the two sides of the edge: a real edge has the shape on one side only
        const mx = (ax + bx) / 2;
        const my = (ay + by) / 2;
        const nx = (-(by - ay) / len) * 0.5;
        const ny = ((bx - ax) / len) * 0.5;
        if (insideShape(parts, mx + nx, my + ny) === insideShape(parts, mx - nx, my - ny)) continue;
        if (others.length && insideShape(others, mx, my)) continue;
        out.push([ax, ay, bx, by, len]);
      }
  });
  return out;
}

const segDist2 = (x, y, [ax, ay, bx, by, len]) => {
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (len * len)));
  return (x - ax - t * (bx - ax)) ** 2 + (y - ay - t * (by - ay)) ** 2;
};

const laidCache = new Map();
const keepIn = (map, key, value) => {
  if (map.size >= CACHE_MAX) map.delete(map.keys().next().value);
  map.set(key, value);
  return value;
};

/** The shape laid on the stage: its parts, edges and area in stage px. The slow half, and the count does not change it. */
function laid(shape, w, h) {
  const key = `${shape.key}|${w}x${h}`;
  const hit = laidCache.get(key);
  if (hit) return hit;
  const k = Math.min((FILL_SPAN * h) / shape.h, (FILL_SPAN * w) / shape.w);
  const [bw, bh] = [shape.w * k, shape.h * k];
  const parts = shape.parts.map((p) => ({
    evenOdd: p.evenOdd,
    rings: p.rings.map((r) => r.map(([x, y]) => [(x - shape.x) * k, (y - shape.y) * k])),
  }));
  // the area, counted on a fixed net
  const NET = 72;
  let cells = 0;
  for (let a = 0; a < NET; a++)
    for (let b = 0; b < NET; b++) if (insideShape(parts, ((a + 0.5) / NET) * bw, ((b + 0.5) / NET) * bh)) cells++;
  const area = Math.max(1, (cells / (NET * NET)) * bw * bh);
  const edges = edgesOf(parts);
  const around = edges.reduce((s, e) => s + e[4], 0);
  return keepIn(laidCache, key, { bw, bh, ox: (w - bw) / 2, oy: (h - bh) / 2, parts, area, edges, around });
}

/** The whole layout for one shape, count and stage: `{ edge, inner, gap }`, places in stage px. Built once, then dealt. */
export function fillPlan({ fillShape, count, w, h, seed, seedOffsets }) {
  const shape = fillShape || CIRCLE;
  const n = Math.max(1, Math.round(count) || 1);
  const key = `${shape.key}|${n}|${w}x${h}|${seed >>> 0}|${seedOffsets?.spatial || 0}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const { bw, bh, ox, oy, parts, area, edges, around } = laid(shape, w, h);
  const nEdge = Math.ceil(n / EDGE_EVERY);
  const nInner = Math.max(1, n - nEdge);
  const gap = Math.sqrt(area / nInner);

  const edge = [];
  const start = rngForChannel(seed, 'fill', seedOffsets)();
  for (let i = 0, e = 0, passed = 0; around > 0 && i < nEdge; i++) {
    const at = ((i + start) / nEdge) * around;
    while (e < edges.length - 1 && passed + edges[e][4] < at) passed += edges[e++][4];
    const [ax, ay, bx, by, len] = edges[e];
    const t = Math.min(1, (at - passed) / len);
    const deg = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
    edge.push({ x: ox + ax + (bx - ax) * t, y: oy + ay + (by - ay) * t, rot01: (((deg % 360) + 540) % 360) / 360 });
  }

  const inner = [];
  const keep = (INSET * gap) ** 2;
  // the scatter is asked for as many as would fill the whole box at this gap, then cut to the shape
  const set = poissonPointSet(seed, Math.ceil((nInner * bw * bh) / area), bw, bh, seedOffsets);
  const near = [];
  for (const p of set) {
    if (!insideShape(parts, p.x, p.y)) continue;
    if (edges.some((e) => segDist2(p.x, p.y, e) < keep)) near.push({ x: ox + p.x, y: oy + p.y });
    else inner.push({ x: ox + p.x, y: oy + p.y });
  }
  return keepIn(cache, key, { edge, inner: inner.length >= nInner ? inner : [...inner, ...near], gap });
}

/** How much smaller marks are drawn so they fit their gaps: 1 = as they are. `base` is the scale range [lo, hi]. */
export function fillScale(ctx, base) {
  const mean = Math.max(0.05, (base[0] + base[1]) / 2);
  return Math.min(1, (MARK_FILL * fillPlan(ctx).gap) / (MARK_PX * mean));
}

export function fill(ctx) {
  const { edge, inner } = fillPlan(ctx);
  const { i } = ctx;
  const onEdge = edge.length > 0 && (i % EDGE_EVERY === 0 || !inner.length);
  const p = onEdge
    ? edge[Math.floor(i / EDGE_EVERY) % edge.length]
    : inner.length
      ? inner[(i - Math.floor(i / EDGE_EVERY) - 1) % inner.length]
      : { x: ctx.w / 2, y: ctx.h / 2 };
  if (writeSampleColumns(ctx, p.x, p.y, undefined, p.rot01)) return;
  return p;
}
