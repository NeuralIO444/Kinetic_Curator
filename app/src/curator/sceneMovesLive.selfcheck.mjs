// sceneMovesLive.selfcheck.mjs — DAVIS recolors and LOIS plays a cover, each on its own phrase, and both come home.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { emit, Events } from '../composition/eventBus.js';
import { PALETTES } from '../data/palettes.js';
import { COMPOSITION_PRESETS } from '../data/presets.js';
import { buildArchiveCorpus, entriesForRoom } from '../personas/personaArchive.mjs';
import { useStore } from '../state/store.js';
import { CUT_EVERY_BARS, CUT_LANDS_AT, HUSH_LANDS_AT } from './loisCutLive.js';
import { lastMover, noteLastMove } from './lastMove.mjs';
import { landingBar } from './mindConduct.js';
import { GROUND_REACH, NEAR_PALETTES, coversOf, nearPalettes, nextCover, nextPalette, uncover } from './sceneMoves.mjs';
import { COVER_LANDS_AT, PALETTE_LANDS_AT, SCENE_EVERY_BARS, getSceneView, startSceneMoves } from './sceneMovesLive.js';
import { STAGE_EVERY_BARS, asksAt } from './stageMoves.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const SHELF = ['davis', 'lois'].flatMap((persona) => {
  const dir = new URL(`../personas/archive/${persona}/`, import.meta.url);
  return buildArchiveCorpus(
    readdirSync(dir)
      .filter((f) => f.endsWith('.md') && f !== 'voice.md')
      .map((f) => ({ persona, file: f.slice(0, -3), text: readFileSync(new URL(f, dir), 'utf8') })),
  ).chunks;
});
const START = { id: 'praystation', look: 'raster' };
function rig(o = {}) {
  const st = {
    id: START.id,
    params: { composition: START.look, squash: 0.3 },
    tier: 't4',
    replaying: false,
    writes: 0,
    ...o,
  };
  const moves = startSceneMoves({
    getTier: () => st.tier,
    getColours: (standing) =>
      st.own || (st.mixing && !standing) ? null : { id: st.id, name: PALETTES.find((p) => p.id === st.id).name },
    setPalette: (id) => {
      st.id = id;
      st.writes++;
    },
    getLook: () => (st.locked ? null : { composition: st.params.composition, params: st.params }),
    wearLook: (p) => {
      st.params = { ...st.params, ...p.params, composition: p.id };
      st.writes++;
      return st.params;
    },
    putBack: (p) => {
      st.params = p;
      st.writes++;
    },
    getEntries: (who, c, t, tags) => (st.empty ? [] : entriesForRoom(SHELF, who, c, tags, t)),
    getSeed: () => 7,
    isReplaying: () => st.replaying,
  });
  let bar = 0;
  return {
    st,
    to(b) {
      while (bar < b) emit(Events.CLOCK_BAR, { bar: ++bar });
    },
    done: () => moves.stop(),
  };
}

