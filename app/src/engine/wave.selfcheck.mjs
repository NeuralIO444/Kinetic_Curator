// wave.selfcheck.mjs — teamLab TL5.1 (#2746): the pure wave front. Monotone in distance, deterministic jitter,
// bounded spread (the issue's Done when), plus what the hop rank needs: the chain starts at the centre, ranks are
// 0..1 hop counts, branch 2 is shallower than branch 1, the fallback is tintWash.waveRank bit for bit, the chain is
// never exposed, and d = 0 is an early return.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  WAVE_ORIGIN,
  WAVE_BRANCH_DEFAULT,
  WAVE_MAX_DIST,
  MAX_CHAIN_ITEMS,
  JITTER_K,
  hash01,
  euclidRank,
  hopCounts,
  waveRanks,
  waveArrivals,
  jitterBound,
} from './wave.mjs';
import { waveRank as tintWaveRank, hash01 as tintHash01 } from '../gl/tintWash.mjs';
import { mkRng } from './prng.js';

const here = dirname(fileURLToPath(import.meta.url));
let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};

/** A seeded scatter over the 1000 x 700 stage. */
const scatter = (count, seed) => {
  const r = mkRng(seed);
  return Array.from({ length: count }, () => ({ x: r() * 1000, y: r() * 700 }));
};
const dist = (p) => Math.hypot(p.x - WAVE_ORIGIN.x, p.y - WAVE_ORIGIN.y);

ok('the origin is the stage centre, and the Euclidean fallback IS tintWash.waveRank, bit for bit', () => {
  assert.deepEqual({ ...WAVE_ORIGIN }, { x: 500, y: 350 });
  assert.equal(WAVE_MAX_DIST, Math.hypot(500, 350));
  for (let x = -100; x <= 1100; x += 37)
    for (let y = -100; y <= 800; y += 41) assert.equal(euclidRank(x, y), tintWaveRank(x, y), `${x},${y}`);
  for (const bad of [NaN, Infinity, undefined, 'x']) assert.equal(euclidRank(bad, 5), 0.5);
  assert.equal(tintHash01(7, 99), hash01(7, 99), 'the same avalanche tintWash uses');
});

ok('the chain starts at the item nearest the centre: hop 0 is unique and nearest; every item is reached', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const pts = scatter(60, seed);
    const near = pts.reduce((b, p, i) => (dist(p) < dist(pts[b]) ? i : b), 0);
    // #2746 retune — both branchings, and the default (now 2), start at the same item and reach every item
    for (const opts of [undefined, { branch: 1 }, { branch: 2 }]) {
      const { hops, maxHop } = hopCounts(pts, opts);
      const zero = [...hops].flatMap((h, i) => (h === 0 ? [i] : []));
      assert.equal(zero.length, 1);
      assert.equal(zero[0], near, 'item nearest the centre starts the wave');
      assert.ok(
        [...hops].every((h) => h >= 0 && h <= maxHop),
        'every item has a hop',
      );
    }
    assert.equal(hopCounts(pts, { branch: 1 }).maxHop, 59, 'branch 1 is one chain through all 60');
  }
});

ok("the default branching is 2 (Matt, Dec 17, #2746): the wave splits as it propagates, like teamLab's lamps", () => {
  assert.equal(WAVE_BRANCH_DEFAULT, 2);
  for (const seed of [1, 2, 3, 4, 5, 21]) {
    const pts = scatter(60, seed);
    assert.deepEqual(hopCounts(pts).hops, hopCounts(pts, { branch: 2 }).hops, 'no options = branch 2');
    assert.deepEqual(waveRanks(pts).rank, waveRanks(pts, { branch: 2 }).rank, 'waveRanks follows the default');
    assert.ok(hopCounts(pts).maxHop < hopCounts(pts, { branch: 1 }).maxHop, 'the default is shallower than one chain');
  }
});

ok('rank is the hop count normalised 0..1: 0 at the start, 1 at the last hop, steps of 1/maxHop, all in [0,1]', () => {
  const pts = scatter(40, 9);
  const { rank, source } = waveRanks(pts, { branch: 1 }); // #2746 retune: the default is 2 now; this pins branch 1
  assert.equal(source, 'hop');
  assert.equal(Math.min(...rank), 0);
  assert.equal(Math.max(...rank), 1);
  assert.ok(rank.every((r) => r >= 0 && r <= 1));
  assert.deepEqual(
    [...rank].sort((a, b) => a - b).map((r) => Math.round(r * 39)),
    [...Array(40).keys()],
    'branch 1: one item per hop',
  );
});

