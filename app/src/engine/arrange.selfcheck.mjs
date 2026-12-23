// arrange.selfcheck.mjs — ARRANGE (#3023): one family of marks gives way to another across the stage.
//   A the deal   off is untouched to the byte; turned up, families part; every third parts them further; nothing moves
//   B the change a mark shrinks away before it changes and is whole at a stop; no mark changes twice; back is the same way
//   C the seed   chooses which way it runs; the same seed finds the same deal, cached or not
//   D standing aside  layouts whose marks travel, a hand of one drawing, a pinned drawing, a cast
import assert from 'node:assert/strict';
import { arrangeMarks, arrangeSize, canArrange, hasTurned } from './arrange.mjs';
import { buildPlacements } from './buildPlacements.js';
import { stageMeasures } from '../curator/stageMeasures.mjs';
import { ASSETS } from '../data/assets/index.js';
import { DEFAULT_LAYOUT_PARAMS, normalizeLayoutParams, PARAM_STOPS } from '../data/layout-modes.js';

let n = 0;
const ok = (name) => {
  n++;
  console.log(`  [ok] ${name}`);
};
const [W, H] = [1600, 1000];
const pick = (...cats) => cats.flatMap((c) => ASSETS.filter((a) => a.category === c).slice(0, 4));
const HAND = pick('radial', 'linework');
const stage = (arrange, { mode = 'poisson', seed = 3, pool = HAND, cache, kineme } = {}) =>
  buildPlacements({
    layoutParams: normalizeLayoutParams({
      ...DEFAULT_LAYOUT_PARAMS,
      mode,
      count: 200,
      ...(arrange === null ? {} : { arrange }),
    }),
    seed,
    activeAssets: pool,
    palette: { swatches: ['#ffffff', '#ff3300', '#0033ff'] },
    canvasW: W,
    canvasH: H,
    cache,
    kineme,
  }).items;
const spots = (items) => items.map((p) => [p.x, p.y, p.rotation]);
const STOPS = PARAM_STOPS.arrange.stops;

// ---- A
{
  assert.deepEqual(stage(0), stage(null), 'at 0 the stage is as it was dealt');
  assert.deepEqual(spots(stage(1)), spots(stage(null)), 'no mark moves or turns');
  const seeds = [1, 2, 3, 4, 5, 6];
  const morph = STOPS.map(
    (a) => seeds.reduce((s, seed) => s + stageMeasures(stage(a, { seed }), { w: W, h: H }).morph, 0) / seeds.length,
  );
  assert.ok(
    morph.every((m, i) => i === 0 || m > morph[i - 1]),
    `each stop parts them further: ${morph.map((m) => m.toFixed(2))}`,
  );
  assert.ok(morph[0] < 0.1 && morph.at(-1) > 0.6, `from mixed to parted: ${morph.map((m) => m.toFixed(2))}`);
  assert.deepEqual(
    stage(1).map((p) => p.key),
    stage(0).map((p) => p.key),
    'a mark keeps its identity as it changes',
  );
  const dealt = (items) =>
    items
      .map((p) => p.assetId)
      .sort()
      .join();
  assert.equal(
    new Set(dealt(stage(1)).split(',')).size,
    new Set(dealt(stage(0)).split(',')).size,
    'no drawing is lost',
  );
  ok('turned up, one family gives way to the other, in place');
}

