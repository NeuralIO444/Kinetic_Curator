// interlock.mjs — FIT (#3023): neighbours that were strangers find each other. Pure.
//
// The layout keeps its form. Each mark moves a little until its edge meets its neighbours' edges: two that lie on each other
// come apart, two with a small gap close it, and what is far away stays far away. A big mark moves less than a small one, and
// no mark goes further than its own reach. Then a mark grows or shrinks a touch to meet the nearest, and turns until it faces it.
//
// Solved once for the layout as it stands, over the marks' own sizes; a frame only takes a share of it. So a dial at half is
// halfway there, and motion rides on top.

/** Marks are drawn on a 100-unit box; most drawings fill about this much of it, with a hair of air around. */
const HALF = 50 * 0.9;
/** Two marks are neighbours when their edges are closer than this share of their sizes together. */
const NEAR = 0.7;
const ROUNDS = 40;
/** The last rounds only push apart, so that nothing is left lying on its neighbour. */
const PART_ROUNDS = 16;
/** A crowded stage gets fewer rounds, by its pairs and never by the clock, so that a take solves as it was played. */
const PAIR_VISITS = 200_000;
const MIN_ROUNDS = 5;
/** The furthest a mark goes: this share of its own and its neighbour's size, and never more than this share of the stage's height. */
const REACH = 0.9;
const REACH_STAGE = 0.075;
/** How much a mark may grow or shrink to meet the nearest one. */
const GROW = [0.78, 1.28];
/** Edges this close count as met, as a share of the two sizes. */
export const MET = 0.06;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Pairs near enough to matter, `[i, j, i, j, ...]`, over a coarse net so that 800 marks stay cheap. */
function neighbours(x, y, r, n, slack) {
  let big = 1;
  for (let i = 0; i < n; i++) big = Math.max(big, r[i]);
  const cell = 2 * big * (1 + slack);
  const net = new Map();
  const pairs = [];
  for (let i = 0; i < n; i++) {
    if (!(r[i] > 0)) continue;
    const [cx, cy] = [Math.floor(x[i] / cell), Math.floor(y[i] / cell)];
    for (let a = cx - 1; a <= cx + 1; a++)
      for (let b = cy - 1; b <= cy + 1; b++)
        for (const j of net.get(a * 4096 + b) ?? []) {
          const touch = r[i] + r[j];
          if (Math.hypot(x[i] - x[j], y[i] - y[j]) < touch * (1 + slack)) pairs.push(j, i);
        }
    const key = cx * 4096 + cy;
    if (net.has(key)) net.get(key).push(i);
    else net.set(key, [i]);
  }
  return pairs;
}

/** The share of marks whose nearest neighbour's edge meets theirs, 0..1: how well a layout interlocks. */
export function fitScore({ x, y, r, n }) {
  const gap = new Float64Array(n).fill(Infinity);
  const pairs = neighbours(x, y, r, n, NEAR);
  for (let p = 0; p < pairs.length; p += 2) {
    const [i, j] = [pairs[p], pairs[p + 1]];
    const touch = r[i] + r[j];
    const g = Math.abs(Math.hypot(x[i] - x[j], y[i] - y[j]) / touch - 1);
    if (g < gap[i]) gap[i] = g;
    if (g < gap[j]) gap[j] = g;
  }
  let met = 0;
  for (let i = 0; i < n; i++) if (gap[i] <= MET) met++;
  return n ? met / n : 0;
}

/**
 * What each mark would do to fit: `dx`, `dy` in px, `size` as a factor, `turn` in degrees. `x`, `y` and `scale` are read only.
 * `pinned[k]` marks stay exactly where they are and are met by the others.
 */
