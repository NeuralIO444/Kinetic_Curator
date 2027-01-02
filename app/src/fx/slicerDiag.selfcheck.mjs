// slicerDiag.selfcheck.mjs — #2778 (Loot SL2): live slicer drive readout & lifecycle.
//   node src/fx/slicerDiag.selfcheck.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SLICE_DIAG_MAX_SAMPLES,
  SLICE_DIAG_STALE_MS,
  SLICE_READOUT_POLL_MS,
  clearSliceSamples,
  formatSliceDrive,
  getSliceSample,
  recordSliceSample,
  removeSliceSample,
  sliceDiagSampleCount,
  sliceSampleAgeMs,
} from './slicerDiag.mjs';
import { SLICE_PEAK, SLICE_REST_EPS } from './slicer.mjs';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { useStore } from '../state/store.js';

let passed = 0;
const ok = (name, fn) => {
  fn();
  passed += 1;
  console.log(`  [ok] ${name}`);
};

const L = (id, extra = {}) => ({ id, name: id, visible: true, layerBlendMode: 'normal', layerOpacity: 1, ...extra });
const makeFrame = (f, layers, over = {}) => ({
  layers,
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
  beatDrive: null,
  ...over,
});

console.log('slicerDiag.selfcheck (#2778 Loot SL2: slicer drive readout):');

ok('constants & buffer lifecycle: record, get, age, remove, clear, and LRU cap', () => {
  clearSliceSamples();
  assert.equal(SLICE_DIAG_MAX_SAMPLES, 32);
  assert.equal(SLICE_DIAG_STALE_MS, 2000);
  assert.equal(SLICE_READOUT_POLL_MS, 150);
  assert.equal(getSliceSample('missing'), null);
  assert.equal(sliceSampleAgeMs('missing'), Infinity);

  recordSliceSample('fx-1', { level: 0.42, driver: 0.3, hasSource: true, at: 1000, hit: 2.9 });
  const s = getSliceSample('fx-1');
  assert.equal(s.level, 0.42);
  assert.equal(s.driver, 0.3);
  assert.equal(s.hasSource, true);
  assert.equal(s.hit, 2);
  assert.equal(sliceSampleAgeMs('fx-1', 1250), 250);

  // NaN/out-of-range inputs clamp cleanly
  recordSliceSample('fx-clamp', { level: 5, driver: -2, at: 1000, hit: -4 });
  const clamped = getSliceSample('fx-clamp');
  assert.equal(clamped.level, 1);
  assert.equal(clamped.driver, 0);
  assert.equal(clamped.hit, 0);

  removeSliceSample('fx-1');
  assert.equal(getSliceSample('fx-1'), null);
  clearSliceSamples();
  assert.equal(sliceDiagSampleCount(), 0);

  // LRU cap evicts least-recently-recorded while keeping refreshed live ids
  recordSliceSample('watched', { level: 0.5, hasSource: true, at: 1000 });
  for (let i = 0; i < SLICE_DIAG_MAX_SAMPLES + 10; i += 1) {
    recordSliceSample(`churn-${i}`, { level: 0.1, at: 1000 + i });
    recordSliceSample('watched', { level: 0.5, hasSource: true, at: 1000 + i });
  }
  assert.equal(sliceDiagSampleCount(), SLICE_DIAG_MAX_SAMPLES);
  assert.ok(getSliceSample('watched'), 'refreshed live layer survives LRU eviction');
  assert.equal(getSliceSample('churn-0'), null, 'oldest unrefreshed layer evicted');
  clearSliceSamples();
});

ok('formatSliceDrive classifies all 7 states plus held flag and relax tail', () => {
  const now = 5000;
  assert.equal(formatSliceDrive(null, { now, visible: false }).state, 'hidden');
  assert.equal(formatSliceDrive(null, { now, visible: true }).state, 'waiting');
  assert.equal(
    formatSliceDrive({ at: now, level: 0, driver: 0, hasSource: false, reducedMotion: true }, { now }).state,
    'reduced',
  );
  assert.equal(formatSliceDrive({ at: now, level: 0, driver: 0, hasSource: false }, { now }).state, 'nosource');
  const starved = formatSliceDrive({ at: now, level: 0, driver: 0, hasSource: true }, { now });
  assert.equal(starved.state, 'starved');
  assert.match(starved.text, /starved/);

  const driving = formatSliceDrive({ at: now, level: 0.45, driver: 0.2, hasSource: true }, { now });
  assert.equal(driving.state, 'driving');
  assert.equal(driving.pct, 45);
  assert.ok(!driving.text.includes('held'));

  // Relax tail with source dropped still reads driving until level < SLICE_REST_EPS
  assert.equal(
    formatSliceDrive({ at: now, level: SLICE_REST_EPS + 0.01, driver: 0, hasSource: false }, { now }).state,
    'driving',
  );
  assert.equal(
    formatSliceDrive({ at: now, level: SLICE_REST_EPS / 2, driver: 0, hasSource: false }, { now }).state,
    'nosource',
  );

  const peak = formatSliceDrive({ at: now, level: SLICE_PEAK, driver: 1, hasSource: true }, { now });
  assert.equal(peak.state, 'peak');
  assert.match(peak.text, /peak/);

  // Paused and stale samples append `· held`
  assert.match(formatSliceDrive({ at: now, level: 0.5, paused: true, hasSource: true }, { now }).text, /· held$/);
  assert.match(
    formatSliceDrive({ at: now - SLICE_DIAG_STALE_MS - 1, level: 0.5, hasSource: true }, { now }).text,
    /· held$/,
  );

  // Garbage values never throw
  assert.equal(formatSliceDrive({ level: NaN, at: 'bad' }, { now }).state, 'nosource');
});