ok('A1 every palette he can turn to is close: the same kind of ground, never itself', () => {
  const luma = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  let alone = 0;
  for (const p of PALETTES) {
    const near = nearPalettes(p.id);
    if (!near.length) alone++;
    assert.ok(near.length <= NEAR_PALETTES && !near.some((q) => q.id === p.id));
    for (const q of near) assert.ok(Math.abs(luma(q.bg) - luma(p.bg)) <= GROUND_REACH + 1e-9, `${p.id} to ${q.id}`);
  }
  assert.ok(alone <= PALETTES.length * 0.1, `${alone} palettes have no neighbour`);
  assert.equal(nextPalette({ id: 'nothing', seed: 1, bar: 36 }), null);
});
ok('A2 a cover is another Look of the same family, and the same seed and bar play the same one', () => {
  for (const p of COMPOSITION_PRESETS) for (const q of coversOf(p.id)) assert.ok(q.group === p.group && q.id !== p.id);
  const ask = { composition: START.look, seed: 7, bar: 52 };
  assert.equal(nextCover(ask), nextCover(ask));
  const seen = new Set(Array.from({ length: 40 }, (_, i) => nextCover({ ...ask, bar: i * 64 + 52 }).id));
  assert.equal(seen.size, coversOf(START.look).length, 'all of them get their turn');
  assert.equal(nextCover({ ...ask, composition: 'praystation' }), null, 'a family of one');
});
ok('B1 each lands once in 64 bars, on phrases nobody else uses, and the next one goes home', () => {
  const r = rig();
  const turns = [];
  for (let b = 1; b <= 256; b++) {
    const was = [r.st.id, r.st.params.composition];
    r.to(b);
    if (r.st.id !== was[0]) turns.push([b, 'palette', r.st.id === START.id]);
    if (r.st.params.composition !== was[1]) turns.push([b, 'look', r.st.params.composition === START.look]);
  }
  const at = (k, x) => k * SCENE_EVERY_BARS + x;
  assert.deepEqual(
    turns,
    [0, 1, 2, 3].flatMap((k) => [
      [at(k, PALETTE_LANDS_AT), 'palette', k % 2 === 1],
      [at(k, COVER_LANDS_AT), 'look', k % 2 === 1],
    ]),
  );
  assert.equal(r.st.params.squash, 0.3, 'home is the artist’s own dials');
  const others = new Set([CUT_LANDS_AT, HUSH_LANDS_AT]);
  for (let b = 0; b < 2 * STAGE_EVERY_BARS; b++) if (asksAt(b)) others.add(landingBar(b) % CUT_EVERY_BARS);
  for (const x of [PALETTE_LANDS_AT, COVER_LANDS_AT]) assert.ok(!others.has(x % CUT_EVERY_BARS) && x % 4 === 0);
  r.done();
});
ok('B2 the reason is from his own shelf, and one tap takes the move back', () => {
  const r = rig();
  r.to(PALETTE_LANDS_AT);
  assert.equal(getSceneView().who, 'davis');
  assert.ok(getSceneView().why.cite.startsWith('archive/davis/'), getSceneView().why.cite);
  assert.equal(lastMover(), 'scene');
  emit(Events.PERSONA_UNDO);
  assert.deepEqual([r.st.id, getSceneView().undoable], [START.id, false]);
  r.to(COVER_LANDS_AT);
  assert.ok(getSceneView().why.cite.startsWith('archive/lois/') && getSceneView().words.startsWith('a cover: '));
  emit(Events.PERSONA_UNDO);
  assert.equal(r.st.params.composition, START.look);
  const w = r.st.writes;
  emit(Events.PERSONA_UNDO);
  assert.equal(r.st.writes, w, 'there is nothing left to take back');
  r.done();
  assert.equal(getSceneView(), null);
});
ok(
  'C1 a hand on the colours keeps DAVIS off, a hand on the layout keeps LOIS off, and neither goes home over it',
  () => {
    const after = (event, bar, p = {}) => {
      const r = rig();
      r.to(bar);
      emit(event, p);
      r.to(63);
      const out = [r.st.id !== START.id, r.st.params.composition !== START.look];
      r.done();
      return out;
    };
    assert.deepEqual(after(Events.PALETTE_SET_ID, 20), [false, true]);
    assert.deepEqual(after(Events.LAYOUT_PARAM, 30, { key: 'density', value: 3 }), [true, false]);
    assert.deepEqual(after(Events.DICE_CAST, 30), [false, false]);
    const r = rig();
    r.to(PALETTE_LANDS_AT);
    r.st.id = 'v01d'; // the artist picks another
    emit(Events.PALETTE_SET_ID, { id: 'v01d' });
    assert.equal(getSceneView().undoable, false);
    r.to(64 + PALETTE_LANDS_AT);
    assert.notEqual(r.st.id, START.id, 'home is their new palette now');
    r.done();
  },
);
ok(
  'C2 their own mixed colours, a locked Look, a low tier, an empty shelf, a resting room or a playing take: nothing',
  () => {
    for (const o of [{ own: true, locked: true }, { tier: 't2' }, { empty: true }, { replaying: true }]) {
      const r = rig(o);
      r.to(64);
      assert.equal(r.st.writes, 0, JSON.stringify(o));
      r.done();
    }
    const r = rig();
    r.to(PALETTE_LANDS_AT - 2);
    emit(Events.DIRECTOR_ROOM, { intensity: 'peak', relaxing: true });
    r.to(PALETTE_LANDS_AT);
    assert.equal(r.st.writes, 0);
    r.done();
  },
);
ok('D1 in the store: no undo entry, and going home brings back every dial the cover changed', () => {
  const S = () => useStore.getState();
  S().setPaletteId('praystation');
  S().setLayoutParam('squash', 0.4);
  const was = S().layoutParams;
  const undos = S().historyUndoStack.length;
  S().setPaletteId('v01d', { skipUndo: true });
  S().applyPreset(
    COMPOSITION_PRESETS.find((p) => p.id === 'raster'),
    { skipUndo: true },
  );
  S().commitVoiceMix();
  assert.equal(S().layoutParams.composition, 'raster');
  assert.equal(S().voiceMix, null);
  S().returnToLook(was);
  S().commitVoiceMix();
  const now = S().layoutParams;
  for (const k of new Set([...Object.keys(was), ...Object.keys(now)])) assert.deepEqual(now[k], was[k], k);
  assert.equal(S().historyUndoStack.length, undos);
  S().applyPreset(COMPOSITION_PRESETS.find((p) => p.id === 'raster'));
  S().commitVoiceMix();
  assert.equal(S().historyUndoStack.length, undos + 1, 'the artist’s own tap still makes its step');
});
ok('D2 home takes back the cover and nothing else: a dial someone moved since keeps its value', () => {
  const was = { composition: 'a', mode: 'grid', count: 40, squash: 0.2 };
  const put = { composition: 'b', mode: 'flow', count: 90, squash: 0.2, wind: 3 };
  assert.deepEqual(uncover(put, was, put), was);
  assert.deepEqual(uncover({ ...put, squash: 0.9, count: 70 }, was, put), { ...was, squash: 0.9, count: 70 });
});
ok('D3 the undo works while the cover is still fading in, and Cmd-Z meanwhile is not run over by it', () => {
  const S = () => useStore.getState();
  if (S().voiceMix) S().commitVoiceMix();
  S().setLayoutParam('squash', 0.1);
  S().setLayoutParam('squash', 0.6);
  const preset = COMPOSITION_PRESETS.find((p) => p.id === 'grid-talk');
  S().applyPreset(preset, { skipUndo: true });
  assert.ok(S().voiceMix?.skipUndo);
  S().undo();
  assert.equal(S().voiceMix, null);
  assert.notEqual(S().layoutParams.composition, 'grid-talk');
  const app = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
  assert.ok(app.includes('landing && st.voiceMix?.skipUndo'), 'the undo sees a Look that is still landing');
});
ok('D4 REC starts the bars over: a move on an old bar number does not hide the new one', () => {
  const r = rig();
  r.to(PALETTE_LANDS_AT);
  noteLastMove('davis', 40);
  emit(Events.CLOCK_BAR, { bar: 1 });
  assert.equal(getSceneView(), null);
  for (let b = 2; b <= PALETTE_LANDS_AT; b++) emit(Events.CLOCK_BAR, { bar: b });
  assert.equal(lastMover(), 'scene');
  noteLastMove('davis', null);
  r.done();
});
ok(
  'D5 the panel stops offering an undo once the move is off the stage, and a recolor leaves the voice chip lit',
  () => {
    const r = rig();
    r.to(PALETTE_LANDS_AT);
    assert.equal(getSceneView().undoable, true);
    r.st.mixing = true; // the artist fades a layout in: his palette still stands
    r.to(PALETTE_LANDS_AT + 1);
    assert.equal(getSceneView().undoable, true);
    r.st.id = START.id;
    r.to(PALETTE_LANDS_AT + 2);
    assert.equal(getSceneView().undoable, false);
    r.done();
    useStore.setState({ activeVoiceId: 'v1' });
    useStore.getState().setPaletteId('neon', { skipUndo: true });
    assert.equal(useStore.getState().activeVoiceId, 'v1');
    useStore.getState().setPaletteId('neon');
    assert.equal(useStore.getState().activeVoiceId, null);
  },
);
console.log(`sceneMovesLive.selfcheck: ${n} checks passed`);
process.exit(0);