export function solveFit({ x, y, scale, scaleY = scale, rotation, n, h, pinned = null }) {
  const [px, py] = [Float64Array.from(x.slice(0, n)), Float64Array.from(y.slice(0, n))];
  const r = new Float64Array(n);
  for (let i = 0; i < n; i++) r[i] = HALF * Math.sqrt(Math.max(0, Math.abs(scale[i] * scaleY[i])));
  const pairs = neighbours(px, py, r, n, NEAR);
  const mx = new Float64Array(n);
  const my = new Float64Array(n);
  const count = new Float64Array(n);
  const rounds = Math.max(MIN_ROUNDS, Math.min(ROUNDS, Math.floor(PAIR_VISITS / Math.max(1, pairs.length / 2))));
  const parting = rounds - Math.round((rounds * PART_ROUNDS) / ROUNDS);
  for (let round = 0; round < rounds; round++) {
    mx.fill(0);
    my.fill(0);
    count.fill(0);
    for (let p = 0; p < pairs.length; p += 2) {
      const i = pairs[p];
      const j = pairs[p + 1];
      let ux = px[j] - px[i];
      let uy = py[j] - py[i];
      const touch = r[i] + r[j];
      const d2 = ux * ux + uy * uy;
      if (round >= parting && d2 >= touch * touch) continue;
      let d = Math.sqrt(d2);
      if (d < 1e-6) {
        ux = Math.cos(i * 2.4); // one on top of the other: any way apart
        uy = Math.sin(i * 2.4);
        d = 1;
      }
      const off = d - touch;
      // apart is firm, together is soft and lets go of the ones further off
      const pull = off < 0 ? off : off * 0.35 * (1 - clamp(off / (NEAR * touch), 0, 1)) ** 2;
      const wi = pinned?.[i] ? 0 : r[j] * r[j]; // the bigger one moves less
      const wj = pinned?.[j] ? 0 : r[i] * r[i];
      const w = wi + wj;
      if (!(w > 0)) continue;
      const kx = (ux / d) * pull;
      const ky = (uy / d) * pull;
      mx[i] += (kx * wi) / w;
      my[i] += (ky * wi) / w;
      mx[j] -= (kx * wj) / w;
      my[j] -= (ky * wj) / w;
      count[i]++;
      count[j]++;
    }
    for (let i = 0; i < n; i++) {
      if (!count[i]) continue;
      const ease = 1.4 / Math.max(1.4, Math.sqrt(count[i]));
      px[i] += mx[i] * ease;
      py[i] += my[i] * ease;
      const far = Math.hypot(px[i] - x[i], py[i] - y[i]);
      const reach = Math.min(REACH * r[i] + 0.012 * h, REACH_STAGE * h);
      if (far > reach) {
        px[i] = x[i] + ((px[i] - x[i]) * reach) / far;
        py[i] = y[i] + ((py[i] - y[i]) * reach) / far;
      }
    }
  }
  // the last gap: grow or shrink a touch to meet the nearest, and face it
  const nearest = new Int32Array(n).fill(-1);
  const gap = new Float64Array(n).fill(Infinity);
  for (let p = 0; p < pairs.length; p += 2)
    for (const [i, j] of [
      [pairs[p], pairs[p + 1]],
      [pairs[p + 1], pairs[p]],
    ]) {
      const g = Math.hypot(px[i] - px[j], py[i] - py[j]) - r[i] - r[j];
      if (g < gap[i]) {
        gap[i] = g;
        nearest[i] = j;
      }
    }
  const [dx, dy, size, turn] = [0, 1, 2, 3].map(() => new Float32Array(n));
  for (let i = 0; i < n; i++) {
    size[i] = 1;
    const j = nearest[i];
    if (pinned?.[i] || j < 0) continue;
    dx[i] = px[i] - x[i];
    dy[i] = py[i] - y[i];
    // each of the two takes its half of the gap, by its size
    size[i] = clamp(1 + gap[i] / (r[i] + r[j]), GROW[0], GROW[1]);
    const face = (Math.atan2(py[j] - py[i], px[j] - px[i]) * 180) / Math.PI;
    turn[i] = ((((face - rotation[i]) % 90) + 135) % 90) - 45; // the nearest of its four sides
  }
  return { dx, dy, size, turn, n };
}

/** Layouts that are never at rest, or whose marks already hold together: there is nothing to fit. */
const NO_FIT = new Set([
  'swarm',
  'hype',
  'murmuration',
  'flow',
  'totem',
  'fill',
  'circlepack',
  'dla',
  'eden',
  'ca',
  'living',
]);
export const canFit = (mode) => !NO_FIT.has(mode);

/** Lay a share of the fit over this frame's marks. Returns the undo that puts the cached places back. */
export function applyFit(soa, fit, amount) {
  const n = Math.min(soa.n, fit.n);
  const x0 = soa.x.slice(0, n);
  const y0 = soa.y.slice(0, n);
  const a = clamp(amount, 0, 1.15); // the dial has weight and goes a little past (gl/dialWeight.mjs)
  for (let k = 0; k < n; k++) {
    soa.x[k] += a * fit.dx[k];
    soa.y[k] += a * fit.dy[k];
    const s = 1 + a * (fit.size[k] - 1);
    soa.scale[k] *= s;
    soa.scaleY[k] *= s;
    soa.rotation[k] += a * fit.turn[k];
  }
  return () => {
    soa.x.set(x0);
    soa.y.set(y0);
  };
}

/** How much of its own sway and swell a mark gives up at full FIT: neighbours that wander apart have not met. */
const QUIET = 0.8;

/** The same for motion that comes later, on finished items: `posed` is `placed` moved, one for one. */
export function holdFitItems(placed, posed, amount) {
  if (!(amount > 0) || posed === placed) return posed;
  const back = QUIET * clamp(amount, 0, 1);
  return posed.map((it, k) => {
    const at = placed[k];
    if (it === at || !at) return it;
    const out = { ...it };
    for (const f of ['x', 'y', 'scale', 'scaleY'])
      if (Number.isFinite(it[f]) && Number.isFinite(at[f])) out[f] += (at[f] - it[f]) * back;
    return out;
  });
}

/** Where the marks stand before they sway. */
export const fitHome = (soa) => [soa.x, soa.y, soa.scale, soa.scaleY].map((c) => c.slice(0, soa.n));

/** Take back a share of what the motion drivers did since `home`. Their own undo puts the cached places back. */
export function holdFit(soa, home, amount) {
  const back = QUIET * clamp(amount, 0, 1);
  [soa.x, soa.y, soa.scale, soa.scaleY].forEach((c, q) => {
    const at = home[q];
    for (let k = 0; k < at.length; k++) c[k] += (at[k] - c[k]) * back;
  });
}