ok('branch 2 reaches everything in fewer hops than branch 1, still 0..1, still starts at the same item', () => {
  const pts = scatter(80, 21);
  const one = hopCounts(pts, { branch: 1 });
  const two = hopCounts(pts, { branch: 2 });
  assert.ok(two.maxHop < one.maxHop, `${two.maxHop} < ${one.maxHop}`);
  assert.equal([...two.hops].indexOf(0), [...one.hops].indexOf(0));
  assert.ok([...two.hops].every((h) => h >= 0));
  assert.equal(Math.max(...waveRanks(pts, { branch: 2 }).rank), 1);
  assert.deepEqual(hopCounts(pts, { branch: 7 }).hops, two.hops, 'any branch >= 2 reads as 2');
  // #2746 ruling (Matt, 2026-12-18): junk falls to the default (2), like an unset branch; only exactly 1 is one chain
  for (const junk of ['x', 0, 1.5, -3, NaN, Infinity * 0, '1', '2', null, {}]) {
    assert.deepEqual(
      hopCounts(pts, { branch: junk }).hops,
      hopCounts(pts).hops,
      `junk ${String(junk)} reads as the default`,
    );
  }
  assert.deepEqual(hopCounts(pts, { branch: 1 }).hops, one.hops, 'exactly 1 is one chain');
});

ok('deterministic and input-order independent: the same set ranks the same item the same, in any order', () => {
  const pts = scatter(50, 33);
  const a = waveRanks(pts).rank;
  assert.deepEqual(waveRanks(pts).rank, a);
  const perm = pts.map((_, i) => (i * 17 + 5) % 50);
  const shuffled = perm.map((i) => pts[i]);
  const b = waveRanks(shuffled).rank;
  perm.forEach((orig, k) => assert.equal(b[k], a[orig], `item ${orig}`));
  for (const branch of [1, 2]) {
    const x = waveRanks(pts, { branch }).rank;
    const y = waveRanks(shuffled, { branch }).rank;
    perm.forEach((orig, k) => assert.equal(y[k], x[orig]));
  }
});

ok('a tied scene (a regular grid, equal distances everywhere) still ranks deterministically', () => {
  const grid = [];
  for (let gx = 0; gx < 6; gx++) for (let gy = 0; gy < 5; gy++) grid.push({ x: 100 + gx * 160, y: 100 + gy * 125 });
  const a = waveRanks(grid, { branch: 2 }).rank;
  assert.deepEqual(waveRanks(grid, { branch: 2 }).rank, a);
  assert.equal(Math.max(...a), 1);
});

ok('the fallback runs when there is nothing to chain: 0 / 1 usable items, junk, or past MAX_CHAIN_ITEMS', () => {
  assert.deepEqual(waveRanks([]), { rank: [], source: 'euclid' });
  assert.deepEqual(waveRanks(undefined), { rank: [], source: 'euclid' });
  const one = [{ x: 800, y: 100 }];
  assert.deepEqual(waveRanks(one), { rank: [euclidRank(800, 100)], source: 'euclid' });
  const oneUsable = [{ x: 800, y: 100 }, { x: NaN, y: 3 }, null];
  assert.deepEqual(waveRanks(oneUsable).rank, [euclidRank(800, 100), 0.5, 0.5]);
  assert.equal(waveRanks(oneUsable).source, 'euclid');
  const big = scatter(MAX_CHAIN_ITEMS + 1, 4);
  const r = waveRanks(big);
  assert.equal(r.source, 'euclid');
  assert.deepEqual(
    r.rank,
    big.map((p) => tintWaveRank(p.x, p.y)),
    'exactly the legacy rank',
  );
  assert.equal(hopCounts(big), null);
});

ok('junk items are left out of the chain and rank mid-field; the rest still chain', () => {
  const pts = [...scatter(20, 8), { x: NaN, y: 1 }, { x: 5 }, null];
  const { rank, source } = waveRanks(pts);
  assert.equal(source, 'hop');
  assert.deepEqual(rank.slice(20), [0.5, 0.5, 0.5]);
  assert.equal(Math.max(...rank.slice(0, 20)), 1);
});

ok('the chain is never exposed: the result carries ranks and hop counts only, and the module draws nothing', () => {
  const r = waveRanks(scatter(10, 3));
  assert.deepEqual(Object.keys(r).sort(), ['rank', 'source']);
  assert.deepEqual(Object.keys(hopCounts(scatter(10, 3))).sort(), ['hops', 'maxHop']);
  assert.deepEqual(Object.keys(waveArrivals(scatter(10, 3))).sort(), ['arrival', 'speed']);
  const src = readFileSync(join(here, 'wave.mjs'), 'utf8');
  assert.ok(!/^import /m.test(src), 'a pure module: no imports');
  assert.ok(
    !/Math\.random|Date\.now|performance\.now|document\.|canvas|gl\./.test(src),
    'no clock, no randomness, no draw',
  );
  assert.ok(!/\bedges?\b|\bparent\b|\bpath\b/.test(src.replace(/\/\/.*$/gm, '')), 'no edge or path in the code');
});

