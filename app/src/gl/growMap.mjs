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

/** Twice the area inside a ring. */
const area = (pts) =>
  Math.abs(
    pts.reduce((sum, [x, y], i) => {
      const [nx, ny] = pts[(i + 1) % pts.length];
      return sum + x * ny - nx * y;
    }, 0),
  );
/** Is this point within two units of the ring? */
const rim = (ring, x, y) => ring.some(([rx, ry]) => Math.abs(rx - x) < 2 && Math.abs(ry - y) < 2);

/** The box around some points: its middle and half its size. */
const bounds = (pts) => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2];
};
const middle = (pts) => bounds(pts).slice(0, 2);

const nearest = (pts, to) =>
  pts.reduce((a, b) => (Math.hypot(b[0] - to[0], b[1] - to[1]) < Math.hypot(a[0] - to[0], a[1] - to[1]) ? b : a));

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
export function growPieces(svg, { rows, order, flip, reach = TOUCH, bloom, sweep } = {}) {
  const pieces = [];
  // when the drawing gets to a point: the earliest of the spots about as near as the nearest one
  const reached = (x, y, far = TOUCH) => {
    const near = [];
    for (const p of pieces) {
      if (far > TOUCH && p.ring) continue; // a leaf waits for the stem, not for the next leaf
      for (const q of p.pts) {
        const d = Math.hypot(q[0] - x, q[1] - y);
        if (d < far) near.push([d, q[3], q]);
      }
    }
    const best = Math.min(...near.map(([d]) => d));
    return near.filter(([d]) => d <= best + 0.5).sort((a, b) => a[1] - b[1])[0] ?? null;
  };
  const seat = (el) => middle(el.lines.flat());
  let els = svgStrokes(svg);
  if (flip) els = els.map((el, i) => (flip.includes(i) ? { ...el, lines: el.lines.map((l) => [...l].reverse()) } : el));
  if (order) els = order.map((i) => els[i]).filter(Boolean);
  const from = (el) => {
    const [x, y] = seat(el);
    if (sweep === 'x') return x;
    if (sweep === 'y') return y;
    if (sweep === 'r') return Math.max(...el.lines.flat().map(([px, py]) => Math.hypot(px - 50, py - 50)));
    const off = Math.hypot(x - bloom[0], y - bloom[1]);
    return off < 2 ? -1 : (Math.atan2(x - bloom[0], bloom[1] - y) / (2 * Math.PI) + 1) % 1; // clockwise from the top
  };
  if (sweep || bloom)
    els = els
      .map((el) => [from(el), el])
      .sort((a, b) => a[0] - b[0])
      .map(([, el]) => el);
  const stagger = rows ?? (bloom ? 0.3 : 0);
  for (const el of els) {
    // the element's lines, one after another, as one pen would
    const made = [];
    for (const line of el.lines) {
      const { pts, len } = walk(line);
      if (len > 0) made.push({ pts, len });
    }
    for (const { pts, len } of made) {
      const mid = middle(pts);
      const first = el.closed ? mid : pts[0];
      const last = pieces[pieces.length - 1];
      const met = last && !stagger ? reached(first[0], first[1], el.closed ? reach : TOUCH) : null;
      const start = !last ? 0 : stagger ? last.start + stagger * last.dur : (met?.[1] ?? last.start + last.dur);
      if (el.stroked) {
        pieces.push({ start, dur: len, open: !el.closed, len, pts: pts.map(([x, y, s]) => [x, y, s, start + s]) });
      }
      if (el.filled && area(pts) > 1) {
        // a petal opens from the flower's middle, a leaf from its stem, any other shape from its own middle
        const root = bloom ?? (reach > TOUCH ? met?.[2] : null);
        const eye = root ? nearest(pts, root) : mid;
        const r = Math.max(...pts.map(([x, y]) => Math.hypot(x - eye[0], y - eye[1])), 1e-3);
        const dur = OPEN + r;
        pieces.push({ start, dur, ring: pts, mid: eye, r, pts: [[mid[0], mid[1], 0, start]] });
      }
    }
  }
  return pieces;
}

/** The map: Float32Array of GROW_MAP_SIZE² × 2, row by row from the top of the box. null when the markup holds no line. */
export function growMap(svg, opts) {
  const pieces = growPieces(opts?.art ?? svg, opts);
  if (!pieces.length) return null;
  const total = Math.max(...pieces.map((p) => p.start + p.dur));
  const spread = opts?.spread ?? SPREAD;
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
  const box = (x, y, rx, ry, fn) => {
    const c0 = Math.max(0, Math.floor((x - rx) / unit));
    const c1 = Math.min(N - 1, Math.ceil((x + rx) / unit));
    const r0 = Math.max(0, Math.floor((y - ry) / unit));
    const r1 = Math.min(N - 1, Math.ceil((y + ry) / unit));
    for (let row = r0; row <= r1; row++)
      for (let c = c0; c <= c1; c++) fn(row * N + c, (c + 0.5) * unit, (row + 0.5) * unit);
  };
  for (const p of pieces) {
    if (p.ring) {
      // the shape and a rim of a texel or two, so its soft edge opens with it and its neighbours keep their own times
      const [cx, cy, hw, hh] = bounds(p.ring);
      box(cx, cy, hw + 2, hh + 2, (i, x, y) => {
        const within = inside(x, y, p.ring);
        if (!within && (near[i] <= 1 || !rim(p.ring, x, y))) return;
        const d = Math.hypot(x - p.mid[0], y - p.mid[1]);
        put(i, within ? 0 : 1, p.start + p.dur * Math.min(1, d / p.r), GROW_FAR);
      });
    } else {
      for (const [x, y, s, when] of p.pts)
        box(x, y, spread, spread, (i, tx, ty) => {
          const d = Math.hypot(tx - x, ty - y);
          if (d <= spread) put(i, d, when, p.open ? p.len - s : GROW_FAR);
        });
    }
  }
  // a piece that ends hidden behind another must not leave the pen waiting
  let last = 0;
  for (let i = 0; i < N * N; i++) last = Math.max(last, out[i * 2]);
  if (last > 0) for (let i = 0; i < N * N; i++) out[i * 2] /= last;
  return out;
}
