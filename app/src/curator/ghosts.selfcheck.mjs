// ghosts.selfcheck.mjs — the garden game, step 2: the ghosts' gestures and INTERLOCK's, who stirs and when, and what a touch does.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emit, Events } from '../composition/eventBus.js';
import { BORDER_REACH, FLICKER_PER_BEAT, GHOST_REACH, NEAR_GRID_REACH, TOOTH } from '../engine/choreo/ghostMoves.mjs';
import { getMove, movesPresence } from '../engine/choreo/moves.mjs';
import { LOCAL_MOVES_MAX, askMove, choreoInput, choreoMoves, dropMove, resetChoreo } from '../engine/choreo/score.mjs';
import { seeMarks, takeSeenMarks } from '../engine/choreo/seen.mjs';
import { moveStage } from '../engine/choreo/stage.mjs';
import { LIVE_GARDEN_LAW } from '../engine/garden.js';
import { publishTap, subscribeTap } from '../engine/pointerBus.mjs';
import { TAP_TRAVEL, isTap } from '../hooks/viewportMath.mjs';
import { CUT_EVERY_BARS, CUT_LANDS_AT } from './loisCutLive.js';
import { PHRASE_EVERY_BARS, PHRASE_LANDS_AT, PHRASE_STEP_BARS, PHRASE_TURNS } from './sceneMovesLive.js';
import { lastMover, noteLastMove } from './lastMove.mjs';
import { DAVIS_LANDS_AT, GARDEN_EVERY_BARS, LEADER_LANDS_AT, LOIS_LANDS_AT } from './gardenGods.mjs';
import { ACT_BARS, APART, GHOSTS, GHOST_LEAN, RIVALS, pickSpot, stirAt, whoStirs } from './ghosts.mjs';
import { GHOST_HANDS_OFF_BARS, getGhostView, startGhosts } from './ghostsLive.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

// ── the gestures ─────────────────────────────────────────────────────────────────────────────────────────────
const W = 1600;
const H = 1000;
const field = [];
for (let y = 25; y < H; y += 50)
  for (let x = 25; x < W; x += 50)
    field.push({ key: `${x}/${y}`, x, y, scale: 1, rotation: ((x * 7 + y * 3) % 80) - 40, alpha: 80 });
const spot = { x: (1025 - W / 2) / H, y: (525 - H / 2) / H }; // on a mark
const playOn = (marks, id, t, beats = 16) =>
  moveStage(marks, {
    ...{ t, seed: 5, W, H, styleOf: () => null, secPerBeat: 0.5, gardenLaw: LIVE_GARDEN_LAW, layerKey: 'a' },
    choreo: { levels: { breeze: 0 }, moves: [{ id, at: 0, beats, strength: 1, dir: 0, spot }] },
  });
const play = (id, t, beats) => playOn(field, id, t, beats);
const far = (m) => Math.hypot(m.x - 1025, m.y - 525) / H;
const HOLD = 0.55 * 16;
const own = field.findIndex((m) => far(m) === 0);
/** How far a mark is off a grid of `cell` through the spot, 0..0.5 of a cell, meaned over the marks well inside `reach`. */
const offGrid = (list, cell, reach) => {
  const off = (v) => Math.abs(v / cell - Math.round(v / cell));
  const in_ = field.map((m, k) => [far(m), list[k]]).filter(([d]) => d > 0.01 && d < 0.5 * reach);
  return in_.reduce((s, [, m]) => s + off((m.x - 1025) / H) + off((m.y - 525) / H), 0) / in_.length / 2;
};
const shift = (list, k) => Math.hypot(list[k].x - field[k].x, list[k].y - field[k].y) / H;

