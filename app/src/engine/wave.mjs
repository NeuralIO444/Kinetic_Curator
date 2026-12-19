// wave.mjs — teamLab TL5.1 (#2746): the propagation wave front, as pure numbers.
//
// teamLab's change travels HOP BY HOP to the nearest neighbour(s), not as a ring (spec §6, research update
// 2026-12-09). This module is that front's model and nothing else: it ranks items, it times them, and it hands
// the numbers to whoever draws (TL5.2 feeds the rank to `gl/tintWash.mjs`'s schedule; TL5.3 to `beatChoreo`).
// It owns no schedule of its own, no clock, no GL, no store, and it never exposes or draws the chain.
//
//   · ORIGIN is always the stage centre (R6): (500, 350) in scene units — the centre `tintWash.waveRank` uses.
//   · RANK = hop count along a nearest-neighbour chain from the item nearest the centre, normalised 0..1
//     (the start is 0, the last hop is 1). `branch` 1 = a single wandering chain; 2 = each reached item recruits its
//     two nearest unreached items (teamLab's lamps use 2). The chain is walked and thrown away: only the hop count
//     per item leaves this module (an item's rank, never an edge).
//   · FALLBACK: when there is nothing to chain (fewer than 2 usable items, or more than MAX_CHAIN_ITEMS, which
//     would cost O(n²) every palette press) the rank is the Euclidean centre-out rank — bit for bit what
//     `tintWash.waveRank` returns (pinned in the selfcheck).
//   · ARRIVAL = t0 + dist / speed + a small seeded NEIGHBOUR jitter (the original spec, which the update leaves
//     alone). dist is the Euclidean distance from the origin; the default speed crosses the stage in mixSeconds;
//     the jitter is at most JITTER_K of an item's own nearest-neighbour gap, so it never reorders items that
//     are further apart than their gaps allow. mixSeconds <= 0 (d = 0) is an early return: everything arrives at t0.
//
// Deterministic: same points, same seed, same options → the same numbers, in any input order for the rank.
// Taste values here (speed, JITTER_K, MAX_CHAIN_ITEMS) are modest defaults — Choices for Matt, never his rulings. The
// branching default (2) IS his ruling (Dec 17, #2746); the default speed is still open.

/** The stage centre, scene units (1000 x 700), R6: the wave always starts here. */
export const WAVE_ORIGIN = Object.freeze({ x: 500, y: 350 });
const MAXD = Math.hypot(WAVE_ORIGIN.x, WAVE_ORIGIN.y);
/** The farthest an item can be from the origin (the corner), the span a default-speed front crosses. */
export const WAVE_MAX_DIST = MAXD;
/** Default branching factor: 2 — the wave splits as it propagates, like teamLab's lamps (Matt's ruling, Dec 17, on #2746). */
export const WAVE_BRANCH_DEFAULT = 2;
/** The largest item set that is hop-ranked; beyond this the Euclidean fallback runs (the chain is O(n²)). */
export const MAX_CHAIN_ITEMS = 4096;
/** Jitter amplitude as a fraction of an item's nearest-neighbour gap, in arrival time. A Choice for Matt. */
export const JITTER_K = 0.5;
/** Jitter salt — its own seeded hash stream, so the jitter never matches tintWash's. */
export const WAVE_JITTER_SALT = 0x77a4e1;

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const finite = (p) => p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y));

/** xorshift-ish avalanche on (index, seed) — the same shape as tintWash.hash01 (pinned equal in the selfcheck). */
export function hash01(i, seed) {
  let h = (Math.imul((i | 0) + 0x9e3779b9, 0x85ebca6b) ^ (seed | 0)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2545f491) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return h / 4294967296;
}

/** Euclidean centre-out rank in [0,1]: 0 at the middle, 1 at the corners; non-finite ranks mid-field. = tintWash.waveRank. */
export function euclidRank(x, y) {
  const nx = Number(x);
  const ny = Number(y);
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return 0.5;
  return clamp01(Math.hypot(nx - WAVE_ORIGIN.x, ny - WAVE_ORIGIN.y) / MAXD);
}

/**
 * Hop counts along the nearest-neighbour chain. Returns { hops, maxHop } with hops[i] = the item's hop (the item
 * nearest the centre is 0), or null when there is nothing to chain. Items with non-finite positions are left out
 * (hops[i] = -1). Ties break by (distance, x, y, index), so the result does not depend on input order.
 */
