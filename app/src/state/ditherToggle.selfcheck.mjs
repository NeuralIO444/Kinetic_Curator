// ditherToggle.selfcheck.mjs — #2795: the saved scene dither's plumbing
// (the FILM toggle's precedent, filmToggle.selfcheck.mjs, in string form).
//
//   1. the store: 'stbn' for a fresh project; setDither flips/sets it, one undo step, undo/redo restore it
//   2. the project: serialized only while 'stbn', round-trips, old/malformed loads 'bayer', scene class, watched
//   3. a recipe link carries it; a link that omits it restores 'bayer'
//   4. the contract: key present only while 'stbn' (a bayer contract is exactly the pre-#2795 shape)
//   5. the take: stamped only while 'stbn'; checkPerformance refuses a malformed stamp;
//      playback overlay stands the take's own dither up, absent = 'bayer'
import assert from 'node:assert/strict';
import { useStore } from './store.js';
import { serializeProject, parseProject, sceneOf, DOC_FIELD_CLASS } from './projectDocument.js';
import { PROJECT_STATE_KEYS as WATCHED_KEYS } from './projectWatch.mjs';
import { SCENE_BLOCK_KEYS } from './recipeSceneKeys.js';
import { recipeFieldsFromState } from './recipeLive.js';
import { encodeRecipeUrl, decodeRecipeUrl } from './recipeUrls.js';
import { recipeToProjectDoc, recipeApplyOptions } from './recipes.js';
import { buildSceneContract, assertSceneContract } from '../gl/sceneContract.js';
import { createPerformanceRecorder, checkPerformance } from '../gl/performanceFile.mjs';
import { startPlayback, stopPlayback, overlayScene } from '../gl/playback.mjs';

const S = () => useStore.getState();
// a fresh stage with the toggle off, so each check starts from the plain scene
const fresh = () => useStore.setState({ ...useStore.getInitialState(), dither: 'bayer' }, true);
let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