// ---- B
{
  const N = 300;
  const at = Array.from({ length: N }, (_, k) => [((k * 0.618) % 1) * W, ((k * 0.755) % 1) * H]);
  const deal = arrangeMarks({
    x: at.map((p) => p[0]),
    y: at.map((p) => p[1]),
    index: at.map((_, k) => k),
    dealt: at.map((_, k) => HAND[k % HAND.length]),
    n: N,
    w: W,
    h: H,
    seed: 11,
  });
  assert.ok(deal.to.filter(Boolean).length > 0.2 * N, 'a good share of the marks changes');
  for (let k = 0; k < N; k++) {
    for (const stop of STOPS) assert.equal(arrangeSize(deal, k, stop), 1, `mark ${k} is whole at ${stop}`);
    if (!deal.to[k]) continue;
    assert.ok(arrangeSize(deal, k, deal.at[k]) < 0.05, 'it is next to nothing in the moment it changes');
    assert.ok(!hasTurned(deal, k, deal.at[k] - 0.001) && hasTurned(deal, k, deal.at[k]));
    assert.ok(!hasTurned(deal, k, 0) && hasTurned(deal, k, 1), 'all of them by the end, none at the start');
    let last = 1;
    for (let a = 0; a <= 1; a += 0.004) {
      const size = arrangeSize(deal, k, a);
      assert.ok(Math.abs(size - last) < 0.12, 'it shrinks and grows, it does not blink');
      last = size;
    }
  }
  ok('each mark shrinks, changes and grows back in its own moment');
}

// ---- C
{
  const cache = {};
  const first = stage(1, { cache });
  assert.deepEqual(stage(1, { cache }), first, 'the cached deal is the same deal');
  assert.deepEqual(stage(1), first, 'and so is a fresh one');
  assert.deepEqual(stage(0, { cache }), stage(0), 'back to 0 gives the first deal back');
  const lean = (seed) => {
    const items = stage(1, { seed });
    const mean = (cat, axis) => {
      const own = items.filter((p) => HAND.find((a) => a.id === p.assetId)?.category === cat);
      return own.reduce((s, p) => s + p[axis], 0) / own.length;
    };
    const dx = (mean('radial', 'x') - mean('linework', 'x')) / W;
    const dy = (mean('radial', 'y') - mean('linework', 'y')) / H;
    return `${Math.abs(dx) > 0.08 ? Math.sign(dx) : 0},${Math.abs(dy) > 0.08 ? Math.sign(dy) : 0}`;
  };
  const ways = new Set(Array.from({ length: 24 }, (_, s) => lean(s + 1)));
  assert.ok(ways.size >= 5, `the seed chooses the way: ${[...ways].join(' / ')}`);
  ok('the seed chooses the way, and finds it again');
}

// ---- D
{
  for (const mode of ['swarm', 'flow', 'totem', 'dla', 'ca']) assert.equal(canArrange(mode), false, mode);
  assert.ok(canArrange('grid') && canArrange('random'));
  assert.deepEqual(stage(1, { mode: 'totem' }), stage(0, { mode: 'totem' }));
  const one = HAND.slice(0, 1);
  assert.deepEqual(stage(1, { pool: one }), stage(0, { pool: one }), 'one drawing has nothing to give way to');
  const drawings = HAND.filter((a) => a.category === 'radial').slice(0, 2);
  assert.notDeepEqual(stage(1, { pool: drawings }), stage(0, { pool: drawings }), 'one family parts by drawing');
  // a pinned drawing keeps its places, whole, and gains none
  const held = HAND[0].id;
  const pins = { stillAssets: new Set([held]) };
  const placed = (amount) => stage(amount, { kineme: pins }).filter((p) => p.assetId === held);
  const at0 = placed(0);
  assert.ok(at0.length > 5);
  for (const amount of [0.4, 1]) assert.deepEqual(placed(amount), at0, `pinned at ${amount}`);
  // FIT solves for whole marks, whatever ARRANGE is doing when it first runs
  const both = (arrange, cache) =>
    buildPlacements({
      layoutParams: normalizeLayoutParams({ ...DEFAULT_LAYOUT_PARAMS, mode: 'grid', count: 80, interlock: 1, arrange }),
      seed: 3,
      activeAssets: HAND,
      palette: { swatches: ['#ffffff', '#ff3300', '#0033ff'] },
      canvasW: W,
      canvasH: H,
      cache,
    }).items;
  const cache = {};
  both(0.5, cache);
  assert.deepEqual(spots(both(1, cache)), spots(both(1, {})), 'the same meeting, first solved mid-turn or not');
  ok('it stands aside where there is no place to arrange by');
}

console.log(`arrange.selfcheck: OK (${n} checks)`);
