// node src/engine/dishMath.selfcheck.mjs
// #2474 (one-dish remainder) — the dishMath seam: Matt's per-op split ruling made mechanical.
// Every op is declared or pending (vignette alone, awaiting his ruling — the seam skips it,
// never guesses); each declared op's tone maths is the CPU mirror of its mathShaders.mjs shader;
// the connection (nearest MATH layer above with a declared op) gates on the MATH dial, which
// adds no default layout key; and buildPlacements retints the marks only while the seam is up —
// at rest the frame is byte-identical.
import assert from 'node:assert/strict';
import { mathToneOp, mathToneChain, applyMathTone, hasMathTone } from './dishMath.mjs';
import { nearestMathAbove, mathArgs, MATH_KEY } from '../gl/dishMath.mjs';
import { mathOpAction, isMathActionPending, declaredMathEffects } from '../fx/mathKinds.mjs';
import { MATH_OP_KINDS, MATH_OP_ACTIONS, MATH_OP_ACTIONS_PENDING } from '../fx/mathFilters.js';
import { buildPlacements } from './buildPlacements.js';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const near3 = (got, want, eps = 1e-9) =>
  assert.ok(got && want.every((v, i) => near(got[i], v, eps)), `expected [${want}], got [${got}]`);

// 1. The declarations: every catalog op is declared XOR pending, nothing else is declared,
//    and the pending list is exactly vignette — the one spatial op, awaiting Matt's ruling.
{
  assert.deepEqual(MATH_OP_ACTIONS_PENDING, ['vignette'], 'only vignette is pending');
  for (const kind of MATH_OP_KINDS) {
    const declared = Object.hasOwn(MATH_OP_ACTIONS, kind);
    const pending = isMathActionPending(kind);
    assert.ok(declared !== pending, `${kind} is declared xor pending`);
    if (declared) assert.equal(mathOpAction(kind), MATH_OP_ACTIONS[kind]);
    if (pending) assert.equal(mathOpAction(kind), null, 'a pending op declares nothing');
  }
  for (const kind of Object.keys(MATH_OP_ACTIONS)) assert.ok(MATH_OP_KINDS.includes(kind), `no phantom op: ${kind}`);
  assert.equal(mathOpAction('nonsense'), null);
  // every declared tone op has its response built; the pending op has none
  for (const [kind, action] of Object.entries(MATH_OP_ACTIONS)) {
    assert.equal(action, 'tone', `${kind}: the built split declares tone ops only`);
    assert.ok(hasMathTone(kind), `${kind} has a tone response`);
  }
  assert.ok(!hasMathTone('vignette'), 'vignette has no response until Matt rules it');
}

// 2. Each op's tone maths, hand-computed from gl/effects/mathShaders.mjs.
{
  near3(mathToneOp('gain', { exposure: 1 }, 0.25, 0.5, 0.75), [0.5, 1, 1.5], 1e-12);
  near3(mathToneOp('gain', { exposure: 0 }, 0.25, 0.5, 0.75), [0.25, 0.5, 0.75]);
  near3(mathToneOp('lift', { offset: 0.1 }, 0, 0.5, 0.95), [0.1, 0.6, 1]);
  near3(mathToneOp('lift', { offset: -0.2 }, 0.1, 0.5, 0.9), [0, 0.3, 0.7]);
  near3(mathToneOp('contrast', { amount: 1 }, 0.25, 0.5, 0.75), [0.15625, 0.5, 0.84375]);
  near3(mathToneOp('contrast', { amount: 0 }, 0.25, 0.5, 0.75), [0.25, 0.5, 0.75]);
  near3(mathToneOp('saturate', { saturation: 0 }, 1, 0, 0), [0.2126, 0.2126, 0.2126]);
  near3(mathToneOp('saturate', { saturation: 1 }, 0.2, 0.4, 0.6), [0.2, 0.4, 0.6]);
  near3(mathToneOp('threshold', { level: 0.5, softness: 0 }, 1, 1, 1), [1, 1, 1]);
  near3(mathToneOp('threshold', { level: 0.5, softness: 0 }, 0, 0, 0), [0, 0, 0]);
  near3(mathToneOp('threshold', { level: 0.5, softness: 0 }, 0.5, 0.5, 0.5), [0.5, 0.5, 0.5]);
  near3(mathToneOp('quantize', { steps: 4 }, 0.3, 0.9, 0.5), [0.25, 1, 0.5]);
  near3(mathToneOp('knee', { rolloff: 1 }, 0.9, 0.5, 0.85), [0.84, 0.5, 0.82]);
  near3(mathToneOp('tempTint', { temperature: 1, tint: 0 }, 0.4, 0.4, 0.4), [0.5, 0.4, 0.3]);
  near3(mathToneOp('tempTint', { temperature: 0, tint: 1 }, 0.4, 0.4, 0.4), [0.4, 0.46, 0.4]);
  near3(mathToneOp('channelMix', { r_to_r: 0.5, r_to_g: 1, r_to_b: 0 }, 0.2, 0.7, 0.3), [0.1, 0.2, 0.3]);
  near3(mathToneOp('hueRotate', { degrees: 120 }, 1, 0, 0), [0, 1, 0], 1e-9);
  near3(mathToneOp('hueRotate', { degrees: -120 }, 1, 0, 0), [0, 0, 1], 1e-9);
  near3(mathToneOp('hueRotate', { degrees: 360 }, 0.2, 0.4, 0.6), [0.2, 0.4, 0.6], 1e-9);
  near3(mathToneOp('levelsFixed', { black: 0.2, white: 0.8 }, 0.35, 0.1, 0.9), [0.25, 0, 1]);
  assert.equal(mathToneOp('vignette', { amount: 0.5, roundness: 0.5 }, 0.5, 0.5, 0.5), null, 'pending op: no maths');
  assert.equal(mathToneOp('nonsense', {}, 0.5, 0.5, 0.5), null);
}

