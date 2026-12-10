// node src/engine/dishMath.selfcheck.mjs
// #2474 (one-dish remainder) — the dishMath seam: Matt's per-op split ruling made mechanical.
// Every op is declared (the eleven pointwise ops tone; vignette — the one spatial op, held out
// of the first build as genuinely ambiguous — force, per Matt's ruling 4); each declared op's
// response is the CPU mirror of its mathShaders.mjs shader (the tone maths per colour, the
// vignette pull per position, its magnitude the op's own field); the connection (nearest MATH
// layer above with a declared op) gates on the MATH dial, which adds no default layout key;
// and buildPlacements answers the marks only while the seam is up — at rest the frame is
// byte-identical.
import assert from 'node:assert/strict';
import {
  mathToneOp,
  mathToneChain,
  applyMathTone,
  hasMathTone,
  mathVignetteFalloff,
  applyMathPull,
  hasMathForce,
} from './dishMath.mjs';
import { nearestMathAbove, mathArgs, MATH_KEY } from '../gl/dishMath.mjs';
import { mathOpAction, isMathActionPending, declaredMathEffects } from '../fx/mathKinds.mjs';
import { MATH_OP_KINDS, MATH_OP_ACTIONS, MATH_OP_ACTIONS_PENDING } from '../fx/mathFilters.js';
import { buildPlacements } from './buildPlacements.js';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const near3 = (got, want, eps = 1e-9) =>
  assert.ok(got && want.every((v, i) => near(got[i], v, eps)), `expected [${want}], got [${got}]`);

// 1. The declarations: every catalog op is declared, nothing else is declared, and the pending
//    list is empty — vignette was the one spatial op awaiting a ruling, and ruling 4 declared
//    it 'force'; the other eleven declare 'tone'. Each declared op has its response built.
{
  assert.deepEqual(MATH_OP_ACTIONS_PENDING, [], 'nothing is pending: all twelve ops are ruled');
  for (const kind of MATH_OP_KINDS) {
    const declared = Object.hasOwn(MATH_OP_ACTIONS, kind);
    const pending = isMathActionPending(kind);
    assert.ok(declared && !pending, `${kind} is declared and not pending`);
    assert.equal(mathOpAction(kind), MATH_OP_ACTIONS[kind]);
  }
  for (const kind of Object.keys(MATH_OP_ACTIONS)) assert.ok(MATH_OP_KINDS.includes(kind), `no phantom op: ${kind}`);
  assert.equal(mathOpAction('nonsense'), null);
  // every declared op has its response built, of the declared kind
  for (const [kind, action] of Object.entries(MATH_OP_ACTIONS)) {
    if (action === 'tone') {
      assert.ok(hasMathTone(kind), `${kind} has a tone response`);
      assert.ok(!hasMathForce(kind), `${kind} has no force response`);
    } else {
      assert.equal(action, 'force', `${kind}: only tone and force exist`);
      assert.ok(hasMathForce(kind), `${kind} has a force response`);
      assert.ok(!hasMathTone(kind), `${kind} has no tone response`);
    }
  }
  assert.equal(mathOpAction('vignette'), 'force', "ruling 4: vignette is the split's one force");
  assert.ok(hasMathForce('vignette') && !hasMathTone('vignette'));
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
  assert.equal(mathToneOp('vignette', { amount: 0.5, roundness: 0.5 }, 0.5, 0.5, 0.5), null, 'force op: no tone maths');
  assert.equal(mathToneOp('nonsense', {}, 0.5, 0.5, 0.5), null);
}

