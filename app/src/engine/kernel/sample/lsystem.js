// lsystem.js — #588: the plants FROND draws. Moved out of registry.js by #2926, so that the garden (stageLaw1.js) can grow several.
import { CH, hashU01 } from '../rng.js';
import { makeSmallCache } from '../cache.js';

/**
 * #588 — L-system growth: branching fronds that fork, fork again, and stop.
 *
 * No other sampler does TOPOLOGY. Every one above answers "where is point i";
 * this one grows a structure and then reads points off it, so the points know
 * which branch they are on.
 *
 * CANONICAL RULE SET — three rules, picked by a seed hash on CH.geo. They are
 * pinned as a golden (see the selfcheck) so the plate demo is reproducible from
 * a single seed rather than found by rolling seeds until something symmetric
 * appears. Each is axiom "F" under one production; '+'/'-' turn, '[' / ']'
 * push and pop the turtle.
 *
 * BOUND — depth is capped at LSYS_MAX_DEPTH (5). Worst case is `bush` at 5:
 * 3,125 segments, generated ONCE per (seed, depth, angle) and cached. At most
 * `count` of them are ever read, and count is itself capped at 800 by the
 * quality caps, so the walk can never outgrow the placement budget. Expansion
 * also stops early if a string would exceed the segment budget, so a future
 * rule with a larger branching factor degrades to a shallower plant rather
 * than to a hang.
 *
 * `t` is the branch nesting depth, normalised — the fork-fork-stop arc. It
 * feeds `band` colouring directly, so branch order reads as colour, and a
 * phrase riding t reveals growth in the order it grew.
 */
export const LSYS_RULES = [
  { name: 'bush', rule: 'F[+F]F[-F]F' },
  { name: 'frond', rule: 'FF[+F][-F]' },
  { name: 'plate', rule: 'F[+F][-F]F' },
];
export const LSYS_MAX_DEPTH = 5;
const LSYS_MAX_SEGMENTS = 4096;
const LSYS_BRANCH_SCALE = 0.62;

/** Expand the axiom, stopping early rather than exceeding the segment budget. */
function lsystemString(rule, depth) {
  let s = 'F';
  for (let g = 0; g < depth; g++) {
    const next = s.replace(/F/g, rule);
    if ((next.match(/F/g) || []).length > LSYS_MAX_SEGMENTS) break;
    s = next;
  }
  return s;
}

/** Walk the string with a turtle; one point per segment, plus its branch depth. */
function lsystemWalk(str, angleDeg, branchScale) {
  const turn = (angleDeg * Math.PI) / 180;
  let x = 0;
  let y = 0;
  let a = -Math.PI / 2; // grow upward
  let depth = 0;
  let maxDepth = 0;
  const stack = [];
  const xs = [];
  const ys = [];
  const ds = [];
  const fromX = []; // where each segment starts, so a mark can stand anywhere along it
  const fromY = [];
  for (let k = 0; k < str.length; k++) {
    switch (str[k]) {
      case 'F': {
        // Segments shorten with branch depth: a LOOK choice, not a
        // correctness one. Measured, it changes no topology at all (identical
        // distinct-point counts either way) — it is what makes the plant read
        // as a frond, with a trunk and finer twigs, instead of a lattice of
        // equal-length struts.
        const step = Math.pow(branchScale, depth);
        fromX.push(x);
        fromY.push(y);
        x += Math.cos(a) * step;
        y += Math.sin(a) * step;
        xs.push(x);
        ys.push(y);
        ds.push(depth);
        break;
      }
      case '+':
        a += turn;
        break;
      case '-':
        a -= turn;
        break;
      case '[':
        stack.push([x, y, a, depth]);
        depth++;
        if (depth > maxDepth) maxDepth = depth;
        break;
      case ']':
        if (stack.length) {
          const p = stack.pop();
          x = p[0];
          y = p[1];
          a = p[2];
          depth = p[3];
        }
        break;
      default:
        break;
    }
  }
  return { xs, ys, ds, fromX, fromY, maxDepth };
}

// Cached per (seed, depth, angle): the walk is a one-time cost, not per point.
// A small cache rather than one slot, for the same reentrancy reason as the CA
// field cache and the Voronoi centres. #1243: cap + evict-oldest (see kernel/cache.js).
const _lsysCache = makeSmallCache(24);
export function lsystemPlant(seed, seedOffsets, depth, angleDeg, rule = null, branchScale = LSYS_BRANCH_SCALE) {
  const off = (seedOffsets && seedOffsets.spatial) || 0;
  const key = `${seed >>> 0}:${off}:${depth}:${angleDeg}:${rule ?? ''}:${branchScale}`;
  let plant = _lsysCache.get(key);
  if (!plant) {
    const pick =
      LSYS_RULES[
        rule ?? Math.floor(hashU01(seed, CH.geo, 0x15e5, seedOffsets) * LSYS_RULES.length) % LSYS_RULES.length
      ];
    const walk = lsystemWalk(lsystemString(pick.rule, depth), angleDeg, branchScale);
    // Normalise the plant into the unit box, preserving aspect so a frond
    // stays a frond rather than being stretched to fill the plate.
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let k = 0; k < walk.xs.length; k++) {
      if (walk.xs[k] < minX) minX = walk.xs[k];
      if (walk.xs[k] > maxX) maxX = walk.xs[k];
      if (walk.ys[k] < minY) minY = walk.ys[k];
      if (walk.ys[k] > maxY) maxY = walk.ys[k];
    }
    const span = Math.max(maxX - minX, maxY - minY) || 1;
    const ox = (maxX + minX) / 2;
    const oy = (maxY + minY) / 2;
    const ux = new Float64Array(walk.xs.length);
    const uy = new Float64Array(walk.ys.length);
    const ut = new Float64Array(walk.ds.length);
    const fx = new Float64Array(walk.xs.length);
    const fy = new Float64Array(walk.ys.length);
    for (let k = 0; k < walk.xs.length; k++) {
      ux[k] = 0.5 + (walk.xs[k] - ox) / span;
      uy[k] = 0.5 + (walk.ys[k] - oy) / span;
      fx[k] = 0.5 + (walk.fromX[k] - ox) / span;
      fy[k] = 0.5 + (walk.fromY[k] - oy) / span;
      ut[k] = walk.maxDepth > 0 ? walk.ds[k] / walk.maxDepth : 0;
    }
    plant = { ux, uy, ut, fx, fy, rule: pick.name, n: ux.length };
    _lsysCache.set(key, plant);
  }
  return plant;
}
