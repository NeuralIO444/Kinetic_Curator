// loisCutLive.selfcheck.mjs — LOIS cuts on a phrase, for a phrase, with a reason; the artist and the Director win.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { emit, Events } from '../composition/eventBus.js';
import { useStore } from '../state/store.js';
import { overlayScene, startPlayback } from '../gl/playback.mjs';
import { buildArchiveCorpus, entriesForRoom } from '../personas/personaArchive.mjs';
import { STAGE_EVERY_BARS, asksAt } from './stageMoves.mjs';
import { landingBar } from './mindConduct.js';
import { lastMover, noteLastMove } from './lastMove.mjs';
import {
  CUT_AMOUNT,
  CUT_EVERY_BARS,
  CUT_HANDS_OFF_BARS,
  CUT_LANDS_AT,
  CUT_PHRASE_BARS,
  HUSH_AMOUNT,
  HUSH_LANDS_AT,
  getCutView,
  startLoisCut,
} from './loisCutLive.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const dir = new URL('../personas/archive/lois/', import.meta.url);
const SHELF = buildArchiveCorpus(
  readdirSync(dir)
    .filter((f) => f.endsWith('.md') && f !== 'voice.md')
    .map((f) => ({ persona: 'lois', file: f.slice(0, -3), text: readFileSync(new URL(f, dir), 'utf8') })),
).chunks;
function rig(o = {}) {
  const st = { clear: 0, tier: 't4', replaying: false, taken: false, writes: 0, ...o };
  let timer = null;
  const lois = startLoisCut({
    getTier: () => st.tier,
    getClear: () => st.clear,
    setClear: (v) => {
      st.clear = v;
      st.writes++;
    },
    isTaken: () => st.taken,
    getEntries: (c, t, tags) => (st.empty ? [] : entriesForRoom(SHELF, 'lois', c, tags, t)),
    ...(st.lead === undefined
      ? {}
      : {
          getHush: () => st.hush,
          setHush: (v, lead) => {
            st.hush = v;
            if (lead !== undefined) st.led = lead;
          },
          getLead: () => st.lead,
          isLeading: () => !st.gone,
        }),
    getSeed: () => 7,
    getBpm: () => 120,
    isReplaying: () => st.replaying,
    every: (fn) => {
      timer = fn;
      return () => {
        if (timer === fn) timer = null;
      };
    },
  });
  let bar = 0;
  const finish = () => {
    while (timer) timer();
  };
  return {
    st,
    finish,
    tick: () => timer && timer(),
    to(b, each = finish) {
      while (bar < b) {
        emit(Events.CLOCK_BAR, { bar: ++bar });
        each();
      }
    },
    reset(b) {
      bar = b - 1;
      this.to(b);
    },
    done: () => lois.stop(),
  };
}

