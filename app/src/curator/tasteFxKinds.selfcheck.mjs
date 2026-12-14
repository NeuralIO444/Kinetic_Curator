// tasteFxKinds.selfcheck.mjs — #2707 slice 1: TASTE sees which effects a scene carries.
//   node src/curator/tasteFxKinds.selfcheck.mjs
import assert from 'node:assert/strict';
import { FX_KIND_VOCAB, sceneFxKinds, sceneFxLayers } from '../fx/fxKinds.mjs';
import { FX_MENU_KINDS } from '../fx/fxFilters.js';
import { recipeFeatures, FEATURES_VERSION } from './recipeFeatures.js';
import { XGB_HEAD_KIND, scoreLayout, explainTreeScore, treeFeatureNames, makeMlxCurator } from './tasteHead.js';
import { decisionFeatureNames } from './decisionFeatures.mjs';
import { pickCurated } from './curate.js';
import { ledgerRow, isLedgerRow } from './tasteLedger.js';
import { hitsFromFavorites } from '../state/hitsExport.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};
const fxLayer = (kinds, over) => ({
  id: 'fx1',
  type: 'fx',
  visible: true,
  effects: kinds.map((kind) => ({ kind, params: {} })),
  ...over,
});
const content = { id: 'kc0', type: 'content', visible: true };
const withSlice = [content, fxLayer(['slice'])];

ok('one vocabulary: every dealt kind is in it, and a scene reads only its visible, known effects', () => {
  for (const k of FX_MENU_KINDS) assert.ok(FX_KIND_VOCAB.includes(k), k);
  assert.deepEqual(sceneFxKinds([content, fxLayer(['slice', 'nonsense', 'tear'])]).sort(), ['slice', 'tear']);
  assert.deepEqual(sceneFxKinds([content, fxLayer(['slice'], { visible: false })]), []);
  assert.deepEqual(sceneFxKinds(undefined), []);
});

// Adding or removing a kind changes TASTE's feature keys: bump FEATURES_VERSION with it, then update this list.
ok('the v5 key set is pinned to the vocabulary', () => {
  assert.equal(FEATURES_VERSION, 5);
  assert.deepEqual(
    [...FX_KIND_VOCAB].sort(),
    (
      'bloom displace dither edge feedbackWarp grade gradientMap grain halo haze invert posterize rgbSplit riso ' +
      'scanlines sharpen slice solarize stipple tear'
    ).split(' '),
  );
});

ok('features carry one 0/1 per kind, present and absent', () => {
  const on = recipeFeatures({ layers: withSlice }).num;
  const off = recipeFeatures({ layers: [content] }).num;
  for (const k of FX_KIND_VOCAB) {
    assert.equal(on[`fx_${k}`], k === 'slice' ? 1 : 0, k);
    assert.equal(off[`fx_${k}`], 0, k);
  }
});

ok('both head shapes can weigh a kind; the persona universe does not move', () => {
  const linear = { terms: {}, num: { fx_slice: 2 }, bias: 0, fidelity: 1 };
  assert.equal(scoreLayout(linear, {}, withSlice) - scoreLayout(linear, {}, [content]), 2);
  const features = treeFeatureNames();
  assert.ok(features.includes('num.fx_slice'));
  const tree = {
    kind: XGB_HEAD_KIND,
    features,
    baseScore: 0,
    fidelity: 1,
    trees: [{ f: features.indexOf('num.fx_slice'), op: '<', v: 0.5, y: { leaf: -1 }, n: { leaf: 1 } }],
  };
  assert.ok(scoreLayout(tree, {}, withSlice) > scoreLayout(tree, {}, [content]));
  assert.equal(explainTreeScore(tree, {}, withSlice).clause, 'slicer');
  assert.equal(explainTreeScore(tree, {}, [content]).clause, 'no slicer');
  assert.ok(!decisionFeatureNames().some((f) => f.includes('fx_')));
});

ok('a CURATE pick hands the standing stack to the trained curator', () => {
  const tree = {
    kind: XGB_HEAD_KIND,
    features: treeFeatureNames(),
    baseScore: 0,
    fidelity: 1,
    trees: [],
  };
  const f = (name) => tree.features.indexOf(name);
  // effects off: the second candidate wins; with the Slicer standing, the first does
  const byCount = (below, above) => ({ f: f('num.count'), op: '<', v: 0.5, y: { leaf: below }, n: { leaf: above } });
  tree.trees = [{ f: f('num.fx_slice'), op: '<', v: 0.5, y: byCount(-1, 1), n: byCount(1, -1) }];
  const curator = makeMlxCurator({ head: tree });
  const candidates = () => [{ count: 30 }, { count: 600 }];
  assert.equal(pickCurated(candidates(), curator, () => 0, { refine: true, layers: [content] }).index, 1);
  assert.equal(pickCurated(candidates(), curator, () => 0, { refine: true, layers: withSlice }).index, 0);
});

ok('keeps record their effects: ledger rows and HITS rows, including a keep with none', () => {
  const keep = (layers) => ({
    seed: 7,
    timestamp: '2026-12-08T00:00:00.000Z',
    ...(layers ? { stack: { l: layers, a: 'kc0', n: {} } } : {}),
    config: { layout: {}, palette: { id: 'praystation' } },
  });
  const row = ledgerRow(keep(withSlice));
  assert.ok(isLedgerRow(row));
  assert.deepEqual(row.recipe.fxLayers, sceneFxLayers(withSlice));
  assert.deepEqual(ledgerRow(keep()).recipe.fxLayers, []);
  const [hit] = hitsFromFavorites([keep(withSlice)]);
  assert.equal(hit.features.num.fx_slice, 1);
  assert.deepEqual(hit.fxLayers, sceneFxLayers(withSlice));
});

console.log(`tasteFxKinds selfcheck: ${n} passed`);
