// node src/curator/stageMoves.selfcheck.mjs
// Persona plan step 5 — DAVIS moves BUILD and colour controls: his library picks, the doorway limits, he never wanders.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { FLAGSHIP_VOICES } from '../data/voices.js';
import { useStore } from '../state/store.js';
import { emit, on, Events } from '../composition/eventBus.js';
import { startTrio, getTrioView } from './trioLive.js';
import { TIER_OPS, validateRouteOp } from './mindConduct.js';
import { countBeats } from '../gl/countLaw.mjs';
import { capStage, moveWords } from './stageDoorway.mjs';
import {
  STAGE_CONTROLS,
  idleDials,
  STAGE_EVERY_BARS,
  STAGE_TAGS,
  alongWay,
  asksAt,
  nextStageMove,
  stageControl,
  wayTo,
  leash,
  withRests,
} from './stageMoves.mjs';
import { DEFAULT_LAYOUT_PARAMS, PARAM_SPEC } from '../data/layout-modes.js';
import { UI_CONTROLS } from '../agentUi/uiRegistry.mjs';
import { ARCHIVE_SYSTEM_TAGS, buildArchiveCorpus, entriesForRoom } from '../personas/personaArchive.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const dir = new URL('../personas/archive/davis/', import.meta.url);
const SHELF = buildArchiveCorpus(
  readdirSync(dir)
    .filter((f) => f.endsWith('.md') && f !== 'voice.md')
    .map((f) => ({ persona: 'davis', file: f.slice(0, -3), text: readFileSync(new URL(f, dir), 'utf8') })),
).chunks;

