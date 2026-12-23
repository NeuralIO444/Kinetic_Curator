// living.selfcheck.mjs — LIVING: marks strung along lines that drift and reconnect.
//   A lines    what is seen stands on a line, turned along it, with room between the lines
//   B motion   no mark jumps or spins from one frame to the next where it can be seen, also while lines break and join
//   C a frame  the same seconds give the same frame, another seed gives another; the cached places are never changed
//   D tile     its settings come with it and go with it, also when TOTEM is the one it changes with; a stored one plays
import assert from 'node:assert/strict';
import { applyLiving } from './living.mjs';
import { buildPlacements } from './buildPlacements.js';
import { totem } from './kernel/sample/totem.js';
import { DEFAULT_LAYOUT_PARAMS, LIVING_SETUP, TOTEM_SETUP, normalizeLayoutParams } from '../data/layout-modes.js';
import { MORE_MODES } from '../panels/layout/moreModes.mjs';
import { landLayout } from '../state/layoutKeep.mjs';

let n = 0;
const ok = (name) => {
  n++;
  console.log(`  [ok] ${name}`);
};
const [W, H] = [1500, 1000];
const homes = (count, seed) => {
  const soa = { n: count };
  for (const k of ['x', 'y', 'scale', 'scaleY', 'rotation']) soa[k] = new Float64Array(count);
  soa.index = Int32Array.from({ length: count }, (_, i) => i);
  for (let i = 0; i < count; i++) {
    const p = totem({ i, w: W, h: H, seed });
    [soa.x[i], soa.y[i], soa.scale[i], soa.scaleY[i]] = [p.x, p.y, 1, 1];
  }
  return soa;
};
const at = (sec, { count = 800, seed = 7, still = null } = {}) => {
  const soa = homes(count, seed);
  return Object.assign(soa, applyLiving(soa, { seed, sec, w: W, h: H, still }));
};
const turn = (a, b) => {
  const d = Math.abs(a - b) % 180;
  return Math.min(d, 180 - d);
};

// ---- A
{
  for (const seed of [7, 5, 1234]) {
    const s = at(3, { seed });
    const seen = [...s.index].filter((i) => s.scale[i] > 0.6);
    assert.ok(seen.length > 0.45 * s.n, `most marks can be seen: ${seen.length}`);
    let [beside, along] = [0, 0];
    for (const i of seen) {
      let near = [Infinity, -1];
      for (const j of seen) {
        const d = Math.hypot(s.x[i] - s.x[j], s.y[i] - s.y[j]);
        if (j !== i && d < near[0]) near = [d, j];
      }
      const [d, j] = near;
      if (d < 6) continue; // two marks in one place have no direction
      beside++;
      const way = (Math.atan2(s.y[j] - s.y[i], s.x[j] - s.x[i]) * 180) / Math.PI;
      if (turn(way, s.rotation[i]) < 25) along++;
    }
    assert.ok(along > 0.93 * beside, `the nearest mark is along the line, not beside it: ${along} of ${beside}`);
  }
  ok('marks stand in lines and turn along them');
}

// ---- B
{
  for (const [seed, count] of [
    [5, 520],
    [1234, 520],
    [77, 800],
  ]) {
    let last = null;
    let [far, spin] = [0, 0];
    for (let f = 0; f < 240; f++) {
      const s = at(f / 30, { seed, count });
      if (last)
        for (let i = 0; i < count; i++) {
          const seen = Math.min(s.scale[i], last.scale[i]);
          far = Math.max(far, seen * Math.hypot(s.x[i] - last.x[i], s.y[i] - last.y[i]));
          spin = Math.max(spin, seen * turn(s.rotation[i], last.rotation[i]));
        }
      last = s;
    }
    assert.ok(far < 0.012 * H, `no jump: ${far.toFixed(1)} px in a thirtieth of a second (seed ${seed})`);
    assert.ok(spin < 10, `no spin: ${spin.toFixed(1)} degrees (seed ${seed})`);
  }
  const [a, b] = [at(0), at(20)];
  const gone = [...a.index].filter((i) => Math.hypot(a.x[i] - b.x[i], a.y[i] - b.y[i]) > 15).length;
  assert.ok(gone > 0.4 * a.n, 'and the lines do change');
  // a ride of COUNT adds and takes marks, and leaves the lines where they are
  const [many, fewer] = [at(9, { count: 800 }), at(9, { count: 790 })];
  let moved = 0;
  for (let i = 0; i < 790; i++) {
    const seen = Math.min(1, many.scale[i], fewer.scale[i]);
    moved = Math.max(moved, seen * Math.hypot(many.x[i] - fewer.x[i], many.y[i] - fewer.y[i]));
  }
  assert.ok(moved < 0.012 * H, `COUNT moves no line: ${moved.toFixed(1)} px`);
  ok('the lines drift without a jump');
}

