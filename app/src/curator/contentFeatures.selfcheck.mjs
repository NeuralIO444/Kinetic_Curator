// contentFeatures.selfcheck.mjs — #2709 / #2707: the batched TASTE features (v5, one bump for one retrain).
//   node src/curator/contentFeatures.selfcheck.mjs
//
// Pins: the key set is read from the five shared lists (never a copy) and stays v5; every family reads present and
// absent; the beast's legs scale over the ruled 6..12; keeps record and carry what TASTE reads; legacy keeps read
// zeros, never invented facts; persona and cost heads stay content-free; a live CURATE pick weighs the standing
// scene; pattern keeps teach TASTE while DAVIS's pull still never learns from them.
import assert from 'node:assert/strict';
import {
  CONTENT_NUMERIC_KEYS,
  BEAST_LEGS_KEY,
  contentNumerics,
  contentKindOfNumeric,
  withoutContentNumerics,
  sceneInputs,
  sceneTrackLayers,
  keptPool,
  sanitizeKeptPool,
  keptScene,
  liveScene,
} from './contentFeatures.mjs';
import { FX_KIND_VOCAB } from '../fx/fxKinds.mjs';
import { PATTERN_TASTE_KINDS } from '../pattern/patternKinds.mjs';
import { CREATURE_KIND_VOCAB } from '../engine/creatureKinds.mjs';
import { BEAST_KIND_VOCAB } from '../engine/beastKinds.mjs';
import { MATH_KIND_VOCAB } from '../fx/mathKinds.mjs';
import { TRAIL_KIND_VOCAB } from '../engine/trailKinds.mjs';
import { recipeFeatures, FEATURES_VERSION } from './recipeFeatures.js';
import { XGB_HEAD_KIND, scoreLayout, explainTreeScore, treeFeatureNames, makeMlxCurator } from './tasteHead.js';
import { decisionFeatureNames } from './decisionFeatures.mjs';
import { pickCurated } from './curate.js';
import { ledgerRow } from './tasteLedger.js';
import { pullKeeps } from './director.js';
import { hitsFromFavorites } from '../state/hitsExport.js';
import { captureFavorite, sanitizeFavorite } from '../state/slices/davisSlice.js';
import { beastTile, dealBeastMeasures } from '../engine/beastTile.js';
import { defaultPattern } from '../state/patternTrack.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};

const content = { id: 'kc0', type: 'content', visible: true };
const pattern = (mode) => ({ id: `pt-${mode}`, type: 'pattern', visible: true, pattern: defaultPattern(mode, 3) });
const math = (op) => ({ id: `mt-${op}`, type: 'math', visible: true, effects: [{ kind: op, params: {} }] });
const fx = (kind) => ({ id: `fx-${kind}`, type: 'fx', visible: true, effects: [{ kind, params: {} }] });
const beasts = [0, 1, 2, 3].map((i) => beastTile(dealBeastMeasures(5, i))).filter(Boolean);
const legsOf = (t) => t.rig.linkage.measures.legCount;

ok('one bump: v5, and the key set is read from the six shared lists in order', () => {
  assert.equal(FEATURES_VERSION, 5);
  const want = [
    ...FX_KIND_VOCAB.map((k) => `fx_${k}`),
    ...PATTERN_TASTE_KINDS.map((k) => `pt_${k}`),
    ...CREATURE_KIND_VOCAB.map((k) => `cr_${k}`),
    ...BEAST_KIND_VOCAB.map((k) => `beast_${k}`),
    BEAST_LEGS_KEY,
    ...MATH_KIND_VOCAB.map((k) => `math_${k}`),
    ...TRAIL_KIND_VOCAB.map((k) => `trail_${k}`), // teamLab TL4.4 (#2745): registered in the same v5 batch
  ];
  assert.deepEqual([...CONTENT_NUMERIC_KEYS], want);
  assert.equal(want.length, 20 + 7 + 3 + 1 + 1 + 12 + 1);
  const num = recipeFeatures({ layoutParams: {} }).num;
  for (const k of want) assert.equal(num[k], 0, `${k} reads 0 on an empty scene`);
  assert.ok(!CONTENT_NUMERIC_KEYS.some((k) => /type/i.test(k)), 'type is never a content numeric');
});

