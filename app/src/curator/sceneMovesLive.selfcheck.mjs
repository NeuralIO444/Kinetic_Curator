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
import {
  GROUND_REACH,
  NEAR_PALETTES,
  coversOf,
  nearPalettes,
  nextCover,
  nextPalette,
  uncover,
  evolved,
  EVOLVE_DIALS,
} from './sceneMoves.mjs';
import {
  COVER_LANDS_AT,
  EVOLVE_LANDS_AT,
  KEEP_LANDS_AT,
  PHRASE_LANDS_AT,
  PALETTE_LANDS_AT,
  SCENE_EVERY_BARS,
  getSceneView,
  startSceneMoves,
} from './sceneMovesLive.js';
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
    pics: [],
    keeps: [],
    lockedKeys: {},
    ...o,
  };
  let bar = 0;
  const moves = startSceneMoves({
    getTier: (who) => (st.offDuty === who ? 't1' : st.tier),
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
      return p;
    },
    getPicture: (whoever) => (st.pic && (whoever || !st.driven) ? st.pic : null),
    setPicture: (p) => {
      st.pic = { seed: p.seed, seedOffsets: p.seedOffsets };
      st.pics.push([bar, p.seed]);
    },
    getKeeps: () => st.keeps,
    wearKeep: (k) => (st.params = { ...k.config.layout }),
    getLocked: () => st.lockedKeys,
    getEntries: (who, c, t, tags) => (st.empty ? [] : entriesForRoom(SHELF, who, c, tags, t)),
    getSeed: () => 7,
    isReplaying: () => st.replaying,
  });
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
const DIALS = { scale: [0.8, 1.6], rotate: [-20, 20], jitter: 30, density: 60, breath: 0.2, lifeDrift: 0.1 };
const KEEP = {
  seed: 900,
  seedOffsets: { a: 1 },
  config: { layout: { composition: 'poster', mode: 'radial', ...DIALS } },
};
ok('E1 evolving turns two open dials part of the way, never a locked one, and the same bar turns the same two', () => {
  for (let b = 0; b < 400; b++) {
    const ask = { seed: 7, bar: b, intensity: 'peak', locked: { jitter: true } };
    const to = evolved(DIALS, ask);
    assert.deepEqual(to, evolved(DIALS, ask));
    const turned = Object.keys(DIALS).filter((k) => JSON.stringify(to[k]) !== JSON.stringify(DIALS[k]));
    assert.ok(turned.length <= EVOLVE_DIALS && !turned.includes('jitter'), turned.join());
    assert.ok(to.density <= 60 + 0.5 * 60 && to.density >= 60 - 0.5 * 40, String(to.density));
  }
  assert.equal(evolved({ squash: 1 }, { seed: 7, bar: 1 }), null);
});
ok('E2 evolve, keep and cover take turns: one of them out at a time, and every one goes home to the artist', () => {
  const r = rig({
    params: { composition: START.look, squash: 0.3, ...DIALS },
    pic: { seed: 5, seedOffsets: {} },
    keeps: [KEEP],
  });
  const plain = (p) => JSON.stringify(Object.entries(p).sort());
  const mine = plain(r.st.params);
  const log = [];
  let was = mine;
  for (let b = 1; b <= 512; b++) {
    r.to(b);
    const now = plain(r.st.params);
    if (now !== was) log.push([b, now === mine]);
    was = now;
  }
  assert.ok(log.length >= 6 && log.every(([, home], i) => home === (i % 2 === 1)), JSON.stringify(log));
  const spots = new Set(log.filter(([, home]) => !home).map(([b]) => b % SCENE_EVERY_BARS));
  assert.deepEqual(
    [...spots].sort((a, b) => a - b),
    [EVOLVE_LANDS_AT, KEEP_LANDS_AT, COVER_LANDS_AT],
  );
  assert.equal(r.st.pic.seed, 5);
  r.done();
});
ok('E2b a loan never blocks the others: when its owner goes off duty the layout still comes home, one bar late', () => {
  const r = rig({ params: { composition: START.look, ...DIALS }, pic: { seed: 5, seedOffsets: {} }, keeps: [KEEP] });
  const mine = r.st.params;
  r.to(EVOLVE_LANDS_AT);
  assert.notDeepEqual(r.st.params, mine);
  r.st.offDuty = 'davis';
  r.to(EVOLVE_LANDS_AT + SCENE_EVERY_BARS);
  assert.notDeepEqual(r.st.params, mine);
  r.to(EVOLVE_LANDS_AT + SCENE_EVERY_BARS + 1);
  assert.deepEqual(r.st.params, mine);
  r.to(KEEP_LANDS_AT + SCENE_EVERY_BARS);
  assert.equal(r.st.pic.seed, 900, 'and LOIS has a turn');
  r.done();
});
ok('E2c an undo of the way home keeps the loan for its whole time again', () => {
  const r = rig({ params: { composition: START.look, ...DIALS }, pic: { seed: 5, seedOffsets: {} } });
  const mine = r.st.params;
  r.to(EVOLVE_LANDS_AT);
  const his = r.st.params;
  r.to(EVOLVE_LANDS_AT + SCENE_EVERY_BARS);
  assert.deepEqual(r.st.params, mine);
  emit(Events.PERSONA_UNDO);
  assert.deepEqual(r.st.params, his);
  r.to(EVOLVE_LANDS_AT + SCENE_EVERY_BARS + 10);
  assert.deepEqual(r.st.params, his);
  r.to(EVOLVE_LANDS_AT + 2 * SCENE_EVERY_BARS);
  assert.deepEqual(r.st.params, mine);
  r.done();
});
ok('E2d taking an evolve back leaves no loan behind, and a restart of the bars counts the loan anew', () => {
  const r = rig({ params: { composition: START.look, ...DIALS }, pic: { seed: 5, seedOffsets: {} }, keeps: [KEEP] });
  const mine = r.st.params;
  r.to(EVOLVE_LANDS_AT);
  emit(Events.PERSONA_UNDO);
  assert.deepEqual(r.st.params, mine);
  r.to(KEEP_LANDS_AT + SCENE_EVERY_BARS);
  assert.equal(r.st.pic.seed, 900, 'LOIS still has a turn');
  r.st.offDuty = 'lois';
  emit(Events.CLOCK_BAR, { bar: 1 });
  for (let b = 2; b <= SCENE_EVERY_BARS + 2; b++) emit(Events.CLOCK_BAR, { bar: b });
  assert.equal(r.st.pic.seed, 5, 'home 64 bars after the restart');
  r.done();
});
ok('E3 a phrase is three turns, two bars each, and home; an undo or a new roll ends it', () => {
  const start = () => rig({ pic: { seed: 5, seedOffsets: { a: 2 } } });
  const at = PHRASE_LANDS_AT;
  let r = start();
  r.to(at + 20);
  assert.deepEqual(r.st.pics, [
    [at, 6],
    [at + 2, 7],
    [at + 4, 8],
    [at + 6, 5],
  ]);
  assert.deepEqual(r.st.pic, { seed: 5, seedOffsets: { a: 2 } });
  r.done();
  r = start();
  r.to(at + 3);
  assert.equal(getSceneView().undoable, true);
  emit(Events.PERSONA_UNDO);
  r.to(at + 20);
  assert.equal(r.st.pic.seed, 5);
  assert.equal(r.st.pics.length, 3);
  r.done();
  r = start();
  r.to(at + 1);
  r.st.pic = { seed: 777, seedOffsets: {} };
  r.to(at + 20);
  assert.equal(r.st.pic.seed, 777, 'the roll stands');
  r.done();
  r = start();
  r.to(at + 1);
  emit(Events.CLOCK_BAR, { bar: 1 });
  assert.equal(r.st.pic.seed, 5, 'REC starts on the artist’s own picture');
  r.done();
  r = start();
  r.to(at + 1);
  emit(Events.CLOCK_RESTART);
  assert.equal(r.st.pic.seed, 5, 'and before its first bar');
  r.done();
  r = start();
  r.to(at + 1);
  r.st.driven = true; // EVOLVE comes on: the phrase goes home first
  r.to(at + 20);
  assert.equal(r.st.pic.seed, 5);
  r.done();
  r = start();
  r.to(at + 1);
  r.st.pic = { ...r.st.pic, seedOffsets: { a: 99 } }; // the artist rerolled one stream
  r.to(at + 20);
  assert.equal(r.st.pic.seedOffsets.a, 99, 'their reroll stands');
  r.done();
  r = start();
  r.st.driven = true; // EVOLVE, PHRASE or the hits queue is running
  r.to(at + 20);
  assert.equal(r.st.pics.length, 0);
  r.done();
});
ok('E4 a keep: one tap takes back its layout and its picture; the store lays it without undo, colours or locks', () => {
  const r = rig({ params: { composition: START.look, ...DIALS }, pic: { seed: 5, seedOffsets: {} }, keeps: [KEEP] });
  const mine = r.st.params;
  for (const k of ['scale', 'rotate', 'jitter', 'density', 'breath', 'lifeDrift']) r.st.lockedKeys[k] = true; // no evolve
  r.to(KEEP_LANDS_AT);
  assert.deepEqual([r.st.pic.seed, r.st.params.mode], [900, 'radial'], getSceneView()?.words);
  emit(Events.PERSONA_UNDO);
  assert.deepEqual(r.st.params, mine);
  assert.equal(r.st.pic.seed, 5);
  r.done();
  const S = () => useStore.getState();
  if (S().voiceMix) S().commitVoiceMix();
  useStore.setState({ lockedParams: { squash: true } });
  const [undos, palette, squash] = [S().historyUndoStack.length, S().paletteId, S().layoutParams.squash];
  S().wearPicture(KEEP);
  S().wearKeepLayout({ ...S().layoutParams, mode: 'radial', squash: 0.99 });
  S().commitVoiceMix();
  assert.deepEqual([S().layoutParams.mode, S().seed, S().paletteId], ['radial', 900, palette]);
  assert.equal(S().layoutParams.squash, squash);
  assert.equal(S().historyUndoStack.length, undos);
});
console.log(`sceneMovesLive.selfcheck: ${n} checks passed`);
process.exit(0);
