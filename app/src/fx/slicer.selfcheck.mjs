// slicer.selfcheck.mjs — #2466: the SLICER law, its wiring and its take state.
//   node src/fx/slicer.selfcheck.mjs
import assert from 'node:assert/strict';
import {
  SLICE_PEAK,
  createSliceState,
  stepSlice,
  sliceConstants,
  sliceConstantsForComposition,
  withSlicer,
  sliceSample,
} from './slicer.mjs';
import {
  FX_EFFECT_DEFS,
  FX_MENU_KINDS,
  FX_RACK,
  defaultFxParams,
  sanitizeFxEffects,
  compileFxPrimitives,
  isFxLayer,
} from './fxFilters.js';
import { rollFxKinds, rollFxParams } from './rollSafety.js';
import { useStore } from '../state/store.js';
import { FX_SLICE_FS, FX_SLICE_DESCRIPTOR } from '../gl/effects/fxShaders.mjs';
import { buildSceneContract } from '../gl/sceneContract.js';
import { createLiveResolver, checkResolverSnapshot } from '../gl/liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};
const run = (st, driver, frames) => {
  let out;
  for (let i = 0; i < frames; i++) out = stepSlice(st, { driver, dtSec: 1 / 30 });
  return out;
};
const base = { slices: 8, range: 60, phase: 0.2, level: 0.5 };

ok('a real EF-2 kind: count and range are the only performer params', () => {
  assert.deepEqual(defaultFxParams('slice'), { slices: 12, range: 60 });
  assert.ok(FX_RACK.find((s) => s.slot === 'EF-2').kinds.includes('slice'));
  assert.equal(compileFxPrimitives([{ kind: 'slice', params: {} }])[0].prim, 'feOffset');
});

ok('silence never moves anything; the strip clock runs only on drive', () => {
  assert.deepEqual(run(createSliceState(), 0, 300), { level: 0, phase: 0, hit: 0 });
});

ok('relax law: when the drive drops the strips settle to exactly rest', () => {
  const st = createSliceState();
  assert.equal(run(st, 1, 10).level, 1);
  const mid = run(st, 0, 15);
  assert.ok(mid.level > 0 && mid.level < 0.5, 'still easing home');
  assert.equal(run(st, 0, 300).level, 0);
  assert.deepEqual(sliceSample(0.3, 0.7, { ...base, level: 0 }), [0.3, 0.7]);
});

ok('a held frame (dt 0) holds the state', () => {
  const st = createSliceState();
  const a = run(st, 0.6, 5);
  assert.deepEqual(stepSlice(st, { driver: 1, dtSec: 0 }), a);
});

ok('a hit counts once per rising peak', () => {
  const st = createSliceState();
  assert.equal(run(st, 1, 20).hit, 1);
  run(st, 0, 60);
  assert.equal(run(st, 1, 1).hit, 2);
});

ok('strips stay in their bands below peak, in every orientation', () => {
  for (let k = 0; k < 400; k++) {
    const u = (k % 20) / 20 + 0.013;
    const v = Math.floor(k / 20) / 20 + 0.013;
    const [hu, hv] = sliceSample(u, v, { ...base, axis: 0, reorder: true });
    assert.ok(Math.abs(hv - v) < 1e-9 && hu >= 0 && hu <= 1, 'horizontal moves along x only');
    const [vu, vv] = sliceSample(u, v, { ...base, axis: 1, reorder: true });
    assert.ok(Math.abs(vu - u) < 1e-9 && vv >= 0 && vv <= 1, 'vertical moves along y only');
    const [gu, gv] = sliceSample(u, v, { ...base, axis: 2, reorder: true });
    assert.equal(Math.floor(gu * 8), Math.floor(u * 8), 'grid keeps its column');
    assert.equal(Math.floor(gv * 8), Math.floor(v * 8), 'grid keeps its row');
  }
});

ok('strips trade bands only at peak and only when the Look arms reorder', () => {
  const bands = (p) => Array.from({ length: 8 }, (_, i) => Math.floor(sliceSample(0.5, (i + 0.5) / 8, p)[1] * 8));
  const home = [0, 1, 2, 3, 4, 5, 6, 7];
  assert.deepEqual(bands({ ...base, level: 1, hit: 1 }), home, 'unarmed');
  assert.deepEqual(bands({ ...base, level: SLICE_PEAK - 0.01, reorder: true, hit: 1 }), home, 'below peak');
  const swapped = bands({ ...base, level: 1, reorder: true, hit: 1 });
  assert.notDeepEqual(swapped, home);
  assert.deepEqual([...swapped].sort(), home, 'every strip still shown once');
  swapped.forEach((from, to) => assert.equal(swapped[from], to, 'a swap, not a shuffle'));
});

ok('Look constants: BLOCK TEAR declares a grid that reorders; others declare nothing', () => {
  assert.deepEqual(sliceConstantsForComposition('block-tear'), { slices: 8, range: 70, axis: 2, reorder: true });
  assert.equal(sliceConstantsForComposition('eight-bit'), null);
  assert.equal(sliceConstants({ slicer: { slices: 6, range: 30, orientation: 'vertical' } }).axis, 1);
});

