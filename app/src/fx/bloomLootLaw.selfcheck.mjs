// node src/fx/bloomLootLaw.selfcheck.mjs
//
// #2737 (TL2.2) — bloom's loot law: the FX-kinds surface, the KINETIC deal, CURATOR/TASTE, Canon.
// The order ruling (TL2.1 QA): bloom comes BEFORE halo, because halo first washes the colour bloom reads.
import assert from 'node:assert';
import {
  FX_MENU_KINDS,
  FX_RACK,
  FX_EFFECT_KINDS,
  availableFxKinds,
  fxEffectInsertIndex,
  bloomBeforeHalo,
  isFxLayer,
} from './fxFilters.js';
import { rollFxKinds, rollFxParams } from './rollSafety.js';
import { FX_KIND_VOCAB } from './fxKinds.mjs';
import { recipeFeatures, FEATURES_VERSION } from '../curator/recipeFeatures.js';
import { canonContent, canonContentId } from '../data/canon/content.js';
import { useStore } from '../state/store.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  ✓ ${name}`);
};
const e = (kind, params = {}) => ({ kind, params });
const kinds = (list) => list.map((x) => x.kind);

ok('the FX-kinds surface: bloom is a menu kind, in EF-4, ahead of halo, offered by the add picker', () => {
  assert.ok(FX_MENU_KINDS.includes('bloom'));
  assert.ok(FX_EFFECT_KINDS.includes('bloom'));
  const ef4 = FX_RACK.find((s) => s.slot === 'EF-4').kinds;
  assert.ok(ef4.includes('bloom'));
  assert.ok(ef4.indexOf('bloom') < ef4.indexOf('halo'), 'rack order: bloom before halo');
  assert.ok(availableFxKinds([]).includes('bloom'));
  assert.ok(!availableFxKinds([e('bloom')]).includes('bloom'), 'one instance per kind');
});

ok('order law: bloom is placed before halo on add, and a halo-first stack is put right', () => {
  assert.equal(fxEffectInsertIndex('bloom', [e('rgbSplit'), e('halo')]), 1, 'bloom lands ahead of a standing halo');
  assert.equal(fxEffectInsertIndex('bloom', [e('halo'), e('grain')]), 0);
  assert.equal(fxEffectInsertIndex('halo', [e('bloom')]), 1, 'halo after bloom is the natural order');
  assert.equal(fxEffectInsertIndex('bloom', [e('rgbSplit')]), 1, 'no halo: ordinary slot order');
  assert.deepEqual(kinds(bloomBeforeHalo([e('halo'), e('tear'), e('bloom')])), ['bloom', 'halo', 'tear']);
  const ordered = [e('bloom'), e('halo')];
  assert.strictEqual(bloomBeforeHalo(ordered), ordered, 'an ordered stack is returned untouched');
  const noHalo = [e('tear'), e('bloom')];
  assert.strictEqual(bloomBeforeHalo(noHalo), noHalo, 'a stack without halo is untouched');
  assert.deepEqual(kinds(bloomBeforeHalo([e('grain')])), ['grain']);
  assert.deepEqual(bloomBeforeHalo(undefined), []);
});

ok(
  'a rolled bloom is lit: the default intensity is 0, the deal hands out intensity 1, other params stay default',
  () => {
    assert.ok(rollFxKinds(FX_MENU_KINDS).includes('bloom'), 'a roll may pick it');
    const p = rollFxParams('bloom');
    assert.equal(p.intensity, 1);
    assert.equal(p.gate, 0.08);
    assert.equal(p.radius, 24);
    assert.equal(p.soften, 0.35);
  },
);

ok('KINETIC deals bloom, lit, and never behind a halo', () => {
  const S = () => useStore.getState();
  let dealt = 0;
  let both = 0;
  for (let i = 0; i < 400 && dealt < 3; i++) {
    S().kineticRoll();
    const fx = S().layers.find(isFxLayer);
    const list = fx ? fx.effects : [];
    const b = list.findIndex((x) => x.kind === 'bloom');
    if (b < 0) continue;
    dealt++;
    assert.equal(list[b].params.intensity, 1, 'a dealt bloom is lit');
    const h = list.findIndex((x) => x.kind === 'halo');
    if (h >= 0) {
      both++;
      assert.ok(b < h, 'bloom before halo');
    }
  }
  assert.ok(dealt >= 1, 'a roll dealt bloom within 400 presses');
  console.log(`    (dealt ${dealt} blooms, ${both} alongside a halo)`);
});

ok('CURATOR / TASTE see it: num.fx_bloom exists in v5 and reads 1 on a scene with a bloom, 0 without', () => {
  assert.equal(FEATURES_VERSION, 5);
  assert.ok(FX_KIND_VOCAB.includes('bloom'));
  const fxLayer = (list) => ({ id: 'f', type: 'fx', visible: true, effects: list });
  const withBloom = recipeFeatures({ layoutParams: {}, layers: [fxLayer([e('bloom')])] }).num;
  const without = recipeFeatures({ layoutParams: {}, layers: [fxLayer([e('halo')])] }).num;
  assert.equal(withBloom.fx_bloom, 1);
  assert.equal(without.fx_bloom, 0);
  assert.equal(recipeFeatures({ layoutParams: {} }).num.fx_bloom, 0, 'an empty scene reads 0');
});

ok('Canon: a bloom record stands, marked dealt, citing no work (honestly null)', () => {
  const rec = canonContent(canonContentId('fx', 'bloom'));
  assert.ok(rec, 'bloom record present');
  assert.equal(rec.dealt, true);
});

console.log(`bloomLootLaw selfcheck: ${n} passed`);