ok(
  'A1 stir: one mark swells and flickers slowly, the ones beside it dim, and the rest of the stage does not notice',
  () => {
    const seen = [];
    for (let t = 1.2; t < 2.6; t += 0.05) {
      const out = play('stir', t, 4);
      seen.push(out[own].alpha);
      if (Math.abs(t - 2) < 0.01) {
        assert.ok(out[own].scale > 1.4);
        field.forEach((m, k) => {
          if (far(m) > 0.06 && far(m) < 0.1) assert.ok(out[k].alpha < 0.6 * m.alpha && out[k].scale < 1.05);
          if (far(m) > 0.4) assert.ok(shift(out, k) === 0 && out[k].scale === 1 && out[k].alpha === m.alpha);
        });
      }
    }
    assert.ok(Math.min(...seen) < 35 && Math.max(...seen) > 70, `${Math.min(...seen)} ${Math.max(...seen)}`);
    assert.ok((FLICKER_PER_BEAT * 240) / 60 <= 3, 'never near three flashes a second');
    assert.equal(movesPresence([{ id: 'stir', at: 0, beats: 4, strength: 1 }], 2), 0, 'nothing steps back for it');
    assert.ok(movesPresence([{ id: 'burst', at: 0, beats: 4, strength: 1 }], 2) > 0.9);
  },
);
ok('A2 four ghosts, four hands: bands, a throw, a grid that stands straight, a grid with one out of line', () => {
  const inside = (reach) => field.map((m, k) => k).filter((k) => far(field[k]) > 0.01 && far(field[k]) < 0.5 * reach);
  const crush = play('crush', HOLD);
  const ways = inside(GHOST_REACH).map((k) => crush[k].x - field[k].x);
  assert.ok(Math.max(...ways) > 0.05 * H && Math.min(...ways) < -0.05 * H, 'both ways, by bands');
  const burst = play('burst', HOLD);
  for (const k of inside(GHOST_REACH)) assert.ok(far(burst[k]) > far(field[k]) + 0.04);
  const square = play('square', HOLD);
  assert.ok(offGrid(square, 0.12, GHOST_REACH) < 0.6 * offGrid(field, 0.12, GHOST_REACH));
  const tilt = (list) => inside(GHOST_REACH).reduce((s, k) => s + Math.abs(list[k].rotation), 0);
  assert.ok(tilt(square) < 0.6 * tilt(field));
  const calm = play('near-grid', HOLD);
  assert.ok(offGrid(calm, 0.09, NEAR_GRID_REACH) < 0.7 * offGrid(field, 0.09, NEAR_GRID_REACH));
  assert.ok(calm[own].scale > 1.4 && Math.abs(calm[own].rotation - field[own].rotation) > 20);
  for (const k of inside(GHOST_REACH)) assert.ok(calm[k].scale < 1.15);
  for (const list of [crush, burst, square, calm])
    field.forEach((m, k) => far(m) > NEAR_GRID_REACH + 0.1 && assert.ok(shift(list, k) < 1e-6));
});
ok('A3 INTERLOCK: both sides close towards the line, and each fills the other’s gaps', () => {
  const out = play('interlock', HOLD); // dir 0: the line runs up and down through the spot
  const teeth = { left: [0, 0], right: [0, 0] };
  field.forEach((m, k) => {
    const x = (m.x - 1025) / H;
    if (Math.abs(x) > BORDER_REACH + 0.2) assert.ok(shift(out, k) < 1e-6 && out[k].alpha === m.alpha);
    if (Math.abs(x) < 0.09 || Math.abs(x) > 0.16) return;
    assert.ok(Math.abs(out[k].x - 1025) < Math.abs(m.x - 1025) - 0.03 * H);
    const a = (2 * Math.PI * (out[k].y - 525)) / H / TOOTH;
    const side = teeth[x < 0 ? 'left' : 'right'];
    side[0] += Math.cos(a);
    side[1] += Math.sin(a);
  });
  const phase = ([c, s]) => Math.atan2(s, c);
  const between = Math.abs(((phase(teeth.left) - phase(teeth.right) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
  assert.ok(between > 0.8 * Math.PI, `the teeth stand ${between} apart`);
});
ok('A4 all of them ease the whole way, also under a mark that turns and wanders, and every mark comes home', () => {
  const roam = (t) => field.map((m) => ({ ...m, x: m.x + 30 * Math.sin(t / 5), rotation: m.rotation + 12 * t }));
  for (const [id, beats] of [
    ['stir', 4],
    ...['crush', 'burst', 'square', 'near-grid', 'interlock'].map((i) => [i, 16]),
  ]) {
    let was = null;
    for (let t = 0.05; t < beats; t += 0.05) {
      const out = playOn(roam(t), id, t, beats);
      out.forEach((m, k) => {
        assert.ok([m.x, m.y, m.scale, m.alpha, m.rotation].every(Number.isFinite) && m.alpha >= 0);
        if (!was) return;
        assert.ok(Math.hypot(m.x - was[k].x, m.y - was[k].y) < 0.02 * H, `${id} jumps at beat ${t}`);
        assert.ok(Math.abs(m.rotation - was[k].rotation) < 12, `${id} spins at beat ${t}`);
      });
      was = out;
    }
    assert.deepEqual(play(id, beats + 0.01, beats), field);
  }
});
ok('A5 the score: a move may have a spot, and one move can be called off while the others play on', () => {
  resetChoreo();
  choreoInput(10);
  choreoInput(20);
  askMove('burst', { beats: 16, spot: { x: 0.1, y: -0.2 } });
  askMove('square', { beats: 16 });
  const [a, b] = choreoInput(20).choreo.moves;
  assert.deepEqual([a.spot, 'spot' in b], [{ x: 0.1, y: -0.2 }, false]);
  choreoInput(22);
  dropMove('burst');
  const later = choreoInput(23).choreo.moves;
  assert.deepEqual([later[0].off, later[1].off], [23, undefined]);
  assert.deepEqual(
    choreoInput(30).choreo.moves.map((m) => m.id),
    ['square'],
  );
  for (let i = 0; i < LOCAL_MOVES_MAX; i++) assert.equal(askMove('stir', { beats: 4 }), true);
  assert.equal(askMove('stir', { beats: 4 }), false);
  assert.equal(askMove('burst', { beats: 4 }), true, 'marks that flicker do not keep a ghost out');
  dropMove('burst');
  dropMove('stir');
  assert.deepEqual(choreoMoves(), ['square'], 'one that was only asked for never starts');
  assert.throws(() => askMove('burst', { spot: { x: 'left' } }), TypeError);
  resetChoreo();
  choreoInput(40);
  choreoInput(50);
});

// ── who, when, where ─────────────────────────────────────────────────────────────────────────────────────────
ok('B1 a stir and what follows it are over before a god’s move or LOIS’s cut, and keep out of DAVIS’s phrase', () => {
  const big = [];
  const phrase = [];
  for (let b = 0; b < 256; b++) {
    if ([DAVIS_LANDS_AT, LEADER_LANDS_AT, LOIS_LANDS_AT].includes(b % GARDEN_EVERY_BARS)) big.push(b);
    if (b % CUT_EVERY_BARS === CUT_LANDS_AT) big.push(b);
    if (b % PHRASE_EVERY_BARS === PHRASE_LANDS_AT) phrase.push([b, b + PHRASE_TURNS * PHRASE_STEP_BARS]);
  }
  const stirs = Array.from({ length: 200 }, (_, at) => at).filter(stirAt);
  assert.deepEqual(stirs, [29, 80, 93, 157]);
  for (const at of stirs) {
    const end = at + stirAt(at).bars + ACT_BARS;
    for (const b of big) assert.ok(b < at ? at - b >= 5 : end <= b, `${at} and ${b}`);
    for (const [from, to] of phrase) assert.ok(end <= from || at > to, `${at} and his phrase`);
  }
});
ok('B2 all of them stir sooner or later, never the same twice running, alone or as the two rivals', () => {
  const alone = new Set();
  let both = 0;
  for (let seed = 0; seed < 200; seed++) {
    const who = whoStirs(seed, 16, 'molnar');
    assert.ok(who[0] !== 'molnar');
    assert.deepEqual(whoStirs(seed, 16, 'molnar'), who);
    if (who.length > 1) both += assert.deepEqual([...who].sort(), [...RIVALS].sort()) ?? 1;
    else alone.add(who[0]);
  }
  assert.ok(both > 40 && both < 120, `${both}`);
  assert.deepEqual([...alone].sort(), ['ashworth', 'carson', 'menkman']);
  for (const { move } of Object.values(GHOSTS)) assert.ok(getMove(move));
});
ok('B3 it picks a mark that can be seen and reached; two rivals stand apart; an empty stage has none', () => {
  const items = [...field, { x: 40, y: 40, scale: 9, alpha: 100 }, { x: 800, y: 500, scale: 9, alpha: 5 }];
  for (let seed = 0; seed < 60; seed++) {
    const a = pickSpot({ items, W, H }, seed, 16);
    const b = pickSpot({ items, W, H }, seed, 16, a);
    assert.ok(field.some((m) => Math.hypot((m.x - W / 2) / H - a.x, (m.y - H / 2) / H - a.y) < 1e-9));
    assert.ok(Math.abs(a.x) < 0.48 && Math.abs(a.y) < 0.3 && Math.hypot(a.x - b.x, a.y - b.y) >= APART);
  }
  assert.equal(pickSpot({ items: [], W, H }, 1, 16), null);
});
ok('B4 marks are only there to pick while a layer places them', () => {
  seeMarks(field, { layerKey: 'a', W, H });
  assert.equal(takeSeenMarks('a').items, field);
  assert.equal(takeSeenMarks('a'), null);
  play('stir', 1, 4);
  assert.equal(takeSeenMarks('b'), null);
});

// ── at work ──────────────────────────────────────────────────────────────────────────────────────────────────
/** Every rig starts here: its bar 16 is bar 80, and its 29 is 93. A ghost may stir on both. */
const FROM = 64;
const seedFor = (test) => Array.from({ length: 400 }, (_, s) => s).find((s) => test(whoStirs(s, FROM + 16)));
const ALONE = seedFor((w) => w.length === 1 && w[0] === 'molnar');
const FEUD = seedFor((w) => w.length === 2 && w[0] === 'carson');
function rig(o = {}) {
  const st = { seed: ALONE, turn: 0, marks: field, asked: [], dropped: [], lean: 0, ...o };
  const ghosts = startGhosts({
    isTaken: () => !!st.taken,
    isBusy: () => !!st.busy,
    getLayer: () => ({ id: 'a', turn: st.turn }),
    getWhy: (p, tags) => ({ cite: `archive/${p}/works.md`, title: tags.join() }),
    getSeed: () => st.seed,
    isReplaying: () => !!st.replaying,
    lean: (by) => (st.lean += by),
    ask: (id, how) => (st.asked.push({ bar, id, ...how }), !st.full),
    drop: (id) => st.dropped.push(id),
    takeMarks: () => st.marks && { items: st.marks, W, H },
  });
  let bar = 0;
  const r = {
    st,
    ghosts,
    to(b) {
      while (bar < b) emit(Events.CLOCK_BAR, { bar: FROM + ++bar });
      return r;
    },
    /** A tap `off` short sides beside the k-th ghost, on a canvas of another size. */
    tap(k, off = 0) {
      const { x, y } = ghosts.here()[k].spot;
      publishTap({ x: 500 + (x + off) * 700, y: 350 + y * 700 }, 1000, 700);
    },
    ids: () => st.asked.map((a) => a.id),
  };
  return r;
}
ok('C1 it stirs by itself bar by bar in one mark, says so, and left alone it is gone with nothing changed', () => {
  const r = rig().to(16);
  assert.equal(r.ghosts.here().length, 1);
  assert.equal(getGhostView().who, 'molnar');
  assert.equal(lastMover(), 'ghost');
  r.to(24);
  assert.deepEqual(
    r.st.asked.map((a) => [a.bar, a.id, a.beats]),
    [16, 17, 18, 19].map((b) => [b, 'stir', 4]),
  );
  assert.equal(new Set(r.st.asked.map((a) => JSON.stringify(a.spot))).size, 1);
  assert.deepEqual([getGhostView(), r.st.lean, r.ghosts.here().length], [null, 0, 0]);
  r.to(29);
  assert.notEqual(getGhostView().who, 'molnar', 'the next one is another');
  r.ghosts.stop();
});
ok(
  'C2 a touch on its mark lets it in for a phrase, with a reason; a touch beside it, or with nobody there, does nothing',
  () => {
    const r = rig().to(5);
    publishTap({ x: 500, y: 350 }, 1000, 700);
    r.to(17);
    r.tap(0, 0.2);
    assert.ok(!r.ids().includes('near-grid'));
    r.tap(0, 0.05);
    const act = r.st.asked.at(-1);
    assert.deepEqual([act.id, act.beats, act.spot], ['near-grid', 16, r.ghosts.here()[0].spot]);
    assert.deepEqual(r.st.dropped, ['stir']);
    assert.equal(r.st.lean, -GHOST_LEAN, 'NEAR GRID leans to LOIS');
    assert.ok(getGhostView().why.cite.startsWith('archive/molnar/') && getGhostView().undoable);
    r.tap(0);
    r.to(21);
    assert.equal(r.ids().filter((id) => id === 'near-grid').length, 1);
    r.to(23);
    assert.equal(r.ghosts.here().length, 0);
    assert.equal(getGhostView().undoable, false, 'it is over: nothing left to take back');
    r.ghosts.stop();
  },
);
ok('C3 two rivals: let both in, then a touch sides with one and the other goes home', () => {
  const r = rig({ seed: FEUD }).to(16);
  assert.deepEqual(
    r.ghosts.here().map((g) => g.id),
    ['carson', 'ashworth'],
  );
  r.tap(0);
  assert.equal(r.st.asked.at(-1).id, 'stir', 'the other goes on stirring');
  r.tap(0);
  assert.equal(r.ghosts.here().length, 2, 'nobody to side against yet');
  r.tap(1);
  assert.equal(r.st.lean, 0, 'both in: even');
  r.tap(1, 0.15);
  assert.deepEqual(
    r.ghosts.here().map((g) => g.id),
    ['ashworth'],
  );
  assert.equal(r.st.dropped.at(-1), 'burst');
  assert.equal(r.st.lean, -GHOST_LEAN);
  r.ghosts.stop();
});
ok('C4 a turned layer is touched where it is seen; a mark that wanders is followed, one that jumps is lost', () => {
  const r = rig({ turn: 90 }).to(16);
  const { x, y } = r.ghosts.here()[0].spot;
  publishTap({ x: 500 - y * 700, y: 350 + x * 700 }, 1000, 700); // a quarter turn clockwise
  assert.equal(r.ghosts.here()[0].in, true);
  r.ghosts.stop();
  const w = rig().to(16);
  const at = w.ghosts.here()[0].spot;
  const one = (dx) => [{ x: W / 2 + (at.x + dx) * H, y: H / 2 + at.y * H, scale: 1, alpha: 80 }];
  w.st.marks = one(0.1);
  w.to(17);
  assert.ok(Math.abs(w.ghosts.here()[0].spot.x - at.x - 0.1) < 1e-9);
  w.st.marks = one(0.4);
  w.to(18);
  assert.deepEqual([w.ghosts.here().length, getGhostView()], [0, null]);
  w.ghosts.stop();
});
ok('C5 a hand on the stage or the undo sends it away for 32 bars', () => {
  for (const [e, p] of [
    [Events.LAYOUT_PARAM, { key: 'density', value: 4 }],
    [Events.DICE_CAST, { assetIds: [] }],
    [Events.PERSONA_UNDO],
  ]) {
    const r = rig().to(17);
    r.tap(0);
    emit(e, p);
    assert.deepEqual([r.ghosts.here().length, r.st.dropped.at(-1), getGhostView()], [0, 'near-grid', null], e);
    const asked = r.st.asked.length;
    r.to(17 + GHOST_HANDS_OFF_BARS - 1);
    assert.equal(r.st.asked.length, asked);
    r.to(94);
    assert.ok(r.st.asked.length > asked, 'and then they are back');
    r.ghosts.stop();
  }
  const r = rig().to(17);
  emit(Events.LAYOUT_PARAM, { key: 'density' }, { cause: 'lean' });
  noteLastMove('davis', 17);
  emit(Events.PERSONA_UNDO);
  assert.equal(r.ghosts.here().length, 1, 'neither the lean nor the undo of another move is about it');
  noteLastMove('davis', null);
  r.ghosts.stop();
});
ok(
  'C6 a locked layout, a god at work, a playing take, a resting room or a swarm: nobody stirs, and one that did leaves',
  () => {
    for (const o of [{ taken: true }, { busy: true }, { replaying: true }, { marks: null }]) {
      const r = rig(o).to(64);
      assert.equal(r.st.asked.length, 0, JSON.stringify(o));
      r.ghosts.stop();
      const there = rig().to(16);
      Object.assign(there.st, o);
      there.to(17);
      assert.equal(there.ghosts.here().length, 0, JSON.stringify(o));
      there.ghosts.stop();
    }
    const r = rig().to(10);
    emit(Events.DIRECTOR_ROOM, { intensity: 'peak', relaxing: true });
    r.to(17);
    assert.equal(r.st.asked.length, 0);
    r.ghosts.stop();
    const full = rig({ full: true }).to(17);
    full.tap(0);
    assert.equal(full.ghosts.here()[0].in, false, 'a full score: it goes on waiting');
    full.ghosts.stop();
  },
);
ok('D1 a tap is a press that did not travel, told to whoever listens while they listen', () => {
  assert.ok(isTap(10, 10, 10 + TAP_TRAVEL, 10) && !isTap(10, 10, 10 + TAP_TRAVEL, 11));
  const heard = [];
  const stop = subscribeTap((p) => heard.push(p));
  publishTap({ x: 3, y: 4 }, 10, 20);
  publishTap(null, 10, 20);
  publishTap({ x: NaN, y: 4 }, 10, 20);
  stop();
  publishTap({ x: 3, y: 4 }, 10, 20);
  assert.deepEqual(heard, [{ x: 3, y: 4, W: 10, H: 20 }]);
});
ok('D2 no ghost is called by a person’s name where the artist can read it, and the app starts and stops them', () => {
  const live = readFileSync(new URL('./ghostsLive.js', import.meta.url), 'utf8');
  for (const id of Object.keys(GHOSTS)) {
    assert.ok(!live.includes(id));
    assert.ok(!GHOSTS[id].words.toLowerCase().includes(id));
  }
  const app = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
  assert.ok(app.includes('startGhosts({') && app.includes('ghosts.stop()'));
});
console.log(`ghosts.selfcheck: ${n} checks passed`);
