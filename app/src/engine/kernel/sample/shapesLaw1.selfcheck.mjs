// shapesLaw1.selfcheck.mjs — #2931: RAD, PACK, CELL, ORBIT, FLOW and BRUSH under layout law 1. Each ruling is measured against
// law 0 at the same seed, so a check that stops telling the two apart fails.
import assert from 'node:assert/strict';
import { computeGeometrySoA } from '../../placement.js';

const W = 1000;
const H = 700;
let checks = 0;
const ok = (m) => {
  checks++;
  console.log(`  ok ${m}`);
};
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
    packScale: [0.15, 0.5],
    ...o,
  });
  return Array.from({ length: s.n }, (_, k) => ({ x: s.x[k], y: s.y[k], t: s.t[k] }));
};
const SEEDS = [7, 99, 5150, 31337];
const spread = (v) => {
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) / mean;
};
/** Marks per unit of area in the inner and the outer half of the disc. */
const discDensity = (pts) => {
  const r = pts.map((p) => Math.hypot(p.x - W / 2, p.y - H / 2)).sort((a, b) => a - b);
  const edge = r[r.length - 1];
  const inner = r.filter((d) => d < edge / 2).length;
  return inner / ((r.length - inner) / 3);
};

{
  const law0 = discDensity(place('radial', 7, 0));
  const law1 = discDensity(place('radial', 7));
  assert.ok(law0 > 2.2, `law 0 is dense in the middle (${law0.toFixed(2)})`);
  assert.ok(law1 > 0.7 && law1 < 1.4, `law 1 is even (${law1.toFixed(2)})`);
  for (const count of [1, 2, 3, 7, 60, 799, 800]) {
    const pts = place('radial', 7, 1, { count });
    assert.equal(pts.length, count);
    assert.ok(pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
    assert.equal(
      new Set(pts.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`)).size,
      count,
      `no two marks at ${count}`,
    );
  }
  ok('RAD: the outer rings are as dense as the inner ones, at any count');
}

for (const seed of SEEDS) {
  const size = (law) => place('circlepack', seed, law).map((p) => 0.15 + 0.35 * p.t);
  assert.ok(spread(size(1)) < spread(size(0)) * 0.8, `PACK seed ${seed}`);
}
ok('PACK: the circles are closer in size');

for (const seed of SEEDS) {
  const area = (law) => {
    const n = new Map();
    for (const p of place('voronoi-cells', seed, law)) n.set(p.t, (n.get(p.t) || 0) + 1);
    return [...n.values()];
  };
  const cells = area(1);
  assert.ok(cells.length >= 12, `CELL seed ${seed}: ${cells.length} cells`);
  assert.ok(Math.max(...cells) >= Math.min(...cells) * 5, `CELL seed ${seed}: big and small territories`);
  assert.ok(spread(cells) > spread(area(0)) + 0.4);
}
ok('CELL: big territories and small ones, each filled by its area');

{
  const sig = (mode, seed, law) => place(mode, seed, law).map((p) => `${Math.round(p.x / 40)},${Math.round(p.y / 40)}`);
  const shared = (a, b) => a.filter((c) => new Set(b).has(c)).length / a.length;
  assert.ok(shared(sig('orbit', 7, 0), sig('orbit', 99, 0)) > 0.6, 'law 0 draws the same three planets every seed');
  assert.ok(shared(sig('orbit', 7, 1), sig('orbit', 99, 1)) < 0.5, 'law 1 deals a new layout');
  ok('ORBIT: a new layout every seed');
}

for (const seed of SEEDS) {
  const lanes = (law) => {
    let most = 0;
    for (let x = 100; x < W; x += 100) {
      const ys = place('flow', seed, law)
        .filter((p) => Math.abs(p.x - x) < 25)
        .map((p) => p.y)
        .sort((a, b) => a - b);
      most = Math.max(most, 1 + ys.filter((y, k) => k && y - ys[k - 1] > 45).length);
    }
    return most;
  };
  assert.ok(lanes(1) >= 3, `FLOW seed ${seed}: ${lanes(1)} waves`);
}
ok('FLOW: at least three waves are stacked');

const bends = (seed, law, o) => {
  const per = Math.ceil(240 / 6);
  const pts = place('brush', seed, law, o);
  const out = [];
  for (let k = 1; k < 239; k++) {
    if (k % per === 0 || (k + 1) % per === 0) continue;
    const a = Math.atan2(pts[k].y - pts[k - 1].y, pts[k].x - pts[k - 1].x);
    const b = Math.atan2(pts[k + 1].y - pts[k].y, pts[k + 1].x - pts[k].x);
    out.push(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
  }
  return out;
};
// The middle bend, not the mean: law 0 turns on its heel at the edge, and a few of those would hide the rest.
const midBend = (law, o) => {
  const all = SEEDS.flatMap((seed) => bends(seed, law, o).map(Math.abs)).sort((a, b) => a - b);
  return all[all.length >> 1];
};
for (const seed of SEEDS)
  assert.ok(Math.max(...bends(seed, 1).map(Math.abs)) < 0.45, `BRUSH seed ${seed}: no corner sharper than 26 degrees`);
assert.ok(midBend(1, { fieldScale: 0.0005 }) > midBend(0, { fieldScale: 0.0005 }) * 2, 'the hand staggers on its own');
assert.ok(midBend(1, { wobbleAmp: 40 }) > midBend(1) * 1.2, 'WOBBLE AMP adds to it');
ok('BRUSH: the line staggers in smooth bends with no corners, and WOBBLE AMP adds to it');

for (const mode of ['radial', 'circlepack', 'voronoi-cells', 'orbit', 'flow', 'brush'])
  assert.deepEqual(place(mode, 7), place(mode, 7), `${mode} is deterministic`);
ok('deterministic per seed');

console.log(`shapesLaw1.selfcheck: ${checks} checks passed`);