ok(
  'A1 once in 32 bars, on a phrase DAVIS never lands a stage move on, for one phrase, and then every mark is back',
  () => {
    const r = rig();
    const clear = [];
    for (let b = 1; b <= 128; b++) {
      r.to(b);
      if (r.st.clear > 0) clear.push(b);
    }
    assert.deepEqual(
      clear,
      [0, 1, 2, 3].flatMap((k) => [24, 25, 26, 27].map((b) => b + k * CUT_EVERY_BARS)),
    );
    const davis = [];
    for (let b = 0; b < 2 * STAGE_EVERY_BARS; b++) if (asksAt(b)) davis.push(landingBar(b) % CUT_EVERY_BARS);
    assert.ok(!davis.includes(CUT_LANDS_AT) && CUT_LANDS_AT % CUT_PHRASE_BARS === 0);
    r.done();
  },
);
ok('A2 it eases, both ways', () => {
  const r = rig();
  r.to(23);
  r.to(24, () => {});
  const seen = [r.st.clear];
  for (let i = 0; i < 40; i++) {
    r.tick();
    seen.push(r.st.clear);
  }
  for (let i = 1; i < seen.length; i++) assert.ok(Math.abs(seen[i] - seen[i - 1]) < 0.18);
  assert.ok(Math.min(...seen) < 0 && Math.max(...seen) > CUT_AMOUNT.mid * 1.08, 'it leans back first and swings past');
  assert.equal(seen.at(-1), CUT_AMOUNT.mid);
  r.done();
});
ok('A3 the room sizes it, and he waits while the Director rests the stage', () => {
  for (const intensity of ['low', 'mid', 'peak']) {
    const r = rig();
    emit(Events.DIRECTOR_ROOM, { intensity, relaxing: false });
    r.to(24);
    assert.equal(r.st.clear, CUT_AMOUNT[intensity]);
    r.done();
  }
  const r = rig();
  r.to(22);
  emit(Events.DIRECTOR_ROOM, { intensity: 'peak', relaxing: true });
  r.to(27);
  assert.equal(r.st.clear, 0);
  r.done();
});
ok('B1 any hand on the stage brings the marks back, and he keeps off for 32 bars', () => {
  for (const [event, p] of [
    [Events.LAYOUT_PARAM, { key: 'density', value: 40 }],
    [Events.DICE_CAST, { assetIds: ['a'] }],
    [Events.LAYOUT_PRESET, {}],
    [Events.PERSONA_UNDO, undefined],
  ]) {
    const r = rig();
    r.to(25);
    assert.ok(r.st.clear > 0 && getCutView().undoable);
    emit(event, p);
    r.finish();
    assert.equal(r.st.clear, 0);
    assert.equal(getCutView().undoable, false);
    const w = r.st.writes;
    r.to(25 + CUT_HANDS_OFF_BARS);
    assert.equal(r.st.writes, w);
    r.done();
  }
});
ok('B2 no entry, a low tier, his dial in the artist’s hand or a playing take: nothing', () => {
  for (const o of [{ empty: true }, { tier: 't2' }, { taken: true }, { replaying: true }]) {
    const r = rig(o);
    r.to(64);
    assert.equal(r.st.writes, 0, JSON.stringify(o));
    r.done();
  }
});
ok('B3 a take, a loaded project, a restarted clock and stopping never leave the stage half empty', () => {
  const during = (fn) => {
    const r = rig();
    r.to(25);
    assert.ok(r.st.clear > 0);
    fn(r);
    r.finish();
    assert.equal(r.st.clear, 0);
    r.done();
  };
  during((r) => {
    r.st.replaying = true;
    r.to(26);
  });
  during(() => emit(Events.PROJECT_LOADED));
  during((r) => r.reset(1));
  during((r) => r.done());
});
ok('B3b another layout, a favorite or a variation brings the marks back; the lean and filing a favorite do not', () => {
  const after = (event, payload, opts) => {
    const r = rig();
    r.to(25);
    const was = r.st.clear;
    assert.ok(was > 0);
    emit(event, payload, opts);
    r.finish();
    const now = r.st.clear;
    r.done();
    return now === 0 ? 'back' : now === was ? 'stays' : now;
  };
  for (const e of [Events.MODE_LOAD, Events.MODE_REROLL, Events.LAYOUT_VARY, Events.LAYOUT_PARAM])
    assert.equal(after(e, {}), 'back', e);
  for (const action of ['recall', 'morph']) assert.equal(after(Events.DAVIS_FAVORITE, { action }), 'back', action);
  assert.equal(after(Events.DAVIS_FAVORITE, { action: 'add' }), 'stays');
  assert.equal(after(Events.LAYOUT_PARAM, { key: 'accumulationWetness' }, { cause: 'lean' }), 'stays');
});
ok('B4 the undo takes back the newer of the two personas’ moves', () => {
  noteLastMove('lois', 24);
  noteLastMove('davis', 40);
  assert.equal(lastMover(), 'davis');
  noteLastMove('lois', 24); // said again: no newer for it
  assert.equal(lastMover(), 'davis');
  noteLastMove('davis', 200);
  noteLastMove('lois', null);
  noteLastMove('lois', 8); // REC started the bars over: a low bar can be the newer move
  assert.equal(lastMover(), 'lois');
  noteLastMove('lois', 56);
  assert.equal(lastMover(), 'lois');
  noteLastMove('lois', null);
  assert.equal(lastMover(), 'davis');
  noteLastMove('davis', null);
  assert.equal(lastMover(), null);
  const r = rig();
  r.to(25);
  noteLastMove('davis', 26);
  emit(Events.PERSONA_UNDO);
  r.finish();
  assert.ok(r.st.clear > 0, 'it was not his move the artist took back');
  noteLastMove('davis', null);
  r.done();
});
ok('B5 the reason comes from his own shelf, and the words name no person', () => {
  const r = rig();
  r.to(24);
  assert.ok(getCutView().why.cite.startsWith('archive/lois/'));
  assert.equal(getCutView().words, 'cleared the stage');
  r.done();
  assert.equal(getCutView(), null);
});
ok('D1 sixteen bars from the cut one part of the music leads for a phrase, eased, and the marks stay put', () => {
  const r = rig({ lead: 'band.sub', hush: 0 });
  const [hushed, clear] = [[], []];
  for (let b = 1; b <= 64; b++) {
    r.to(b);
    if (r.st.hush > 0) hushed.push(b);
    if (r.st.clear > 0) clear.push(b);
  }
  assert.deepEqual(hushed, [8, 9, 10, 11, 40, 41, 42, 43]);
  assert.deepEqual(clear, [24, 25, 26, 27, 56, 57, 58, 59]);
  assert.equal(r.st.led, 'band.sub');
  const davis = [];
  for (let b = 0; b < 2 * STAGE_EVERY_BARS; b++) if (asksAt(b)) davis.push(landingBar(b) % CUT_EVERY_BARS);
  assert.ok(!davis.includes(HUSH_LANDS_AT));
  r.done();
});
ok('D2 the words, the reason, the size of the room; no sound or one part alone and he leaves it', () => {
  for (const intensity of ['low', 'mid', 'peak']) {
    const r = rig({ lead: 'beat', hush: 0 });
    emit(Events.DIRECTOR_ROOM, { intensity, relaxing: false });
    r.to(8);
    assert.equal(r.st.hush, HUSH_AMOUNT[intensity]);
    assert.equal(getCutView().words, 'let the beat lead');
    assert.ok(getCutView().why.cite.startsWith('archive/lois/'));
    r.done();
    assert.equal(r.st.hush, 0);
  }
  const r = rig({ lead: null, hush: 0 });
  r.to(12);
  assert.equal(r.st.hush, 0);
  r.done();
});
ok('D3 a hand on the reactions, or the undo, brings them back at once; DAVIS turning one does not', () => {
  const after = (event, p, meta) => {
    const r = rig({ lead: 'beat', hush: 0 });
    r.to(9);
    assert.ok(r.st.hush > 0);
    emit(event, p, meta);
    r.finish();
    const h = r.st.hush;
    r.to(56);
    r.done();
    return h;
  };
  assert.equal(after(Events.AUDIO_ROUTES_SET, { routes: null, continuous: false }), 0);
  assert.equal(after(Events.PERSONA_UNDO), 0);
  for (const cause of ['persona:davis', 'ownership'])
    assert.ok(
      after(Events.AUDIO_ROUTES_SET, { routes: null, continuous: false, skipUndo: true }, { cause }) > 0,
      cause,
    );
});
ok('D4 the lead is let go halfway: the others ease back at the next bar', () => {
  const r = rig({ lead: 'beat', hush: 0 });
  r.to(9);
  r.st.gone = true;
  const seen = [r.st.hush];
  r.to(10, () => {
    for (let i = 0; i < 40; i++) {
      r.tick();
      seen.push(r.st.hush);
    }
  });
  assert.equal(seen.at(-1), 0);
  for (let i = 1; i < seen.length; i++) assert.ok(Math.abs(seen[i] - seen[i - 1]) < 0.18);
  r.done();
});
ok('C1 the cut is no part of the document: an undo entry and the layout parameters never hold it', () => {
  const before = JSON.stringify(useStore.getState().layoutParams);
  useStore.getState().setStageClear(0.8);
  assert.equal(useStore.getState().stageClear, 0.8);
  assert.equal(JSON.stringify(useStore.getState().layoutParams), before);
  useStore.getState().setLayoutParam('squash', 0.4);
  assert.ok(!JSON.stringify(useStore.getState().historyUndoStack.at(-1)).includes('stageClear'));
  useStore.getState().setStageClear(NaN);
  assert.equal(useStore.getState().stageClear, 0);
});
ok('C2 a take carries it per frame, and a take without it plays without it', () => {
  assert.equal(typeof startPlayback, 'function');
  const loop = readFileSync(new URL('../gl/liveLoop.mjs', import.meta.url), 'utf8');
  assert.ok(loop.includes('...(stageClear !== 0 ? { stageClear } : {})'));
  const play = readFileSync(new URL('../gl/playback.mjs', import.meta.url), 'utf8');
  assert.ok(play.includes('out.stageClear = rec.stageClear ?? 0;'));
  assert.ok(play.includes('out.stageKept = rec.stageKept ?? [];'));
  assert.ok(loop.includes('if (s.batchPaused) stageClear = 0;'), 'a batch edition is never cut');
  assert.match(loop, /function sceneSignature[\s\S]*?s\.stageClear,/, 'a paused stage shows the undo');
  assert.equal(overlayScene({ stageClear: 0.5 }).stageClear, 0.5, 'live: untouched');
});
console.log(`loisCutLive.selfcheck: ${n} checks passed`);