ok('A1 every control is a real BUILD dial, inside its own range, on known library systems', () => {
  for (const c of STAGE_CONTROLS) {
    const spec = PARAM_SPEC[c.key];
    assert.ok(spec, c.key);
    assert.equal(c.top, spec.max, c.key);
    assert.ok(c.min >= spec.min && c.max <= spec.max && c.notch > 0 && c.notch <= (c.max - c.min) / 2, c.key);
    assert.ok(Number.isFinite(withRests(DEFAULT_LAYOUT_PARAMS)[c.key]), c.key);
    // a control with no key of its own until it is moved says where it rests, and only that one does
    assert.equal(c.rest !== undefined, DEFAULT_LAYOUT_PARAMS[c.key] === undefined, c.key);
    assert.ok(
      UI_CONTROLS.some((u) => u.reads?.includes(`layoutParams.${c.key}`)),
      c.key,
    );
    for (const t of c.tags) assert.ok(ARCHIVE_SYSTEM_TAGS.includes(t), t);
  }
});
ok('A1b easing one never rebuilds the layout: none is part of the placement signature', () => {
  const src = readFileSync(new URL('../engine/placement.js', import.meta.url), 'utf8');
  const sig = src.slice(src.indexOf('export function geometrySignature'));
  const body = sig.slice(0, sig.indexOf('\n}\n'));
  assert.ok(body.includes('p.jitter'));
  for (const c of STAGE_CONTROLS) assert.ok(!body.includes(`p.${c.key},`), c.key);
});
ok('A2 colour goes the short way round the wheel', () => {
  const hue = stageControl('hueRotate');
  assert.equal(wayTo(hue, 350, 20), 30);
  assert.equal(wayTo(hue, 10, 340), -30);
  assert.equal(alongWay(hue, 350, 30, 0.5), 5);
  assert.equal(capStage(hue, 350, 20, 'low'), 8);
});
ok('A3 size follows the room: a whole notch at the peak, less when it is quieter', () => {
  const c = stageControl('crooked');
  assert.equal(capStage(c, 0, 0.3, 'peak'), 0.3);
  assert.equal(capStage(c, 0, 0.3, 'mid'), 0.24);
  assert.equal(capStage(c, 0, 0.3, 'low'), 0.18);
});
ok('A4 the op is checked like any other, and only the engaged tiers may make it', () => {
  assert.deepEqual(validateRouteOp({ op: 'param', key: 'crooked', value: 0.3, x: 1 }), {
    op: 'param',
    key: 'crooked',
    value: 0.3,
  });
  for (const bad of [
    { key: 'count', value: 5 },
    { key: 'crooked', value: 9 },
    { key: 'crooked', value: '3' },
    { key: 'crooked', value: NaN },
  ])
    assert.equal(validateRouteOp({ op: 'param', ...bad }), false);
  assert.deepEqual(
    Object.keys(TIER_OPS).filter((t) => TIER_OPS[t].includes('param')),
    ['t3', 't4'],
  );
});
ok('B1 the same seed, bar and stage give the same move; only free controls of the entry’s systems are picked', () => {
  const ask = (o) =>
    nextStageMove({
      tags: ['marks'],
      params: withRests(DEFAULT_LAYOUT_PARAMS),
      homes: new Map(),
      free: () => true,
      seed: 7,
      bar: 9,
      ...o,
    });
  assert.deepEqual(ask({}), ask({}));
  const seen = new Set();
  for (let bar = 9; bar < 900; bar += 16) seen.add(ask({ bar }).key);
  assert.deepEqual([...seen].sort(), ['crooked', 'markCount', 'markGrow', 'markWave', 'squash']);
  for (let bar = 9; bar < 900; bar += 16) assert.equal(ask({ bar, free: (k) => k === 'squash' }).key, 'squash');
  assert.equal(ask({ free: () => false }), null);
  assert.equal(ask({ tags: ['type'] }), null);
});
ok('B1b FEEL: he pushes it past the style and back, never under it; a hand that pulled it down is left alone', () => {
  const ask = (feel, homes = new Map()) =>
    nextStageMove({
      tags: ['beat'],
      params: withRests(feel === undefined ? DEFAULT_LAYOUT_PARAMS : { ...DEFAULT_LAYOUT_PARAMS, feel }),
      homes,
      free: (k) => k === 'feel',
      seed: 7,
      bar: 9,
    });
  assert.deepEqual(ask(undefined), { op: 'param', key: 'feel', value: 1.5 });
  assert.equal(ask(1.5, new Map([['feel', 1]])).value, 1);
  assert.equal(ask(0.4), null);
});
ok('B1c GROW, WAVE and COUNT: only with marks on that do it, and COUNT always crosses to the next pace', () => {
  assert.deepEqual(idleDials(null), []);
  assert.deepEqual(idleDials({ geo_circle_01: true, line_squiggle_01: false }), ['markGrow', 'markWave', 'markCount']);
  assert.deepEqual(idleDials({ line_squiggle_01: true }), ['markCount']);
  assert.deepEqual(idleDials({ stamp_num_01: true }), ['markGrow', 'markWave']);
  const c = stageControl('markCount');
  for (let home = 0.25; home <= 2; home += 0.05)
    for (let bar = 9; bar < 400; bar += 16) {
      const params = { ...withRests(DEFAULT_LAYOUT_PARAMS), markCount: home };
      const op = nextStageMove({
        tags: ['beat'],
        params,
        homes: new Map(),
        free: (k) => k === 'markCount',
        seed: 3,
        bar,
      });
      const at = capStage(c, home, leash(c, home, op.value), 'low');
      assert.notEqual(countBeats(at), countBeats(home), `from ${home} he reaches another pace, however quiet the room`);
    }
  assert.equal(moveWords({ op: 'param', key: 'markCount', value: 1.87 }), 'numbers every beat');
  assert.equal(moveWords({ op: 'param', key: 'markWave', value: 1.5 }), 'wave to 1.5');
});
ok('B2 his library has an entry for every room, and what it picks depends on the room', () => {
  const picks = new Set();
  for (const davis of ['SEEDLING', 'SIFT', 'BLOOM', null])
    for (const intensity of ['low', 'mid', 'peak']) {
      const got = entriesForRoom(
        SHELF,
        'davis',
        { layers: { content: 1 }, palette: 'x', intensity, room: { davis } },
        STAGE_TAGS,
      );
      assert.ok(got.length, `${davis} ${intensity}`);
      picks.add(got[0].title);
    }
  assert.ok(picks.size > 1);
});

