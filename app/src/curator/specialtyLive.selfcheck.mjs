// specialtyLive.selfcheck.mjs — a picked specialist sets how the stage answers the finger and moves one effect for a phrase;
// every dial it borrows goes back, and the artist wins.
import assert from 'node:assert/strict';
import { emit, Events } from '../composition/eventBus.js';
import { PARAM_SPEC } from '../data/layout-modes.js';
import { canArrange } from '../engine/arrange.mjs';
import { canFit } from '../engine/interlock.mjs';
import { STAGE_CONTROLS } from './stageMoves.mjs';
import { pushToUndo } from '../state/history.js';
import { useStore } from '../state/store.js';
import { hornLabel } from './hornFaces.js';
import { FIT_DIALS, FIT_REST_BARS, nextFit } from './escherFit.mjs';
import { lastMover, noteLastMove } from './lastMove.mjs';
import { pickedPersonas } from './pickedPersonas.js';
import { setActivePersona } from './taste.js';
import { SPECIALTIES, SPECIALTY_CONTROLS, dialNow } from './specialties.mjs';
import {
  COVER_LANDS_AT,
  EVOLVE_LANDS_AT,
  KEEP_LANDS_AT,
  PALETTE_LANDS_AT,
  SCENE_EVERY_BARS,
} from './sceneMovesLive.js';
import { CUT_EVERY_BARS, CUT_LANDS_AT, HUSH_LANDS_AT } from './loisCutLive.js';
import {
  EFFECT_HOLD_BARS,
  SHADER_EVERY_BARS,
  SPECIALTY_HANDS_OFF_BARS,
  getSpecialtyView,
  startSpecialty,
} from './specialtyLive.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const store = () => useStore.getState();
const dial = (key) => dialNow(store().layoutParams, key);
const BASE = store().layoutParams;

/** The driver on the real store, with a hand-turned timer. */
function rig({ who = [], params = {}, ...o } = {}) {
  const st = { who, replaying: false, shaders: true, ...o };
  useStore.setState({
    layoutParams: { ...BASE, mode: 'swarm', ...params },
    lockedParams: {},
    voiceMix: null,
    historyUndoStack: [],
    historyRedoStack: [],
  });
  const timers = new Set();
  const live = startSpecialty({
    getWho: () => st.who,
    getStage: () => {
      const s = store();
      if (s.voiceMix) return null;
      const { layoutParams: lp, lockedParams: locked, activeLayerId: layerId } = s;
      return {
        params: lp,
        locked,
        layerId,
        swarm: lp.mode === 'swarm',
        shaders: st.shaders,
        fits: { interlock: canFit(lp.mode), arrange: canArrange(lp.mode), totemLiteral: lp.mode === 'totem' },
        totem: lp.mode === 'totem',
      };
    },
    setParam: (key, value) => store().setLayoutParam(key, value, { skipUndo: true, keepVoice: true }),
    mendLayer: (id, fix) =>
      useStore.setState((s) => {
        const snap = s.layerSnapshots[id];
        return snap
          ? { layerSnapshots: { ...s.layerSnapshots, [id]: { ...snap, layoutParams: fix(snap.layoutParams) } } }
          : {};
      }),
    getWhy: st.getWhy,
    getSeed: () => 0,
    getBpm: () => 120,
    isReplaying: () => st.replaying,
    every: (fn) => {
      timers.add(fn);
      return () => timers.delete(fn);
    },
  });
  let bar = 0;
  const tick = () => {
    for (const f of [...timers]) f();
  };
  const finish = () => {
    for (let i = 0; timers.size && i < 500; i++) tick();
    assert.equal(timers.size, 0, 'a glide ends');
  };
  return {
    st,
    tick,
    finish,
    timers,
    to(b, each = finish) {
      while (bar < b) {
        emit(Events.CLOCK_BAR, { bar: ++bar });
        each();
      }
    },
    restart() {
      bar = 0;
      this.to(1);
    },
    done: () => live.stop(),
  };
}
/** The artist's own slider: the event, then the write, as the panels do it. */
const hand = (key, value) => {
  emit(Events.LAYOUT_PARAM, { key, value });
  store().setLayoutParam(key, value);
};

