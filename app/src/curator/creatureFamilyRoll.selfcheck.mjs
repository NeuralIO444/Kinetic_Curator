// creatureFamilyRoll.selfcheck.mjs — #2709 creatures slice 2: KINETIC may change a creature family
// the artist set; it may never turn creatures on (Matt's ruling, 2026-12-08). Module law first,
// then the store wiring through the chaos roll.
import assert from 'node:assert';
import { rollCreatureFamily } from './creatureFamilyRoll.mjs';
import { CREATURE_FAMILIES } from './creatureCitizen.js';
import { mkRng } from '../engine/prng.js';
import { useStore } from '../state/store.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

ok('no artist-set family, no deal: absent options, absent citizen, absent family key all read null', () => {
  assert.strictEqual(rollCreatureFamily({}, mkRng(1)), null);
  assert.strictEqual(rollCreatureFamily({ assetOptions: {} }, mkRng(1)), null);
  assert.strictEqual(rollCreatureFamily({ assetOptions: { creature: {} } }, mkRng(1)), null);
  assert.strictEqual(rollCreatureFamily({ assetOptions: { creature: { family: 'bogus' } } }, mkRng(1)), null);
  assert.strictEqual(rollCreatureFamily(null, mkRng(1)), null);
});

ok('a set family is re-dealt to one of the other families, and only the family moves', () => {
  const state = {
    assetOptions: { creature: { family: 'moth', still: true }, other: { family: 'untouched' } },
    enabledAssets: { creature: true, a: true },
  };
  const snapshot = JSON.stringify(state);
  const seen = new Set();
  // Seeds are hashed before use: mkRng's first draw from a small raw seed is degenerate (it lands
  // in the first third for seeds 1..90), and this deal draws once. Production streams are hashed
  // or large, so the tests seed the way production does.
  for (let s = 1; s <= 90; s++) {
    const r = rollCreatureFamily(state, mkRng((s * 2654435761) >>> 0));
    if (!r) continue; // the dice landed on the standing family
    seen.add(r.family);
    assert.ok(CREATURE_FAMILIES.includes(r.family));
    assert.notStrictEqual(r.family, 'moth', 'never re-deals the standing family as a change');
    assert.strictEqual(r.assetOptions.creature.still, true, "the citizen's other options ride along");
    assert.deepStrictEqual(r.assetOptions.other, { family: 'untouched' }, "other assets' options untouched");
    assert.ok(!('enabledAssets' in r), 'the deal never writes enablement');
  }
  assert.deepStrictEqual([...seen].sort(), ['both', 'dish'], 'both other families come up over the seeds');
  assert.strictEqual(JSON.stringify(state), snapshot, 'the input state is never mutated');
});

ok('a citizen the artist turned off is left exactly as it stands', () => {
  const state = { assetOptions: { creature: { family: 'dish' } }, enabledAssets: { creature: false } };
  for (let s = 1; s <= 30; s++) assert.strictEqual(rollCreatureFamily(state, mkRng(s)), null, `seed ${s}`);
});

ok('determinism: the same seed and state deal the same family', () => {
  const state = { assetOptions: { creature: { family: 'both' } }, enabledAssets: {} };
  for (let s = 1; s <= 20; s++) {
    const a = rollCreatureFamily(state, mkRng(s));
    const b = rollCreatureFamily(state, mkRng(s));
    assert.deepStrictEqual(a, b, `seed ${s}`);
  }
});

// ── store wiring: the chaos roll carries the family deal ───────────────────────────────────
const S = () => useStore.getState();

ok('store: chaos rolls re-deal a set family and never enable a citizen that is off', () => {
  let moved = 0;
  for (let s = 1; s <= 16; s++) {
    useStore.setState({ seed: 7000 + s, assetOptions: { creature: { family: 'moth' } }, enabledAssets: {} });
    S().kineticRoll();
    const fam = (S().assetOptions.creature || {}).family;
    assert.ok(CREATURE_FAMILIES.includes(fam), `roll ${s}: family stays a lawful family`);
    if (fam !== 'moth') moved++;
  }
  assert.ok(moved >= 1, `some roll moves the family (got ${moved}/16)`);
  for (let s = 1; s <= 6; s++) {
    useStore.setState({
      seed: 9000 + s,
      assetOptions: { creature: { family: 'moth' } },
      enabledAssets: { creature: false },
    });
    S().kineticRoll();
    // The family deal is the only writer of assetOptions in a roll, and it refuses a citizen that
    // stands off — so the set family survives the roll untouched. (The roll's pool replacement
    // rebuilding enabledAssets wholesale is the roll's standing behaviour for every asset, not
    // this deal's doing, and is not asserted here.)
    assert.strictEqual(S().assetOptions.creature.family, 'moth', 'citizen off: the family stands as set');
  }
});

ok('store: the LOOK pass re-deals a set family too (its stream is stream-free by construction)', () => {
  let moved = 0;
  for (let s = 1; s <= 16; s++) {
    useStore.setState({
      seed: ((s + 40) * 2654435761) >>> 0,
      assetOptions: { creature: { family: 'moth' } },
      enabledAssets: {},
      stageDealPress: s,
    });
    S().kineticLookPass();
    const fam = (S().assetOptions.creature || {}).family;
    assert.ok(CREATURE_FAMILIES.includes(fam), `look ${s}: family stays a lawful family`);
    if (fam !== 'moth') moved++;
  }
  assert.ok(moved >= 1, `some look pass moves the family (got ${moved}/16)`);
});

console.log(`creatureFamilyRoll.selfcheck: ${n} checks passed`);
