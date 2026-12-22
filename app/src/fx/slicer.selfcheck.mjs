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
import { renderViaGL, closeGlDriver } from '../gl/parity/glDriver.mjs';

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

// ---- #2777 (SL1): the pass, rendered. The live resolver steps the beat, the contract carries it, and the real renderer
// wraps the stage in the slice pass. The picture must be the resting picture with its strips moved, as sliceSample
// says. A pass that is skipped, or that loses its level on the way to the shader, renders the resting picture and fails.
const W = 200;
const H = 140;
async function slicerRenders() {
  const r = createLiveResolver();
  let layers;
  let input;
  for (let f = 0; f <= 20; f++) layers = r.resolveLayers((input = frame(f))); // the beat lands at 15; 20 is mid-release
  const render = async (resolvedLayers, composition) => {
    const doc = { ...input, layoutParams: { ...input.layoutParams, composition } };
    const contract = buildSceneContract({ doc, resolvedLayers });
    const { pixels } = await renderViaGL(contract, { width: W, height: H, bg: '#101014' });
    return { pixels, step: contract.layers.find((l) => l.id === 'lyr-fx')?.fx[0].params };
  };
  const withSlice = (slice) => layers.map((l) => (l.id === 'lyr-fx' ? { ...l, slice } : l));

  // share of pixels off by more than 12/255 in any channel, against the resting picture read through `at(x, y)`
  const off = (got, rest, at) => {
    let bad = 0;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const from = at(x, y) * 4;
        const to = (y * W + x) * 4;
        if ([0, 1, 2].some((c) => Math.abs(got[to + c] - rest[from + c]) > 12)) bad += 1;
      }
    return bad / (W * H);
  };
  const inPlace = (x, y) => y * W + x;
  const moved = (step) => (x, y) => {
    const [u, v] = sliceSample((x + 0.5) / W, 1 - (y + 0.5) / H, step); // the shader's v runs bottom up; the rows top down
    return Math.min(H - 1, Math.floor((1 - v) * H)) * W + Math.min(W - 1, Math.floor(u * W));
  };

  const none = await render(layers.filter((l) => l.id !== 'lyr-fx'));
  const rest = await render(withSlice({ level: 0, phase: 0, hit: 0 }));
  ok('rendered: at rest the pass is the picture without it', () => {
    assert.ok(off(none.pixels, none.pixels, moved({ ...base, level: 1 })) > 0.05, 'the scene has marks to move');
    assert.equal(off(rest.pixels, none.pixels, inPlace), 0);
  });

  const cases = [
    ['a beat through the resolver', layers, undefined],
    ['full drive', withSlice({ level: 1, phase: 0.3, hit: 1 }), undefined],
    ['BLOCK TEAR at its peak: a grid that swaps', withSlice({ level: 1, phase: 0.3, hit: 1 }), 'block-tear'],
  ];
  for (const [name, resolved, composition] of cases) {
    const { pixels, step } = await render(resolved, composition);
    ok(`rendered: ${name} moves the strips where the law says`, () => {
      assert.ok(step.level > 0, `level ${step.level}`);
      const still = off(pixels, rest.pixels, inPlace);
      const law = off(pixels, rest.pixels, moved(step));
      assert.ok(still > 0.05, `only ${(still * 100).toFixed(1)}% of the picture moved`);
      assert.ok(law < still / 4, `${(law * 100).toFixed(1)}% off the law, ${(still * 100).toFixed(1)}% moved`);
      if (process.env.SLICER_VERBOSE) console.log({ still, law, level: step.level });
    });
  }
}
try {
  await slicerRenders();
} catch (e) {
  if (!/Executable doesn't exist/.test(e.message || '')) throw e;
  console.log('  [skip] rendered checks: Playwright browser not installed in this environment');
} finally {
  await closeGlDriver();
}

console.log(`slicer selfcheck: ${n} passed`);
