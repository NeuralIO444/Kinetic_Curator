// node src/state/seasonDial.selfcheck.mjs
// teamLab TL7.2 (#2750) — the SET dial in the store, the project and a recipe; and the content lean where the pool is dealt.
//   1..5   the dial: default off, one undo step, saved as a scene field only while on, carried by a recipe, restarted by a load
//   6..9   the deal: no lean is the old deal draw for draw; a lean favours the standing chapter, bans nothing, throws the same dice
//   10     the real KINETIC presses: the arc lands no chapter, the performer's press does
import assert from 'node:assert/strict';
import { useStore } from './store.js';
import { serializeProject, parseProject, sceneOf, DOC_FIELD_CLASS } from './projectDocument.js';
import { PROJECT_STATE_KEYS } from './projectWatch.mjs';
import { SCENE_BLOCK_KEYS } from './recipeSceneKeys.js';
import { recipeFieldsFromState } from './recipeLive.js';
import { encodeRecipeUrl, decodeRecipeUrl } from './recipeUrls.js';
import { recipeToProjectDoc, recipeApplyOptions } from './recipes.js';
import { dealKitTriad, dealMixedPool, dealPoolFor, kitDescriptors, leanById } from './rollPool.mjs';
import { ASSETS } from '../data/assets/index.js';
import { mkRng } from '../engine/prng.js';
import { CHAPTERS, chapterAssets, chapterById, dealableAssetRecords } from '../data/chapters.js';
import { seasonDealLean, seasonInput, standingSeason } from '../engine/seasonArc.mjs';
import { NO_SEASON, SET_MINUTES } from '../engine/seasons.mjs';

const S = () => useStore.getState();
const fresh = () => useStore.setState(useStore.getInitialState(), true);
const doc = () => JSON.parse(JSON.stringify(serializeProject(S())));
let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('seasonDial.selfcheck');

ok('1 the dial defaults off; each stop is one undo step; anything else is ignored', () => {
  fresh();
  assert.equal(S().seasonMinutes, 0);
  for (const m of SET_MINUTES.filter(Boolean)) {
    fresh();
    S().setSeasonMinutes(m);
    assert.equal(S().seasonMinutes, m);
    assert.equal(S().historyUndoStack.length, 1);
    S().setSeasonMinutes(m);
    assert.equal(S().historyUndoStack.length, 1, 'the value it has is no edit');
    S().undo();
    assert.equal(S().seasonMinutes, 0);
    S().redo();
    assert.equal(S().seasonMinutes, m);
  }
  fresh();
  for (const bad of [30, -20, '20', null, undefined, NaN, true]) S().setSeasonMinutes(bad);
  assert.equal(S().seasonMinutes, 0);
  assert.equal(S().historyUndoStack.length, 0);
});
ok('2 off, the project is the project it always was: no key, byte for byte', () => {
  fresh();
  const before = JSON.stringify(doc());
  S().setSeasonMinutes(40);
  S().setSeasonMinutes(0);
  assert.equal(JSON.stringify(doc()), before);
  assert.ok(!('seasonMinutes' in doc()));
});
ok('3 on, it is saved and comes back; a file with junk, or none, opens off; it wakes the autosave', () => {
  fresh();
  S().setSeasonMinutes(60);
  const saved = doc();
  assert.equal(saved.seasonMinutes, 60);
  const parsed = parseProject(saved);
  assert.ok(parsed.ok, parsed.error);
  fresh();
  S().applyProject(parsed.doc);
  assert.equal(S().seasonMinutes, 60);
  for (const bad of [30, 'x', null, { a: 1 }]) {
    const p = parseProject({ ...saved, seasonMinutes: bad });
    S().applyProject(p.doc);
    assert.equal(S().seasonMinutes, 0, String(bad));
  }
  assert.ok(PROJECT_STATE_KEYS.includes('seasonMinutes'));
  assert.equal(DOC_FIELD_CLASS.seasonMinutes, 'scene');
});
const link = () => encodeRecipeUrl(recipeFieldsFromState(S()), { buildId: 'season1' });
fresh();
const plain = await decodeRecipeUrl(await link());
S().setSeasonMinutes(90);
const dialled = await decodeRecipeUrl(await link());
ok('4 a recipe link carries it; one without it turns it off', () => {
  const open = ({ ok: good, error, recipe }) => {
    assert.ok(good, error);
    S().applyScene(
      { ...recipeToProjectDoc(recipe), paletteOverrides: recipe.paletteOverrides ?? null },
      recipeApplyOptions(recipe),
    );
  };
  assert.ok(SCENE_BLOCK_KEYS.includes('seasonMinutes'));
  assert.equal(sceneOf(S()).seasonMinutes, 90);
  fresh();
  open(dialled);
  assert.equal(S().seasonMinutes, 90);
  open(plain);
  assert.equal(S().seasonMinutes, 0);
});
ok('5 loading a project begins its set at the beginning', () => {
  fresh();
  S().setSeasonMinutes(20);
  for (let t = 0; t <= 300000; t += 100) seasonInput(S(), t);
  assert.equal(standingSeason().phase, 0.25);
  const p = parseProject(doc());
  S().applyProject(p.doc);
  assert.equal(standingSeason(), NO_SEASON);
  assert.equal(seasonInput(S(), 300100).season.phase, 0);
});

