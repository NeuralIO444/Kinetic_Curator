// beastKinds.selfcheck.mjs — #2709 beasts slice 1: one shared beast-kind list.
//   node src/engine/beastKinds.selfcheck.mjs
import assert from 'node:assert/strict';
import { BEAST_KIND_VOCAB, isBeastKind, beastLegCount, sceneBeastKinds, sceneBeastLegCounts } from './beastKinds.mjs';
import { beastTile } from './beastTile.js';
import { wildTypeMeasures } from './jansenMeasures.js';
import { CULTURE_PLAN_STRANDBEEST } from './cultureBody.mjs';
import { recipeFeatures, FEATURES_VERSION } from '../curator/recipeFeatures.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};
const tile = (legCount) => beastTile({ ...wildTypeMeasures(), legCount });
const t8 = tile(8);
const t12 = tile(12);

// Adding a kind changes this pin: update it only with a ruling.
ok('beasts are one kind, strandbeest — the same string as the culture body plan', () => {
  assert.deepEqual([...BEAST_KIND_VOCAB], ['strandbeest']);
  assert.ok(Object.isFrozen(BEAST_KIND_VOCAB));
  assert.equal(CULTURE_PLAN_STRANDBEEST, BEAST_KIND_VOCAB[0]);
  for (const k of ['creature', 'assembled', 'moth', 'type', 'robot', undefined]) assert.ok(!isBeastKind(k), k);
});

ok('leg count reads from a beast tile, and only a beast tile', () => {
  assert.ok(t8 && t12, 'the wild type at 8 and 12 legs is not stillborn');
  assert.equal(beastLegCount(t8), 8);
  assert.equal(beastLegCount(t12), 12);
  assert.equal(beastLegCount({ id: 'user:cr-0123abcd', rig: { linkage: { measures: wildTypeMeasures() } } }), null);
  assert.equal(beastLegCount(null), null);
});

ok('a scene carries strandbeest only while an enabled beast tile stands', () => {
  assert.deepEqual(sceneBeastKinds({ enabledAssets: { [t8.id]: true } }), ['strandbeest']);
  assert.deepEqual(sceneBeastKinds({ enabledAssets: { [t8.id]: false } }), []);
  assert.deepEqual(sceneBeastKinds({ enabledAssets: { 'user:cr-0123abcd': true, creature: true } }), []);
  assert.deepEqual(sceneBeastKinds(undefined), []);
});

ok('leg counts follow the enabled tiles, in id order; a tile missing from the pool is skipped', () => {
  const input = { enabledAssets: { [t8.id]: true, [t12.id]: true } };
  const want = [t8, t12].sort((a, b) => (a.id < b.id ? -1 : 1)).map((t) => beastLegCount(t));
  assert.deepEqual(sceneBeastLegCounts(input, [t12, t8]), want);
  assert.deepEqual(sceneBeastLegCounts(input, [t8]), [8]);
  assert.deepEqual(sceneBeastLegCounts(input, undefined), []);
});

ok('TASTE reads this list (the v5 batch, #2709): beast_strandbeest and beast_legs', () => {
  assert.equal(FEATURES_VERSION, 5);
  const num = recipeFeatures({ layoutParams: {}, assets: [t12.id], content: { customAssets: [t12] } }).num;
  assert.equal(num.beast_strandbeest, 1);
  assert.equal(num.beast_legs, 1, '12 legs is the top of the ruled 6..12');
  const off = recipeFeatures({ layoutParams: {} }).num;
  assert.deepEqual([off.beast_strandbeest, off.beast_legs], [0, 0]);
});

console.log(`beastKinds selfcheck: ${n} passed`);
