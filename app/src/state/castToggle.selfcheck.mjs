// castToggle.selfcheck.mjs — Casting C1 (#2596; spec docs/design/casting-spec.md §0 rulings 2 and 9, §2).
//
// The CAST gate and its two dials, and nothing else: castOn (a scene key — it rides a recipe; default off; written only
// while on), layoutParams.castCount / castRoom (clamped / rounded, but NEVER given a default key, so no hash moves).
//
//   1. the store: default off; CAST_TOGGLE (emit -> wireEventBus -> dispatch -> slice) flips it; ONE undo step
//   2. the project: round-trips on, an off or old project loads off, serialized only while on, classed scene, watched
//   3. a recipe: a v3 link carries it (scene block); a link that omits it turns it off
//   4. the dials: castCount 0..12 int, castRoom 0..1; absent stays absent; no new DEFAULT_LAYOUT_PARAMS key
//   5. nothing reads it yet: the golden placement hashes are untouched (re-run in goldenPlacement.selfcheck.mjs)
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
import {
  DEFAULT_LAYOUT_PARAMS,
  PARAM_SPEC,
  normalizeLayoutParams,
  validateLayoutParams,
} from '../data/layout-modes.js';
import { CAST_MAX, CAST_COUNT_DEFAULT, CAST_ROOM_DEFAULT } from '../engine/cast.js';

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
  // 1 — the store and the bus.
  fresh();
  ok('the store defaults off; the event exists on the bus chain', () => {
    assert.equal(S().castOn, false);
    assert.equal(typeof Events.CAST_TOGGLE, 'string');
  });
  ok('CAST_TOGGLE flips it, one undo step each, and undo / redo restore it', () => {
    fresh();
    assert.equal(S().historyUndoStack.length, 0);
    emit(Events.CAST_TOGGLE);
    assert.equal(S().castOn, true, 'no payload = toggle on');
    assert.equal(S().historyUndoStack.length, 1, 'exactly ONE undo step');
    assert.equal(S().historyUndoStack[0].kind, 'scene');
    S().undo();
    assert.equal(S().castOn, false, 'undo puts it back off');
    assert.equal(S().historyUndoStack.length, 0);
    S().redo();
    assert.equal(S().castOn, true, 'redo re-applies it');
    emit(Events.CAST_TOGGLE, false);
    assert.equal(S().castOn, false, 'a boolean payload sets the state');
    assert.equal(S().historyUndoStack.length, 2);
    emit(Events.CAST_TOGGLE, false);
    assert.equal(S().historyUndoStack.length, 2, 'setting the state it already has pushes nothing');
    emit(Events.CAST_TOGGLE, {});
    emit(Events.CAST_TOGGLE, 'yes');
    assert.equal(S().castOn, false, 'a hostile payload is ignored');
    assert.equal(S().historyUndoStack.length, 2);
  });

  // 2 — the project.
  ok('the project: serialized only while on, round-trips, an old project loads off, classed scene, watched', () => {
    fresh();
    const off = serializeProject(S());
    assert.ok(!('castOn' in off), 'off serializes as before: no field');
    const on = serializeProject({ ...S(), castOn: true });
    assert.equal(on.castOn, true);
    assert.equal(parseProject(JSON.parse(JSON.stringify(on))).doc.castOn, true, 'on round-trips');
    assert.equal(parseProject(JSON.parse(JSON.stringify(off))).doc.castOn, false, 'an old project loads off');
    for (const junk of [1, 'true', {}, null])
      assert.equal(
        parseProject({ ...JSON.parse(JSON.stringify(on)), castOn: junk }).doc.castOn,
        false,
        'only true is on',
      );
    assert.equal(DOC_FIELD_CLASS.castOn, 'scene');
    assert.ok('castOn' in sceneOf({ ...S(), castOn: true }), 'a scene carries it');
    assert.ok(WATCHED_KEYS.includes('castOn'), 'the autosave watches the gate');
    assert.ok(SCENE_BLOCK_KEYS.includes('castOn'), 'the recipe scene block lists it');
    // load through the store: on, then an old doc turns it off again
    S().applyScene(JSON.parse(JSON.stringify(on)), { replaceAll: true });
    assert.equal(S().castOn, true);
    S().applyScene(JSON.parse(JSON.stringify(off)), { replaceAll: true });
    assert.equal(S().castOn, false, 'a document without the field is off, never the session leftover');
  });

  // 3 — a recipe.
  const link = await (async () => {
    fresh();
    S().setCastOn(true);
    return encodeRecipeUrl(recipeFieldsFromState(S()), { buildId: 'cast123' });
  })();
  const bare = await (async () => {
    fresh();
    return encodeRecipeUrl(recipeFieldsFromState(S()), { buildId: 'cast123' });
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
  ok('a recipe carries castOn (scene class): the receiver comes up with CAST on', () => {
    assert.equal(S().castOn, true);
  });
  S().setCastOn(true);
  await apply(bare);
  ok('a recipe without it turns CAST off (a scene key the link omits is cleared)', () => {
    assert.equal(S().castOn, false);
  });

  // 4 — the dials.
  ok('castCount clamps to 0..12 and rounds; castRoom clamps to 0..1', () => {
    assert.deepEqual(PARAM_SPEC.castCount, { min: 0, max: 12, int: true });
    assert.deepEqual(PARAM_SPEC.castRoom, { min: 0, max: 1 });
    assert.equal(CAST_MAX, 12);
    const lp = (p) => normalizeLayoutParams(p);
    assert.equal(lp({ castCount: 99 }).castCount, 12);
    assert.equal(lp({ castCount: -4 }).castCount, 0);
    assert.equal(lp({ castCount: 3.6 }).castCount, 4, 'rounds');
    assert.equal(lp({ castCount: '5' }).castCount, 5, 'a numeric string coerces like every dial');
    assert.equal(lp({ castRoom: 9 }).castRoom, 1);
    assert.equal(lp({ castRoom: -1 }).castRoom, 0);
    assert.equal(lp({ castRoom: 0.35 }).castRoom, 0.35);
    assert.ok(!('castCount' in lp({ castCount: 'junk' })), 'garbage drops back to absent, never NaN');
    assert.ok(!('castRoom' in lp({ castRoom: null })));
    const bad = validateLayoutParams({ castCount: NaN, castRoom: 'x' });
    assert.deepEqual(bad.rejected.sort(), ['castCount', 'castRoom'], 'structurally wrong values are rejected');
    assert.deepEqual(validateLayoutParams({ castCount: 400 }).rejected, [], 'out of range clamps, it does not reject');
  });
  ok('no default key: absent stays absent, readers say ?? CAST_*_DEFAULT, no normalized output gains a key', () => {
    assert.ok(!('castCount' in DEFAULT_LAYOUT_PARAMS) && !('castRoom' in DEFAULT_LAYOUT_PARAMS));
    const n0 = normalizeLayoutParams({});
    assert.ok(!('castCount' in n0) && !('castRoom' in n0));
    assert.deepEqual(Object.keys(n0).sort(), Object.keys(DEFAULT_LAYOUT_PARAMS).sort(), 'the key set is unchanged');
    assert.equal(n0.castCount ?? CAST_COUNT_DEFAULT, 3);
    assert.equal(n0.castRoom ?? CAST_ROOM_DEFAULT, 0.35);
    // a set value survives a document round-trip
    const kept = normalizeLayoutParams({ castCount: 5, castRoom: 0.5 });
    assert.deepEqual([kept.castCount, kept.castRoom], [5, 0.5]);
  });
})();

{
  const { LEARNABLE_TARGETS } = await import('../curator/mathMacros.js');
  const { MIDI_TARGETS } = await import('../midi/targets.mjs');
  const keys = LEARNABLE_TARGETS.map((t) => t.key);
  assert.ok(!keys.includes('castCount') && !keys.includes('castRoom'), 'no macro can sweep the CAST dials');
  assert.ok(!MIDI_TARGETS.some((t) => /^param\.cast/.test(t.id)), 'no MIDI CC reaches the CAST dials');
  n++;
  console.log('  [ok] the CAST dials are excluded from macro targets and the MIDI targets');
}

console.log(`castToggle.selfcheck: ${n} ok`);
