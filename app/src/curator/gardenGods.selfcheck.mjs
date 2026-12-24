// gardenGods.selfcheck.mjs — the garden game, step 1: the two gods' gestures, whose turn it is, and what a keep does.
import { swarmsOnly } from '../data/layout-modes.js';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { emit, Events } from '../composition/eventBus.js';
import { buildArchiveCorpus, entriesForRoom } from '../personas/personaArchive.mjs';
import { askLevel, choreoInput, choreoLevels, resetChoreo } from '../engine/choreo/score.mjs';
import { moveStage } from '../engine/choreo/stage.mjs';
import { MOON_EDGE, PETALS, PLACE_OUT } from '../engine/choreo/godMoves.mjs';
import { LIVE_GARDEN_LAW } from '../engine/garden.js';
import { CUT_EVERY_BARS, CUT_LANDS_AT } from './loisCutLive.js';
import { lastMover, noteLastMove } from './lastMove.mjs';
import {
  BORDER_EVERY_BARS,
  GARDEN_EVERY_BARS,
  GODS,
  LEADS_FROM,
  evenOut,
  godOf,
  moveOf,
  placeOf,
  reachOf,
  sideWith,
} from './gardenGods.mjs';
import { GARDEN_HANDS_OFF_BARS, getGardenView, startGardenGods } from './gardenGodsLive.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const shelf = (persona) => {
  const dir = new URL(`../personas/archive/${persona}/`, import.meta.url);
  return buildArchiveCorpus(
    readdirSync(dir)
      .filter((f) => f.endsWith('.md') && f !== 'voice.md')
      .map((f) => ({ persona, file: f.slice(0, -3), text: readFileSync(new URL(f, dir), 'utf8') })),
  ).chunks;
};
const SHELF = ['davis', 'lois', 'escher'].flatMap(shelf);
// the second time round, when INTERLOCK stays out
const landings = (balance) =>
  Array.from({ length: GARDEN_EVERY_BARS }, (_, b) => [b, godOf(b + GARDEN_EVERY_BARS, balance)]).filter(([, g]) => g);

// ── the gestures ─────────────────────────────────────────────────────────────────────────────────────────────
const W = 1600;
const H = 1000;
const field = [];
for (let y = 25; y < H; y += 50)
  for (let x = 25; x < W; x += 50) field.push({ key: `${x}/${y}`, x, y, scale: 1, rotation: 0, alpha: 80 });
const play = (id, t, strength = 1) => {
  const frame = { t, seed: 5, W, H, styleOf: () => null, secPerBeat: 0.5, gardenLaw: LIVE_GARDEN_LAW };
  const levels = { breeze: 0 };
  return moveStage(field, { ...frame, choreo: { levels, moves: [{ id, at: 0, beats: 28, strength, dir: 0 }] } });
};
const PX = W / 2 + PLACE_OUT * H;
const far = (m) => Math.hypot(m.x - PX, m.y - H / 2) / H;
const HOLD = 0.55 * 28; // every weight is there
ok(
  'A1 the grove: the marks on its petals grow, a calm ring stands around it, and marks across the stage do not notice',
  () => {
    const out = play('grove', HOLD);
    const grown = field.map((m, k) => ({
      far: far(m),
      a: Math.atan2(m.y - H / 2, m.x - PX),
      s: out[k].scale,
      r: out[k].rotation,
    }));
    for (const m of grown) {
      if (m.far < 0.1) assert.ok(m.s > 1.4 && m.r > 20, `${m.s} ${m.r}`);
      if (m.far > 0.6) assert.ok(Math.abs(m.s - 1) < 0.01);
    }
    // halfway out a mark is on a petal, and large, or between two, and small
    const ring = grown.filter((m) => m.far > 0.18 && m.far < 0.33);
    for (let k = 0; k < PETALS; k++) {
      const slice = ring.filter((m) => Math.floor((((m.a / (2 * Math.PI)) * PETALS) % PETALS) + PETALS) % PETALS === k);
      assert.ok(Math.max(...slice.map((m) => m.s)) > 1.3 && Math.min(...slice.map((m) => m.s)) < 0.8, `petal ${k}`);
    }
  },
);
ok('A2 the moon: its round is empty ground, nobody crosses it, and the rest of the stage stays', () => {
  const out = play('moon', HOLD);
  const inside = (list) => list.filter((m) => m.alpha > 8 && far(m) < 0.75 * MOON_EDGE).length;
  assert.ok(inside(field) > 25, 'there was something to clear');
  assert.equal(inside(out), 0);
  field.forEach((m, k) => {
    assert.ok(far(out[k]) >= far(m) - 1e-9);
    if (far(m) > 0.7) assert.ok(Math.hypot(out[k].x - m.x, out[k].y - m.y) < 1 && out[k].alpha === m.alpha);
  });
});
ok('A3 both ease the whole way at any reach, and every mark comes home', () => {
  for (const { move } of Object.values(GODS).flatMap((g) => g.moves))
    for (const reach of [0.5, 1, 1.35]) {
      let was = field;
      for (let t = 0.05; t < 28; t += 0.05) {
        const out = play(move, t, reach);
        out.forEach((m, k) => {
          assert.ok([m.x, m.y, m.scale, m.alpha].every(Number.isFinite) && m.alpha >= 0);
          assert.ok(Math.hypot(m.x - was[k].x, m.y - was[k].y) < 0.012 * H, `${move} jumps at beat ${t}`);
        });
        was = out;
      }
      assert.deepEqual(play(move, 28.01, reach), field);
    }
});

