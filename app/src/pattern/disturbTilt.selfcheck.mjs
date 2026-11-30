// disturbTilt.selfcheck.mjs — PATTERN × dish slice 3 (#1796): the dents as one signal among several.
//
// Checks: the tilts are the identity at no dent and bounded nudges otherwise (never a veto: rich ground still clears
// every band's bar fully dented); the sampler is null on clean ground and reads the deepest dent across tracks; the
// spawn channel with no sampler is bit-identical to the pre-slice call; with a sampler it tilts the pin's attraction
// down and density up by exactly the stated amounts; and through the live resolver a clean stage makes the same spawn
// decisions as one with no PATTERN track at all.
import assert from 'node:assert/strict';
import { FERTILITY_TILT, PRESSURE_TILT, tiltFertility, tiltPressure, groundSampler } from './disturbTilt.mjs';
import { createPatternDisturbance, createPress, addPress, stepPatternDisturbance } from './disturbance.mjs';
import { createCreatureSpawnState } from '../curator/spawnState.js';
import { FORM_THRESHOLDS, quantizeSignal, fertilityField } from '../curator/formation.js';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { defaultPattern } from '../state/patternTrack.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

console.log('pattern disturb tilt (#1796 slice 3)');

ok('tilts: identity at no dent; bounded, clamped nudges otherwise', () => {
  for (const v of [0, 0.3, 0.55, 1]) {
    assert.equal(tiltFertility(v, 0), v);
    assert.equal(tiltPressure(v, 0), v);
  }
  assert.ok(Math.abs(tiltFertility(0.6, 1) - (0.6 - FERTILITY_TILT)) < 1e-12);
  assert.ok(Math.abs(tiltPressure(0.3, 0.5) - (0.3 + PRESSURE_TILT * 0.5)) < 1e-12);
  assert.equal(tiltFertility(0.05, 1), 0);
  assert.equal(tiltPressure(0.95, 1), 1);
});

ok('never a veto: ground rich enough clears every band’s fertility bar even fully dented', () => {
  const highestBar = Math.max(...Object.values(FORM_THRESHOLDS).map((t) => t.attraction));
  assert.ok(tiltFertility(1, 1) > highestBar, 'the richest ground still forms in the strictest band');
  const bars = Object.values(FORM_THRESHOLDS)
    .map((t) => t.attraction)
    .sort((a, b) => a - b);
  const narrowest = Math.min(...bars.slice(1).map((b, i) => b - bars[i]));
  assert.ok(FERTILITY_TILT <= narrowest + 1e-9, 'a full dent moves fertility by at most the narrowest band gap');
  // measured: across seeds, a fully dented dish keeps a real share of formable ground in every band
  for (const t of Object.values(FORM_THRESHOLDS)) {
    let clean = 0;
    let dented = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const f = fertilityField(seed * 7919, null, 1000, 700);
      for (let i = 0; i < 400; i++) {
        const v = f.at(((i * 37) % 100) * 10 + 5, Math.floor(i / 100) * 170 + 30 + ((i * 13) % 50));
        if (v > t.attraction) clean++;
        if (tiltFertility(v, 1) > t.attraction) dented++;
      }
    }
    assert.ok(
      dented > clean * 0.4,
      `band bar ${t.attraction}: a full dent keeps ${dented}/${clean} of the formable ground`,
    );
  }
});

ok('sampler: null on clean ground; the deepest dent across tracks otherwise', () => {
  const a = createPatternDisturbance(4, 4);
  const b = createPatternDisturbance(8, 8);
  assert.equal(groundSampler([a, b], 800, 800), null);
  assert.equal(groundSampler([], 800, 800), null);
  const pa = createPress(a);
  addPress(pa, 4, 4, 0.1, 0.1, 1);
  for (let f = 0; f < 15; f++) stepPatternDisturbance(a, pa, 1 / 60, 'QUILT');
  const pb = createPress(b);
  addPress(pb, 8, 8, 0.1, 0.1, 1);
  for (let f = 0; f < 30; f++) stepPatternDisturbance(b, pb, 1 / 60, 'QUILT');
  const g = groundSampler([a, b], 800, 800);
  assert.ok(g);
  assert.equal(g(80, 80), Math.max(a.level[0], b.level[0]));
  assert.equal(g(700, 700), 0);
});

// a frame with one pin and a crowd of marks around it
const W = 1000;
const H = 700;
const pin = { x: 500, y: 350 };
const frame = () => ({
  input: { seed: 4242, seedOffsets: null, canvasW: W, canvasH: H, dishPins: [pin], band: null, creatureCount: 0 },
  output: [{ items: Array.from({ length: 10 }, (_, i) => ({ x: pin.x + (i - 5) * 6, y: pin.y + (i % 3) * 5 })) }],
});