export function hopCounts(points, { branch = WAVE_BRANCH_DEFAULT } = {}) {
  if (!Array.isArray(points) || points.length > MAX_CHAIN_ITEMS) return null;
  // #2746 ruling (Matt, 2026-12-18): exactly 1 is one chain; any number >= 2 branches 2; junk ('x', 0, 1.5, NaN)
  // falls to the default, the same as leaving it unset.
  const b = branch === 1 ? 1 : typeof branch === 'number' && branch >= 2 ? 2 : WAVE_BRANCH_DEFAULT;
  const n = points.length;
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const hops = new Int32Array(n).fill(-1);
  const pool = []; // unreached usable item indices, ascending
  for (let i = 0; i < n; i++) {
    if (!finite(points[i])) continue;
    xs[i] = Number(points[i].x);
    ys[i] = Number(points[i].y);
    pool.push(i);
  }
  if (pool.length < 2) return null;

  // nearest unreached item to (px, py): smallest distance, then x, then y, then index
  const nearest = (px, py) => {
    let best = -1;
    let bd = Infinity;
    for (let k = 0; k < pool.length; k++) {
      const j = pool[k];
      const d = (xs[j] - px) * (xs[j] - px) + (ys[j] - py) * (ys[j] - py);
      if (
        d < bd ||
        (d === bd &&
          best >= 0 &&
          (xs[j] < xs[best] || (xs[j] === xs[best] && (ys[j] < ys[best] || (ys[j] === ys[best] && j < best)))))
      ) {
        bd = d;
        best = k;
      }
    }
    return best;
  };

  const take = (k, hop) => {
    const j = pool[k];
    pool.splice(k, 1);
    hops[j] = hop;
    return j;
  };

  let frontier = [take(nearest(WAVE_ORIGIN.x, WAVE_ORIGIN.y), 0)];
  let hop = 0;
  while (pool.length) {
    hop += 1;
    const next = [];
    // Frontier items recruit in a fixed order (by position, then index) so the chain is input-order independent.
    frontier.sort((p, q) => xs[p] - xs[q] || ys[p] - ys[q] || p - q);
    for (const f of frontier) {
      for (let r = 0; r < b && pool.length; r++) next.push(take(nearest(xs[f], ys[f]), hop));
    }
    frontier = next;
  }
  return { hops, maxHop: hop };
}

/**
 * The rank of every item in [0,1] for the wave. Hop rank (0 for the item nearest the centre, 1 for the last hop);
 * falls back to the Euclidean rank when there is nothing to chain. Returns { rank: number[], source: 'hop'|'euclid' }.
 */
export function waveRanks(points, opts = {}) {
  const pts = Array.isArray(points) ? points : [];
  const chain = hopCounts(pts, opts);
  if (!chain) return { rank: pts.map((p) => euclidRank(p?.x, p?.y)), source: 'euclid' };
  const { hops, maxHop } = chain;
  return {
    rank: Array.from(hops, (h) => (h < 0 ? 0.5 : maxHop > 0 ? clamp01(h / maxHop) : 0)),
    source: 'hop',
  };
}

/** Each usable item's distance to its nearest usable neighbour (Infinity when there is none), index-aligned. */
function neighbourGaps(points) {
  const n = points.length;
  const gaps = new Array(n).fill(Infinity);
  if (n > MAX_CHAIN_ITEMS) return gaps;
  for (let i = 0; i < n; i++) {
    if (!finite(points[i])) continue;
    for (let j = i + 1; j < n; j++) {
      if (!finite(points[j])) continue;
      const d = Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y);
      if (d < gaps[i]) gaps[i] = d;
      if (d < gaps[j]) gaps[j] = d;
    }
  }
  return gaps;
}

/**
 * Per-item arrival times, seconds: t0 + dist/speed + jitter. `speed` is scene units per second; the default
 * crosses the stage (the origin to a corner) in `mixSeconds`. The jitter is seeded and bounded by JITTER_K of the item's
 * nearest-neighbour gap over the speed (0 when an item has no neighbour). mixSeconds <= 0 with no explicit speed
 * (d = 0): the early return, every item arrives at t0. Returns { arrival: number[], speed }.
 */
export function waveArrivals(points, { t0 = 0, mixSeconds = 1, speed, seed = 0, jitterK = JITTER_K } = {}) {
  const pts = Array.isArray(points) ? points : [];
  const t = Number.isFinite(t0) ? t0 : 0;
  const sp = Number.isFinite(speed) && speed > 0 ? speed : Number(mixSeconds) > 0 ? MAXD / Number(mixSeconds) : 0;
  if (!(sp > 0)) return { arrival: pts.map(() => t), speed: 0 };
  const gaps = jitterK > 0 ? neighbourGaps(pts) : null;
  const arrival = pts.map((p, i) => {
    if (!finite(p)) return t + MAXD / sp; // an unplaceable item joins at the back of the front, never blank
    const dist = Math.hypot(Number(p.x) - WAVE_ORIGIN.x, Number(p.y) - WAVE_ORIGIN.y);
    let j = 0;
    if (gaps && Number.isFinite(gaps[i]))
      j = (hash01(i, (seed ^ WAVE_JITTER_SALT) | 0) * 2 - 1) * jitterK * (gaps[i] / sp);
    return t + dist / sp + j;
  });
  return { arrival, speed: sp };
}

/** The largest |jitter| an item can carry, seconds — the bound the selfcheck holds the spread to. */
export function jitterBound(gap, speed, jitterK = JITTER_K) {
  return Number.isFinite(gap) && speed > 0 ? (jitterK * gap) / speed : 0;
}