ok('arrival is monotone in distance: with no jitter, a farther item never arrives earlier; time grows linearly', () => {
  const pts = scatter(70, 12);
  const { arrival, speed } = waveArrivals(pts, { t0: 2, mixSeconds: 4, seed: 5, jitterK: 0 });
  assert.ok(Math.abs(speed - WAVE_MAX_DIST / 4) < 1e-9);
  for (let i = 0; i < pts.length; i++) assert.ok(Math.abs(arrival[i] - (2 + dist(pts[i]) / speed)) < 1e-9);
  for (let i = 0; i < pts.length; i++)
    for (let j = 0; j < pts.length; j++) if (dist(pts[i]) < dist(pts[j])) assert.ok(arrival[i] < arrival[j]);
});

ok('the default front crosses the stage in mixSeconds: a corner item arrives at t0 + mixSeconds', () => {
  for (const mix of [0.5, 2, 6]) {
    const { arrival } = waveArrivals(
      [
        { x: 0, y: 0 },
        { x: 500, y: 350 },
      ],
      { t0: 1, mixSeconds: mix, jitterK: 0 },
    );
    assert.ok(Math.abs(arrival[0] - (1 + mix)) < 1e-9);
    assert.equal(arrival[1], 1);
  }
  assert.ok(
    Math.abs(waveArrivals([{ x: 900, y: 600 }], { mixSeconds: 2, speed: 100, jitterK: 0 }).speed - 100) < 1e-12,
    'an explicit speed wins',
  );
});

ok('the jitter is deterministic: same (points, seed) → same arrivals; a different seed moves them', () => {
  const pts = scatter(40, 6);
  const a = waveArrivals(pts, { mixSeconds: 3, seed: 11 }).arrival;
  assert.deepEqual(waveArrivals(pts, { mixSeconds: 3, seed: 11 }).arrival, a);
  assert.notDeepEqual(waveArrivals(pts, { mixSeconds: 3, seed: 12 }).arrival, a);
  const again = waveArrivals(
    pts.map((p) => ({ ...p })),
    { mixSeconds: 3, seed: 11 },
  ).arrival;
  assert.deepEqual(again, a, 'no hidden state');
});

ok(
  'the spread is bounded: every arrival is within JITTER_K of its own neighbour gap of the clean time, and items farther apart than their jitter allows never swap',
  () => {
    const pts = scatter(60, 17);
    for (const seed of [0, 1, 2, 3, 99, 0xffffffff]) {
      const mix = 3;
      const clean = waveArrivals(pts, { mixSeconds: mix, seed, jitterK: 0 });
      const { arrival, speed } = waveArrivals(pts, { mixSeconds: mix, seed });
      const gaps = pts.map((p, i) =>
        Math.min(...pts.map((q, j) => (i === j ? Infinity : Math.hypot(p.x - q.x, p.y - q.y)))),
      );
      pts.forEach((_, i) => {
        const b = jitterBound(gaps[i], speed);
        assert.ok(Math.abs(arrival[i] - clean.arrival[i]) <= b + 1e-12, `item ${i} seed ${seed}`);
      });
      for (let i = 0; i < pts.length; i++)
        for (let j = 0; j < pts.length; j++) {
          const gap = (dist(pts[j]) - dist(pts[i])) / speed;
          if (gap > jitterBound(gaps[i], speed) + jitterBound(gaps[j], speed) + 1e-12)
            assert.ok(arrival[i] < arrival[j], `${i} before ${j}`);
        }
    }
    assert.equal(JITTER_K, 0.5);
  },
);

ok(
  'd = 0 (mixSeconds <= 0) is an early return: everything arrives at t0, no jitter, no chain work; junk items are placed, not blank',
  () => {
    const pts = scatter(12, 2);
    for (const mix of [0, -1, NaN, 0]) {
      const r = waveArrivals(pts, { t0: 3, mixSeconds: mix, seed: 4 });
      assert.deepEqual(
        r.arrival,
        pts.map(() => 3),
      );
      assert.equal(r.speed, 0);
    }
    assert.deepEqual(waveArrivals([], { mixSeconds: 2 }).arrival, []);
    const junk = waveArrivals([{ x: 10, y: 10 }, { x: NaN, y: 1 }, null], { mixSeconds: 2, jitterK: 0 });
    assert.ok(
      Number.isFinite(junk.arrival[1]) && junk.arrival[1] === junk.arrival[2],
      'an unplaceable item joins the back of the front',
    );
    assert.ok(junk.arrival[1] >= junk.arrival[0]);
  },
);

console.log(`wave selfcheck: ${n} passed`);