// ── the balance ──────────────────────────────────────────────────────────────────────────────────────────────
ok(
  'B0 INTERLOCK goes between them, every second time round, never while one leads; a keep for him evens it out',
  () => {
    const border = (b) =>
      Array.from({ length: 2 * BORDER_EVERY_BARS }, (_, at) => at).filter((at) => godOf(at, b) === 'escher');
    assert.deepEqual(border(0), [40, 40 + BORDER_EVERY_BARS]);
    assert.deepEqual([...border(LEADS_FROM), ...border(-1)], []);
    assert.equal(sideWith(0.4, 'escher'), 0.2);
    assert.equal(sideWith(-0.4, 'escher'), -0.2);
  },
);
ok('B1 even: one move each in 64 bars; a god who leads takes one more; always 16 bars from the next big one', () => {
  assert.deepEqual(landings(0), [
    [8, 'davis'],
    [56, 'lois'],
  ]);
  assert.deepEqual(landings(LEADS_FROM)[1], [40, 'davis']);
  assert.deepEqual(landings(-LEADS_FROM)[1], [40, 'lois']);
  for (const b of [0, 1, -1]) {
    // on bar 56 the moon takes the place of the cut
    const big = [...new Set([...landings(b).map(([at]) => at), CUT_LANDS_AT, CUT_LANDS_AT + CUT_EVERY_BARS])].sort(
      (x, y) => x - y,
    );
    big.forEach((at, i) => assert.ok((i ? at : at + GARDEN_EVERY_BARS) - big.at(i - 1) >= 16, `${big}`));
  }
});
ok('B2 a keep lengthens one reach and shortens the other; two keeps lead; left alone it evens out', () => {
  const b = sideWith(0, 'davis');
  assert.ok(
    reachOf('davis', b, 'mid') > reachOf('davis', 0, 'mid') && reachOf('lois', b, 'mid') < reachOf('lois', 0, 'mid'),
  );
  assert.equal(sideWith(sideWith(0, 'lois'), 'davis'), 0);
  assert.ok(sideWith(b, 'davis') >= LEADS_FROM && b < LEADS_FROM);
  let all = 0;
  for (let i = 0; i < 20; i++) all = sideWith(all, 'lois');
  assert.equal(all, -1);
  assert.ok(Math.abs(evenOut(1, 46) - 0.5) < 0.01);
  assert.equal(evenOut(1, 400), 0);
  for (const god of ['davis', 'lois']) for (const e of [-1, 1]) assert.ok(reachOf(god, e, 'peak') <= 1.35 + 1e-9);
});
ok('B3 LOIS answers across the stage from DAVIS; the same take picks the same places', () => {
  const at = placeOf('davis', 7, 8);
  assert.equal(placeOf('davis', 7, 8), at);
  assert.equal(placeOf('lois', 7, 56, at), (at + 180) % 360);
  assert.ok(new Set(Array.from({ length: 40 }, (_, s) => placeOf('davis', s, 8))).size > 30);
});

