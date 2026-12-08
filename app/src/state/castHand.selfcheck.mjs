// node src/state/castHand.selfcheck.mjs
// #2606 (Casting C11) — the Cast list's mute and lock ride the bus (emit → wireEventBus → dispatch → slice), one undo step
// each; the hand is a scene field a project and a recipe carry, written only when it holds something.
import assert from 'node:assert/strict';
import { useStore } from './store.js';
import { Events, emit } from '../composition/eventBus.js';
import { wireEventBus } from '../composition/wireEventBus.js';
import { applyAction } from './applyAction.js';
import { serializeProject, parseProject, sceneOf, DOC_FIELD_CLASS } from './projectDocument.js';
import { PROJECT_STATE_KEYS as WATCHED_KEYS } from './projectWatch.mjs';
import { SCENE_BLOCK_KEYS } from './recipeSceneKeys.js';
import { recipeFieldsFromState } from './recipeLive.js';
import { encodeRecipeUrl, decodeRecipeUrl } from './recipeUrls.js';
import { recipeToProjectDoc, recipeApplyOptions } from './recipes.js';

wireEventBus(applyAction);
const S = () => useStore.getState();
const fresh = () => useStore.setState(useStore.getInitialState(), true);
let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

await (async () => {
  fresh();
  ok('the hand defaults empty; the events exist on the bus chain', () => {
    assert.deepEqual(S().castHand, { mute: {}, locks: [] });
    assert.equal(typeof Events.CAST_MUTE, 'string');
    assert.equal(typeof Events.CAST_LOCK, 'string');
  });
  ok('CAST_MUTE: emit → state, ONE undo step, undo / redo restore it', () => {
    fresh();
    emit(Events.CAST_MUTE, 'construct');
    assert.deepEqual(S().castHand.mute, { construct: true });
    assert.equal(S().historyUndoStack.length, 1, 'exactly one undo step');
    assert.equal(S().historyUndoStack[0].kind, 'scene');
    S().undo();
    assert.deepEqual(S().castHand.mute, {}, 'undo puts it back');
    S().redo();
    assert.deepEqual(S().castHand.mute, { construct: true }, 'redo re-applies it');
    emit(Events.CAST_MUTE, 'construct');
    assert.deepEqual(S().castHand.mute, {}, 'a second press unmutes');
    assert.equal(S().historyUndoStack.length, 2);
  });
  ok('a row with no mute, or junk, is no step', () => {
    fresh();
    for (const junk of ['marks', 'lead', 'nonsense', null, 7, {}]) emit(Events.CAST_MUTE, junk);
    assert.equal(S().historyUndoStack.length, 0);
    assert.deepEqual(S().castHand.mute, {});
  });
  ok('CAST_LOCK: emit the row’s slots → pinned, ONE undo step, undo / redo, toggle back', () => {
    fresh();
    emit(Events.CAST_LOCK, ['h0', 'h2']);
    assert.deepEqual(S().castHand.locks, ['h0', 'h2']);
    assert.equal(S().historyUndoStack.length, 1);
    S().undo();
    assert.deepEqual(S().castHand.locks, []);
    S().redo();
    assert.deepEqual(S().castHand.locks, ['h0', 'h2']);
    emit(Events.CAST_LOCK, ['h0', 'h2']);
    assert.deepEqual(S().castHand.locks, [], 'a second press unpins them');
    for (const junk of [[], ['zz'], null, 'h0']) emit(Events.CAST_LOCK, junk);
    assert.equal(S().historyUndoStack.length, 2, 'junk or empty slots are no step');
  });
  ok(
    'the project: written only when the hand holds something, round-trips, an old project loads empty, scene class, watched',
    () => {
      fresh();
      const empty = serializeProject(S());
      assert.ok(!('castHand' in empty), 'an empty hand serializes as before: no field');
      emit(Events.CAST_MUTE, 'creature');
      emit(Events.CAST_LOCK, ['h1']);
      const held = serializeProject(S());
      assert.deepEqual(held.castHand, { mute: { creature: true }, locks: ['h1'] });
      assert.deepEqual(parseProject(JSON.parse(JSON.stringify(held))).doc.castHand, held.castHand, 'round-trips');
      assert.deepEqual(
        parseProject(JSON.parse(JSON.stringify(empty))).doc.castHand,
        { mute: {}, locks: [] },
        'an old project loads empty',
      );
      assert.deepEqual(parseProject({ ...JSON.parse(JSON.stringify(held)), castHand: 'junk' }).doc.castHand, {
        mute: {},
        locks: [],
      });
      assert.equal(DOC_FIELD_CLASS.castHand, 'scene');
      assert.ok('castHand' in sceneOf(S()));
      assert.ok(WATCHED_KEYS.includes('castHand'), 'the autosave watches the hand');
      assert.ok(SCENE_BLOCK_KEYS.includes('castHand'), 'the recipe scene block lists it');
      S().applyScene(JSON.parse(JSON.stringify(empty)), { replaceAll: true });
      assert.deepEqual(
        S().castHand,
        { mute: {}, locks: [] },
        'a document without the field clears the hand, never a session leftover',
      );
      S().applyScene(JSON.parse(JSON.stringify(held)), { replaceAll: true });
      assert.deepEqual(S().castHand, held.castHand);
    },
  );
  const link = await (async () => {
    fresh();
    emit(Events.CAST_MUTE, 'beast');
    return encodeRecipeUrl(recipeFieldsFromState(S()), { buildId: 'hand123' });
  })();
  const dec = await decodeRecipeUrl(link);
  assert.ok(dec.ok, dec.error);
  fresh();
  S().applyScene(
    { ...recipeToProjectDoc(dec.recipe), paletteOverrides: dec.recipe.paletteOverrides ?? null },
    recipeApplyOptions(dec.recipe),
  );
  ok('a recipe carries the hand (scene class)', () => {
    assert.deepEqual(S().castHand.mute, { beast: true });
  });
  console.log(`castHand (store) selfcheck: ${n} ok`);
})();
