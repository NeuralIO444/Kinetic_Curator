// node src/curator/stageDoorway.selfcheck.mjs
// Persona plan step 4 — the one doorway for persona moves: size, rest, easing, one-tap undo, the entry behind a move.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { emit, on, Events } from '../composition/eventBus.js';
import { startTrio, getTrioView } from './trioLive.js';
import { applyRouteOp, PRESETS } from './mindConduct.js';
import {
  MOVE_SHARE,
  REST_BARS,
  capMark,
  capRetarget,
  capRouteOp,
  createRoomGate,
  OVERSHOOT,
  WIND_UP,
  easeInOut,
  easeWithWeight,
  moveTags,
  routesDuring,
  routesUndone,
} from './stageDoorway.mjs';
import { routeDepthRange, sanitizeAudioRoutes } from '../data/audioRoutes.js';
import { captureUndoEntry } from '../state/history.js';
import { DEFAULT_ROUTES, MAX_ROUTES, ROUTE_INPUTS, ROUTE_TARGETS } from '../gl/audioRoutes.mjs';
import { buildArchiveCorpus, entryForMove } from '../personas/personaArchive.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const BASE = DEFAULT_ROUTES.map((r) => ({ ...r }));
const ADD = { op: 'add', input: 'band.mids', target: 'render.glow', depth: 0.4 };