// 3. Chain order is the fold's order: threshold-then-gain ≠ gain-then-threshold.
{
  const th = { kind: 'threshold', params: { level: 0.5, softness: 0 } };
  const gn = { kind: 'gain', params: { exposure: 1 } };
  near3(mathToneChain([th, gn], 0.4, 0.4, 0.4), [0, 0, 0]);
  near3(mathToneChain([gn, th], 0.4, 0.4, 0.4), [1, 1, 1]);
  // an undeclared op inside a chain is skipped, the rest still apply in order
  near3(mathToneChain([{ kind: 'vignette', params: { amount: 1 } }, gn], 0.25, 0.25, 0.25), [0.5, 0.5, 0.5]);
}

// 4. applyMathTone: the wet blend, the untouched-at-rest contract, inputs never mutated.
{
  const colors = ['#404040', '#102030'];
  const accents = ['#804020', '#000000'];
  const gn = [{ kind: 'gain', params: { exposure: 1 } }];
  for (const args of [
    { colors, accents, ops: gn, strength: 0 },
    { colors, accents, ops: gn, strength: Number.NaN },
    { colors, accents, ops: [], strength: 1 },
    { colors, accents, ops: [{ kind: 'vignette', params: { amount: 1 } }], strength: 1 },
    { colors, accents, ops: null, strength: 1 },
  ]) {
    const out = applyMathTone(args);
    assert.strictEqual(out.colors, colors, 'inactive: same colors reference');
    assert.strictEqual(out.accents, accents, 'inactive: same accents reference');
  }
  const full = applyMathTone({ colors, accents, ops: gn, strength: 1 });
  assert.deepEqual(full.colors, ['#808080', '#204060']);
  assert.deepEqual(full.accents, ['#ff8040', '#000000']);
  assert.deepEqual(colors, ['#404040', '#102030'], 'inputs never mutated');
  const half = applyMathTone({ colors, accents, ops: gn, strength: 0.5 });
  assert.deepEqual(half.colors, ['#606060', '#183048'], 'strength is the wet: halfway at 0.5');
}

