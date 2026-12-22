// filmToggle.selfcheck.mjs — #2794 FILM: the saved scene toggle's plumbing.
//
//   1. the store: on for a fresh project; setFilm flips it, one undo step, undo/redo restore it
//   2. the project: serialized only while on, round-trips, old/malformed loads off, scene class, watched
//   3. a recipe link carries it; a link that omits it turns it off
//   4. the contract: key present only while on (off contract is exactly the pre-FILM shape)
//   5. the take: stamped only while on; checkPerformance refuses a malformed stamp;
//      playback overlay stands the take's own law up, absent = off
import assert from 'node:assert/strict';
import { useStore } from './store.js';
import { serializeProject, parseProject, sceneOf, DOC_FIELD_CLASS } from './projectDocument.js';
import { PROJECT_STATE_KEYS as WATCHED_KEYS } from './projectWatch.mjs';
import { SCENE_BLOCK_KEYS } from './recipeSceneKeys.js';
import { recipeFieldsFromKeep, recipeFieldsFromState } from './recipeLive.js';
import { encodeRecipeUrl, decodeRecipeUrl } from './recipeUrls.js';
import { encodeRecipe, parseRecipe, recipeToProjectDoc, recipeApplyOptions } from './recipes.js';
import { buildSceneContract } from '../gl/sceneContract.js';
import { createPerformanceRecorder, checkPerformance } from '../gl/performanceFile.mjs';
import { startPlayback, stopPlayback, overlayScene } from '../gl/playback.mjs';

const S = () => useStore.getState();
// a fresh stage with the toggle off, so each check starts from the plain scene
const fresh = () => useStore.setState({ ...useStore.getInitialState(), film: false }, true);
let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

await (async () => {
  ok('a fresh project starts with it on (Matt, 2026-12-22), and saves that it is', () => {
    assert.equal(useStore.getInitialState().film, true);
    const doc = serializeProject(useStore.getInitialState());
    assert.equal(doc.film, true);
    assert.equal(parseProject(JSON.parse(JSON.stringify(doc))).doc.film, true);
  });
  fresh();
  ok('setFilm flips it, one undo step, undo/redo restore it', () => {
    assert.equal(S().film, false);
    assert.equal(S().historyUndoStack.length, 0);
    S().setFilm();
    assert.equal(S().film, true, 'no argument = toggle on');
    assert.equal(S().historyUndoStack.length, 1, 'exactly ONE undo step');
    S().setFilm(true);
    assert.equal(S().historyUndoStack.length, 1, 'setting the state it already has pushes nothing');
    S().setFilm('yes');
    assert.equal(S().film, true, 'a hostile payload is ignored');
    S().undo();
    assert.equal(S().film, false, 'undo puts it back off');
    S().redo();
    assert.equal(S().film, true, 'redo re-applies it');
  });

  ok('the project: serialized only while on, round-trips, old/malformed loads off, scene, watched', () => {
    fresh();
    const off = serializeProject(S());
    assert.ok(!('film' in off), 'off serializes as before: no field');
    const on = serializeProject({ ...S(), film: true });
    assert.equal(on.film, true);
    assert.equal(parseProject(JSON.parse(JSON.stringify(on))).doc.film, true, 'on round-trips');
    assert.equal(parseProject(JSON.parse(JSON.stringify(off))).doc.film, false, 'an old project loads off');
    for (const junk of [1, 'true', {}, null])
      assert.equal(parseProject({ ...JSON.parse(JSON.stringify(on)), film: junk }).doc.film, false, 'only true is on');
    assert.equal(DOC_FIELD_CLASS.film, 'scene');
    assert.ok('film' in sceneOf({ ...S(), film: true }), 'a scene carries it');
    assert.ok(WATCHED_KEYS.includes('film'), 'the autosave watches the toggle');
    assert.ok(SCENE_BLOCK_KEYS.includes('film'), 'the recipe scene block lists it');
    S().applyScene(JSON.parse(JSON.stringify(on)), { replaceAll: true });
    assert.equal(S().film, true);
    S().applyScene(JSON.parse(JSON.stringify(off)), { replaceAll: true });
    assert.equal(S().film, false, 'a document without the field is off, never the session leftover');
  });

  const link = await (async () => {
    fresh();
    S().setFilm(true);
    return encodeRecipeUrl(recipeFieldsFromState(S()), { buildId: 'film123' });
  })();
  const bare = await (async () => {
    fresh();
    return encodeRecipeUrl(recipeFieldsFromState(S()), { buildId: 'film123' });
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
  ok('a recipe carries film (scene class): the receiver comes up with FILM on', () => {
    assert.equal(S().film, true);
  });
  await apply(bare);
  ok('a recipe without it turns FILM off', () => {
    assert.equal(S().film, false);
  });

  ok('a recipe from before FILM opens on a fresh project as it was made', () => {
    useStore.setState(useStore.getInitialState(), true);
    const old = parseRecipe('kc-recipe/1\nseed: 0x00000007\npalette: praystation\n').recipe;
    S().applyScene(recipeToProjectDoc(old), recipeApplyOptions(old));
    assert.equal(S().film, false);
    assert.equal(S().dither, 'bayer');
  });
  ok("a favorite's recipe carries the stage's FILM and DITHER, and opens as it looked", () => {
    useStore.setState(useStore.getInitialState(), true);
    const keep = { seed: 7, config: { layout: S().layoutParams, palette: { id: 'praystation' } } };
    const { recipe } = parseRecipe(encodeRecipe(recipeFieldsFromKeep(keep, S())));
    fresh();
    S().applyScene(recipeToProjectDoc(recipe), recipeApplyOptions(recipe));
    assert.equal(S().film, true);
    assert.equal(S().dither, 'stbn');
  });

  ok('the contract: film key present only while on', () => {
    fresh();
    const doc = serializeProject(S());
    const offC = buildSceneContract({ doc, resolvedLayers: [], caps: null });
    assert.ok(!('film' in offC), 'off contract carries no key (hash unchanged)');
    const onC = buildSceneContract({ doc: { ...doc, film: true }, resolvedLayers: [], caps: null });
    assert.equal(onC.film, true);
    const junkC = buildSceneContract({ doc: { ...doc, film: 'yes' }, resolvedLayers: [], caps: null });
    assert.ok(!('film' in junkC), 'only true arms it');
  });

  ok('the take: stamped only while on; malformed stamp refused; playback overlay obeys the stamp', () => {
    const rec = (film) => {
      const r = createPerformanceRecorder({ film });
      r.onInput({ seed: 1 });
      r.onOutput({});
      return r.finish();
    };
    const offTake = rec(false);
    assert.ok(!('film' in offTake), 'an un-filmed take is exactly the pre-FILM file');
    const onTake = rec(true);
    assert.equal(onTake.film, true);
    assert.throws(() => checkPerformance({ ...onTake, film: 'yes' }), /film/, 'malformed stamp refused fail-closed');
    // Playback: the overlay stands the take's law up over the live toggle, both ways.
    assert.equal(startPlayback(onTake), true);
    assert.equal(overlayScene({ film: false }).film, true, 'a filmed take plays filmed');
    stopPlayback();
    assert.equal(startPlayback(offTake), true);
    assert.equal(overlayScene({ film: true }).film, false, 'an old take replays as recorded: off');
    stopPlayback();
  });

  console.log(`filmToggle.selfcheck: ${n} checks passed`);
})();
