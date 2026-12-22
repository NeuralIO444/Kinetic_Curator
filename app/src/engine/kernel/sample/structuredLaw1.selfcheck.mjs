// structuredLaw1.selfcheck.mjs — #2929: GRID, ABACUS, Z, RAIL and CA under layout law 1, each measured against law 0.
import assert from 'node:assert/strict';
import { computeGeometrySoA } from '../../placement.js';
import { makeCaField } from '../field/index.js';
import { createGrid, stepGrid } from '../../ca-engine.js';

const W = 1000;
const H = 700;
const SEEDS = [7, 99, 5150, 31337];
let checks = 0;
const ok = (m) => {
  checks++;
  console.log(`  ok ${m}`);
};
let caGrid = createGrid(40, 28, 7);
for (let k = 0; k < 30; k++) caGrid = stepGrid(caGrid);
const place = (mode, seed, layoutLaw = 1, o = {}) => {
  const s = computeGeometrySoA({
    mode,
    seed,
    layoutLaw,
    count: 240,
    density: 100,
    jitter: 0,
    zTiers: 1,
    bleed: false,
    canvasW: W,
    canvasH: H,
    caGrid,
    ...o,
  });
  return Array.from({ length: s.n }, (_, k) => ({ x: s.x[k], y: s.y[k], t: s.t[k], size: s.uScale[k] }));
};
const groupBy = (list, key) => {
  const out = new Map();
  for (const v of list) out.set(key(v), [...(out.get(key(v)) || []), v]);
  return out;
};
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

{
  const rows = groupBy(place('grid', 7), (p) => p.y.toFixed(3));
  const bonds = [1 / 2, 1 / 3, 1 / 4];
  const lines = [...rows.values()].map((r) => r.map((p) => p.x).sort((a, b) => a - b));
  const pitch = lines[0][1] - lines[0][0];
  for (let k = 1; k < lines.length - 1; k++)
    assert.ok(
      bonds.some((b) => near(Math.abs(lines[k][0] - lines[k - 1][0]), pitch * b)),
      `row ${k} sits a half, a third or a quarter brick over`,
    );
  assert.ok(lines.flat().every((x) => x > 0 && x < W));
  ok('GRID: a brick pattern, and every brick is on the stage');
}

for (const seed of SEEDS) {
  const wires = groupBy(place('abacus', seed), (p) => Math.floor((p.y / H) * 8));
  assert.equal(wires.size, 8);
  for (const wire of wires.values()) {
    const xs = wire.map((p) => p.x).sort((a, b) => a - b);
    const gaps = xs.slice(1).map((x, k) => x - xs[k]);
    const bead = Math.min(...gaps);
    assert.ok(bead > 10, 'no two beads on the same spot');
    const wide = gaps.filter((g) => g > bead * 1.2).length;
    assert.ok(wide >= 1 && wide <= 3, `the beads stand in groups (${wide} gaps)`);
    assert.ok(xs[0] >= 0 && xs[xs.length - 1] <= W);
  }
}
ok('ABACUS: beads touch in groups, with gaps between the groups');

for (const seed of SEEDS) {
  const bands = groupBy(place('layers', seed), (p) => p.t);
  assert.equal(bands.size, 5);
  const rows = [...bands.values()].map((b) => ({
    n: b.length,
    y: b[0].y,
    size: b[0].size,
    flat: b.every((p) => p.y === b[0].y),
  }));
  assert.ok(
    rows.every((r) => r.flat),
    'each layer is one straight row',
  );
  rows.sort((a, b) => a.size - b.size);
  assert.ok(rows[4].size > rows[0].size * 5 && rows[0].n > rows[4].n * 1.5, `Z seed ${seed}: thick and thin`);
}
ok('Z: five straight layers, the thick ones big marks set wide, the thin ones small marks set close');

{
  const angles = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const pts = place('rails', seed);
    const a = Math.atan2(pts[70].y - pts[69].y, pts[70].x - pts[69].x);
    angles.add(Math.round((((a * 180) / Math.PI + 180) % 180) / 2));
    assert.ok(pts.every((p) => p.x >= -1e-6 && p.x <= W + 1e-6 && p.y >= -1e-6 && p.y <= H + 1e-6));
  }
  assert.ok(angles.size >= 5, `${angles.size} rail angles in 40 seeds`);
  ok('RAIL: the angle is dealt per seed, and no mark leaves the stage');
}

{
  const alive = makeCaField(caGrid, { softness: 1 });
  const mean = (pts) => pts.reduce((s, p) => s + alive.sample(p.x / W, p.y / H), 0) / pts.length;
  for (const seed of SEEDS)
    assert.ok(mean(place('ca', seed)) < mean(place('ca', seed, 0)) * 0.4, `CA seed ${seed} stands in the dead cells`);
  assert.equal(place('ca', 7, 1, { caGrid: null }).length, 240, 'no grid yet still places every mark');
  let grid = caGrid;
  const steps = [];
  for (let k = 0; k < 8; k++) {
    const from = place('ca', 7, 1, { caGrid: grid });
    grid = stepGrid(grid);
    place('ca', 7, 1, { caGrid: grid }).forEach((p, i) => steps.push(Math.hypot(p.x - from[i].x, p.y - from[i].y)));
  }
  const moved = steps.filter((d) => d > 1).sort((a, b) => a - b);
  assert.ok(moved[moved.length >> 1] < W * 0.2, `CA: half the moves are longer than ${moved[moved.length >> 1]}`);
  ok('CA: the marks stand where the automaton is dead, and step aside to a cell nearby');
}

for (const mode of ['grid', 'abacus', 'layers', 'rails', 'ca'])
  for (const count of [1, 5, 9, 240, 800]) {
    const a = place(mode, 7, 1, { count });
    assert.equal(a.length, count);
    assert.ok(a.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.t)));
    assert.deepEqual(place(mode, 7, 1, { count }), a);
  }
ok('deterministic per seed, at any count');

console.log(`structuredLaw1.selfcheck: ${checks} checks passed`);