// ── at work ──────────────────────────────────────────────────────────────────────────────────────────────────
function rig(o = {}) {
  const st = { tier: 't4', taken: false, replaying: false, asked: [], gone: 0, ...o };
  const gods = startGardenGods({
    getTier: () => st.tier,
    isTaken: () => st.taken,
    getEntries: (p, c, t, tags) => (st.empty ? [] : entriesForRoom(SHELF, p, c, tags, t)),
    getSeed: () => 6, // a grove first
    isReplaying: () => st.replaying,
    ...(st.real
      ? {}
      : { ask: (id, how) => (st.full ? false : (st.asked.push({ bar, id, ...how }), true)), letGo: () => st.gone++ }),
  });
  let bar = 0;
  return {
    st,
    gods,
    to(b) {
      while (bar < b) emit(Events.CLOCK_BAR, { bar: ++bar });
    },
    reset(b) {
      bar = b - 1;
      this.to(b);
    },
  };
}
ok('C1 a grove, then a moon across from it, each with a reason from the god’s own shelf', () => {
  const r = rig();
  r.to(9);
  assert.equal(getGardenView().who, 'davis');
  assert.ok(getGardenView().why.cite.startsWith('archive/davis/') && getGardenView().undoable);
  assert.equal(lastMover(), 'garden');
  assert.equal(r.gods.busy(), true);
  r.to(15);
  assert.equal(r.gods.busy(), false);
  assert.equal(getGardenView().undoable, false, 'it is over: nothing left to take back');
  r.to(64);
  assert.deepEqual(
    r.st.asked.map((a) => [a.bar, a.id]),
    [
      [8, 'grove'],
      [40, 'interlock'],
      [56, 'moon'],
    ],
  );
  assert.equal((r.st.asked[0].dir + 180) % 360, r.st.asked[2].dir);
  assert.ok(getGardenView().why.cite.startsWith('archive/lois/'));
  r.gods.stop();
  assert.equal(getGardenView(), null);
});
ok(
  'C1b DAVIS goes round his three moves, a turn each; LOIS answers a grove from across, and the whole stage from anywhere',
  () => {
    const r = rig();
    r.to(200);
    const his = r.st.asked.filter((a) => a.by === 'davis').map((a) => a.id);
    assert.deepEqual([...his].sort(), ['grove', 'grove', 'ring', 'wave']);
    assert.equal(his[0], his[3]);
    assert.ok(
      new Set([0, 1, 2].map((seed) => moveOf('davis', seed, 8).move)).size === 3,
      'the seed picks where he starts',
    );
    r.gods.stop();
  },
);
ok('C1c a stage of nothing but flocks counts as taken; one layer of placed marks beside them does not', () => {
  const layers = [{ id: 'a', type: 'content' }, { id: 'b', type: 'content' }, { id: 'p', type: 'pattern' }]; // prettier-ignore
  const at = (mode, other, extra = {}) => ({
    layers,
    activeLayerId: 'a',
    layoutParams: { mode },
    layerSnapshots: { b: { layoutParams: { mode: other } } },
    ...extra,
  });
  assert.equal(swarmsOnly(at('hype', 'murmuration')), true);
  assert.equal(swarmsOnly(at('hype', 'grid')), false);
  assert.equal(swarmsOnly(at('grid', 'swarm')), false);
  assert.equal(swarmsOnly(at('hype', 'grid', { layers: [layers[0], { ...layers[1], visible: false }] })), true);
});
ok('C2 a keep in his moment sides with him; a keep at any other time does not', () => {
  for (const say of [() => emit(Events.KEEP_ADD, { keep: {} }), () => emit(Events.DAVIS_FAVORITE, { action: 'add' })]) {
    const r = rig();
    r.to(5);
    say();
    assert.equal(r.gods.balance(), 0);
    r.to(9);
    say();
    say();
    assert.ok(r.gods.balance() > LEADS_FROM);
    r.to(25);
    const before = r.gods.balance();
    say();
    assert.equal(r.gods.balance(), before, 'his moment had passed');
    r.gods.stop();
  }
  const r = rig();
  r.to(9);
  for (let i = 0; i < 4; i++) emit(Events.KEEP_ADD, { keep: {} });
  r.to(56);
  assert.deepEqual(
    r.st.asked.map((a) => a.id),
    ['grove', 'ring', 'moon'],
  );
  assert.ok(r.st.asked[1].strength > r.st.asked[0].strength && r.st.asked[2].strength < r.st.asked[0].strength);
  r.gods.stop();
});
ok('C3 a hand on the stage or the undo lets the marks go, and both keep off for 32 bars; a keep is not a hand', () => {
  for (const [e, p] of [
    [Events.LAYOUT_PARAM, { key: 'density', value: 4 }],
    [Events.DICE_CAST, { assetIds: [] }],
    [Events.PERSONA_UNDO],
  ]) {
    const r = rig();
    r.to(9);
    for (let i = 0; i < 4; i++) emit(Events.KEEP_ADD, { keep: {} }); // he would take bar 40 too
    assert.equal(r.st.gone, 0);
    emit(e, p);
    assert.equal(r.st.gone, 1, e);
    assert.equal(getGardenView().undoable, false);
    r.to(9 + GARDEN_HANDS_OFF_BARS - 1);
    assert.equal(r.st.asked.length, 1);
    r.gods.stop();
  }
  const r = rig();
  r.to(9);
  emit(Events.LAYOUT_PARAM, { key: 'accumulationWetness' }, { cause: 'lean' });
  noteLastMove('davis', 9);
  emit(Events.PERSONA_UNDO);
  assert.equal(r.st.gone, 0, 'neither the lean nor the undo of another move is about them');
  noteLastMove('davis', null);
  r.gods.stop();
});
ok('C4 no entry, a low tier, a locked layout, a playing take, a resting room or a full score: nothing', () => {
  for (const o of [{ empty: true }, { tier: 't2' }, { taken: true }, { replaying: true }, { full: true }]) {
    const r = rig(o);
    r.to(64);
    assert.equal(r.st.asked.length, 0, JSON.stringify(o));
    assert.equal(getGardenView(), null);
    r.gods.stop();
  }
  const r = rig();
  r.to(6);
  emit(Events.DIRECTOR_ROOM, { intensity: 'peak', relaxing: true });
  r.to(12);
  assert.equal(r.st.asked.length, 0);
  r.gods.stop();
});
ok('C5 a take, a project or a restarted clock ends the move; the side taken outlives only the clock', () => {
  for (const [fn, keeps] of [
    [(r) => ((r.st.replaying = true), r.to(10)), true],
    [() => emit(Events.PROJECT_LOADED), false],
    [(r) => r.reset(1), true],
  ]) {
    const r = rig();
    r.to(9);
    emit(Events.KEEP_ADD, { keep: {} });
    fn(r);
    assert.equal(r.st.gone, 1);
    assert.equal(r.gods.balance() > 0, keeps);
    r.gods.stop();
  }
});
ok('C6 through the real score: the move is recorded input, and calling it off keeps the levels asked for', () => {
  resetChoreo();
  askLevel('breeze', 0.5);
  choreoInput(30);
  const r = rig({ real: true });
  r.to(8);
  const [m] = choreoInput(32).choreo.moves;
  assert.deepEqual([m.id, m.at, m.beats], ['grove', 32, 28]);
  choreoInput(40);
  emit(Events.PERSONA_UNDO);
  const after = choreoInput(41).choreo;
  assert.equal(after.moves[0].off, 41);
  assert.equal(after.levels.breeze, 0.5);
  assert.equal(choreoLevels().breeze, 0.5);
  r.gods.stop();
  resetChoreo();
});
console.log(`gardenGods.selfcheck: ${n} checks passed`);
