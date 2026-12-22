// growthSpread.selfcheck.mjs — #2924: under layout law 1, CORAL, BLOOM and BRANCH occupy the stage.
//   1. one organism spans the stage (law 0 is measured beside it, so the check shows what changed), at every count
//   2. determinism: a replay from a cold cache, or out of tick order, gives the same places
//   3. motion: a mark never leaves the stage or jumps; it moves smoothly to one place and stays there
//   4. each keeps its own spec (#720, #1197): thin arms, a packed body, a trunk that forks and thins
//   5. the law is stamped by a press or a deal only: old params keep law 0, and no default key appears
import assert from 'node:assert/strict';
import { computeGeometrySoA } from '../../placement.js';
import { LAW_1_SAMPLERS } from './law1.js';
import { branchTree, growBloom, growCoral } from './growthSpread.js';
import {
  DEFAULT_LAYOUT_PARAMS,
  LAW_1_MODES,
  normalizeLayoutParams,
  withLayoutLaw,
} from '../../../data/layout-modes.js';

const GROWN = ['dla', 'eden', 'colonize'];
const W = 1600;
const H = 900;
let checks = 0;
const ok = (m) => {
  checks++;
  console.log(`  ok ${m}`);
};
const place = (mode, o = {}) => {
  const s = computeGeometrySoA({
    mode,
    count: 240,
    canvasW: W,
    canvasH: H,
    density: 100,
    zTiers: 3,
    seed: 7,
    jitter: 0,
    bleed: false,
    growthTick: 300,
    layoutLaw: 1,
    ...o,
  });
  return Array.from({ length: s.n }, (_, k) => ({ x: s.x[k], y: s.y[k], t: s.t[k] }));
};
/** How much of the stage's width and height the form spans, the smaller of the two. */
const span = (pts) => {
  const of = (key, size) => (Math.max(...pts.map((p) => p[key])) - Math.min(...pts.map((p) => p[key]))) / size;
  return Math.min(of('x', W), of('y', H));
};

for (const mode of GROWN) {
  for (const seed of [7, 99, 4242]) {
    const old = span(place(mode, { seed, layoutLaw: 0 }));
    const now = span(place(mode, { seed, growthTick: 4000 }));
    assert.ok(now >= 0.6 && now > old * 1.2, `${mode} seed ${seed} spans ${old} before, ${now} now`);
  }
  for (const count of [40, 800])
    assert.ok(span(place(mode, { count, growthTick: 9000 })) >= 0.5, `${mode} at ${count}`);
}
ok('one organism reaches across the stage at 40, 240 and 800 marks, where law 0 sits in the middle');

for (const mode of GROWN) {
  const a = place(mode, { growthTick: 90 });
  place(mode, { growthTick: 200 });
  assert.deepEqual(place(mode, { growthTick: 90 }), a, `${mode}: a tick seen again out of order is the same`);
  for (let s = 0; s < 12; s++) place(mode, { seed: 1000 + s }); // push the form out of its cache
  assert.deepEqual(place(mode, { growthTick: 90 }), a, `${mode}: a cold cache replays to the same places`);
}
ok('deterministic per seed, in any order and from a cold cache');

for (const mode of ['dla', 'eden']) {
  let prev = place(mode, { growthTick: 0 });
  let prevStep = prev.map(() => 0);
  let farthest = 0;
  let jerk = 0;
  for (let tick = 1; tick <= 220; tick++) {
    const now = place(mode, { growthTick: tick });
    const step = now.map((p, k) => Math.hypot(p.x - prev[k].x, p.y - prev[k].y));
    step.forEach((d, k) => {
      farthest = Math.max(farthest, d);
      jerk = Math.max(jerk, Math.abs(d - prevStep[k]));
    });
    assert.ok(now.every((p, k) => p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H && p.t === prev[k].t));
    prev = now;
    prevStep = step;
  }
  assert.ok(farthest < 24, `${mode}: the longest step in one tick is ${farthest.toFixed(1)} px`);
  assert.ok(jerk < 4, `${mode}: a step changes by at most ${jerk.toFixed(1)} px a tick`);
  assert.deepEqual(place(mode, { growthTick: 900 }), place(mode, { growthTick: 5000 }), `${mode}: a grown form stands`);
}
ok('marks ease to one place and stay there: no jump, no jitter, the colour holds');

for (const seed of [7, 101, 5150]) {
  const spec = { seed, w: W, h: H, band: 250 };
  const away = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  /** The mean number of neighbours within 2.2 cells: a thin arm has few, a packed body has many. */
  const crowd = (cells) => {
    const gaps = cells.map((c) => Math.min(...cells.filter((o) => o !== c).map((o) => away(o, c))));
    const reach = (2.2 * gaps.reduce((a, b) => a + b, 0)) / gaps.length;
    return cells.reduce((sum, c) => sum + cells.filter((o) => o !== c && away(o, c) < reach).length, 0) / cells.length;
  };
  const coral = growCoral(spec);
  const bloom = growBloom(spec);
  for (const cells of [coral, bloom]) assert.equal(cells.filter((c) => c.parent < 0).length, 1, 'one seed');
  assert.ok(crowd(bloom) > crowd(coral) * 1.4, `seed ${seed}: BLOOM ${crowd(bloom)} against CORAL ${crowd(coral)}`);

  const { nodes, done } = branchTree({ ...spec, influence: 90, kill: 18, branch: 0.25, step: 7 });
  const kids = nodes.map(() => 0);
  for (const n of nodes) if (n.parent >= 0) kids[n.parent]++;
  assert.ok(done && nodes.length <= 250 && nodes.filter((n) => n.parent < 0).length === 1, 'one root, a whole tree');
  assert.ok(kids.filter((k) => k > 1).length >= 10, `seed ${seed}: it forks again and again`);
  assert.ok(
    nodes.every((n) => n.parent < 0 || n.size <= nodes[n.parent].size),
    'a branch never gets thicker outward',
  );
  const longest = Math.max(...nodes.filter((n) => n.parent >= 0).map((n) => away(n, nodes[n.parent])));
  assert.ok(longest < Math.min(W, H) * 0.07, `the marks along a branch stand close: ${longest.toFixed(0)} px`);
}
ok('CORAL is thin arms, BLOOM a packed body, BRANCH one trunk that forks and thins');

assert.deepEqual(
  [...LAW_1_SAMPLERS.keys(), 'hype', 'murmuration', 'swarm'].sort(),
  [...LAW_1_MODES].sort(),
  'the stamped modes are the ones with a sampler, the two that fly calm (#2925: engine/calmFlight.mjs) and the one that roams (#2926: engine/wideRoam.mjs)',
);
assert.ok(!('layoutLaw' in DEFAULT_LAYOUT_PARAMS) && !('layoutLaw' in normalizeLayoutParams({ mode: 'dla' })));
assert.ok(!('layoutLaw' in normalizeLayoutParams({ mode: 'dla', layoutLaw: 0 })), 'law 0 is the absent key');
assert.equal(normalizeLayoutParams({ mode: 'dla', layoutLaw: 1 }).layoutLaw, 1);
assert.equal(withLayoutLaw({ mode: 'eden' }).layoutLaw, 1);
assert.ok(!('layoutLaw' in withLayoutLaw({ mode: 'random', layoutLaw: 1 })), 'a mode with no law 1 carries no stamp');
assert.deepEqual(withLayoutLaw({ mode: 'dla' }, { mode: true }), { mode: 'dla' }, 'a locked mode keeps its law');
ok('old params keep law 0; a press or a deal stamps law 1');

console.log(`growthSpread.selfcheck: ${checks} checks passed`);