// ── the shared rules ──
ok('A1 a move is trimmed to the share of the control the room allows; a small one is left alone', () => {
  const big = { ...ADD, depth: 0.9 };
  assert.equal(capRouteOp(BASE, big, 'low').depth, MOVE_SHARE.low);
  assert.equal(capRouteOp(BASE, big, 'peak').depth, MOVE_SHARE.peak);
  assert.equal(capRouteOp(BASE, { ...big, depth: -0.9 }, 'mid').depth, -MOVE_SHARE.mid);
  assert.equal(capRouteOp(BASE, ADD, 'mid'), ADD);
  const row = [{ input: 'beat', target: 'render.glow', depth: 0.8 }];
  assert.equal(capRouteOp(row, { op: 'depth', input: 'beat', target: 'render.glow', depth: -1 }, 'mid').depth, 0.4);
  assert.equal(capMark('scale', 0.1, 1, 'mid'), 0.5);
  assert.equal(capMark('map', 0, 3, 'low'), 3); // a choice, not a size
});
ok("A2 every one of his own openers fits at its own energy, so today's moves keep their size", () => {
  for (const [level, room] of [
    ['low', 'low'],
    ['mid', 'mid'],
    ['high', 'peak'],
  ])
    for (const p of PRESETS[level]) {
      const op = { op: 'add', input: p.input, target: p.target, depth: p.depth };
      assert.equal(capRouteOp(BASE, op, room), op, `${level} ${p.input}>${p.target}`);
    }
});
ok('A3 a route moved to a new target may not arrive bigger than the room allows', () => {
  const table = [{ input: 'beat', target: 'color.hue', depth: 30 }];
  const res = applyRouteOp(table, { op: 'retarget', input: 'beat', from: 'color.hue', to: 'render.squash' }, 'davis');
  assert.equal(res.delta.after.depth, 1);
  const cut = capRetarget(res, 'mid');
  assert.equal(cut.delta.after.depth, 0.4);
  assert.deepEqual(cut.routes, [{ input: 'beat', target: 'render.squash', depth: 0.4, by: 'davis' }]);
  assert.equal(capRetarget(applyRouteOp(BASE, ADD, 'davis'), 'low').delta.after.depth, ADD.depth);
});
ok('B1 easy-ease: flat at both ends, half way in the middle, never backwards', () => {
  assert.equal(easeInOut(0), 0);
  assert.equal(easeInOut(1), 1);
  assert.ok(Math.abs(easeInOut(0.5) - 0.5) < 1e-12);
  assert.ok(easeInOut(0.05) < 0.02 && easeInOut(0.95) > 0.98);
  for (let i = 1; i <= 50; i++) assert.ok(easeInOut(i / 50) > easeInOut((i - 1) / 50));
  // a shape move leans back, goes, swings about 9% past and settles; it starts and ends exactly, and never jerks
  const ride = Array.from({ length: 101 }, (_, i) => easeWithWeight(i / 100));
  assert.ok(Math.abs(ride[0]) === 0 && ride[100] === 1);
  assert.ok(Math.abs(Math.min(...ride) + WIND_UP) < 1e-9 && Math.abs(Math.max(...ride) - 1 - OVERSHOOT) < 1e-9);
  assert.ok(ride.indexOf(Math.min(...ride)) < ride.indexOf(Math.max(...ride)));
  for (let i = 1; i <= 100; i++) assert.ok(Math.abs(ride[i] - ride[i - 1]) < 0.04);
  for (let i = 2; i <= 100; i++) assert.ok(Math.abs(ride[i] - 2 * ride[i - 1] + ride[i - 2]) < 0.004);
});
const OPS = [
  ADD,
  { op: 'remove', input: 'beat', target: 'render.scale' },
  { op: 'depth', input: 'beat', target: 'render.scale', depth: 0.9 },
  { op: 'retarget', input: 'beat', from: 'render.scale', to: 'render.squash' },
];
ok('B2 every kind of edit starts where the stage stands and ends exactly on the plain edit; no step jumps', () => {
  for (const op of OPS) {
    const { routes, delta } = applyRouteOp(BASE, op, 'davis');
    let table = BASE;
    let prev = null;
    const of = (t) => t.filter((r) => r.input === op.input).reduce((s, r) => s + r.depth, 0);
    const start = of(BASE);
    for (let i = 0; i <= 40; i++) {
      table = routesDuring(table, delta, i / 40, 'davis');
      assert.ok(table, `${op.op} step ${i}`);
      if (i === 0) assert.ok(Math.abs(of(table) - start) < 1e-9, op.op);
      if (prev !== null) assert.ok(Math.abs(of(table) - prev) < 0.12, `${op.op} jumps at ${i}`);
      prev = of(table);
    }
    assert.deepEqual(table, routes, op.op);
  }
});
ok('B3 a row the artist took away mid-move ends the move; their edit of another row is kept', () => {
  const { delta } = applyRouteOp(BASE, ADD, 'davis');
  const begun = routesDuring(BASE, delta, 0, 'davis');
  assert.equal(routesDuring(BASE, delta, 0.5, 'davis'), null);
  const theirs = begun.map((r) => (r.target === 'render.alpha' ? { ...r, depth: 1 } : r));
  assert.equal(routesDuring(theirs, delta, 0.5, 'davis').find((r) => r.target === 'render.alpha').depth, 1);
});
ok('C1 undo gives back the table from before, for every kind of edit, and refuses once the row has moved on', () => {
  const sorted = (t) => t.map((r) => JSON.stringify(r)).sort();
  for (const op of OPS) {
    const { routes, delta } = applyRouteOp(BASE, op, 'davis');
    assert.deepEqual(sorted(routesUndone(routes, delta)), sorted(BASE), op.op);
    if (op.op === 'remove') continue;
    const moved = routes.map((r) => (r.by ? { ...r, depth: r.depth / 2 } : r));
    assert.equal(routesUndone(moved, delta), null, op.op);
  }
});
ok('C2 a removed route does not come back to a full table', () => {
  const { delta } = applyRouteOp(BASE, OPS[1], 'davis');
  const full = ROUTE_INPUTS.flatMap((input) =>
    Object.keys(ROUTE_TARGETS).map((target) => ({ input, target, depth: 0.01 })),
  )
    .filter((r) => !(r.input === 'beat' && r.target === 'render.scale'))
    .slice(0, MAX_ROUTES);
  assert.equal(routesUndone(full, delta), null);
  assert.ok(routesUndone(full.slice(1), delta));
});
ok('D1 a rest holds from the bar it is heard, ends when the Director says so, and never outlives REST_BARS', () => {
  const g = createRoomGate();
  assert.equal(g.resting(0), false);
  assert.equal(g.intensity(), 'mid');
  g.hear({ intensity: 'peak', relaxing: true }, 10);
  g.hear({ intensity: 'mid', relaxing: true }, 14); // the same rest, not a new one
  assert.equal(g.resting(12), true);
  assert.equal(g.resting(10 + REST_BARS), false);
  g.hear({ intensity: 'low', relaxing: false }, 20);
  g.hear({ intensity: 'low', relaxing: true }, 21);
  assert.equal(g.resting(22), true);
  assert.equal(g.intensity(), 'low');
  g.rebase();
  assert.equal(g.resting(22), false);
});
ok("E1 every audio move he can make finds an entry in his library, and never another persona's", () => {
  const files = [];
  const dir = new URL('../personas/archive/', import.meta.url);
  for (const id of ['davis', 'lois'])
    for (const f of readdirSync(new URL(`${id}/`, dir)))
      if (f.endsWith('.md') && f !== 'voice.md')
        files.push({ persona: id, file: f.slice(0, -3), text: readFileSync(new URL(`${id}/${f}`, dir), 'utf8') });
  const { chunks } = buildArchiveCorpus(files, ['davis', 'lois']);
  const ops = Object.values(PRESETS)
    .flat()
    .map((p) => ({ op: 'add', ...p }));
  for (const key of ['map', 'scale', 'displace', 'colour']) ops.push({ op: 'spectrum', key, value: 1 });
  for (const op of ops) {
    const why = entryForMove(chunks, 'davis', moveTags(op));
    assert.ok(why && why.title && why.cite.startsWith('archive/davis/'), JSON.stringify(op));
    assert.deepEqual(entryForMove(chunks, 'davis', moveTags(op)), why);
  }
  assert.equal(entryForMove(chunks, 'davis', []), null);
});