ok('T1 the table: every dial exists, every aim is in its range, nothing DAVIS holds, no name on a surface', () => {
  for (const [id, row] of Object.entries(SPECIALTIES)) {
    assert.match(hornLabel(id), /^[a-z ]+$/);
    assert.notEqual(hornLabel(id), id);
    for (const [key, aim] of [...Object.entries(row.touch), ...row.effects.map((e) => [e.key, e.aim])]) {
      assert.ok(SPECIALTY_CONTROLS[key], key);
      assert.ok(aim >= PARAM_SPEC[key].min && aim <= PARAM_SPEC[key].max, `${id} ${key}`);
      assert.ok(!STAGE_CONTROLS.some((c) => c.key === key), `${key} is DAVIS's`);
    }
  }
});
ok('T2 an effect lands where no other persona lands a big move, and is gone before the next one', () => {
  const others = new Set([12, 28, 44, 60, PALETTE_LANDS_AT, COVER_LANDS_AT, EVOLVE_LANDS_AT, KEEP_LANDS_AT]);
  for (let b = 0; b < SCENE_EVERY_BARS; b += CUT_EVERY_BARS) others.add(b + CUT_LANDS_AT).add(b + HUSH_LANDS_AT);
  for (let b = 0; b < SCENE_EVERY_BARS; b += SHADER_EVERY_BARS)
    for (let k = 0; k <= EFFECT_HOLD_BARS; k++) assert.ok(!others.has(b + k), `bar ${b + k}`);
});
ok('A1 nobody picked, or DAVIS or LOIS, and nothing is written in 128 bars', () => {
  for (const who of [[], [null, null], [null, 'davis'], [null, 'lois']]) {
    const r = rig({ who });
    const before = store().layoutParams;
    r.to(128);
    assert.equal(store().layoutParams, before);
    assert.equal(getSpecialtyView(), null);
    r.done();
  }
});
ok(
  'A0 who: the horn handed the stage and the voice in the Taste menu, and a fresh app has picked nobody with a specialty',
  () => {
    assert.deepEqual(pickedPersonas(), [null, 'davis']);
    setActivePersona('mohr');
    useStore.setState({ poemDoctrine: 'carson' });
    assert.deepEqual(pickedPersonas(), ['carson', 'mohr']);
    useStore.setState({ poemDoctrine: null });
    setActivePersona('davis');
  },
);
ok('A2 touch: it comes on over a bar at the next phrase, stays, and goes home when the persona is let go', () => {
  const r = rig({ who: [null, 'mohr'] });
  r.to(3);
  assert.equal(dial('obstacle'), 0);
  r.to(4, r.tick);
  assert.ok(dial('obstacle') > 0 && dial('obstacle') < 0.1, 'it eases');
  r.finish();
  assert.equal(dial('obstacle'), 1);
  assert.equal(dial('obstacleRadius'), 170);
  r.to(60);
  assert.equal(dial('obstacle'), 1);
  r.st.who = [null, null];
  r.to(61);
  assert.equal(dial('obstacle'), 0);
  assert.equal(dial('obstacleRadius'), 120);
  assert.equal(getSpecialtyView(), null);
  r.done();
});
ok(
  'A3 touch: another persona starts from the artist’s dials, and a layout that does not answer the finger is left alone',
  () => {
    const r = rig({ who: [null, 'mohr'], params: { gravityWells: 2.2 } });
    r.to(4);
    r.st.who = [null, 'reas'];
    r.to(8);
    assert.equal(dial('obstacle'), 0);
    assert.equal(dial('gravityWells'), 3.5);
    r.st.who = [];
    r.to(9);
    assert.equal(dial('gravityWells'), 2.2);
    r.done();
    const g = rig({ who: [null, 'mohr'], params: { mode: 'grid' } });
    g.to(12);
    assert.equal(dial('obstacle'), 0);
    g.done();
  },
);
ok('B1 shaders: with ACCUM on, one effect rises for a phrase and goes home', () => {
  const r = rig({ who: [null, 'menkman'], params: { accumulation: true, accumulationTunnel: 0.1 } });
  r.to(15);
  assert.equal(dial('accumulationTunnel'), 0.1);
  r.to(16);
  const moved = ['accumulationTunnel', 'accumulationPrism'].filter((k) => dial(k) !== (k.endsWith('l') ? 0.1 : 0));
  assert.equal(moved.length, 1);
  assert.match(getSpecialtyView().words, /^raises (tunnel|prism) for a phrase$/);
  r.to(16 + EFFECT_HOLD_BARS);
  assert.equal(dial('accumulationTunnel'), 0.1);
  assert.equal(dial('accumulationPrism'), 0);
  assert.equal(store().layoutParams.accumulation, true);
  r.done();
});
ok('B2 shaders: with ACCUM off one effect comes in alone, leaves, and the artist’s dials are as they were', () => {
  const r = rig({
    who: ['greiman'],
    params: { accumulation: false, accumulationWetness: 0.4, accumulationPrism: 0.9 },
  });
  r.to(16, r.tick);
  assert.equal(store().layoutParams.accumulation, true);
  const lit = Object.keys(SPECIALTY_CONTROLS).filter(
    (k) => k.startsWith('accum') && k !== 'accumulationFade' && dial(k) > 0,
  );
  assert.ok(lit.length <= 1, String(lit));
  r.finish();
  assert.equal(dial('accumulationFade'), 16, 'and the trail lasts long enough to show it');
  assert.match(getSpecialtyView().words, /^brings in /);
  assert.equal(dial('accumulationWetness'), 0);
  r.to(16 + EFFECT_HOLD_BARS, r.tick);
  assert.equal(store().layoutParams.accumulation, true, 'it falls before ACCUM goes');
  r.finish();
  assert.equal(store().layoutParams.accumulation, false);
  assert.equal(dial('accumulationWetness'), 0.4);
  assert.equal(dial('accumulationPrism'), 0.9);
  assert.equal(dial('accumulationFade'), 5.4);
  r.done();
});
ok('B3 HARD EDGE only takes effects down, and never brings one in', () => {
  const r = rig({ who: [null, 'benjamin'], params: { accumulation: false, accumulationPrism: 0.3 } });
  r.to(32);
  assert.equal(store().layoutParams.accumulation, false);
  hand('accumulation', true);
  store().setLayoutParam('accumulationPrism', 0.3);
  r.to(64);
  assert.equal(dial('accumulationPrism'), 0);
  assert.match(getSpecialtyView().words, /^lowers prism/);
  r.done();
  assert.equal(dial('accumulationPrism'), 0.3);
});
ok('B4 no effect while ACCUM cannot show, and one that is in goes home when that starts', () => {
  const r = rig({ who: [null, 'menkman'], shaders: false });
  r.to(16);
  assert.equal(store().layoutParams.accumulation, false);
  r.st.shaders = true;
  r.to(32);
  assert.equal(store().layoutParams.accumulation, true);
  r.st.shaders = false;
  r.to(33);
  assert.equal(store().layoutParams.accumulation, false);
  r.done();
});
ok('C1 the artist’s hand on a borrowed dial keeps it for 32 bars, also in the middle of the ease', () => {
  const r = rig({ who: [null, 'mohr'] });
  r.to(4, r.tick);
  r.tick();
  hand('obstacle', 0.25);
  r.finish();
  assert.equal(dial('obstacle'), 0.25);
  assert.equal(dial('obstacleRadius'), 170);
  r.to(4 + SPECIALTY_HANDS_OFF_BARS - 1);
  r.st.who = [];
  r.to(4 + SPECIALTY_HANDS_OFF_BARS);
  assert.equal(dial('obstacle'), 0.25, 'letting the persona go does not take the artist’s value');
  r.done();
});
ok('C2 a hand on ACCUM or the effect that is in: the trail is theirs, the other dials return', () => {
  const r = rig({ who: [null, 'menkman'], params: { accumulation: false, accumulationWetness: 0.4 } });
  r.to(16);
  const key = ['accumulationTunnel', 'accumulationPrism'].find((k) => dial(k) > 0);
  hand(key, 0.66);
  r.to(40);
  assert.equal(dial(key), 0.66);
  assert.equal(store().layoutParams.accumulation, true);
  assert.equal(dial('accumulationWetness'), 0.4);
  r.done();
  const q = rig({ who: [null, 'menkman'], params: { accumulation: false, accumulationWetness: 0.4 } });
  q.to(16);
  hand('accumulation', false);
  q.to(30);
  assert.equal(store().layoutParams.accumulation, false);
  assert.equal(dial('accumulationWetness'), 0.4);
  assert.equal(dial('accumulationTunnel') + dial('accumulationPrism'), 0);
  q.done();
});
ok('C3 a locked dial is never written, and a lock on ACCUM keeps an effect out', () => {
  const r = rig({ who: [null, 'mohr'] });
  useStore.setState({ lockedParams: { obstacle: true } });
  r.to(8);
  assert.equal(dial('obstacle'), 0);
  r.done();
  const q = rig({ who: [null, 'menkman'] });
  useStore.setState({ lockedParams: { accumulation: true } });
  q.to(16);
  assert.equal(store().layoutParams.accumulation, false);
  q.done();
});
ok('C4 a new Look that deals the effects keeps its own values', () => {
  const r = rig({ who: [null, 'menkman'], params: { accumulation: false, accumulationWetness: 0.4 } });
  r.to(16);
  const dealt = { accumulation: true, accumulationTunnel: 0.2, accumulationPrism: 0.2, accumulationWetness: 0 };
  useStore.setState((s) => ({ layoutParams: { ...s.layoutParams, ...dealt } }));
  r.to(30);
  for (const [k, v] of Object.entries(dealt)) assert.equal(store().layoutParams[k], v, k);
  r.done();
});
ok('C5 one tap takes the move back, and only when it is the last one', () => {
  const r = rig({ who: [null, 'mohr'] });
  r.to(4);
  assert.equal(lastMover(), 'specialist');
  assert.equal(getSpecialtyView().undoable, true);
  emit(Events.PERSONA_UNDO);
  r.finish();
  assert.equal(dial('obstacle'), 0);
  assert.equal(getSpecialtyView().undoable, false);
  r.to(20);
  assert.equal(dial('obstacle'), 0, 'and it keeps off');
  r.done();
});
ok('D1 an undo entry holds the artist’s values, and Cmd-Z in the middle strands nothing', () => {
  const r = rig({ who: [null, 'menkman'], params: { accumulation: false, accumulationWetness: 0.4 } });
  r.to(16);
  useStore.setState(pushToUndo(store(), true)); // a discrete action, past the slider debounce
  const entry = store().historyUndoStack.at(-1);
  assert.equal(entry.layoutParams.accumulation, false);
  assert.equal(entry.layoutParams.accumulationWetness, 0.4);
  store().undo();
  r.to(40);
  assert.equal(store().layoutParams.accumulation, false);
  assert.equal(dial('accumulationWetness'), 0.4);
  r.done();
});
ok('D2 a layer switch hands the dials back on the layer they were borrowed on', () => {
  const r = rig({ who: [null, 'mohr'] });
  const first = store().activeLayerId;
  r.to(4);
  // an old project may hold a second content layer (#2038 deals only one today)
  useStore.setState((s) => ({ layers: [...s.layers, { ...s.layers[0], id: 'layer-2', name: 'KC-2' }] }));
  store().setActiveLayer('layer-2');
  assert.equal(store().activeLayerId, 'layer-2');
  r.st.who = [];
  r.to(5);
  assert.equal(dialNow(store().layerSnapshots[first].layoutParams, 'obstacle'), 0);
  r.done();
  store().setActiveLayer(first);
  assert.equal(dial('obstacle'), 0);
});
ok('D3 a take plays without it, a crossfade is waited out, a rest is kept', () => {
  const r = rig({ who: [null, 'mohr'], replaying: true });
  r.to(8);
  assert.equal(dial('obstacle'), 0);
  r.st.replaying = false;
  r.to(12, r.tick);
  const mid = dial('obstacle');
  useStore.setState({ voiceMix: { to: { params: {} } } });
  for (let i = 0; i < 40; i++) r.tick();
  assert.equal(dial('obstacle'), mid);
  useStore.setState({ voiceMix: null });
  r.finish();
  assert.equal(dial('obstacle'), 1);
  r.done();
  const q = rig({ who: [null, 'mohr'] });
  emit(Events.DIRECTOR_ROOM, { intensity: 'peak', relaxing: true });
  q.to(7);
  assert.equal(dial('obstacle'), 0);
  q.done();
});
ok('D4 the bar counter starting over brings an effect home, and a loaded project keeps its own dials', () => {
  const r = rig({ who: [null, 'menkman'] });
  r.to(16);
  r.restart();
  assert.equal(store().layoutParams.accumulation, false);
  r.done();
  const q = rig({ who: [null, 'mohr'] });
  q.to(4);
  useStore.setState((s) => ({ layoutParams: { ...s.layoutParams, obstacle: 1, obstacleRadius: 170 } }));
  emit(Events.PROJECT_LOADED, {});
  q.st.who = [];
  q.to(8);
  assert.equal(dial('obstacle'), 1);
  q.done();
});
ok('D5 stopping the driver hands everything back', () => {
  const r = rig({ who: ['carson', 'oxman'], params: { accumulation: false } });
  r.to(16);
  assert.equal(store().layoutParams.accumulation, true);
  r.done();
  assert.equal(store().layoutParams.accumulation, false);
  assert.equal(dial('obstacle'), 0);
  assert.equal(dial('gravityWells'), dialNow({}, 'gravityWells'));
});
// INTERLOCK (escherFit.mjs). `moved(bar)`: another director's move lands on that bar.
const quietStage = () => ['davis', 'lois', 'scene', 'garden'].forEach((k) => noteLastMove(k, null));
const fits = () => ['interlock', 'arrange', 'totemLiteral'].map(dial);
/** Run to `end`, with `who` moving on the first bar of every phrase; returns the bars where his dials changed. */
const jam = (r, from, end, who = 'davis') => {
  const bars = [];
  for (let b = from; b <= end; b++) {
    if (who && b % 4 === 0) noteLastMove(who, b);
    const before = fits();
    r.to(b);
    if (fits().some((v, i) => v !== before[i])) bars.push(b);
  }
  return bars;
};
ok('E1 INTERLOCK answers two bars after a move, once in two phrases, and never moves first', () => {
  quietStage();
  const r = rig({ params: { mode: 'grid' } });
  assert.deepEqual(jam(r, 1, 40, null), []);
  assert.deepEqual(jam(r, 41, 63), [46, 54, 62]);
  assert.match(hornLabel(getSpecialtyView().who), /interlock/i);
  r.done();
});
ok('E2 one step is eased, half of theirs, on one dial', () => {
  quietStage();
  const r = rig({ params: { mode: 'grid' } });
  r.to(4);
  noteLastMove('davis', 4);
  r.to(5);
  r.to(6, r.tick);
  const [a, b] = fits();
  assert.ok(a + b < 0.02, 'it starts gently');
  for (let i = 0; i < 9; i++) r.tick();
  assert.ok(dial('interlock') + dial('arrange') < 0.08, 'and is not half way after a quarter of the time');
  r.finish();
  assert.deepEqual(fits().slice(0, 2).sort(), [0, 0.2]);
  jam(r, 8, 15);
  assert.deepEqual(fits().slice(0, 2), [0.2, 0.33], 'a family changes by whole thirds, so no mark rests half changed');
  r.done();
});
ok('E3 he goes a few steps out and walks home to the artist’s value, never past either', () => {
  for (const intensity of ['low', 'mid', 'peak'])
    for (const [key, { top }] of Object.entries(FIT_DIALS)) {
      const home = key === 'totemLiteral' ? 0.2 : 0.13;
      let [v, back, out, homes] = [home, false, 0, 0];
      for (let turn = 0; turn < 60; turn++) {
        const m = nextFit({
          now: () => v,
          homes: () => home,
          homeward: () => back,
          can: (k) => k === key,
          intensity,
          turn,
        });
        assert.ok(m && m.value !== v && m.value >= home && m.value <= top, `${key} ${v}`);
        if (m.value === top) out++;
        if (m.value === home) homes++;
        back = m.value !== home && (m.homeward || m.value === top);
        v = m.value;
      }
      assert.ok(out > 2 && homes > 2, `${key} goes out and comes home`);
    }
});
ok('E4 he lays out under LOIS’s cut, also when someone moves inside it', () => {
  quietStage();
  const r = rig({ params: { mode: 'grid' } });
  assert.deepEqual(jam(r, 1, 40, 'lois'), []);
  assert.deepEqual(jam(r, 41, 60, null), [], 'nor once it is over');
  r.to(64);
  noteLastMove('lois', 64);
  noteLastMove('scene', 65);
  r.to(67);
  assert.deepEqual(fits().slice(0, 2), [0, 0]);
  r.done();
});
ok('E5 on TOTEM he makes one step a phrase and only tends the shape; on a flock he does nothing', () => {
  quietStage();
  const r = rig({ params: { mode: 'totem' } });
  assert.deepEqual(jam(r, 1, 15), [6, 10, 14]);
  assert.deepEqual(fits().slice(0, 2), [0, 0]);
  assert.ok(dial('totemLiteral') > 0.2);
  r.done();
  quietStage();
  const q = rig({ params: { mode: 'hype' } });
  assert.deepEqual(jam(q, 1, 40), []);
  q.done();
});
ok('E6 the artist’s hand, a lock and one tap of undo keep his dials for them, and he works again after', () => {
  quietStage();
  const r = rig({ params: { mode: 'grid', arrange: 0.9 } });
  jam(r, 1, 7);
  assert.equal(dial('interlock'), 0.2);
  hand('interlock', 0.35);
  for (let b = 8; b <= 38; b++) {
    jam(r, b, b);
    assert.equal(dial('interlock'), 0.35, `bar ${b}`);
  }
  jam(r, 39, 60);
  assert.ok(dial('interlock') > 0.35);
  noteLastMove('specialist', 60);
  emit(Events.PERSONA_UNDO);
  r.finish();
  for (let b = 61; b <= 91; b++) {
    jam(r, b, b);
    assert.equal(dial('interlock'), 0.35, `bar ${b}, after the undo`);
  }
  jam(r, 92, 97);
  const stood = dial('interlock');
  assert.notEqual(stood, 0.35);
  useStore.setState({ lockedParams: { interlock: true } });
  assert.deepEqual(jam(r, 98, 170, null), []);
  assert.deepEqual(jam(r, 171, 200), []);
  assert.equal(dial('interlock'), stood, 'a lock keeps it where it was locked');
  assert.equal(dial('arrange'), 0.9, 'past his reach: it is the artist’s');
  r.done();
});
ok(
  'E8 a move he heard on the old stage gets no answer after a load, and none from the old count after a restart',
  () => {
    quietStage();
    const r = rig({ params: { mode: 'totem' } });
    r.to(4);
    noteLastMove('davis', 4);
    r.to(7);
    const was = dial('totemLiteral');
    assert.ok(was > 0.2);
    emit(Events.PROJECT_LOADED, {});
    r.to(30);
    assert.equal(dial('totemLiteral'), was);
    r.done();
    quietStage();
    const q = rig({ params: { mode: 'grid' } });
    noteLastMove('davis', 4);
    noteLastMove('lois', 5);
    q.to(7);
    q.restart();
    noteLastMove('lois', null); // her book starts over with the bars, his does not
    q.to(20);
    assert.deepEqual(fits().slice(0, 2), [0, 0]);
    q.done();
    quietStage();
    const cut = rig({ params: { mode: 'grid' } });
    cut.to(4);
    noteLastMove('davis', 4);
    cut.to(5);
    cut.restart(); // before his answer was due
    cut.to(20);
    assert.deepEqual(fits().slice(0, 2), [0, 0]);
    cut.done();
    quietStage();
    const again = rig({ params: { mode: 'grid' } });
    jam(again, 1, 20);
    again.restart();
    noteLastMove('davis', 1);
    const before = fits();
    again.to(2);
    assert.notDeepEqual(fits(), before, 'after a restart the next move gets its answer');
    again.done();
  },
);
ok('E9 a layout switch keeps TOTEM’s LITERAL as the artist had it, and a layer switch hands his dials back', () => {
  quietStage();
  const r = rig({ params: { mode: 'grid' } });
  const press = (id) => {
    store().loadStubMode(id);
    const mix = store().voiceMix;
    if (mix) useStore.setState({ layoutParams: { ...mix.to.params }, voiceMix: null });
  };
  press('totem');
  jam(r, 1, 7);
  assert.ok(dial('totemLiteral') > 0.2);
  press('grid');
  press('totem');
  assert.equal(dial('totemLiteral'), 0.2);
  r.done();
  quietStage();
  const q = rig({ params: { mode: 'grid' } });
  q.to(4);
  noteLastMove('davis', 4);
  q.to(5);
  q.to(6, q.tick); // in the middle of his step
  const home = store().activeLayerId;
  const { interlock, arrange, ...rest } = store().layoutParams;
  useStore.setState({
    activeLayerId: 'other',
    layerSnapshots: { ...store().layerSnapshots, [home]: { layoutParams: { ...rest, interlock, arrange } } },
    layoutParams: { ...rest, interlock: 0.5, arrange: 0.5 },
  });
  q.finish();
  q.to(7);
  assert.deepEqual(fits().slice(0, 2), [0.5, 0.5]);
  const left = store().layerSnapshots[home].layoutParams;
  assert.equal(dialNow(left, 'interlock') + dialNow(left, 'arrange'), 0);
  q.done();
  useStore.setState({ activeLayerId: home });
});
ok('E7 with nobody moving, what he borrowed goes home', () => {
  quietStage();
  const r = rig({ params: { mode: 'grid' } });
  jam(r, 1, 7);
  assert.notDeepEqual(fits().slice(0, 2), [0, 0]);
  r.to(7 + FIT_REST_BARS + 4);
  assert.deepEqual(fits().slice(0, 2), [0, 0]);
  r.done();
  quietStage();
});
console.log(`specialtyLive.selfcheck: ${n} checks passed`);