ok('spawn channel: no sampler = the pre-slice call, bit for bit', () => {
  const a = createCreatureSpawnState();
  const b = createCreatureSpawnState();
  for (let f = 0; f < 40; f++) {
    const { input, output } = frame();
    assert.deepEqual(a.observe(input, output), b.observe(input, output, null));
  }
  assert.deepEqual(a.getFormationView(), b.getFormationView());
  assert.deepEqual(a.snapshotState(), b.snapshotState());
});

ok('spawn channel: a dent under the pin tilts attraction down and density up by the stated amounts', () => {
  const clean = createCreatureSpawnState();
  const dented = createCreatureSpawnState();
  const { input, output } = frame();
  clean.observe(input, output);
  dented.observe(input, output, () => 1);
  const c = clean.getFormationView().states[0];
  const d = dented.getFormationView().states[0];
  const fert = fertilityField(input.seed, input.seedOffsets, W, H).at(pin.x, pin.y);
  assert.equal(c.attraction, quantizeSignal(fert));
  assert.equal(d.attraction, quantizeSignal(tiltFertility(fert, 1)));
  assert.ok(d.attraction < c.attraction);
  assert.equal(d.density, quantizeSignal(Math.min(1, c.density + PRESSURE_TILT)));
});

// ── through the live resolver: clean ground decides exactly as no PATTERN track at all ─────────────────────────────
const L = (id, extra = {}) => ({ id, name: id, visible: true, layerBlendMode: 'normal', layerOpacity: 1, ...extra });
const input = (f, withPattern) => ({
  layers: [L('lyr-a'), ...(withPattern ? [L('pat', { type: 'pattern', pattern: defaultPattern('QUILT', 7) })] : [])],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 77,
  seedOffsets: null,
  paletteId: 'bone',
  paletteOverrides: null,
  userPalettes: [],
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'grid', count: 40 },
  caGrid: null,
  enabledAssets: null,
  assetWeightOverrides: {},
  customAssets: [],
  quality: 'balanced',
  lockedParams: {},
  batchPaused: false,
  focusSwap: false,
  loopTimeMs: f * 16.7,
  dtSec: 1 / 60,
  perfClampOverride: null,
  perfTier1: false,
  assetThin: false,
  slowRender: false,
  scaleMul: 1,
  alphaBoost: 0,
  effectiveScale: [0.5, 1.5],
  effectiveAlpha: [20, 100],
  phraseWrapGen: 0,
  attractor: null,
  mixSeconds: 0,
  canvasW: W,
  canvasH: H,
  dishPins: [pin, { x: 300, y: 200 }],
  creatureCount: 2,
  patternGround: true,
});

ok('resolver: on clean ground the spawn decisions equal those of a stack with no PATTERN track', () => {
  const a = createLiveResolver();
  const b = createLiveResolver();
  for (let f = 0; f < 50; f++) {
    a.resolveLayers(input(f, false));
    b.resolveLayers(input(f, true));
  }
  assert.deepEqual(b.snapshotState().spawn, a.snapshotState().spawn);
  a.dispose();
  b.dispose();
});

ok('resolver: a dish denting the ground under the pins changes what the spawn channel reads', () => {
  const dishLp = {
    ...DEFAULT_LAYOUT_PARAMS,
    mode: 'swarm',
    behave: 'flock',
    count: 60,
    particleCount: 60,
    dish: true,
    contactRadius: 42,
    contactMode: 'friction',
  };
  const dishInput = (f, withPattern) => ({
    ...input(f, withPattern),
    layers: [
      L('lyr-a'),
      L('lyr-b'),
      ...(withPattern ? [L('pat', { type: 'pattern', pattern: defaultPattern('QUILT', 7) })] : []),
    ],
    layerSnapshots: {
      'lyr-b': {
        seed: 999,
        paletteId: 'bone',
        paletteOverrides: null,
        layoutParams: { ...dishLp, count: 40, particleCount: 40 },
        caGrid: null,
        enabledAssets: null,
      },
    },
    layoutParams: dishLp,
    dishPins: [
      { x: 560, y: 60 },
      { x: 180, y: 560 },
    ], // on ground this flock dents (QUILT 8 × 6 square tiles: tiles 4 and 33)
  });
  const a = createLiveResolver();
  const b = createLiveResolver();
  for (let f = 0; f < 90; f++) {
    a.resolveLayers(dishInput(f, false));
    b.resolveLayers(dishInput(f, true));
  }
  const t = b.snapshotState().patternDisturbance.tracks[0];
  assert.ok(t.level[4] > 0 || t.level[33] > 0, 'the ground under a pin is dented');
  assert.notDeepEqual(b.snapshotState().spawn, a.snapshotState().spawn, 'and the spawn channel read it');
  a.dispose();
  b.dispose();
});

console.log(`pattern disturb tilt: ${n} checks passed`);