// ── live: no sound at all ──
const HOME = withRests(DEFAULT_LAYOUT_PARAMS);
function rig({ tier = 't4', seed = 11 } = {}) {
  const st = { params: { ...DEFAULT_LAYOUT_PARAMS }, locked: {} };
  const ctl = { replaying: false };
  const out = [];
  const off = on(Events.MIND_ROUTE, (e) => out.push(e));
  let timer = null;
  const writes = [];
  const trio = startTrio({
    getRoutes: () => null,
    getTier: () => tier,
    getBands: () => null,
    isReplaying: () => ctl.replaying,
    getBpm: () => 120,
    getSeed: () => seed,
    getEntries: (context, turn) => entriesForRoom(SHELF, 'davis', context, STAGE_TAGS, turn),
    getParams: () => (ctl.mixing ? null : { params: st.params, locked: st.locked, idle: st.idle }),
    setParam: (key, value) => {
      writes.push([key, value]);
      st.params = { ...st.params, [key]: value };
    },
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
    ctl,
    out,
    trio,
    writes,
    finish,
    tick: (k) => {
      while (k-- > 0 && timer) timer();
    },
    to(b, each = finish) {
      while (bar < b) {
        emit(Events.CLOCK_BAR, { bar: ++bar });
        each();
      }
    },
    done() {
      trio.stop();
      off();
    },
  };
}
ok(
  'C1 with no sound he makes one move in 16 bars, on a phrase, eased, naming its entry; the same set plays the same way',
  () => {
    const run = () => {
      const r = rig();
      r.to(160);
      const moves = r.out.map((e) => [e.status, e.landBar, e.op.key, e.op.value]);
      const writes = r.writes.length;
      r.done();
      return { moves, writes };
    };
    const a = run();
    assert.equal(a.moves.length, 10);
    for (const [i, m] of a.moves.entries()) {
      assert.equal(m[0], 'applied');
      assert.equal(m[1], i * STAGE_EVERY_BARS + 12);
    }
    assert.ok(new Set(a.moves.map((m) => m[2])).size > 2);
    for (let i = 1; i < 10; i++)
      assert.notEqual(a.moves[i][2], a.moves[i - 1][2], 'never the same control twice running');
    assert.equal(a.writes, 10 * 21);
    assert.deepEqual(run(), a);
  },
);
ok('C2 over a long set every control stays home or within one notch of it', () => {
  for (const seed of [1, 2, 3, 4]) {
    const r = rig({ seed });
    r.to(3200);
    for (const c of STAGE_CONTROLS)
      assert.ok(Math.abs(wayTo(c, HOME[c.key], withRests(r.st.params)[c.key])) <= c.notch + 1e-9, c.key);
    assert.ok(
      r.out.some((e) => e.op.value === HOME[e.op.key]),
      'some of them went home',
    );
    r.done();
  }
});
ok('C3 a locked control is never touched, and a hand on one makes it theirs for 32 bars', () => {
  const r = rig();
  for (const c of STAGE_CONTROLS) if (c.key !== 'crooked' && c.key !== 'squash') r.st.locked[c.key] = true;
  r.to(40);
  emit(Events.LAYOUT_PARAM, { key: 'crooked', value: r.st.params.crooked });
  const from = r.out.length;
  r.to(71);
  assert.ok(r.out.length > from);
  for (const e of r.out) assert.ok(['crooked', 'squash'].includes(e.op.key));
  for (const e of r.out.slice(from)) assert.equal(e.op.key, 'squash');
  r.done();
});
ok('C3b a dial nothing on the stage shows is not moved, whatever its value; one he has moved comes home', () => {
  const r = rig();
  for (const c of STAGE_CONTROLS) if (c.key !== 'markWave') r.st.locked[c.key] = true;
  r.st.params = { ...r.st.params, markWave: 1.4 };
  r.st.idle = ['markWave'];
  r.to(100);
  assert.equal(r.writes.length, 0);
  r.st.idle = [];
  r.to(109);
  assert.notEqual(r.st.params.markWave, 1.4);
  r.st.idle = ['markWave'];
  r.to(400);
  assert.equal(r.st.params.markWave, 1.4);
  r.done();
});
ok('C4 a disengaged DAVIS, a playing take and a missing library leave the stage alone', () => {
  for (const tier of ['t1', 't2']) {
    const r = rig({ tier });
    r.to(80);
    assert.equal(r.writes.length + r.out.length, 0);
    r.done();
  }
  const r = rig();
  r.ctl.replaying = true;
  r.to(80);
  assert.equal(r.writes.length, 0);
  r.done();
});
ok('C5 one tap takes it back, and a stage that moved on (a roll, a preset) becomes the new home', () => {
  const r = rig();
  r.to(12);
  const { key } = r.out[0].op;
  assert.ok(getTrioView().last.why.title);
  assert.notEqual(r.st.params[key], DEFAULT_LAYOUT_PARAMS[key]);
  emit(Events.PERSONA_UNDO);
  assert.equal(r.st.params[key], DEFAULT_LAYOUT_PARAMS[key]);
  assert.equal(r.trio.conductor.isOwned(`param.${key}`, 40), true);
  r.done();
  const q = rig();
  q.to(12);
  const k = q.out[0].op.key;
  const c = stageControl(k);
  const rolled = (c.min + c.max) / 2;
  q.st.params = { ...q.st.params, [k]: rolled };
  q.to(1600);
  assert.ok(Math.abs(wayTo(c, rolled, q.st.params[k])) <= c.notch + 1e-9);
  q.done();
});
ok('C6 a model that keeps asking for more stops at his range, one notch from home', () => {
  const c = stageControl('crooked');
  assert.equal(leash(c, 0, 1), c.notch);
  assert.equal(leash(c, 0.5, 1), c.max);
  assert.equal(leash(c, 0.9, 0.5), null, 'an artist value past his range is left alone');
  assert.equal(leash(c, 0.9, 0.9), 0.9);
  assert.equal(leash(stageControl('hueRotate'), 0, 200), 330, 'the short way round, one notch');
});
ok('C7 a move cut short half way still knows where home is', () => {
  const r = rig();
  for (const c of STAGE_CONTROLS) if (c.key !== 'crooked') r.st.locked[c.key] = true;
  r.to(12, () => r.tick(8)); // eight steps in, then a voice crossfade takes the stage and is cancelled
  const half = r.st.params.crooked;
  assert.ok(half > 0 && half < r.out[0].op.value);
  r.ctl.mixing = true;
  r.finish();
  r.ctl.mixing = false;
  assert.equal(r.st.params.crooked, half);
  const seen = new Set();
  for (let b = 13; b < 600; b++) {
    r.to(b);
    seen.add(r.st.params.crooked);
    assert.ok(r.st.params.crooked <= stageControl('crooked').notch + 1e-9);
  }
  assert.ok(seen.has(0), 'he went home');
  r.done();
});
ok('C8 his write keeps the artist’s chosen voice, and an artist’s write still lets go of it', () => {
  const { setLayoutParam } = useStore.getState();
  useStore.setState({ activeVoiceId: 'v1' });
  setLayoutParam('crooked', 0.2, { skipUndo: true, keepVoice: true });
  assert.equal(useStore.getState().layoutParams.crooked, 0.2);
  assert.equal(useStore.getState().activeVoiceId, 'v1');
  setLayoutParam('crooked', 0.1);
  assert.equal(useStore.getState().activeVoiceId, null);
  // the lit chip answers a tap when his move has taken the stage away from the voice, and only then
  const { id } = FLAGSHIP_VOICES[0];
  useStore.getState().loadVoice(id);
  useStore.getState().commitVoiceMix();
  useStore.getState().loadVoice(id);
  assert.equal(useStore.getState().voiceMix, null);
  const at = useStore.getState().layoutParams.crooked;
  setLayoutParam('crooked', at > 0.5 ? at - 0.3 : at + 0.3, { skipUndo: true, keepVoice: true });
  useStore.getState().loadVoice(id);
  assert.equal(useStore.getState().voiceMix.targetVoiceId, id);
});
ok('D1 the app wires it: the active layer’s parameters, its locks, and no step on the artist’s undo stack', () => {
  const app = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
  assert.ok(app.includes("entriesForRoom('davis', context, STAGE_TAGS, turn)"));
  assert.ok(
    app.includes(
      'setParam: (key, value) => useStore.getState().setLayoutParam(key, value, { skipUndo: true, keepVoice: true })',
    ),
  );
  assert.ok(app.includes('if (st.voiceMix) return null;'));
  // FEEL is his to move only while a construct wears a moving gait (#2827)
  assert.ok(app.includes('locked: feels ? st.lockedParams : { ...st.lockedParams, feel: true }'));
  assert.ok(app.includes('idle: idleDials(st.enabledAssets)'));
  assert.equal(asksAt(9) && asksAt(25) && !asksAt(12), true);
});

console.log(`stageMoves.selfcheck: ${n} checks passed`);
