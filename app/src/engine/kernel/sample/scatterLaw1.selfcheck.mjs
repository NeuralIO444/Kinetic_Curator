// scatterLaw1.selfcheck.mjs — #2930: STRAT, POIS and NOISE under layout law 1, and the GAUS spread dial.
import assert from 'node:assert/strict';
import { computeGeometrySoA } from '../../placement.js';
import { DEFAULT_LAYOUT_PARAMS, normalizeLayoutParams } from '../../../data/layout-modes.js';
import { breathingSet, noiseNet } from './scatterLaw1.js';

const W = 1000;
const H = 700;
const SEEDS = [7, 99, 5150, 31337];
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
    ...o,
  });
  return Array.from({ length: s.n }, (_, k) => ({ x: s.x[k], y: s.y[k] }));
};
const nearest = (pts) =>
  pts.map((p) => Math.min(...pts.filter((q) => q !== p).map((q) => Math.hypot(p.x - q.x, p.y - q.y))));
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const uneven = (v) => Math.sqrt(mean(v.map((x) => (x - mean(v)) ** 2))) / mean(v);

for (const seed of SEEDS) {
  const before = nearest(place('stratified', seed, 0));
  const after = nearest(place('stratified', seed));
  assert.ok(Math.min(...after) > Math.min(...before) * 2, `STRAT seed ${seed}: the closest pair moves apart`);
  assert.ok(uneven(after) < uneven(before) * 0.6, `STRAT seed ${seed}: the spacing evens out`);
}
ok('STRAT: the points push each other apart');

for (const seed of SEEDS) {
  const set = breathingSet(seed, 240, W, H);
  set.forEach((p, k) => {
    for (const q of set.slice(0, k))
      assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= set.spacing * p.r - 1e-9, `POIS seed ${seed} point ${k}`);
  });
  const gaps = nearest(place('poisson', seed)).sort((a, b) => a - b);
  assert.ok(gaps[215] > gaps[24] * 1.8, `POIS seed ${seed}: some regions are loose, some tight`);
  assert.ok(uneven(gaps) > uneven(nearest(place('poisson', seed, 0))) * 1.4, `POIS seed ${seed} breathes`);
  assert.ok(
    uneven(gaps) > uneven(nearest(place('stratified', seed))) * 2,
    'POIS and STRAT stay two different scatters',
  );
}
ok('POIS: a strict minimum distance that is short in some regions and long in others');

for (const seed of SEEDS) {
  // A smooth warp keeps neighbours together: how much the shift of a mark differs from the shift of the one nearest to it.
  const rough = (law, o) => {
    const threads = (i) => noiseNet({ i, count: 240, w: W, h: H, rng: () => 0.5, jitter: 0 });
    const flat = law ? Array.from({ length: 240 }, (_, i) => threads(i)) : place('grid', seed, 0);
    const pts = place('noise', seed, law, o);
    const shift = pts.map((p, k) => ({ x: p.x - flat[k].x, y: p.y - flat[k].y }));
    const reach = mean(shift.map((s) => Math.hypot(s.x, s.y)));
    const step = shift.map((s, k) => {
      const away = flat.map((q, o) => (o === k ? Infinity : Math.hypot(q.x - flat[k].x, q.y - flat[k].y)));
      const o = away.indexOf(Math.min(...away));
      return Math.hypot(s.x - shift[o].x, s.y - shift[o].y);
    });
    return { reach, rough: step.sort((a, b) => a - b)[120] / reach };
  };
  const law0 = rough(0, { displacement: 60 });
  const law1 = rough(1, { displacement: 60 });
  assert.ok(law1.reach > law0.reach * 1.5, `NOISE seed ${seed}: bigger`);
  assert.ok(law1.rough < law0.rough * 0.6, `NOISE seed ${seed}: longer swirls`);
  assert.ok(rough(1).reach > 15, 'NOISE swirls with DISPLACE at zero');
}
ok('NOISE: bigger and longer swirls, also with DISPLACE at zero');

{
  const size = (gaussianSigma) => {
    const pts = place('gaussian', 7, 0, { gaussianSigma });
    return mean(nearest(pts));
  };
  assert.deepEqual(
    place('gaussian', 7, 0, { gaussianSigma: 0.14 }),
    place('gaussian', 7, 0),
    'absent is the old spread',
  );
  assert.ok(size(0.03) < size(0.14) * 0.5 && size(0.45) > size(0.14) * 1.4, 'from tight knots to a wide nebula');
  assert.ok(!('gaussianSigma' in DEFAULT_LAYOUT_PARAMS) && !('gaussianSigma' in normalizeLayoutParams({})));
  assert.equal(normalizeLayoutParams({ gaussianSigma: 9 }).gaussianSigma, 0.45, 'the dial clamps');
  ok('GAUS: SPREAD runs from tight knots to a wide nebula; an old scene has none and does not move');
}

for (const mode of ['stratified', 'poisson', 'noise'])
  for (const count of [1, 2, 7, 240, 800]) {
    const a = place(mode, 7, 1, { count });
    assert.equal(a.length, count);
    assert.ok(a.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
    assert.deepEqual(place(mode, 7, 1, { count }), a);
  }
ok('deterministic per seed, at any count');

console.log(`scatterLaw1.selfcheck: ${checks} checks passed`);