ok('patterns and math read present and absent from the stack (hidden tracks do not count)', () => {
  const num = contentNumerics({
    layers: [content, pattern('QUILT'), math('gain'), { ...pattern('TIDES'), visible: false }],
  });
  assert.equal(num.pt_QUILT, 1);
  assert.equal(num.pt_TIDES, 0);
  assert.equal(num.math_gain, 1);
  assert.equal(num.math_hueRotate, 0);
  assert.equal(num.fx_slice, 0);
  assert.equal(contentNumerics({ layers: [content, fx('slice')] }).fx_slice, 1, "#2707's effects are unchanged");
});

ok('creatures read from the pool: family option, switch, and assembled tiles', () => {
  const on = (enabledAssets, family) =>
    contentNumerics({ enabledAssets, assetOptions: family ? { creature: { family } } : undefined });
  assert.deepEqual([on({ creature: true }).cr_moth, on({ creature: true }).cr_dish], [1, 1]);
  assert.deepEqual([on({ creature: true }, 'dish').cr_moth, on({ creature: true }, 'dish').cr_dish], [0, 1]);
  assert.equal(on({ creature: false }).cr_moth, 0);
  assert.equal(on({ creature: false, 'user:cr-0123abcd': true }).cr_assembled, 1);
  assert.equal(contentNumerics({}).cr_moth, 0, 'an unknown pool assumes nothing');
});

ok('beasts: presence from an enabled tile, legs scaled over 6..12 as the mean of the standing beasts', () => {
  assert.ok(beasts.length >= 2);
  const [a, b] = beasts;
  const one = contentNumerics({ enabledAssets: { [a.id]: true }, customAssets: beasts });
  assert.equal(one.beast_strandbeest, 1);
  assert.equal(one.beast_legs, +((legsOf(a) - 6) / 6).toFixed(4));
  const two = contentNumerics({ enabledAssets: { [a.id]: true, [b.id]: true }, customAssets: beasts });
  assert.equal(two.beast_legs, +(((legsOf(a) + legsOf(b)) / 2 - 6) / 6).toFixed(4));
  assert.equal(contentNumerics({ beastLegs: [6], enabledAssets: { [a.id]: true } }).beast_legs, 0);
  assert.equal(contentNumerics({ beastLegs: [12], enabledAssets: { [a.id]: true } }).beast_legs, 1);
  const off = contentNumerics({ enabledAssets: { [a.id]: false }, customAssets: beasts, beastLegs: [12] });
  assert.deepEqual([off.beast_strandbeest, off.beast_legs], [0, 0], 'legs never read without a standing beast');
});

ok('persona and cost heads stay content-free; every content key names its family', () => {
  for (const k of CONTENT_NUMERIC_KEYS) assert.ok(contentKindOfNumeric(k), k);
  assert.equal(contentKindOfNumeric('count'), null);
  assert.ok(!decisionFeatureNames().some((f) => CONTENT_NUMERIC_KEYS.some((k) => f.endsWith(`.${k}`))));
  assert.deepEqual(Object.keys(withoutContentNumerics({ count: 0.5, pt_QUILT: 1, beast_legs: 0.3 })), ['count']);
});

