// phylloDrift.selfcheck.mjs — #2931: PHYLLO's slow drift and its three presets.
//
//   A drift    out and back in two minutes, no jump, no corner; at 0 s and 120 s the head stands exactly as dealt.
//   B stage    on the real resolver: the marks move smoothly, stay on the head, and the same clock gives the same picture.
//   C presets  SUNFLOWER has no arm, SPOKES runs straight, PINWHEEL sweeps further than SEED; four different pictures.
//   D stamps   a press sets the drift, OFF stays off, and a scene made before (no key) stands exactly as it did.
//   E holds    a cast and reduced motion hold it still.
import assert from 'node:assert/strict';
import { PHYLLO_DRIFT_DEG, PHYLLO_DRIFT_SEC, PHYLLO_FORMS, phylloTurn } from './phylloDrift.mjs';
import { buildPlacements } from './buildPlacements.js';
import { computeGeometrySoA } from './placement.js';
import {
  DEFAULT_LAYOUT_PARAMS,
  STAMP_KEYS,
  normalizeLayoutParams,
  validateLayoutParams,
  withLayoutLaw,
} from '../data/layout-modes.js';
import { useStore } from '../state/store.js';
import { createLiveResolver } from '../gl/liveResolve.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const COUNT = 240;
const input = (sec, lp = {}, over = {}) => ({
  layers: [{ id: 'a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 }],
  activeLayerId: 'a',
  layerSnapshots: {},
  seed: 2931,
  paletteId: 'neon-brood',
  paletteOverrides: null,
  userPalettes: [],
  layoutParams: {
    ...DEFAULT_LAYOUT_PARAMS,
    kinemeBreath: 0,
    kinemeDrift: 0,
    count: COUNT,
    density: 100,
    mode: 'phyllotaxis',
    layoutLaw: 1,
    phylloDrift: 1,
    ...lp,
  },
  caGrid: null,
  enabledAssets: { geo_circle_01: true },
  assetWeightOverrides: {},
  customAssets: [],
  quality: 'balanced',
  lockedParams: {},
  loopTimeMs: sec * 1000,
  dtSec: 1 / 60,
  scaleMul: 1,
  alphaBoost: 0,
  effectiveScale: [0.5, 1],
  effectiveAlpha: [50, 100],
  phraseWrapGen: 0,
  attractor: null,
  mixSeconds: 0,
  beatMs: 500,
  ...over,
});
const places = (r, ...args) => r.resolveLayers(input(...args))[0].items.map((it) => [it.x, it.y]);
const at = (...args) => places(createLiveResolver({ garden: 0 }), ...args);
const radius = ([x, y]) => Math.hypot(x - 500, y - 350);

ok('A out and back in two minutes, along a curve with no corner', () => {
  assert.equal(phylloTurn(0, COUNT), 0);
  assert.ok(Math.abs(phylloTurn(PHYLLO_DRIFT_SEC, COUNT)) < 1e-12);
  assert.ok(Math.abs(phylloTurn(PHYLLO_DRIFT_SEC / 2, COUNT) * (COUNT - 1) - PHYLLO_DRIFT_DEG) < 1e-9);
  assert.equal(phylloTurn(30, COUNT, 0), 0);
  assert.equal(phylloTurn(30, 1), 0, 'one mark has nowhere to wind');
  const rim = (sec) => phylloTurn(sec, COUNT) * (COUNT - 1); // degrees the outermost mark has turned
  for (let s = 0; s < 2 * PHYLLO_DRIFT_SEC; s += 0.5) {
    const speed = (rim(s + 0.5) - rim(s)) / 0.5;
    const next = (rim(s + 1) - rim(s + 0.5)) / 0.5;
    assert.ok(Math.abs(speed) < 7, `${speed} degrees a second at ${s}`);
    assert.ok(Math.abs(next - speed) < 0.17, `a corner at ${s}`);
  }
});

ok('B on the stage the marks glide round the middle, and the same clock gives the same picture', () => {
  const r = createLiveResolver({ garden: 0 });
  const home = places(r, 0);
  assert.deepEqual(home, at(0, { phylloDrift: 0 }), 'at 0 s it stands as dealt');
  let last = home;
  let moved = 0;
  for (let f = 1; f <= 600; f++) {
    const now = places(r, 25 + f / 60);
    if (f > 1)
      now.forEach((p, i) => {
        const step = Math.hypot(p[0] - last[i][0], p[1] - last[i][1]);
        assert.ok(step < 1, `mark ${i} jumped ${step} px in a frame`);
        moved = Math.max(moved, step);
      });
    last = now;
  }
  assert.ok(moved > 0.3, 'and they do move');
  last.forEach((p, i) => assert.ok(Math.abs(radius(p) - radius(home[i])) < 1e-6, `mark ${i} left its ring`));
  assert.deepEqual(at(35), last, 'a resolver that starts here draws the same');
  assert.deepEqual(places(r, 0), home, 'and nothing is left behind in the cache');
});

const head = (phylloForm, o = {}) => {
  const s = computeGeometrySoA({
    ...{ mode: 'phyllotaxis', layoutLaw: 1, seed: 7, count: COUNT, density: 100, jitter: 0, zTiers: 1, bleed: false },
    ...{ canvasW: 1000, canvasH: 700, phylloForm, ...o },
  });
  return Array.from({ length: s.n }, (_, k) => ({ x: s.x[k] - 500, y: s.y[k] - 350, t: s.t[k] }));
};
/** How far the first arm sweeps round the middle from its 3rd mark to the rim, in degrees. */
const sweep = (pts) => {
  const arm = pts.filter((p) => p.t === pts[0].t).slice(2);
  let sum = 0;
  for (let k = 1; k < arm.length; k++) {
    const d = Math.atan2(arm[k].y, arm[k].x) - Math.atan2(arm[k - 1].y, arm[k - 1].x);
    sum += Math.atan2(Math.sin(d), Math.cos(d));
  }
  return Math.abs((sum * 180) / Math.PI);
};

ok('C SPOKES runs straight, PINWHEEL sweeps further than SEED, and SUNFLOWER has no arm at all', () => {
  for (const seed of [7, 101, 5150, 31337]) {
    assert.ok(sweep(head('spokes', { seed })) < 1e-6, 'SPOKES is straight');
    assert.ok(sweep(head(undefined, { seed })) > 40);
    assert.ok(sweep(head('pinwheel', { seed })) > 2 * sweep(head(undefined, { seed })), 'PINWHEEL sweeps');
    // the golden angle is the most even head there is: its closest pair stands further apart than any other head's
    const near = (pts) =>
      Math.min(
        ...pts.slice(1).map((p, i) => Math.min(...pts.slice(0, i + 1).map((q) => Math.hypot(p.x - q.x, p.y - q.y)))),
      );
    for (const form of [undefined, 'pinwheel', 'spokes'])
      assert.ok(near(head('sunflower', { seed })) > 1.1 * near(head(form, { seed })), `SUNFLOWER against ${form}`);
  }
  const all = PHYLLO_FORMS.map((form) => JSON.stringify(head(form)));
  assert.equal(new Set(all).size, 4, 'four different heads');
  assert.equal(JSON.stringify(head(undefined)), all[0], 'SEED is the head with no preset');
});

ok('D a press sets it drifting, OFF stays off, and a scene from before is untouched', () => {
  assert.equal(withLayoutLaw({ mode: 'phyllotaxis' }).phylloDrift, 1);
  assert.equal(withLayoutLaw({ mode: 'phyllotaxis', phylloDrift: 0 }).phylloDrift, 0);
  assert.ok(
    !('phylloDrift' in withLayoutLaw({ mode: 'phyllotaxis' }, { phylloForm: true })),
    'a locked HEAD is left alone',
  );
  assert.ok(!('phylloDrift' in withLayoutLaw({ mode: 'grid' })));
  for (const key of ['phylloDrift', 'phylloForm']) {
    assert.ok(!(key in DEFAULT_LAYOUT_PARAMS) && !(key in normalizeLayoutParams({ mode: 'phyllotaxis' })), key);
    assert.ok(STAMP_KEYS.includes(key), `${key} goes when a kept scene has none`);
  }
  assert.equal(normalizeLayoutParams({ phylloDrift: 0 }).phylloDrift, 0, 'OFF is kept');
  assert.equal(normalizeLayoutParams({ phylloForm: 'spokes' }).phylloForm, 'spokes');
  assert.ok(!('phylloForm' in normalizeLayoutParams({ phylloForm: 'seed' })), 'SEED is the absent key');
  assert.ok(!('phylloForm' in normalizeLayoutParams({ phylloForm: '__proto__' })));
  assert.deepEqual(validateLayoutParams({ phylloForm: 'daisy' }).rejected, ['phylloForm']);
  const before = { phylloDrift: undefined };
  assert.deepEqual(at(47, before), at(0, before), 'no key, no drift');
  assert.deepEqual(
    at(47, { layoutLaw: undefined, phylloDrift: undefined }),
    at(0, { layoutLaw: undefined, phylloDrift: undefined }),
  );
});

ok('E a cast and reduced motion hold it still', () => {
  assert.deepEqual(at(47, {}, { reducedMotion: true }), at(0));
  assert.notDeepEqual(at(47), at(0));
  const build = (cast) =>
    buildPlacements({
      layoutParams: input(0).layoutParams,
      seed: 7,
      activeAssets: [{ id: 'geo_circle_01', weight: 'light' }],
      palette: { swatches: ['#ffffff', '#000000'] },
      canvasW: 1000,
      canvasH: 700,
      phylloSec: 47,
      cast,
    }).items.map((it) => [it.x, it.y]);
  const cast = { v: 1, lead: null, heroes: [], zones: [{ x: 900, y: 100, r: 10 }] };
  const still = head(undefined);
  const near = (pts) => pts.every(([x, y], i) => Math.hypot(x - 500 - still[i].x, y - 350 - still[i].y) < 30);
  assert.ok(near(build(cast)), 'under a cast every mark stands where it was dealt');
  assert.ok(!near(build(null)));
});

ok('F switching the head or the drift glides, and missing marks do not speed it up', () => {
  const SPOKES = { phylloForm: 'spokes' };
  for (const [from, to] of [
    [{}, { phylloDrift: 0 }],
    [{ phylloDrift: 0 }, {}],
    [{}, SPOKES],
    [{ phylloDrift: undefined }, {}],
  ]) {
    const r = createLiveResolver({ garden: 0 });
    const mix = { mixSeconds: 2 };
    const last = places(r, 60, from, mix);
    const what = JSON.stringify([from, to]);
    places(r, 60 + 1 / 60, to, mix).forEach((p, i) =>
      assert.ok(Math.hypot(p[0] - last[i][0], p[1] - last[i][1]) < 2, `${what}: mark ${i} jumped`),
    );
    assert.ok(r.snapshotState().morphState.a, `${what}: a glide is under way`);
    places(r, 63, to, mix);
    assert.deepEqual(places(r, 63, to, mix), at(63, to, mix), `${what}: and it lands`);
  }
  const pooled = { attractorCount: 3 };
  const r = createLiveResolver({ garden: 0 });
  const a = places(r, 30, pooled);
  places(r, 30 + 1 / 60, pooled).forEach((p, i) =>
    assert.ok(Math.hypot(p[0] - a[i][0], p[1] - a[i][1]) < 1, 'with marks pooled away the rest keep the pace'),
  );
});

ok('G a head pressed on a scene from before takes the current drawing', () => {
  const st = useStore.getState;
  useStore.setState({ layoutParams: normalizeLayoutParams({ mode: 'phyllotaxis' }) });
  st().setLayoutParam('phylloForm', 'spokes');
  assert.equal(st().layoutParams.layoutLaw, 1);
  assert.equal(st().layoutParams.phylloForm, 'spokes');
  st().setLayoutParam('phylloDrift', 0);
  st().setLayoutParam('phylloForm', 'seed');
  assert.ok(!('phylloForm' in st().layoutParams));
  assert.equal(st().layoutParams.phylloDrift, 0, 'OFF outlives another head');
});

console.log(`phylloDrift.selfcheck: ${n} checks passed`);