ok('liveResolve records nosource, starved, peak, driving, reduced, paused, and prunes removed layers', () => {
  clearSliceSamples();
  const r = createLiveResolver();
  const fx = L('lyr-fx-sl2', { type: 'fx', effects: [{ kind: 'slice', params: {} }] });
  const layers = [L('lyr-a'), fx];

  // No audio source
  r.resolveLayers(makeFrame(0, layers, { beatDrive: null }));
  assert.equal(formatSliceDrive(getSliceSample('lyr-fx-sl2')).state, 'nosource');

  // Listening audio source firing zero beats → starved (distinguishable from broken / no audio)
  r.resolveLayers(makeFrame(1, layers, { beatDrive: 0 }));
  assert.equal(formatSliceDrive(getSliceSample('lyr-fx-sl2')).state, 'starved');

  // Peak beat
  r.resolveLayers(makeFrame(2, layers, { beatDrive: 1 }));
  const peak = formatSliceDrive(getSliceSample('lyr-fx-sl2'));
  assert.equal(peak.state, 'peak');
  assert.equal(peak.pct, 100);

  // Decay frames → driving
  for (let f = 3; f <= 12; f += 1) r.resolveLayers(makeFrame(f, layers, { beatDrive: 0 }));
  const decay = formatSliceDrive(getSliceSample('lyr-fx-sl2'));
  assert.equal(decay.state, 'driving');
  assert.ok(decay.pct > 0 && decay.pct < 80, `expected mid decay pct, got ${decay.pct}`);

  // Paused / slowRender → held
  r.resolveLayers(makeFrame(13, layers, { beatDrive: 0, slowRender: true }));
  assert.match(formatSliceDrive(getSliceSample('lyr-fx-sl2')).text, /· held$/);

  // Reduced motion
  r.resolveLayers(makeFrame(14, layers, { beatDrive: 1, reducedMotion: true }));
  assert.equal(formatSliceDrive(getSliceSample('lyr-fx-sl2')).state, 'reduced');

  // Removing the FX layer prunes the sample
  r.resolveLayers(makeFrame(15, [L('lyr-a')], { beatDrive: 1 }));
  assert.equal(getSliceSample('lyr-fx-sl2'), null, 'liveResolve.prune clears slicer diagnostic sample');
});

ok('store lifecycle: removeLayer and fxEffectRemove clear the slicer diagnostic sample', () => {
  clearSliceSamples();
  const st = useStore.getState();
  const origLayers = st.layers;

  // Test removeLayer
  st.addFxLayer();
  const fxLayer = useStore.getState().layers.find((l) => l.type === 'fx');
  assert.ok(fxLayer);
  st.fxEffectAdd(fxLayer.id, 'slice');
  recordSliceSample(fxLayer.id, { level: 0.7, hasSource: true });
  assert.ok(getSliceSample(fxLayer.id));
  st.removeLayer(fxLayer.id);
  assert.equal(getSliceSample(fxLayer.id), null, 'removeLayer clears slicer sample');

  // Test fxEffectRemove
  st.addFxLayer();
  const fxLayer2 = useStore.getState().layers.find((l) => l.type === 'fx' && !origLayers.some((o) => o.id === l.id));
  assert.ok(fxLayer2);
  st.fxEffectAdd(fxLayer2.id, 'slice');
  const idx = useStore
    .getState()
    .layers.find((l) => l.id === fxLayer2.id)
    .effects.findIndex((e) => e.kind === 'slice');
  assert.ok(idx >= 0);
  recordSliceSample(fxLayer2.id, { level: 0.5, hasSource: true });
  assert.ok(getSliceSample(fxLayer2.id));
  st.fxEffectRemove(fxLayer2.id, idx);
  assert.equal(getSliceSample(fxLayer2.id), null, 'fxEffectRemove clears slicer sample when last slice removed');
  st.removeLayer(fxLayer2.id);
  clearSliceSamples();
});

ok('LayerStack wires SliceDriveReadout onto the slice FX tile', () => {
  const jsx = readFileSync(new URL('../panels/build/LayerStack.jsx', import.meta.url), 'utf8');
  assert.match(jsx, /function SliceDriveReadout\(/);
  assert.match(jsx, /data-testid="slicer-drive-readout"/);
  assert.match(
    jsx,
    /fx\.kind === 'slice' && <SliceDriveReadout layerId=\{layer\.id\} visible=\{layer\.visible !== false\} \/>/,
  );
});

console.log(`slicerDiag.selfcheck: ${passed} checks passed`);