// ---- C
{
  const one = at(9);
  const two = at(9);
  assert.deepEqual([...one.x, ...one.scale], [...two.x, ...two.scale]);
  assert.notDeepEqual([...at(9, { seed: 8 }).x], [...one.x]);
  const home = homes(800, 7);
  one.undo();
  assert.deepEqual([[...one.x], [...one.y]], [[...home.x], [...home.y]], 'the cached places are given back');
  const held = at(9, { still: Uint8Array.from({ length: 800 }, (_, i) => (i === 3 ? 1 : 0)) });
  assert.deepEqual([held.x[3], held.y[3], held.scale[3]], [home.x[3], home.y[3], 1], 'a pinned mark keeps its home');
  assert.ok(at(9, { count: 332 }).scale.reduce((m, v) => Math.max(m, v)) > 1.3, 'fewer marks are larger');
  const none = at(1, { count: 0 });
  assert.equal(none.n, 0);

  const params = { ...DEFAULT_LAYOUT_PARAMS, mode: 'living', ...LIVING_SETUP };
  const assets = [
    { id: 'a', category: 'geo', vb: '0 0 10 10', paths: [] },
    { id: 'b', category: 'geo', vb: '0 0 10 10', paths: [] },
  ];
  const build = (phylloSec) =>
    buildPlacements({ layoutParams: params, canvasW: W, canvasH: H, seed: 7, activeAssets: assets, phylloSec });
  const spots = (r) => JSON.stringify((r.items ?? r).map((p) => [p.x, p.y, p.rotation]));
  const first = spots(build(2));
  assert.notEqual(spots(build(12)), first, 'the engine moves the lines');
  assert.equal(spots(build(2)), first, 'and finds the same frame again');
  ok('a frame is a function of its seconds and its seed');
}

// ---- D
{
  assert.ok(MORE_MODES.some((m) => m.id === 'living'));
  const grid = { ...DEFAULT_LAYOUT_PARAMS, mode: 'grid', count: 90, density: 60 };
  const on = landLayout(grid, 'living');
  assert.deepEqual([on.params.count, on.params.density], [LIVING_SETUP.count, 100]);
  const tuned = { ...on.params, mode: 'living', count: 600 };
  const cloud = landLayout(tuned, 'totem', on.own);
  assert.equal(cloud.params.count, TOTEM_SETUP.count, 'TOTEM gets its own settings');
  assert.equal(cloud.params.density, 60, 'and does not touch what it does not bring');
  assert.equal(cloud.params.layoutBefore.count, 90, 'and still knows what stood before both');
  const back = landLayout({ ...cloud.params, mode: 'totem' }, 'living', cloud.own);
  assert.equal(back.params.count, 600, 'back on LIVING: as it was left');
  const off = landLayout({ ...back.params, mode: 'living' }, 'grid', back.own);
  assert.deepEqual({ ...off.params, mode: 'grid' }, grid, 'away: everything as it stood');
  const kept = normalizeLayoutParams({ ...on.params, mode: 'living' });
  assert.deepEqual([kept.mode, kept.layoutBefore.count], ['living', 90], 'and a saved one keeps both');
  ok('its settings come with it and go with it');
}

console.log(`living.selfcheck: OK (${n} checks)`);
