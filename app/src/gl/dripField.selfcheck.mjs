// dripField.selfcheck.mjs — DR2 (#2765): pins drip deposits into ACCUM, per-Look arming,
// Look-switch reset, unarmed byte-identity, scanography stand-down, dripAngle, and ACCUM fade.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_LAYOUT_PARAMS, DRIP_KEYS, normalizeLayoutParams, validateLayoutParams } from '../data/layout-modes.js';
import { COMPOSITION_PRESETS } from '../data/presets.js';
import { accumRecipeParams, mirrorAccumStep } from './accum.mjs';
import { DRIP_FIELD_GRID, createDripField, marksFromInstances, packDripDeposits } from './dripField.mjs';
import { useStore } from '../state/store.js';
import { lookPass } from '../state/kineticSweep.mjs';
import { assetRecords } from '../data/assetStyle.js';
import { ASSETS } from '../data/assets/index.js';
import { mkRng } from '../engine/prng.js';
import { mixVoiceState } from '../data/voices.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  [ok] ${name}`);
};

const W = 640;
const H = 480;
const sampleMarks = [
  { key: 'm-1', x: 320, y: 140, w: 60, h: 60, scale: 1, color: '#c9d13a' },
  { key: 'm-2', x: 180, y: 160, w: 50, h: 50, scale: 1, color: '#1f9e7a' },
];

ok('per-Look DRIP_KEYS pattern: no defaults in DEFAULT_LAYOUT_PARAMS, absent when unarmed', () => {
  for (const k of DRIP_KEYS) {
    assert.ok(!Object.hasOwn(DEFAULT_LAYOUT_PARAMS, k), `${k} has no DEFAULT_LAYOUT_PARAMS entry`);
  }
  const plain = normalizeLayoutParams({});
  for (const k of DRIP_KEYS) assert.ok(!Object.hasOwn(plain, k), `normalize leaves ${k} absent when unset`);

  const disarmed = normalizeLayoutParams({ dripArmed: false, dripAngle: 45, dripRate: 0.7 });
  for (const k of DRIP_KEYS) assert.ok(!Object.hasOwn(disarmed, k), `unarmed strips ${k}`);

  const armed = normalizeLayoutParams({ dripArmed: true, dripAngle: 90, dripRate: 0.85, dripCap: 32 });
  assert.equal(armed.dripArmed, true);
  assert.equal(armed.dripAngle, 90);
  assert.equal(armed.dripRate, 0.85);
  assert.equal(armed.dripCap, 32);

  assert.deepEqual(validateLayoutParams({ dripArmed: true, dripAngle: 90, dripRate: 0.85 }).rejected, []);
  assert.deepEqual(validateLayoutParams({ dripAngle: 'bad' }).rejected, ['dripAngle']);
});

ok('neon-brood Look arms drip (canvas down 90°); all other shipped Looks stay unarmed', () => {
  const armedLooks = COMPOSITION_PRESETS.filter((p) => p.params?.dripArmed === true);
  assert.equal(armedLooks.length, 1, 'exactly one shipped Look arms drip in DR2');
  assert.equal(armedLooks[0].id, 'neon-brood');
  assert.equal(armedLooks[0].params.dripAngle, 90);
  assert.equal(armedLooks[0].params.accumulation, true);
  assert.ok(armedLooks[0].params.accumulationWetness > 0);
  for (const p of COMPOSITION_PRESETS) {
    if (p.id === 'neon-brood') continue;
    for (const k of DRIP_KEYS) {
      assert.ok(!(k in (p.params || {})), `unarmed Look ${p.id} carries no ${k}`);
    }
  }
});

ok('Look-switch reset: switching from neon-brood to an unarmed Look strips all DRIP_KEYS', () => {
  const S = () => useStore.getState();
  const neon = COMPOSITION_PRESETS.find((p) => p.id === 'neon-brood');
  const plainLook = COMPOSITION_PRESETS.find((p) => p.id !== 'neon-brood' && !p.params?.dripArmed);
  assert.ok(neon && plainLook, 'found neon-brood and an unarmed Look');
  const land = (preset) => {
    S().applyPreset(preset);
    if (S().voiceMix) S().commitVoiceMix();
  };
  useStore.setState({
    layoutParams: { ...DEFAULT_LAYOUT_PARAMS },
    lockedParams: {},
    voiceMix: null,
    armedMotion: null,
  });
  land(neon);
  assert.equal(S().layoutParams.dripArmed, true, 'neon-brood arms drip');
  land(plainLook);
  for (const k of DRIP_KEYS) {
    assert.ok(!(k in S().layoutParams), `applyPreset removes ${k} on unarmed Look`);
  }

  // lookPass road (kineticSweep)
  const records = assetRecords(ASSETS);
  const st = {
    layoutParams: {
      ...DEFAULT_LAYOUT_PARAMS,
      composition: 'neon-brood',
      dripArmed: true,
      dripAngle: 90,
      dripRate: 0.85,
    },
    lockedParams: {},
    armedMode: null,
    armedMotion: null,
    poolKind: 'library',
    customAssets: [],
    assetEnabled: {},
    startTriad: null,
  };
  const swept = lookPass(st, mkRng(77), { looks: [plainLook], records });
  for (const k of DRIP_KEYS) {
    assert.ok(!(k in swept.layoutParams), `lookPass removes ${k} on unarmed Look`);
  }

  // voiceMix crossfade road: switching neon-brood -> chiaroscuro must NOT leak DRIP_KEYS at t = 0.5
  const chiaroscuro = COMPOSITION_PRESETS.find((p) => p.id === 'chiaroscuro');
  assert.ok(chiaroscuro, 'chiaroscuro Look exists');
  const mixed = mixVoiceState(
    { params: { ...DEFAULT_LAYOUT_PARAMS, ...neon.params } },
    { params: { ...DEFAULT_LAYOUT_PARAMS, ...chiaroscuro.params } },
    0.5,
  );
  for (const k of DRIP_KEYS) {
    assert.ok(!(k in mixed.params), `mixVoiceState drops ${k} during crossfade to unarmed Look`);
  }
});