// ── the live half: the audio routes walk through the door ──
function rig({ marks = null, bpm = 120 } = {}) {
  const st = { audioRoutes: null, layoutParams: { ...marks } };
  const subs = [];
  const set = (patch) => {
    const prev = { ...st };
    Object.assign(st, patch);
    subs.forEach((f) => f(st, prev));
  };
  const writes = [];
  const offs = [
    on(Events.AUDIO_ROUTES_SET, (p) => {
      writes.push(p);
      set({ audioRoutes: sanitizeAudioRoutes(p.routes) });
    }),
  ];
  const outcomes = [];
  offs.push(on(Events.MIND_ROUTE, (e) => outcomes.push(e)));
  const locked = [];
  const ctl = { replaying: false };
  let timer = null;
  const trio = startTrio({
    getRoutes: () => st.audioRoutes,
    getTier: () => 't4',
    getBands: () => null,
    isReplaying: () => ctl.replaying,
    subscribe: (f) => {
      subs.push(f);
      return () => {};
    },
    getBpm: () => bpm,
    getWhy: (tags) => ({ cite: 'archive/davis/x.md · x', title: tags.join('+') }),
    every: (fn) => {
      timer = fn;
      return () => {
        if (timer === fn) timer = null;
      };
    },
    getMarks: () =>
      marks && {
        map: st.layoutParams.spectrumMap,
        scale: st.layoutParams.spectrumScale,
        displace: 0,
        colour: 0,
        locked,
      },
    setMarkParam: (key, value) => {
      st.layoutParams = { ...st.layoutParams, [key]: value };
    },
  });
  emit(Events.AUDIO_INPUT, { source: 'mic' });
  let bar = 0;
  return {
    st,
    set,
    trio,
    ctl,
    locked,
    writes,
    outcomes,
    to(b) {
      while (bar < b) emit(Events.CLOCK_BAR, { bar: ++bar });
    },
    ask: (route) => emit(Events.MIND_REQUEST, { persona: 'davis', bar, reply: { propose: null, route } }),
    tick(k = 1) {
      let ran = 0;
      while (k-- > 0 && timer) {
        timer();
        ran++;
      }
      return ran;
    },
    gliding: () => timer !== null,
    glow: () => (st.audioRoutes ?? []).find((r) => r.input === 'band.mids' && r.target === 'render.glow') ?? null,
    done() {
      trio.stop();
      offs.forEach((f) => f());
    },
  };
}
ok(
  'F1 a landed move eases in over one bar of the beat, off the artist’s undo stack, and is announced once at its full size',
  () => {
    const r = rig();
    r.to(1);
    r.ask(ADD);
    r.to(4);
    assert.equal(r.glow().depth, 0);
    const seen = [0];
    while (r.gliding()) {
      r.tick();
      seen.push(r.glow().depth);
    }
    assert.equal(seen.length - 1, 20); // 4 beats at 120 = 2 s, a write every 100 ms
    assert.ok(seen.every((v, i) => i === 0 || v > seen[i - 1]));
    assert.deepEqual(r.glow(), { input: 'band.mids', target: 'render.glow', depth: 0.4, by: 'davis' });
    assert.ok(r.writes.every((w) => w.skipUndo === true));
    assert.equal(r.outcomes.length, 1);
    assert.equal(r.outcomes[0].delta.after.depth, 0.4);
    assert.deepEqual(getTrioView().last.why.title, 'audio+marks');
    r.done();
  },
);
ok('F2 the Director sets the size: the same ask lands smaller in a low room', () => {
  const r = rig();
  emit(Events.DIRECTOR_ROOM, { intensity: 'low', relaxing: false });
  r.to(1);
  r.ask(ADD);
  r.to(4);
  r.tick(99);
  assert.equal(r.glow().depth, 0.3);
  assert.equal(r.outcomes[0].op.depth, 0.3);
  r.done();
});
ok('F3 the Director sets the moment: after a peak the move waits for the next phrase, and is not lost', () => {
  const r = rig();
  r.to(1);
  r.ask(ADD);
  r.to(3);
  emit(Events.DIRECTOR_ROOM, { intensity: 'mid', relaxing: true });
  r.to(4);
  assert.equal(r.glow(), null);
  emit(Events.DIRECTOR_ROOM, { intensity: 'mid', relaxing: false });
  r.to(7);
  assert.equal(r.glow(), null);
  r.to(8);
  assert.ok(r.glow());
  r.done();
});
ok('F4 the artist’s hand on the control stops the move where it is; on another control the move carries on', () => {
  const r = rig();
  r.to(1);
  r.ask(ADD);
  r.to(4);
  r.tick(8);
  r.set({ audioRoutes: r.st.audioRoutes.map((x) => (x.target === 'render.alpha' ? { ...x, depth: 2 } : x)) });
  assert.equal(r.gliding(), true);
  r.set({ audioRoutes: r.st.audioRoutes.map((x) => (x.input === 'band.mids' ? { ...x, depth: 0.77 } : x)) });
  assert.equal(r.gliding(), false);
  assert.equal(r.glow().depth, 0.77);
  assert.equal(r.glow().by, undefined);
  assert.equal(getTrioView().last.undoable, false);
  emit(Events.PERSONA_UNDO);
  assert.equal(r.glow().depth, 0.77);
  r.done();
});
ok('F5 a control the artist touched while the move waited is theirs: the move is dropped at the boundary', () => {
  const r = rig();
  r.to(1);
  r.ask(ADD);
  emit(Events.LAYOUT_PARAM, { key: 'audioSwell', value: 0.5 });
  r.to(4);
  assert.equal(r.glow(), null);
  assert.deepEqual([r.outcomes[0].status, r.outcomes[0].reason], ['dropped', 'owned']);
  r.done();
});
ok('G1 one tap takes the move back, finished or half way, and the control is the artist’s for 32 bars', () => {
  for (const ticks of [99, 7]) {
    const r = rig();
    r.to(1);
    r.ask(ADD);
    r.to(4);
    r.tick(ticks);
    assert.equal(getTrioView().last.undoable, true);
    emit(Events.PERSONA_UNDO);
    assert.equal(r.glow(), null);
    assert.equal(r.gliding(), false);
    assert.equal(r.st.audioRoutes, null, 'back on the default table');
    assert.equal(getTrioView().last, null);
    assert.equal(r.trio.conductor.isOwned('render.glow', 35), true);
    assert.equal(r.trio.conductor.isOwned('render.glow', 36), false);
    assert.equal(r.trio.undoLast(), false);
    r.done();
  }
});
ok('G2 a marks dial eases, undoes, and stops the moment it is locked', () => {
  const marks = { spectrumMap: 0, spectrumScale: 0.1 };
  const op = { op: 'spectrum', key: 'scale', value: 0.4 };
  const r = rig({ marks });
  r.to(1);
  r.ask(op);
  r.to(4);
  r.tick(10);
  assert.ok(r.st.layoutParams.spectrumScale > 0.2 && r.st.layoutParams.spectrumScale < 0.3);
  r.tick(99);
  assert.equal(r.st.layoutParams.spectrumScale, 0.4);
  emit(Events.PERSONA_UNDO);
  assert.equal(r.st.layoutParams.spectrumScale, 0.1);
  r.done();
  const q = rig({ marks });
  q.to(1);
  q.ask(op);
  q.to(4);
  q.tick(5);
  q.locked.push('scale');
  const held = q.st.layoutParams.spectrumScale;
  q.tick(99);
  assert.equal(q.st.layoutParams.spectrumScale, held);
  assert.equal(q.trio.undoLast(), false);
  q.done();
});
ok('H1 a take that starts playing, a project load and a stop all end a move in flight', () => {
  for (const end of [
    (r) => {
      r.ctl.replaying = true;
      r.tick();
    },
    () => emit(Events.PROJECT_LOADED, {}),
    (r) => r.trio.stop(),
  ]) {
    const r = rig();
    r.to(1);
    r.ask(ADD);
    r.to(4);
    r.tick(5);
    const before = r.writes.length;
    end(r);
    assert.equal(r.gliding(), false);
    assert.equal(r.writes.length, before);
    r.done();
  }
});
ok('H2 a value set by anything else mid-way (an undo, a preset, a recalled hit) stands: the move stops', () => {
  const r = rig({ marks: { spectrumMap: 0, spectrumScale: 0.05 } });
  r.to(1);
  r.ask({ op: 'spectrum', key: 'scale', value: 0.4 });
  r.to(4);
  r.tick(6);
  r.st.layoutParams = { ...r.st.layoutParams, spectrumScale: 0.1 }; // no slider event
  r.tick(99);
  assert.equal(r.st.layoutParams.spectrumScale, 0.1);
  assert.equal(getTrioView().last.undoable, false);
  r.done();
});
ok('H3 an undo entry taken mid-way holds where the move ends, never the half-way value', () => {
  const r = rig({ marks: { spectrumMap: 0, spectrumScale: 0.05 } });
  const entry = () => captureUndoEntry({ ...r.st, seed: 1, layers: [], activeLayerId: null });
  const glow = (t) => t.find((x) => x.input === 'band.mids' && x.target === 'render.glow');
  r.to(1);
  r.ask(ADD);
  r.to(4);
  r.tick(6);
  assert.ok(r.glow().depth < 0.2);
  assert.deepEqual(glow(entry().audioRoutes), { input: 'band.mids', target: 'render.glow', depth: 0.4, by: 'davis' });
  r.tick(99);
  r.ask({ op: 'spectrum', key: 'scale', value: 0.4 });
  r.to(8);
  r.tick(6);
  assert.ok(r.st.layoutParams.spectrumScale < 0.2);
  assert.equal(entry().layoutParams.spectrumScale, 0.4);
  r.tick(99);
  r.st.layoutParams = { ...r.st.layoutParams, spectrumScale: 0.2 };
  assert.equal(entry().layoutParams.spectrumScale, 0.2); // nothing moves: the entry is the stage as it stands
  r.done();
});
ok('H4 a second move finishes the first one before it starts, even after the bar counter restarts', () => {
  const r = rig();
  r.to(1);
  r.ask(ADD);
  r.to(4);
  r.tick(6);
  emit(Events.CLOCK_BAR, { bar: 0 });
  emit(Events.MIND_REQUEST, {
    persona: 'davis',
    bar: 0,
    reply: { route: { op: 'add', input: 'band.air', target: 'render.breath', depth: 0.04 } },
  });
  for (let b = 1; b <= 4; b++) emit(Events.CLOCK_BAR, { bar: b });
  assert.equal(r.glow().depth, 0.4);
  r.tick(99);
  assert.equal(r.st.audioRoutes.find((x) => x.input === 'band.air').depth, 0.04);
  r.done();
});
ok('H5 a second move on the same row starts from the first one’s full value, and undo gives that back', () => {
  const r = rig();
  r.to(1);
  r.ask(ADD);
  r.to(4);
  r.tick(6);
  emit(Events.CLOCK_BAR, { bar: 0 });
  const route = { op: 'depth', input: 'band.mids', target: 'render.glow', depth: 0.6 };
  emit(Events.MIND_REQUEST, { persona: 'davis', bar: 0, reply: { route } });
  for (let b = 1; b <= 4; b++) emit(Events.CLOCK_BAR, { bar: b });
  assert.equal(r.glow().depth, 0.4);
  r.tick(99);
  assert.equal(r.glow().depth, 0.6);
  emit(Events.PERSONA_UNDO);
  assert.equal(r.glow().depth, 0.4);
  r.done();
});
ok('H6 a scene undo entry settles too: both scene writers ask for the settled state', () => {
  const src = readFileSync(new URL('../state/sceneApply.js', import.meta.url), 'utf8');
  assert.equal(src.split('sceneOf(settledForUndo(state))').length - 1, 2);
  assert.ok(!src.includes('UNDO_KIND_SCENE, sceneOf(state)'));
});
ok('I1 the app hands the door a beat, a timer and his library; every reach is known', () => {
  const app = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
  for (const s of ["entryForMove('davis', tags)", 'every: glideTimer', 'getBpm: () => useStore'])
    assert.ok(app.includes(s), s);
  for (const t of ['render.glow', 'color.hue', 'clock.kinemeRate']) assert.ok(routeDepthRange(t).max > 0);
});

console.log(`stageDoorway.selfcheck: ${n} checks passed`);
