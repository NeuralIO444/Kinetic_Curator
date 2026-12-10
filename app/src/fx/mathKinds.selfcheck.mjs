// mathKinds.selfcheck.mjs — #2709 math slice 1: one shared math-op list.
//   node src/fx/mathKinds.selfcheck.mjs
import assert from 'node:assert/strict';
import { MATH_KIND_VOCAB, isMathKind, sceneMathLayers, sceneMathKinds } from './mathKinds.mjs';
import { MATH_OP_KINDS } from './mathFilters.js';
import { FX_KIND_VOCAB } from './fxKinds.mjs';
import { recipeFeatures, FEATURES_VERSION } from '../curator/recipeFeatures.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};
const mt = (kinds, over) => ({
  id: 'mt1',
  type: 'math',
  visible: true,
  effects: kinds.map((kind) => ({ kind, params: {} })),
  ...over,
});
const content = { id: 'kc0', type: 'content', visible: true };

// Adding or removing an op changes this pin: update it only with the catalog itself.
ok('the list is exactly the 12 ops, and it IS the catalog list (not a copy)', () => {
  assert.deepEqual(
    [...MATH_KIND_VOCAB],
    'gain lift contrast saturate threshold quantize knee tempTint vignette channelMix hueRotate levelsFixed'.split(' '),
  );
  assert.equal(MATH_KIND_VOCAB, MATH_OP_KINDS);
  for (const k of MATH_KIND_VOCAB) assert.ok(isMathKind(k), k);
  for (const k of ['slice', 'type', 'QUILT', undefined]) assert.ok(!isMathKind(k), k);
});

ok('math ops and FX kinds never overlap: a scene reads each from its own track type', () => {
  for (const k of MATH_KIND_VOCAB) assert.ok(!FX_KIND_VOCAB.includes(k), k);
  const fx = { id: 'fx1', type: 'fx', visible: true, effects: [{ kind: 'gain', params: {} }] };
  assert.deepEqual(sceneMathKinds([content, fx]), [], 'an FX track is not a math track');
});

ok('a scene reads its visible math ops, unique and in vocabulary order; unknown ops are dropped', () => {
  assert.deepEqual(sceneMathKinds([content, mt(['hueRotate', 'gain', 'nonsense', 'gain'])]), ['gain', 'hueRotate']);
  assert.deepEqual(sceneMathKinds([content, mt(['gain'], { visible: false })]), []);
  assert.deepEqual(sceneMathKinds([content, mt(['nonsense'])]), []);
  assert.deepEqual(sceneMathKinds(undefined), []);
  const [layer] = sceneMathLayers([content, mt(['gain'])]);
  assert.equal(layer.type, 'math');
  assert.equal(layer.effects[0].kind, 'gain');
  assert.ok(Number.isFinite(layer.effects[0].params.exposure), 'params come back sanitized to catalog defaults');
});

ok('TASTE reads this list (the v5 batch, #2709): one math_<op> per op, present and absent', () => {
  assert.equal(FEATURES_VERSION, 5);
  const num = recipeFeatures({ layers: [content, mt(['gain'])] }).num;
  for (const k of MATH_KIND_VOCAB) assert.equal(num[`math_${k}`], k === 'gain' ? 1 : 0, k);
});

console.log(`mathKinds selfcheck: ${n} passed`);