ok('unarmed Looks & scanography stand down completely: dripStep=0, byte-identical ACCUM', () => {
  const field = createDripField({ gridSize: 64 });
  const unarmed = field.step({
    layoutParams: { ...DEFAULT_LAYOUT_PARAMS, accumulation: true, accumulationWetness: 1.0 },
    marks: sampleMarks,
    wetness: 1.0,
    seed: 7,
    width: W,
    height: H,
  });
  assert.equal(unarmed.dripStep, 0);
  assert.equal(unarmed.dripDep, null);

  const scano = field.step({
    layoutParams: {
      ...DEFAULT_LAYOUT_PARAMS,
      dripArmed: true,
      dripAngle: 90,
      scanoSmear: 0.5,
      scanoLength: 12,
      scanoDisplace: 0.4,
    },
    marks: sampleMarks,
    wetness: 1.0,
    seed: 7,
    width: W,
    height: H,
  });
  assert.equal(scano.dripStep, 0, 'scanography stands drip down');
  assert.equal(scano.dripDep, null);

  // ACCUM CPU mirror byte-identical with dripStep=0
  const fw = 32;
  const fh = 32;
  const frame = new Float64Array(fw * fh * 4);
  const prev = new Float64Array(fw * fh * 4);
  frame[0] = 0.5;
  frame[3] = 1.0;
  const pPlain = accumRecipeParams({ fade: 0.85, optics: 0 });
  const pUnarmed = accumRecipeParams({ fade: 0.85, optics: 0, dripStep: unarmed.dripStep, dripDep: unarmed.dripDep });
  const outPlain = mirrorAccumStep({ accum: prev, frame, w: fw, h: fh, params: pPlain });
  const outUnarmed = mirrorAccumStep({ accum: prev, frame, w: fw, h: fh, params: pUnarmed });
  assert.deepEqual(outUnarmed, outPlain, 'unarmed ACCUM output is byte-identical');
});

ok('armed Look deposits slime into ACCUM along dripAngle (90° down) and fades on ACCUM fade', () => {
  const field = createDripField({ gridSize: 64 });
  const armedLp = { ...DEFAULT_LAYOUT_PARAMS, dripArmed: true, dripAngle: 90, dripRate: 1.0 };
  let res = null;
  for (let s = 0; s < 8; s += 1) {
    res = field.step({
      layoutParams: armedLp,
      marks: sampleMarks,
      wetness: 0.8,
      seed: 13,
      width: W,
      height: H,
    });
  }
  assert.equal(res.dripStep, 1, 'armed + wet produces dripStep=1');
  assert.ok(res.dripDep && res.dripDep.n === 64);
  let nonZeroAlpha = 0;
  for (let i = 3; i < res.dripDep.rgba.length; i += 4) if (res.dripDep.rgba[i] > 0) nonZeroAlpha += 1;
  assert.ok(nonZeroAlpha > 0, 'deposit pack contains slime pixels');

  // Inject into ACCUM CPU mirror on a blank frame, then fade on next frame with no drip
  const fw = 32;
  const fh = 32;
  const blank = new Float64Array(fw * fh * 4);
  const prev = new Float64Array(fw * fh * 4);
  const pInject = accumRecipeParams({ fade: 0.8, optics: 0, dripStep: 1, dripDep: res.dripDep });
  const afterInject = mirrorAccumStep({ accum: prev, frame: blank, w: fw, h: fh, params: pInject });
  let sumInject = 0;
  for (let i = 0; i < afterInject.length; i += 4) sumInject += afterInject[i] + afterInject[i + 1] + afterInject[i + 2];
  assert.ok(sumInject > 0, 'drip deposit enters ACCUM buffer as visible content');

  const pFade = accumRecipeParams({ fade: 0.8, optics: 0, dripStep: 0, dripDep: null });
  const afterFade = mirrorAccumStep({ accum: afterInject, frame: blank, w: fw, h: fh, params: pFade });
  let sumFade = 0;
  for (let i = 0; i < afterFade.length; i += 4) sumFade += afterFade[i] + afterFade[i + 1] + afterFade[i + 2];
  assert.ok(sumFade > 0 && sumFade < sumInject, 'drip trail fades on ACCUM spectral fade');
});