// 5. The connection: nearest MATH layer above with a declared op; the dial gates; the key
//    adds no default (no recorded hash can move).
const L = (id, extra = {}) => ({ id, name: id, visible: true, layerBlendMode: 'normal', layerOpacity: 1, ...extra });
const MT = (id, kinds, extra = {}) =>
  L(id, { type: 'math', effects: kinds.map((kind) => ({ kind, params: {} })), ...extra });
{
  const stack = [L('a'), MT('m-low', ['gain']), L('b'), MT('m-high', ['hueRotate']), L('c')];
  assert.equal(nearestMathAbove(stack, 'a').layer.id, 'm-low');
  assert.equal(nearestMathAbove(stack, 'b').layer.id, 'm-high', 'the nearest above, not the topmost');
  assert.equal(nearestMathAbove(stack, 'c'), null);
  assert.equal(nearestMathAbove([MT('below', ['gain']), L('a')], 'a'), null, 'math below is not a source');
  assert.equal(
    nearestMathAbove([L('a'), L('fx', { type: 'fx', effects: [{ kind: 'gain', params: {} }] })], 'a'),
    null,
    'an FX layer is not a MATH layer, whatever its list holds',
  );
  assert.equal(
    nearestMathAbove([L('a'), MT('m', ['gain'], { visible: false })], 'a'),
    null,
    'hidden MATH is not a source',
  );
  // a vignette-only MATH layer declares nothing: it is not a source, and it does not block a higher one
  assert.equal(nearestMathAbove([L('a'), MT('m', ['vignette'])], 'a'), null);
  assert.equal(nearestMathAbove([L('a'), MT('m-vig', ['vignette']), MT('m-gain', ['gain'])], 'a').layer.id, 'm-gain');
  // the declared subset rides in chain order, undeclared ops filtered out
  const mixed = nearestMathAbove([L('a'), MT('m', ['vignette', 'contrast', 'gain'])], 'a');
  assert.deepEqual(
    mixed.ops.map((o) => o.kind),
    ['contrast', 'gain'],
  );
  const layers = [L('a'), MT('m', ['gain'])];
  const on = mathArgs({ layers, layerId: 'a', math: 0.5 });
  assert.equal(on.dishMath.strength, 0.5);
  assert.deepEqual(
    on.dishMath.ops.map((o) => o.kind),
    ['gain'],
  );
  const none = mathArgs({ layers, layerId: 'a', math: 0 });
  for (const args of [
    { layers, layerId: 'a', math: undefined },
    { layers, layerId: 'a', math: Number.NaN },
    { layers: [L('a')], layerId: 'a', math: 1 },
    { layers: [L('a'), MT('m', ['vignette'])], layerId: 'a', math: 1 },
    { layers, layerId: 'missing', math: 1 },
  ]) {
    assert.strictEqual(mathArgs(args), none, 'every off path is the same frozen object');
  }
  assert.ok(Object.isFrozen(none) && Object.keys(none).length === 0);
  assert.equal(MATH_KEY, 'dishMath');
  assert.equal(MATH_KEY in DEFAULT_LAYOUT_PARAMS, false, 'the dial adds no default key: no existing hash can move');
  assert.deepEqual(
    declaredMathEffects([
      { kind: 'vignette', params: {} },
      { kind: 'gain', params: {} },
    ]).map((o) => o.kind),
    ['gain'],
    'declaredMathEffects drops the pending op and sanitizes',
  );
}

// 6. buildPlacements: the seam retints colours only — positions, scales, alphas and assets are
//    the baseline's; at rest (no dishMath) the items are the baseline's, value for value; and a
//    cached second build does not compound the tint.
{
  const assets = [
    { id: 'a', weight: 'heavy' },
    { id: 'b', weight: 'medium' },
    { id: 'c', weight: 'light' },
  ];
  const palette = { swatches: ['#112233', '#445566', '#778899', '#aabbcc'] };
  const layoutParams = {
    mode: 'grid',
    composition: 'default',
    count: 40,
    scale: [0.4, 0.8],
    rotate: [0, 45],
    alpha: [60, 100],
    jitter: 10,
    density: 100,
    zTiers: 1,
    bleed: false,
    mirror: false,
    overlap: true,
    displacement: 0,
    noiseFreq: 0.005,
    noiseSpeed: 0.5,
  };
  const caps = { maxCount: 420, maxCountMirrored: 360, maxParticles: 200, allowMirror: true };
  const base = { layoutParams, seed: 0x1a4f, activeAssets: assets, palette, caps, canvasW: 1000, canvasH: 700 };
  const off = buildPlacements(base).items;
  const ops = [{ kind: 'hueRotate', params: { degrees: 120 } }];
  const on = buildPlacements({ ...base, dishMath: { ops, strength: 1 } }).items;
  assert.equal(on.length, off.length);
  const want = applyMathTone({
    colors: off.map((i) => i.color),
    accents: off.map((i) => i.accent),
    ops,
    strength: 1,
  });
  let moved = 0;
  for (let k = 0; k < off.length; k++) {
    assert.equal(on[k].color, want.colors[k], 'colour is the chain applied to the base colour');
    assert.equal(on[k].accent, want.accents[k]);
    assert.equal(on[k].x, off[k].x, 'positions untouched');
    assert.equal(on[k].y, off[k].y);
    assert.equal(on[k].scale, off[k].scale);
    assert.equal(on[k].alpha, off[k].alpha, 'alpha untouched — tone is colour only');
    assert.equal(on[k].assetId, off[k].assetId);
    if (on[k].color !== off[k].color) moved += 1;
  }
  assert.ok(moved > 0, 'the seam really retints');
  const cache = {};
  const first = buildPlacements({ ...base, cache, dishMath: { ops, strength: 1 } }).items;
  const second = buildPlacements({ ...base, cache, dishMath: { ops, strength: 1 } }).items;
  assert.deepEqual(
    second.map((i) => i.color),
    first.map((i) => i.color),
    'a pooled second build re-derives from the base colours — the tint never compounds',
  );
}

console.log('engine/dishMath.selfcheck: ok');