ok('a tree head weighs a pattern, and says so; a live CURATE pick hands it the standing scene', () => {
  const features = treeFeatureNames();
  for (const k of CONTENT_NUMERIC_KEYS) assert.ok(features.includes(`num.${k}`), k);
  const f = (name) => features.indexOf(name);
  const byCount = (below, above) => ({ f: f('num.count'), op: '<', v: 0.5, y: { leaf: below }, n: { leaf: above } });
  const tree = {
    kind: XGB_HEAD_KIND,
    features,
    baseScore: 0,
    fidelity: 1,
    trees: [{ f: f('num.pt_QUILT'), op: '<', v: 0.5, y: byCount(-1, 1), n: byCount(1, -1) }],
  };
  const quilt = [content, pattern('QUILT')];
  assert.equal(explainTreeScore(tree, { count: 600 }, quilt).clause.split(' · ')[0], 'quilt pattern');
  const curator = makeMlxCurator({ head: tree });
  const cands = () => [{ count: 30 }, { count: 600 }];
  const state = { layers: quilt, enabledAssets: {}, assetOptions: {}, customAssets: [] };
  assert.equal(
    pickCurated(cands(), curator, () => 0, { refine: true, scene: liveScene({ ...state, layers: [content] }) }).index,
    1,
  );
  assert.equal(pickCurated(cands(), curator, () => 0, { refine: true, scene: liveScene(state) }).index, 0);
  // #2707's bare-stack call shape still reads
  assert.ok(scoreLayout(tree, { count: 30 }, quilt) > scoreLayout(tree, { count: 30 }, [content]));
});

ok('a keep records its family option and its beasts, and a stored record trusts them no further', () => {
  const [a] = beasts;
  const state = {
    enabledAssets: { creature: true, [a.id]: true },
    assetOptions: { creature: { family: 'moth' } },
    customAssets: beasts,
  };
  assert.deepEqual(keptPool(state), { creatureFamily: 'moth', beasts: [a.rig.linkage.measures] });
  assert.deepEqual(keptPool({ enabledAssets: { creature: true } }), {}, 'the default family is not recorded');
  assert.deepEqual(keptPool({ ...state, enabledAssets: { creature: false } }), {});
  assert.deepEqual(sanitizeKeptPool({ creatureFamily: 'robots', beasts: [null, { nonsense: 1 }] }), {});
});

ok('a captured keep carries its pool facts through sanitize, the ledger and HITS, with all its tracks', () => {
  const [a] = beasts;
  const layers = [pattern('GLYPH'), content, fx('tear'), math('contrast')]; // the fixed strata order (#2038)
  const state = {
    seed: 9,
    seedOffsets: {},
    layoutParams: { count: 120 },
    paletteId: 'praystation',
    layers,
    activeLayerId: 'kc0',
    layerSnapshots: {},
    enabledAssets: { creature: true, [a.id]: true },
    assetOptions: { creature: { family: 'dish' } },
    customAssets: beasts,
  };
  const fav = captureFavorite(state, 'praystation');
  assert.equal(fav.config.creatureFamily, 'dish', 'capture records the family option');
  assert.deepEqual(fav.config.beasts, [a.rig.linkage.measures], 'and the enabled beasts');
  const rec = sanitizeFavorite({ ...fav, timestamp: '2026-12-09T00:00:00.000Z' }); // the stored record
  assert.equal(rec.config.creatureFamily, 'dish');
  assert.equal(rec.config.beasts.length, 1);
  const row = ledgerRow(rec);
  assert.deepEqual(
    row.recipe.trackLayers.map((l) => l.type),
    ['pattern', 'fx', 'math'],
    'every track, in stack order: a pattern keep teaches TASTE',
  );
  assert.equal(row.recipe.creatureFamily, 'dish');
  assert.equal(row.recipe.beasts[0].legCount, legsOf(a));
  const [hit] = hitsFromFavorites([rec]);
  const num = hit.features.num;
  assert.deepEqual(
    [num.pt_GLYPH, num.math_contrast, num.fx_tear, num.cr_dish, num.cr_moth, num.beast_strandbeest],
    [1, 1, 1, 1, 0, 1],
  );
  assert.equal(num.beast_legs, +((legsOf(a) - 6) / 6).toFixed(4));
  const scene = keptScene({ ...row.recipe, layers: row.recipe.trackLayers });
  assert.deepEqual(
    contentNumerics(scene),
    Object.fromEntries(CONTENT_NUMERIC_KEYS.map((k) => [k, num[k]])),
    'the ledger row reads the same content as the HITS row',
  );
});

