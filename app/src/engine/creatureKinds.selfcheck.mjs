// creatureKinds.selfcheck.mjs — #2709 creatures slice 1: one shared creature-kind list.
//   node src/engine/creatureKinds.selfcheck.mjs
import assert from 'node:assert/strict';
import { CREATURE_KIND_VOCAB, isCreatureKind, kindsOfFamily, sceneCreatureKinds } from './creatureKinds.mjs';
import { CREATURE_FAMILIES } from '../curator/creatureCitizen.js';
import { CAST_KINDS } from './cast.js';
import { CULTURE_PLAN_MOTH, CULTURE_PLAN_DISH } from './cultureBody.mjs';
import { recipeFeatures, FEATURES_VERSION } from '../curator/recipeFeatures.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};
const crTile = 'user:cr-0123abcd';
const beastId = 'user:beast-0123abcd';

// Adding or removing a kind changes this pin: update it only with the ruling.
ok("the list is exactly Matt's three kinds, frozen; strandbeest and type are not creature kinds", () => {
  assert.deepEqual([...CREATURE_KIND_VOCAB], ['moth', 'dish', 'assembled']);
  assert.ok(Object.isFrozen(CREATURE_KIND_VOCAB));
  for (const k of CREATURE_KIND_VOCAB) assert.ok(isCreatureKind(k), k);
  for (const k of ['strandbeest', 'beast', 'type', 'robot', 'both', undefined]) assert.ok(!isCreatureKind(k), k);
  assert.ok(CAST_KINDS.includes('type'), 'the cast still names type — and this list must never take it');
});

ok('every citizen family option maps onto the live kinds', () => {
  for (const f of CREATURE_FAMILIES) for (const k of kindsOfFamily(f)) assert.ok(isCreatureKind(k), `${f}: ${k}`);
  assert.deepEqual(kindsOfFamily('both'), ['moth', 'dish']);
  assert.deepEqual(kindsOfFamily('moth'), ['moth']);
  assert.deepEqual(kindsOfFamily('dish'), ['dish']);
  assert.deepEqual(
    [CULTURE_PLAN_MOTH, CULTURE_PLAN_DISH],
    ['moth', 'dish'],
    'the culture body plans use the same strings',
  );
  assert.deepEqual(kindsOfFamily('nonsense'), ['moth', 'dish'], 'an unknown option reads as the default, both');
});

ok('a scene reads its allowed live families: default on, switch and family option respected', () => {
  assert.deepEqual(sceneCreatureKinds({}), ['moth', 'dish'], 'a recipe that never mentions the citizen reads enabled');
  assert.deepEqual(sceneCreatureKinds(undefined), ['moth', 'dish']);
  assert.deepEqual(sceneCreatureKinds({ assetOptions: { creature: { family: 'dish' } } }), ['dish']);
  assert.deepEqual(sceneCreatureKinds({ enabledAssets: { creature: false } }), []);
});

ok('assembled: an enabled WetLab creature tile, never a beast tile, never a disabled one', () => {
  const off = { creature: false };
  assert.deepEqual(sceneCreatureKinds({ enabledAssets: { ...off, [crTile]: true } }), ['assembled']);
  assert.deepEqual(sceneCreatureKinds({ enabledAssets: { ...off, [crTile]: false } }), []);
  assert.deepEqual(sceneCreatureKinds({ enabledAssets: { ...off, [beastId]: true } }), []);
  assert.deepEqual(sceneCreatureKinds({ enabledAssets: { [crTile]: true } }), ['moth', 'dish', 'assembled']);
});

ok('TASTE reads this list (the v5 batch, #2709): one cr_<kind> per kind, from the pool', () => {
  assert.equal(FEATURES_VERSION, 5);
  const num = recipeFeatures({ layoutParams: {}, assets: ['creature', crTile] }).num;
  for (const k of CREATURE_KIND_VOCAB) assert.equal(num[`cr_${k}`], 1, k);
  const off = recipeFeatures({ layoutParams: {} }).num;
  for (const k of CREATURE_KIND_VOCAB) assert.equal(off[`cr_${k}`], 0, `${k}: an unknown pool assumes nothing`);
});

console.log(`creatureKinds selfcheck: ${n} passed`);