// 3. Chain order is the fold's order: threshold-then-gain ≠ gain-then-threshold.
{
  const th = { kind: 'threshold', params: { level: 0.5, softness: 0 } };
  const gn = { kind: 'gain', params: { exposure: 1 } };
  near3(mathToneChain([th, gn], 0.4, 0.4, 0.4), [0, 0, 0]);
  near3(mathToneChain([gn, th], 0.4, 0.4, 0.4), [1, 1, 1]);
  // a force op inside a tone chain is skipped by the tone response, the rest still apply in order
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
    { colors, accents, ops: [{ kind: 'vignette', params: { amount: 1 } }], strength: 1 }, // force only: the tone response is inactive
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
  // since ruling 4 a vignette-only MATH layer IS a source (force is a declaration), and the
  // nearest-source rule is unchanged: it wins over a higher MATH layer for the layer below it
  assert.equal(nearestMathAbove([L('a'), MT('m', ['vignette'])], 'a').layer.id, 'm');
  assert.equal(nearestMathAbove([L('a'), MT('m-vig', ['vignette']), MT('m-gain', ['gain'])], 'a').layer.id, 'm-vig');
  // the declared ops ride whole, in chain order — tone and force together
  const mixed = nearestMathAbove([L('a'), MT('m', ['vignette', 'contrast', 'gain'])], 'a');
  assert.deepEqual(
    mixed.ops.map((o) => o.kind),
    ['vignette', 'contrast', 'gain'],
  );
  const layers = [L('a'), MT('m', ['gain'])];
  const on = mathArgs({ layers, layerId: 'a', math: 0.5 });
  assert.equal(on.dishMath.strength, 0.5);
  assert.deepEqual(
    on.dishMath.ops.map((o) => o.kind),
    ['gain'],
  );
  // a force-only source arms the seam on its own
  const vigOn = mathArgs({ layers: [L('a'), MT('m', ['vignette'])], layerId: 'a', math: 1 });
  assert.deepEqual(
    vigOn.dishMath.ops.map((o) => o.kind),
    ['vignette'],
  );
  const none = mathArgs({ layers, layerId: 'a', math: 0 });
  for (const args of [
    { layers, layerId: 'a', math: undefined },
    { layers, layerId: 'a', math: Number.NaN },
    { layers: [L('a')], layerId: 'a', math: 1 },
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
    ['vignette', 'gain'],
    'declaredMathEffects keeps every ruled op, in chain order, and sanitizes',
  );
  // the action filter narrows to one side of the split
  assert.deepEqual(
    declaredMathEffects(
      [
        { kind: 'vignette', params: {} },
        { kind: 'gain', params: {} },
      ],
      'tone',
    ).map((o) => o.kind),
    ['gain'],
  );
  assert.deepEqual(
    declaredMathEffects(
      [
        { kind: 'vignette', params: {} },
        { kind: 'gain', params: {} },
      ],
      'force',
    ).map((o) => o.kind),
    ['vignette'],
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

// 7. The vignette pull (ruling 4). The falloff is hand-computed from MATH_VIGNETTE_FS; the pull
//    scales a mark's centre-distance by (1 − strength · falloff) — at strength 1, by exactly
//    the multiplier the shader applies to the light at the mark's position.
{
  // the field itself: 0 at centre and inside the dead zone (dist ≤ 0.6), the full amount at the corners
  assert.equal(mathVignetteFalloff({ amount: 1, roundness: 0 }, 0.5, 0.5), 0, 'centre: no falloff');
  assert.ok(
    near(mathVignetteFalloff({ amount: 1, roundness: 0 }, 0.8, 0.5), 0, 1e-12),
    'dist 0.6 is the dead-zone edge',
  );
  assert.ok(
    near(mathVignetteFalloff({ amount: 1, roundness: 0 }, 1, 0.5), 0.5, 1e-12),
    'dist 1: smoothstep(0.6, 1.4) = 0.5',
  );
  assert.ok(near(mathVignetteFalloff({ amount: 1, roundness: 0 }, 1, 1), 1, 1e-12), 'the corner: the full amount');
  assert.ok(near(mathVignetteFalloff({ amount: 0.5, roundness: 0 }, 1, 0.5), 0.25, 1e-12), 'amount scales the field');
  assert.ok(
    near(mathVignetteFalloff({ amount: 1, roundness: 1 }, 1, 0.5), 0.09228515625, 1e-12),
    'roundness squashes d.x by 0.75: dist 0.75',
  );
  assert.ok(
    near(mathVignetteFalloff({}, 1, 0.5), 0.136627197265625, 1e-12),
    'descriptor defaults: amount 0.5, roundness 0.5',
  );

  const W = 1000;
  const H = 700;
  const vig = [{ kind: 'vignette', params: { amount: 1, roundness: 0 } }];
  const mkSoa = () => ({ n: 4, x: [500, 1000, 1000, 650], y: [350, 350, 700, 350] });
  // centre mark, right-edge mark, corner mark, dead-zone mark
  {
    const soa = mkSoa();
    const undo = applyMathPull(soa, { ops: vig, strength: 1, W, H });
    assert.equal(typeof undo, 'function');
    assert.deepEqual(
      soa.x,
      [500, 750, 500, 650],
      'edge mark keeps half its offset (falloff 0.5); the corner comes all the way in (falloff 1)',
    );
    assert.deepEqual(soa.y, [350, 350, 350, 350]);
    undo();
    assert.deepEqual(soa.x, [500, 1000, 1000, 650], 'the undo restores the cached positions exactly');
    assert.deepEqual(soa.y, [350, 350, 700, 350]);
  }
  {
    // the dial is the wet: at strength 0.5 the edge mark keeps 1 − 0.5·0.5 of its offset
    const soa = mkSoa();
    applyMathPull(soa, { ops: vig, strength: 0.5, W, H });
    assert.equal(soa.x[1], 875);
  }
  {
    // still-pinned marks are exempt; the rest still pull
    const soa = mkSoa();
    const still = new Uint8Array([0, 1, 0, 0]);
    const undo = applyMathPull(soa, { ops: vig, strength: 1, W, H }, still);
    assert.equal(soa.x[1], 1000, 'the pinned edge mark does not move');
    assert.equal(soa.x[2], 500, 'the unpinned corner still pulls');
    undo();
    assert.deepEqual(soa.x, [500, 1000, 1000, 650]);
  }
  {
    // inactive shapes: no force op, no strength, degenerate frame, or nothing in the field's reach
    for (const args of [
      { ops: [{ kind: 'gain', params: { exposure: 1 } }], strength: 1, W, H },
      { ops: vig, strength: 0, W, H },
      { ops: vig, strength: Number.NaN, W, H },
      { ops: vig, strength: 1, W: 0, H },
      { ops: [], strength: 1, W, H },
      { ops: null, strength: 1, W, H },
    ]) {
      const soa = mkSoa();
      assert.strictEqual(applyMathPull(soa, args), null);
      assert.deepEqual(soa.x, [500, 1000, 1000, 650], 'an inactive pull never touches the SoA');
    }
    const calm = { n: 2, x: [500, 650], y: [350, 350] }; // centre + dead zone only
    assert.strictEqual(
      applyMathPull(calm, { ops: vig, strength: 1, W, H }),
      null,
      'nothing in reach: no undo, no move',
    );
    assert.deepEqual(calm.x, [500, 650]);
  }
  {
    // a chain's force ops compose in order, each at the position the previous left — and the
    // composed pull equals the two pulls applied one after another
    const weak = [{ kind: 'vignette', params: { amount: 0.5, roundness: 0 } }];
    const pair = [...weak, ...weak];
    const a = { n: 1, x: [900], y: [630] };
    const undoA = applyMathPull(a, { ops: pair, strength: 1, W, H });
    const b = { n: 1, x: [900], y: [630] };
    applyMathPull(b, { ops: weak, strength: 1, W, H });
    assert.ok(a.x[0] < b.x[0] && a.y[0] < b.y[0], 'the second vignette pulls again from the new position');
    const c = { n: 1, x: [900], y: [630] };
    const u1 = applyMathPull(c, { ops: weak, strength: 1, W, H });
    const u2 = applyMathPull(c, { ops: weak, strength: 1, W, H });
    assert.ok(near(a.x[0], c.x[0], 1e-12) && near(a.y[0], c.y[0], 1e-12), 'chain order = sequential application');
    u2();
    u1();
    undoA();
    assert.deepEqual(a.x, [900], 'one undo unwinds the whole chain pass');
  }
}

// 8. buildPlacements with a force chain: positions pull toward centre by the grounded amount,
//    colours/scales/alphas are the baseline's (vignette adds no tone), strength 0 is the
//    baseline value for value, and a cached second build does not compound the pull.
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
  const ops = [{ kind: 'vignette', params: { amount: 1, roundness: 0 } }];
  const on = buildPlacements({ ...base, dishMath: { ops, strength: 1 } }).items;
  assert.equal(on.length, off.length);
  let moved = 0;
  for (let k = 0; k < off.length; k++) {
    const f = mathVignetteFalloff({ amount: 1, roundness: 0 }, off[k].x / 1000, off[k].y / 700);
    assert.ok(near(on[k].x, 500 + (off[k].x - 500) * (1 - f), 1e-9), 'x pulled by the field at the base position');
    assert.ok(near(on[k].y, 350 + (off[k].y - 350) * (1 - f), 1e-9), 'y pulled by the field at the base position');
    assert.equal(on[k].color, off[k].color, 'colour untouched — force is position only');
    assert.equal(on[k].accent, off[k].accent);
    assert.equal(on[k].scale, off[k].scale);
    assert.equal(on[k].alpha, off[k].alpha);
    assert.equal(on[k].assetId, off[k].assetId);
    if (on[k].x !== off[k].x || on[k].y !== off[k].y) moved += 1;
  }
  assert.ok(moved > 0, 'the pull really moves marks');
  const rest = buildPlacements({ ...base, dishMath: { ops, strength: 0 } }).items;
  for (let k = 0; k < off.length; k++) {
    assert.equal(rest[k].x, off[k].x, 'strength 0: the baseline position, value for value');
    assert.equal(rest[k].y, off[k].y);
  }
  const cache = {};
  const first = buildPlacements({ ...base, cache, dishMath: { ops, strength: 1 } }).items;
  const second = buildPlacements({ ...base, cache, dishMath: { ops, strength: 1 } }).items;
  assert.deepEqual(
    second.map((i) => [i.x, i.y]),
    first.map((i) => [i.x, i.y]),
    'a pooled second build re-derives from the restored SoA — the pull never compounds',
  );
}

console.log('engine/dishMath.selfcheck: ok');