ok('older keeps train without the new facts: zeros, never invented', () => {
  const legacy = {
    seed: 3,
    timestamp: 't',
    config: { layout: {}, palette: { id: 'x' }, assets: ['creature', beasts[0].id] },
  };
  const [hit] = hitsFromFavorites([legacy]);
  assert.equal(hit.features.num.cr_moth, 1, 'the cast still says the citizen is on (default family)');
  assert.equal(hit.features.num.beast_strandbeest, 1, 'the cast names the beast');
  assert.equal(hit.features.num.beast_legs, 0, 'its legs were never recorded, so none are invented');
  assert.equal(hit.features.num.pt_QUILT, 0, 'no stack, no patterns');
  assert.ok(!('beasts' in hit) && !('creatureFamily' in hit));
});

ok("DAVIS's pull still never learns from a pattern keep (Matt's standing exclusion)", () => {
  const plain = { seed: 1, stack: { l: [content] } };
  const withPattern = { seed: 2, stack: { l: [content, pattern('QUILT')] } };
  assert.deepEqual(pullKeeps([plain, withPattern]), [plain]);
  assert.deepEqual(
    sceneTrackLayers(withPattern.stack.l).map((l) => l.type),
    ['pattern'],
    'while TASTE sees it',
  );
});

// ── teamLab TL4.4 (#2745): the trail is the sixth family, one kind, registered into the same v5 batch ──────────
ok('trail_line reads the TRAILS dial: > 0 is 1; absent, 0, negative and junk are 0 — a one-kind presence', () => {
  assert.deepEqual([...TRAIL_KIND_VOCAB], ['line']);
  assert.ok(CONTENT_NUMERIC_KEYS.includes('trail_line'));
  assert.deepEqual(contentKindOfNumeric('trail_line'), { family: 'trail', kind: 'line' });
  const at = (trails) => recipeFeatures({ layoutParams: trails === undefined ? {} : { trails } }).num.trail_line;
  assert.equal(at(undefined), 0, 'absent = off');
  assert.equal(at(0), 0);
  assert.equal(at(-0.5), 0);
  assert.equal(at('junk'), 0, 'a non-number is off');
  assert.equal(at(NaN), 0);
  assert.equal(at(0.25), 1);
  assert.equal(at(1), 1);
  assert.equal(contentNumerics({ trails: 0.55 }).trail_line, 1, 'the scene shape reads it too');
  assert.equal(contentNumerics({}).trail_line, 0);
});

ok('the live scene and a scene argument carry the dial; the persona and cost heads still never see it', () => {
  assert.equal(liveScene({ layoutParams: { trails: 0.4 } }).trails, 0.4);
  assert.equal(contentNumerics(liveScene({ layoutParams: { trails: 0.4 } })).trail_line, 1);
  assert.equal(contentNumerics(liveScene({ layoutParams: {} })).trail_line, 0);
  assert.equal(sceneInputs({ trails: 0.4 }).content.trails, 0.4);
  const num = { fx_halo: 1, trail_line: 1, scaleMid: 0.5 };
  assert.deepEqual(withoutContentNumerics(num), { scaleMid: 0.5 });
});

ok('TRAILS off leaves every other numeric exactly as it was: only the one new key, 0, is added', () => {
  const lp = { count: 40 };
  const a = recipeFeatures({ layoutParams: lp }).num;
  const { trail_line, ...rest } = a;
  assert.equal(trail_line, 0);
  const on = recipeFeatures({ layoutParams: { ...lp, trails: 0.55 } }).num;
  const { trail_line: t1, ...rest2 } = on;
  assert.equal(t1, 1);
  assert.deepEqual(rest2, rest, 'raising TRAILS moves no other feature');
  assert.equal(Object.keys(a).at(-1), 'trail_line', 'the new key joins last: no existing key moves');
});

console.log(`contentFeatures selfcheck: ${n} passed`);