ok('the contract seam: untouched without a slice; Look wins over params with one', () => {
  const plain = [{ kind: 'tear', params: {} }];
  assert.equal(withSlicer(plain, 'block-tear', { level: 1 }), plain);
  const fx = sanitizeFxEffects([{ kind: 'slice', params: { slices: 20, range: 10 } }]);
  assert.equal(withSlicer(fx, 'eight-bit', null)[0].params.slices, 20);
  assert.equal(withSlicer(fx, 'eight-bit', null)[0].params.level, 0);
  assert.equal(withSlicer(fx, 'block-tear', null)[0].params.slices, 8);
  const contract = buildSceneContract({
    doc: { layoutParams: { composition: 'block-tear' }, layers: [] },
    resolvedLayers: [
      {
        id: 'fx1',
        isFx: true,
        slice: { level: 0.9, phase: 0.1, hit: 2 },
        layer: { effects: [{ kind: 'slice', params: {} }] },
      },
    ],
  });
  const step = contract.layers[0].fx[0].params;
  assert.deepEqual([step.level, step.phase, step.hit, step.axis, step.reorder], [0.9, 0.1, 2, 2, true]);
});

ok('shader and descriptor carry the same law and every step param', () => {
  for (const key of ['slices', 'range', 'axis', 'reorder', 'level', 'phase', 'hit']) {
    assert.ok(FX_SLICE_DESCRIPTOR.params[key], key);
    assert.ok(FX_SLICE_FS.includes(`u_${key}`), `u_${key}`);
  }
  assert.ok(FX_SLICE_FS.includes(`u_level >= ${SLICE_PEAK}`));
});

ok('presets are named settings inside the effect, each a legal value', () => {
  const { presets, params } = FX_EFFECT_DEFS.slice;
  assert.equal(presets.length, 3);
  for (const p of presets) {
    assert.ok(p.name);
    assert.deepEqual(sanitizeFxEffects([{ kind: 'slice', params: p.params }])[0].params, p.params);
    assert.deepEqual(Object.keys(p.params), Object.keys(params));
  }
});

const L = (id, extra = {}) => ({ id, name: id, visible: true, layerBlendMode: 'normal', layerOpacity: 1, ...extra });
const FX = L('lyr-fx', { type: 'fx', effects: [{ kind: 'slice', params: {} }] });
const frame = (f, over = {}) => ({
  layers: [L('lyr-a'), FX],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 7,
  paletteId: 'bone',
  userPalettes: [],
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'random', count: 24 },
  assetWeightOverrides: {},
  customAssets: [],
  quality: 'balanced',
  lockedParams: {},
  loopTimeMs: f * 33,
  dtSec: 0.033,
  scaleMul: 1,
  alphaBoost: 0,
  effectiveScale: [0.5, 1.5],
  effectiveAlpha: [20, 100],
  phraseWrapGen: 0,
  mixSeconds: 0,
  beatDrive: f % 15 === 0 ? 1 : 0,
  ...over,
});
const sliceOf = (out) => out.find((e) => e.id === 'lyr-fx').slice;

ok('the resolver drives the layer from the recorded beat, and a restored snapshot continues identically', () => {
  const a = createLiveResolver();
  const control = [];
  let snap;
  for (let f = 0; f < 60; f++) {
    control.push(sliceOf(a.resolveLayers(frame(f))));
    if (f === 33) snap = JSON.parse(JSON.stringify(a.snapshotState()));
  }
  assert.ok(control.some((s) => s.level === 1) && control.at(-1).level < 1);
  assert.ok(checkResolverSnapshot(snap));
  assert.ok(!checkResolverSnapshot({ ...snap, slice: [['lyr-fx', { level: 'x' }]] }));
  const b = createLiveResolver();
  b.restoreState(snap);
  for (let f = 34; f < 60; f++) assert.deepEqual(sliceOf(b.resolveLayers(frame(f))), control[f]);
});

ok('no beat and reduced motion both read as rest; a document without a slicer snapshots no key', () => {
  for (const over of [{ beatDrive: null }, { beatDrive: 1, reducedMotion: true }]) {
    const r = createLiveResolver();
    for (let f = 0; f < 5; f++) assert.equal(sliceOf(r.resolveLayers(frame(f, over))).level, 0);
  }
  const r = createLiveResolver();
  r.resolveLayers(frame(0, { layers: [L('lyr-a')] }));
  assert.equal(r.snapshotState().slice, undefined);
});

ok('KINETIC can deal it: in the add menu and the roll pool, with its default params', () => {
  assert.ok(FX_MENU_KINDS.includes('slice'));
  assert.ok(rollFxKinds(FX_MENU_KINDS).includes('slice'));
  assert.deepEqual(rollFxParams('slice'), defaultFxParams('slice'));
  let dealt = null;
  for (let i = 0; i < 200 && !dealt; i++) {
    useStore.getState().kineticRoll();
    const fx = useStore.getState().layers.find(isFxLayer);
    dealt = fx?.effects.find((e) => e.kind === 'slice') ?? null;
  }
  assert.ok(dealt, 'no roll in 200 dealt the Slicer');
  assert.deepEqual(dealt.params, defaultFxParams('slice'));
});

console.log(`slicer selfcheck: ${n} passed`);