await (async () => {
  ok('a fresh project starts with it on (Matt, 2026-12-22), and saves that it is', () => {
    assert.equal(useStore.getInitialState().dither, 'stbn');
    const doc = serializeProject(useStore.getInitialState());
    assert.equal(doc.dither, 'stbn');
    assert.equal(parseProject(JSON.parse(JSON.stringify(doc))).doc.dither, 'stbn');
  });
  fresh();
  ok('setDither flips/sets it, one undo step, undo/redo restore it', () => {
    assert.equal(S().dither, 'bayer');
    assert.equal(S().historyUndoStack.length, 0);
    S().setDither();
    assert.equal(S().dither, 'stbn', 'no argument = flip');
    assert.equal(S().historyUndoStack.length, 1, 'exactly ONE undo step');
    S().setDither('stbn');
    assert.equal(S().historyUndoStack.length, 1, 'setting the mode it already has pushes nothing');
    S().setDither('bogus');
    assert.equal(S().dither, 'stbn', 'a hostile payload is ignored, like setFilm');
    assert.equal(S().historyUndoStack.length, 1, 'and pushes no undo step');
    S().setDither('bayer');
    assert.equal(S().dither, 'bayer');
    S().undo();
    assert.equal(S().dither, 'stbn', 'undo restores the previous mode');
    S().redo();
    assert.equal(S().dither, 'bayer', 'redo re-applies it');
    S().setDither('stbn');
    assert.equal(S().dither, 'stbn');
  });

  ok("the project: serialized only while 'stbn', round-trips, old/malformed loads 'bayer', scene, watched", () => {
    fresh();
    const off = serializeProject(S());
    assert.ok(!('dither' in off), "'bayer' serializes as before: no field");
    const on = serializeProject({ ...S(), dither: 'stbn' });
    assert.equal(on.dither, 'stbn');
    assert.equal(parseProject(JSON.parse(JSON.stringify(on))).doc.dither, 'stbn', "'stbn' round-trips");
    assert.equal(parseProject(JSON.parse(JSON.stringify(off))).doc.dither, 'bayer', "an old project loads 'bayer'");
    for (const junk of [1, 'true', 'STBN', {}, null, true])
      assert.equal(
        parseProject({ ...JSON.parse(JSON.stringify(on)), dither: junk }).doc.dither,
        'bayer',
        "only the exact 'stbn' is stbn",
      );
    assert.equal(DOC_FIELD_CLASS.dither, 'scene');
    assert.ok('dither' in sceneOf({ ...S(), dither: 'stbn' }), 'a scene carries it');
    assert.ok(WATCHED_KEYS.includes('dither'), 'the autosave watches the setting');
    assert.ok(SCENE_BLOCK_KEYS.includes('dither'), 'the recipe scene block lists it');
    S().applyScene(JSON.parse(JSON.stringify(on)), { replaceAll: true });
    assert.equal(S().dither, 'stbn');
    S().applyScene(JSON.parse(JSON.stringify(off)), { replaceAll: true });
    assert.equal(S().dither, 'bayer', 'a document without the field is bayer, never the session leftover');
  });

  const link = await (async () => {
    fresh();
    S().setDither('stbn');
    return encodeRecipeUrl(recipeFieldsFromState(S()), { buildId: 'dither1' });
  })();
  const bare = await (async () => {
    fresh();
    return encodeRecipeUrl(recipeFieldsFromState(S()), { buildId: 'dither1' });
  })();
  const apply = async (l) => {
    const dec = await decodeRecipeUrl(l);
    assert.ok(dec.ok, dec.error);
    S().applyScene(
      { ...recipeToProjectDoc(dec.recipe), paletteOverrides: dec.recipe.paletteOverrides ?? null },
      recipeApplyOptions(dec.recipe),
    );
  };
  fresh();
  await apply(link);
  ok("a recipe carries dither (scene class): the receiver comes up with 'stbn'", () => {
    assert.equal(S().dither, 'stbn');
  });
  await apply(bare);
  ok("a recipe without it restores 'bayer'", () => {
    assert.equal(S().dither, 'bayer');
  });

  ok("the contract: dither key present only while 'stbn'", () => {
    fresh();
    const doc = serializeProject(S());
    const offC = buildSceneContract({ doc, resolvedLayers: [], caps: null });
    assert.ok(!('dither' in offC), 'bayer contract carries no key (hash unchanged)');
    const onC = buildSceneContract({ doc: { ...doc, dither: 'stbn' }, resolvedLayers: [], caps: null });
    assert.equal(onC.dither, 'stbn');
    const junkC = buildSceneContract({ doc: { ...doc, dither: 'yes' }, resolvedLayers: [], caps: null });
    assert.ok(!('dither' in junkC), "only 'stbn' arms it");
    assert.throws(
      () => assertSceneContract({ ...offC, dither: 'bayer' }),
      /dither/,
      'a hand-built contract carrying the default is refused — bayer carries no key',
    );
    assert.doesNotThrow(() => assertSceneContract(onC), "a contract carrying 'stbn' validates");
  });

  ok("the take: stamped only while 'stbn'; malformed stamp refused; playback overlay obeys the stamp", () => {
    const rec = (dither) => {
      const r = createPerformanceRecorder({ dither });
      r.onInput({ seed: 1 });
      r.onOutput({});
      return r.finish();
    };
    const offTake = rec('bayer');
    assert.ok(!('dither' in offTake), 'a bayer take is exactly the pre-#2795 file');
    const onTake = rec('stbn');
    assert.equal(onTake.dither, 'stbn');
    assert.throws(
      () => checkPerformance({ ...onTake, dither: 'bayer' }),
      /dither/,
      "a stamped 'bayer' is refused fail-closed — the stamp is 'stbn' or absent",
    );
    assert.throws(() => checkPerformance({ ...onTake, dither: 'yes' }), /dither/, 'malformed stamp refused');
    // Playback: the overlay stands the take's dither up over the live setting, both ways.
    assert.equal(startPlayback(onTake), true);
    assert.equal(overlayScene({ dither: 'bayer' }).dither, 'stbn', 'an stbn take plays stbn');
    stopPlayback();
    assert.equal(startPlayback(offTake), true);
    assert.equal(overlayScene({ dither: 'stbn' }).dither, 'bayer', 'an old take replays as recorded: bayer');
    stopPlayback();
  });

  console.log(`ditherToggle.selfcheck: ${n} checks passed`);
})();
