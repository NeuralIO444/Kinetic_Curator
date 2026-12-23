// growMap.mjs — GROW: where along its own drawing each point of a mark sits, as a small picture the quad shader reads.
//
// The mark's SVG is walked in the order it is drawn. A line fills along its length, a circle around its rim, a filled shape
// from its middle. A piece starts when the line reaches it (a vine's berries, the boxes on bio03's traces); pieces that do
// not touch (hatching) follow one another (data/growMarks.mjs `rows`). Two numbers per point:
//
//   [0] when it is drawn, 0 = first, 1 = last
//   [1] how far it still is to the free end of its own line, in the mark's units (a closed shape has none: FAR)
//
// Pure JS, no canvas: a node export and the browser build the same bytes.
import { svgStrokes } from '../engine/rebuildDecompose.js';

/** Texels across the mark's 100-unit box. */
export const GROW_MAP_SIZE = 96;
/** "No free end here." */
export const GROW_FAR = 100;
/** How far around a line its numbers are written: a thick stroke, plus the reach of WAVE. */
const SPREAD = 9;
/** A piece within this many units of what is already drawn starts from there. */
const TOUCH = 8;
/** A filled shape opens in the time a line takes to run this many units, plus its own radius. */
const OPEN = 10;

/** Points about a unit apart along a polyline: [x, y, length so far]. */
function walk(line) {
  const out = [[line[0][0], line[0][1], 0]];
  let len = 0;
  for (let i = 1; i < line.length; i++) {
    const [x0, y0] = line[i - 1];
    const [x1, y1] = line[i];
    const d = Math.hypot(x1 - x0, y1 - y0);
    if (!(d > 0)) continue;
    const n = Math.max(1, Math.ceil(d));
    for (let k = 1; k <= n; k++) out.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, len + (d * k) / n]);
    len += d;
  }
  return { pts: out, len };
}

const middle = (pts) => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [(x0 + x1) / 2, (y0 + y1) / 2];
};

function inside(x, y, ring) {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd;
  }
  return odd;
}

/** The pieces of a mark with their times: [{ pts, start, dur, ... }], times in units of line drawn. Exported for the check. */
export function growPieces(svg, { rows } = {}) {
  const pieces = [];
  // when the drawing gets to a point: the earliest of the spots about as near as the nearest one
  const reached = (x, y) => {
    const near = [];
    for (const p of pieces)
      for (const q of p.pts) {
        const d = Math.hypot(q[0] - x, q[1] - y);
        if (d < TOUCH) near.push([d, q[3]]);
      }
    const best = Math.min(...near.map(([d]) => d));
    return near.length ? Math.min(...near.filter(([d]) => d <= best + 0.5).map(([, when]) => when)) : null;
  };
  for (const el of svgStrokes(svg)) {
    // the element's lines, one after another, as one pen would
    const made = [];
    for (const line of el.lines) {
      const { pts, len } = walk(line);
      if (len > 0) made.push({ pts, len });
    }
    for (const { pts, len } of made) {
      const mid = middle(pts);
      const from = el.closed ? mid : pts[0];
      const last = pieces[pieces.length - 1];
      const start = !last
        ? 0
        : rows
          ? last.start + rows * last.dur
          : (reached(from[0], from[1]) ?? last.start + last.dur);
      if (el.stroked) {
        pieces.push({ start, dur: len, open: !el.closed, len, pts: pts.map(([x, y, s]) => [x, y, s, start + s]) });
      }
      if (el.filled) {
        const r = Math.max(...pts.map(([x, y]) => Math.hypot(x - mid[0], y - mid[1])), 1e-3);
        const dur = OPEN + r;
        pieces.push({ start, dur, ring: pts, mid, r, pts: [[mid[0], mid[1], 0, start]] });
      }
    }
  }
  return pieces;
}

/** The map: Float32Array of GROW_MAP_SIZE² × 2, row by row from the top of the box. null when the markup holds no line. */
export function growMap(svg, opts) {
  const pieces = growPieces(svg, opts);
  if (!pieces.length) return null;
  const total = Math.max(...pieces.map((p) => p.start + p.dur));
  const N = GROW_MAP_SIZE;
  const unit = 100 / N;
  const out = new Float32Array(N * N * 2);
  const near = new Float32Array(N * N).fill(Infinity);
  for (let i = 0; i < N * N; i++) out[i * 2 + 1] = GROW_FAR;
  const put = (i, d, when, left) => {
    if (d >= near[i]) return;
    near[i] = d;
    out[i * 2] = Math.min(1, when / total);
    out[i * 2 + 1] = left;
  };
  const box = (x, y, r, fn) => {
    const c0 = Math.max(0, Math.floor((x - r) / unit));
    const c1 = Math.min(N - 1, Math.ceil((x + r) / unit));
    const r0 = Math.max(0, Math.floor((y - r) / unit));
    const r1 = Math.min(N - 1, Math.ceil((y + r) / unit));
    for (let row = r0; row <= r1; row++)
      for (let c = c0; c <= c1; c++) fn(row * N + c, (c + 0.5) * unit, (row + 0.5) * unit);
  };
  for (const p of pieces) {
    if (p.ring) {
      box(p.mid[0], p.mid[1], p.r + 2, (i, x, y) => {
        const d = Math.hypot(x - p.mid[0], y - p.mid[1]);
        const within = inside(x, y, p.ring);
        if (within || d <= p.r + 2) put(i, within ? 0 : 1, p.start + p.dur * Math.min(1, d / p.r), GROW_FAR);
      });
    } else {
      for (const [x, y, s, when] of p.pts)
        box(x, y, SPREAD, (i, tx, ty) => {
          const d = Math.hypot(tx - x, ty - y);
          if (d <= SPREAD) put(i, d, when, p.open ? p.len - s : GROW_FAR);
        });
    }
  }
  return out;
}