const records = dealableAssetRecords();
const mid = { on: true, phase: 0.5 };
/** An rng that counts its draws. */
const counted = (seed) => {
  const r = mkRng(seed);
  const f = () => ((f.n += 1), r());
  f.n = 0;
  return f;
};
ok('6 no lean is the old deal, draw for draw; a lean of 1 everywhere throws the same dice', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const a = counted(seed);
    const b = counted(seed);
    const c = counted(seed);
    const was = dealMixedPool(records, a);
    assert.deepEqual(dealMixedPool(records, b, null), was);
    assert.equal(dealMixedPool(records, c, () => 1).ids.length > 0, true);
    assert.equal(a.n, b.n);
  }
});
const share = (ids, own) => ids.filter((id) => own.has(id)).length / ids.length;
const avg = (f) => Array.from({ length: 3000 }, (_, i) => f(i + 1)).reduce((a, b) => a + b, 0) / 3000;
ok(
  '7 what grows: mid-set, a press from a standing chapter deals more of that chapter, and still deals the rest',
  () => {
    for (const c of CHAPTERS.filter((x) => x.style)) {
      const own = new Set(chapterAssets(c, records));
      const lean = seasonDealLean(c.id, mid);
      const was = avg((s) => share(dealMixedPool(records, mkRng(s)).ids, own));
      const now = avg((s) => share(dealMixedPool(records, mkRng(s), lean).ids, own));
      assert.ok(now > was * 1.05, `${c.id}: ${was.toFixed(3)} → ${now.toFixed(3)}`);
      assert.ok(now < was * 1.8 && now < 0.9, `${c.id}: the rest is still dealt`);
    }
  },
);
ok('8 inside a Look’s own pool the lean only re-weighs it: never an asset the Look would not deal', () => {
  const look = { categories: ['geo', 'organic'], styles: ['op-art', 'swiss'] };
  const can = new Set();
  for (let s = 1; s <= 3000; s++) dealPoolFor(records, mkRng(s), look).ids.forEach((id) => can.add(id));
  for (let s = 1; s <= 1000; s++)
    for (const id of dealPoolFor(records, mkRng(s), { ...look, lean: seasonDealLean('swiss', mid) }).ids)
      assert.ok(can.has(id), id);
});
ok(
  '8b the lean reaches every draw: which asset inside a family, and the mixed deal a thin pairing falls back to',
  () => {
    const two = Array.from({ length: 12 }, (_, i) => ({
      id: `x${i}`,
      family: 'one',
      style: i < 6 ? 'swiss' : 'grunge',
    }));
    const own = new Set(two.slice(0, 6).map((r) => r.id));
    const lean = seasonDealLean('swiss', mid);
    const inFamily = (l) => avg((s) => share(dealMixedPool(two, mkRng(s), l).ids, own));
    assert.ok(inFamily(lean) > inFamily(null) + 0.05);
    const thin = { categories: ['no-such-category'] };
    for (let s = 1; s < 100; s++)
      assert.deepEqual(
        dealPoolFor(records, mkRng(s), { ...thin, lean }).ids,
        dealMixedPool(records, mkRng(s), lean).ids,
      );
  },
);
ok('9 kits: the lean multiplies inside each kit; without one the triad is untouched', () => {
  const kit = { id: 'k', name: 'K', where: {} };
  const descriptors = kitDescriptors(records, { assets: ASSETS });
  const own = new Set(chapterAssets(chapterById('swiss'), records));
  const lean = leanById(records, seasonDealLean('swiss', mid));
  const deal = (s, l) => dealKitTriad([kit], s, { records: descriptors, lean: l });
  for (let s = 1; s < 50; s++) assert.deepEqual(deal(s, null), dealKitTriad([kit], s, { records: descriptors }));
  if (!deal(1, null).ids.length) return assert.fail('the kit deals');
  assert.ok(avg((s) => share(deal(s, lean).ids, own)) > avg((s) => share(deal(s, null).ids, own)) * 1.1);
});
ok('10 a whole set with the store standing still lands no chapter and writes nothing; presses land them', () => {
  fresh();
  S().setSeasonMinutes(20);
  S().kineticLookPass();
  const chapter = S().kineticChapterId;
  assert.ok(chapter);
  const before = S();
  for (let t = 0; t <= 1210000; t += 100) seasonInput(S(), t);
  assert.equal(S(), before, 'the arc never wrote the store');
  assert.equal(standingSeason().phase, 1);
  const seq = S().kineticLanding.seq;
  S().kineticLookPass();
  assert.equal(S().kineticLanding.seq, seq + 1);
});

console.log(`seasonDial.selfcheck: ${passed} checks passed`);
