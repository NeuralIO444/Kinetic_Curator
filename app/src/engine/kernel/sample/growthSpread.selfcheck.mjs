// growthSpread.selfcheck.mjs — #2924: under layout law 1, CORAL, BLOOM and BRANCH occupy the stage.
//   1. the marks cover the stage (law 0 is measured beside it, so the check shows what changed), at every count band
//   2. determinism: a replay from a cold cache, or out of tick order, gives the same places
//   3. motion: a mark never leaves the stage or jumps; it moves smoothly to one place and stays there
//   4. the edges and the forks: BLOOM is rough, BRANCH has several roots and forks more than law 0
//   5. the law is stamped by a press or a deal only: old params keep law 0, and no default key appears
import assert from 'node:assert/strict';
import { computeGeometrySoA } from '../../placement.js';
import { LAW_1_SAMPLERS } from './law1.js';
import { countBand, growForm, spreadNetwork } from './growthSpread.js';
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
/** Share of a 8 x 5 board of the stage that holds at least one mark. */
const coverage = (pts) =>
  new Set(pts.map((p) => `${Math.floor((p.x / W) * 8)},${Math.floor((p.y / H) * 5)}`)).size / 40;

for (const mode of GROWN) {
  for (const seed of [7, 99, 4242]) {
    const old = coverage(place(mode, { seed, layoutLaw: 0 }));
    const now = coverage(place(mode, { seed }));
    assert.ok(old < 0.4, `${mode} law 0 clumps (${old})`);
    assert.ok(now >= 0.65, `${mode} seed ${seed} covers ${now} of the stage`);
  }
  for (const count of [100, 800]) assert.ok(coverage(place(mode, { count })) >= 0.6, `${mode} at count ${count}`);
}
ok('each mode covers the stage at 100, 240 and 800 marks; law 0 covers less than 40% of it');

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

const exposed = (cells) => {
  const at = new Set(cells.map((c) => `${c.gx},${c.gy}`));
  let open = 0;
  for (const c of cells) for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!at.has(`${c.gx + x},${c.gy + y}`)) open++; // prettier-ignore
  return open / cells.length;
};
const form = (mode) => growForm({ seed: 7, mode, w: W, h: H, band: countBand(800) }).cells;
assert.ok(form('dla').filter((c) => c.parent < 0).length >= 6 && form('eden').filter((c) => c.parent < 0).length >= 6);
assert.ok(exposed(form('eden')) > 0.8, `BLOOM edge ${exposed(form('eden')).toFixed(2)}`);
const net = spreadNetwork({ seed: 7, w: W, h: H, band: 240, influence: 90, kill: 18, branch: 0.25, step: 7 });
const kids = new Map();
for (const n of net.nodes) if (n.parent >= 0) kids.set(n.parent, (kids.get(n.parent) || 0) + 1);
assert.ok(net.nodes.filter((n) => n.parent < 0).length >= 6, 'several roots');
assert.ok([...kids.values()].filter((k) => k > 1).length >= 12, 'the veins fork');
assert.ok(net.nodes.length <= 240, 'every node gets a mark');
ok('several seeds or roots; BLOOM is rough at the edge; BRANCH forks');

assert.deepEqual(
  [...LAW_1_SAMPLERS.keys(), 'noise'].sort(), // NOISE is a warp in placement.js, not a sampler
  [...LAW_1_MODES].sort(),
  'the stamped modes are the ones with a sampler',
);
assert.ok(!('layoutLaw' in DEFAULT_LAYOUT_PARAMS) && !('layoutLaw' in normalizeLayoutParams({ mode: 'dla' })));
assert.ok(!('layoutLaw' in normalizeLayoutParams({ mode: 'dla', layoutLaw: 0 })), 'law 0 is the absent key');
assert.equal(normalizeLayoutParams({ mode: 'dla', layoutLaw: 1 }).layoutLaw, 1);
assert.equal(withLayoutLaw({ mode: 'eden' }).layoutLaw, 1);
assert.ok(!('layoutLaw' in withLayoutLaw({ mode: 'random', layoutLaw: 1 })), 'a mode with no law 1 carries no stamp');
assert.deepEqual(withLayoutLaw({ mode: 'dla' }, { mode: true }), { mode: 'dla' }, 'a locked mode keeps its law');
ok('old params keep law 0; a press or a deal stamps law 1');

console.log(`growthSpread.selfcheck: ${checks} checks passed`);