ok('determinism, freeze hold, reset, and marksFromInstances helper', () => {
  const lp = { ...DEFAULT_LAYOUT_PARAMS, dripArmed: true, dripAngle: 90, dripRate: 0.9 };
  const a = createDripField({ gridSize: 64 });
  const b = createDripField({ gridSize: 64 });
  let ra, rb;
  for (let s = 0; s < 6; s += 1) {
    ra = a.step({ layoutParams: lp, marks: sampleMarks, wetness: 0.7, seed: 99, width: W, height: H });
    rb = b.step({ layoutParams: lp, marks: sampleMarks, wetness: 0.7, seed: 99, width: W, height: H });
  }
  assert.ok(Buffer.from(ra.dripDep.rgba).equals(Buffer.from(rb.dripDep.rgba)), 'twin fields are byte-identical');
  const frozen = a.step({
    layoutParams: lp,
    marks: sampleMarks,
    wetness: 0.7,
    seed: 99,
    width: W,
    height: H,
    freeze: true,
  });
  assert.equal(frozen.dripDep, ra.dripDep, 'freeze holds standing deposit pack');
  // Seed change auto-resets step counter cleanly
  a.step({ layoutParams: lp, marks: sampleMarks, wetness: 0.7, seed: 100, width: W, height: H });
  assert.equal(a.stepCount(), 1, 'seed change resets dripField cleanly');
  a.reset();
  assert.equal(a.activeCount(), 0);
  assert.equal(a.stepCount(), 0);

  // Downward centroid movement for dripAngle: 90 (GL row decreases as canvas y increases)
  const centroidY = (pack) => {
    let wy = 0;
    let wa = 0;
    for (let y = 0; y < pack.n; y += 1) {
      for (let x = 0; x < pack.n; x += 1) {
        const aVal = pack.rgba[(y * pack.n + x) * 4 + 3];
        if (aVal > 0) {
          wy += y * aVal;
          wa += aVal;
        }
      }
    }
    return wa > 0 ? wy / wa : -1;
  };
  const dirField = createDripField({ gridSize: 64 });
  const r1 = dirField.step({ layoutParams: lp, marks: sampleMarks, wetness: 0.8, seed: 7, width: W, height: H });
  let rLater = r1;
  for (let i = 0; i < 8; i += 1) {
    rLater = dirField.step({ layoutParams: lp, marks: sampleMarks, wetness: 0.8, seed: 7, width: W, height: H });
  }
  assert.ok(centroidY(rLater.dripDep) < centroidY(r1.dripDep), 'dripAngle 90° moves downward on screen (lower GL row)');

  // linear: true encodes darker linear RGB than sRGB for mid-tones
  const linField = createDripField({ gridSize: 64 });
  const srgbPack = createDripField({ gridSize: 64 }).step({
    layoutParams: lp,
    marks: [{ key: 'mid', x: 320, y: 140, w: 60, h: 60, scale: 1, color: '#808080' }],
    wetness: 0.8,
    seed: 7,
    width: W,
    height: H,
    linear: false,
  });
  const linPack = linField.step({
    layoutParams: lp,
    marks: [{ key: 'mid', x: 320, y: 140, w: 60, h: 60, scale: 1, color: '#808080' }],
    wetness: 0.8,
    seed: 7,
    width: W,
    height: H,
    linear: true,
  });
  const sumR = (pack) => {
    let s = 0;
    for (let i = 0; i < pack.rgba.length; i += 4) s += pack.rgba[i];
    return s;
  };
  assert.ok(
    sumR(linPack.dripDep) > 0 && sumR(linPack.dripDep) < sumR(srgbPack.dripDep),
    'linear: true applies srgb2lin3',
  );

  const mapped = marksFromInstances([{ key: 'k1', x: 100, y: 200, scaleX: 1.2, scaleY: 0.8, tint: '#ff00aa' }]);
  assert.equal(mapped.length, 1);
  assert.equal(mapped[0].w, 120);
  assert.equal(mapped[0].h, 80);
  assert.equal(mapped[0].color, '#ff00aa');
  assert.equal(packDripDeposits([], W, H, { n: DRIP_FIELD_GRID }).rgba.length, DRIP_FIELD_GRID * DRIP_FIELD_GRID * 4);
});

ok('purity: no Math.random, wall clock, or store imports in dripField.mjs', () => {
  const src = readFileSync(new URL('./dripField.mjs', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  assert.ok(!/Math\.random|Date\.now|performance\.now|useStore/.test(src));
});

console.log(`dripField.selfcheck: ${n} checks passed`);
