// choreo.selfcheck.mjs — CHOREO (#3060): the door, the sum, the limit, the score, the API, and the lock.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CHOREO_LAYERS,
  CHOREO_LIMIT,
  CHOREO_YIELDS,
  createChoreo,
  limitPose,
  softLimit,
} from './index.mjs';
import { createChoreoScore, LEVEL_EASE_BEATS, CALM_LEVEL, MOVES_MAX, PLACE_BEATS_MIN } from './score.mjs';
import { listMoves, movePath, movePathFor, movesPose, registerMove } from './moves.mjs';
import { listStageMovers, moveStage } from './stage.mjs';
import { choreoApi } from './api.mjs';
import { CANON_STYLE_IDS } from '../../data/canon/styles.js';
import { choreoGains, gaitsAt, shareOfSize } from './gains.mjs';
import { KINEME_KINDS } from '../../data/kinemes.js';
import { LIVE_GARDEN_LAW, STACK_GARDEN_LAW } from '../garden.js';
import { MOTION_KINDS, POSE_IDENTITY, getMotionSource, listMotionSources, registerMotionSource } from '../motionCore/index.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`ok ${name}`);
};
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => readFileSync(path.join(SRC, f), 'utf8');
/** How many files still move marks on their own. Lower it when one joins; it never goes up. */
const WAITING_MAX = 27;
const W = 1000;
const H = 700;
const mark = (i = 0) => ({ key: `m${i}`, x: 100 + i * 150, y: 80 + i * 90, scale: 0.5 + i * 0.3, rotation: 10, alpha: 80 });
const marks = Array.from({ length: 6 }, (_, i) => mark(i));
const frame = (t, over = {}) => ({ t, seed: 5, W, H, styleOf: () => null, secPerBeat: 0.5, gardenLaw: LIVE_GARDEN_LAW, ...over });
for (const layer of CHOREO_LAYERS)
  for (const kind of MOTION_KINDS)
    registerMotionSource({
      id: `test:${layer}:${kind}`,
      family: 'driver',
      layer,
      kind,
      timeBase: 'bars',
      costTier: 'engine/choreo-moves',
      evaluate: () => ({}),
    });
const mover = (id, layer, pose, presence) => ({
  id,
  source: `test:${layer}:free`,
  says: 'a test',
  prepare: () => ({ pose: () => ({ ...POSE_IDENTITY, ...pose }), presence }),
});

ok('one door: a mover without a Motion Core source of the right kind or a sentence is refused', () => {
  const { registerMover } = createChoreo();
  const good = mover('a', 'beat', { dx: 1 });
  registerMover(good);
  assert.throws(() => registerMover(good), /already registered/);
  assert.throws(() => registerMover({ ...good, id: 'b', source: 'test:beat:force' }), /it is force, not free/);
  assert.throws(() => registerMover({ ...good, id: 'b', source: 'nobody' }), /Motion Core source/);
  assert.throws(() => registerMover({ ...good, id: 'b', says: '' }), /say what it does/);
});

ok('one sum: every mover reads the placed mark, and the mark is moved once', () => {
  const c = createChoreo();
  const seen = [];
  for (const [id, layer, dx] of [
    ['a', 'beat', 3],
    ['b', 'breeze', 4],
  ])
    c.registerMover({
      ...mover(id, layer),
      prepare: (items) => ({
        pose: (it) => {
          seen.push(items === marks && it.x);
          return { ...POSE_IDENTITY, dx, sx: 1.1 };
        },
      }),
    });
  const [m] = c.apply(marks, frame(9));
  assert.ok(seen.every((x) => marks.some((k) => k.x === x)), 'no mover saw what another did');
  assert.equal(m.x, marks[0].x + 7);
  assert.ok(Math.abs(m.scale - marks[0].scale * 1.21) < 1e-12);
  assert.equal(m.alpha, 80);
  assert.equal(marks[0].x, 100, 'the placed marks are never written to');
});

ok('nothing to do gives the very same array, and a mark at rest keeps its object', () => {
  const c = createChoreo();
  assert.equal(c.apply(marks, frame(9)), marks);
  c.registerMover({ ...mover('a', 'beat'), prepare: () => null });
  assert.equal(c.apply(marks, frame(9)), marks);
  c.registerMover({
    ...mover('b', 'beat'),
    prepare: () => ({ pose: (it, i) => (i === 2 ? { ...POSE_IDENTITY, dx: 1 } : POSE_IDENTITY) }),
  });
  const out = c.apply(marks, frame(9));
  out.forEach((m, i) => assert.equal(m === marks[i], i !== 2));
  assert.equal(c.apply(marks, frame(0)), marks, 'the anchor law');
});

ok('the move wins, the hit softens to two thirds, the breeze to half; the hand wins over all', () => {
  assert.deepEqual([...CHOREO_LAYERS], ['hand', 'move', 'beat', 'breeze', 'layout']);
  const dx = (under, over, presence) => {
    const c = createChoreo();
    c.registerMover(mover('under', under, { dx: 30 }));
    c.registerMover(mover('over', over, {}, presence));
    return c.apply(marks, frame(9))[0].x - marks[0].x;
  };
  assert.ok(Math.abs(dx('beat', 'move', 1) - 20) < 1e-9);
  assert.ok(Math.abs(dx('beat', 'move', 0.5) - 25) < 1e-9, 'half way in, half way down');
  assert.ok(Math.abs(dx('breeze', 'move', 1) - 15) < 1e-9);
  assert.equal(dx('beat', 'breeze', 1), 30, 'a weaker layer never holds a stronger one back');
  for (const l of Object.keys(CHOREO_YIELDS)) assert.equal(dx(l, 'hand', 1), 0, l);
});

ok('a level scales its layer: none, as made, twice', () => {
  const c = createChoreo();
  c.registerMover(mover('a', 'breeze', { dx: 10, sx: 1.2 }));
  const at = (levels) => c.apply(marks, frame(9, { choreo: { levels } }))[0];
  assert.equal(at({ breeze: 0 }), marks[0]);
  assert.equal(at({ beat: 0 }).x, marks[0].x + 10);
  assert.equal(at({ breeze: 2 }).x, marks[0].x + 20);
  assert.ok(Math.abs(at({ breeze: 0.5 }).scale / marks[0].scale - 1.1) < 1e-12);
});

ok('the master turns every layer but the hand', () => {
  const at = (layer, all) => {
    const c = createChoreo();
    c.registerMover(mover('a', layer, { dx: 10 }));
    return c.apply(marks, frame(9, { choreo: { levels: { all, breeze: 2 } } }))[0].x - marks[0].x;
  };
  assert.equal(at('breeze', 0.5), 10);
  assert.equal(at('beat', 0.5), 5);
  assert.equal(at('move', 0), 0);
  assert.equal(at('hand', 0), 10);
});

ok('forces come after the sum, in their own order, each on the mark where the last one left it', () => {
  const c = createChoreo();
  const seen = [];
  const force = (id, order, push) => ({
    ...mover(id, 'beat'),
    source: 'test:beat:force',
    order,
    prepare: () => ({
      pose: (it) => {
        if (it.key === 'm0') seen.push([id, it.x]);
        return { dx: push(it), dy: undefined }; // sparse: what it leaves out is rest
      },
    }),
  });
  c.registerForce(force('second', 20, () => 5));
  c.registerForce(force('first', 10, (it) => (it.x - 100) * 0.5)); // reads the place: order matters
  c.registerMover(mover('free', 'breeze', { dx: 8 }));
  const [m] = c.apply(marks, frame(9));
  assert.deepEqual(seen, [
    ['first', 108],
    ['second', 112],
  ]);
  assert.equal(m.x, 117);
  assert.ok([m.y, m.rotation, m.scale].every(Number.isFinite));
  assert.throws(() => c.registerForce(force('third', 20, () => 0)), /order 20 is taken/);
  assert.throws(() => c.registerForce(force('third', undefined, () => 0)), /needs an order/);
  assert.throws(() => c.registerForce(force('free', 30, () => 0)), /already registered/);
  const hard = createChoreo();
  for (let k = 0; k < 5; k++) hard.registerForce(force(`f${k}`, k, () => 400));
  assert.ok(hard.apply(marks, frame(9))[0].x - 100 <= CHOREO_LIMIT.shift[1] * H, 'the limit holds after them too');
  const far = (idle) => {
    const k = createChoreo();
    k.registerMover(mover('big', 'move', { dx: 140, dRot: 60 }));
    for (let i = 0; i < idle; i++) k.registerForce(force(`idle${i}`, i, () => 0));
    return k.apply(marks, frame(9))[0];
  };
  assert.deepEqual(far(4), far(0), 'the limit is taken once: a force that does nothing changes nothing');
});

ok('one limit: small motion is untouched, and any amount stacked up gives way softly', () => {
  const p = { ...POSE_IDENTITY, dx: 20, dRot: 12, sx: 1.2 };
  assert.equal(limitPose(p, H), p);
  let last = 0;
  for (let k = 0; k < 60; k++) {
    const q = limitPose({ ...POSE_IDENTITY, dx: 10 * k, dRot: 4 * k, sx: 1 + k * 0.1 }, H);
    assert.ok(q.dx >= last && q.dx <= CHOREO_LIMIT.shift[1] * H && q.dRot <= CHOREO_LIMIT.turn[1]);
    assert.ok(q.sx <= 1 + CHOREO_LIMIT.size[1]);
    last = q.dx;
  }
  const [from] = CHOREO_LIMIT.shift;
  const slope = (softLimit(from + 1e-6, CHOREO_LIMIT.shift) - from) / 1e-6;
  assert.ok(Math.abs(slope - 1) < 1e-3, 'no corner where it starts');
});

ok('every mover on the stage has a layer, a clock, a cost and a sentence; old takes keep their garden', () => {
  assert.deepEqual(
    listStageMovers().map((m) => m.id),
    ['breeze', 'beat', 'moves'],
  );
  for (const m of listStageMovers()) assert.ok(getMotionSource(m.source).costTier && m.says);
  assert.notEqual(moveStage(marks, frame(60)), marks);
  const styled = { styleOf: () => CANON_STYLE_IDS[0] };
  const old = moveStage(marks, frame(61, { ...styled, gardenLaw: STACK_GARDEN_LAW }));
  assert.ok(old.some((m, i) => Math.hypot(m.x - marks[i].x, m.y - marks[i].y) > 5), 'law 11 moves as it did');
  const asked = { choreo: { moves: [{ id: 'lean', at: 56, beats: 8, strength: 1, dir: 0 }] } };
  assert.deepEqual(moveStage(marks, frame(61, { ...styled, gardenLaw: STACK_GARDEN_LAW, ...asked })), old);
});

ok('a move: a small wind-up, about 9% past, a hold, and home, with no jump; a heavy mark waits', () => {
  assert.equal(movePath(0), 0);
  assert.equal(movePath(1), 0);
  let top = 0;
  let low = 0;
  for (let p = 0.001; p < 1; p += 0.001) {
    top = Math.max(top, movePath(p));
    low = Math.min(low, movePath(p));
    assert.ok(Math.abs(movePath(p) - movePath(p - 0.001)) < 0.01, `a jump at ${p}`);
  }
  assert.ok(Math.abs(top - 1.09) < 1e-3 && Math.abs(low + 0.06) < 1e-3);
  assert.ok(movePathFor(0.2, 0) > movePathFor(0.2, 1));
  assert.equal(movePathFor(0.9999999, 1) < 1e-3, true);
});

ok('every move, at full strength on top of the wind, stays inside the limit and leaves no trace', () => {
  const unit = Math.min(W, H);
  const onAMark = { x: (marks[0].x - W / 2) / unit, y: (marks[0].y - H / 2) / unit };
  for (const { id, local } of listMoves().filter((m) => m.pose)) {
    // a gesture of one mark has to be asked for where one stands
    const list = [{ id, at: 40, beats: 8, strength: 1.5, dir: 200, ...(local ? { spot: onAMark } : {}) }];
    const at = (t, moves) => moveStage(marks, frame(t, moves ? { choreo: { moves } } : {}));
    assert.deepEqual(at(40, list), at(40), `${id} starts at rest`);
    assert.deepEqual(at(48, list), at(48), `${id} ends at rest`);
    let far = 0;
    let before = null;
    for (let t = 40; t <= 48; t += 1 / 30) {
      const now = at(t, list);
      now.forEach((m, i) => {
        const d = Math.hypot(m.x - marks[i].x, m.y - marks[i].y);
        far = Math.max(far, d, Math.abs(m.scale / marks[i].scale - 1) * 100);
        assert.ok(d <= CHOREO_LIMIT.shift[1] * H && Math.abs(m.rotation - 10) <= CHOREO_LIMIT.turn[1]);
        if (before) assert.ok(Math.hypot(m.x - before[i].x, m.y - before[i].y) < 8, `${id} jumps`);
      });
      before = now;
    }
    assert.ok(far > 15, `${id} is seen: ${far}`);
  }
  assert.equal(movesPose(5, [{ id: 'from a newer app', at: 1, beats: 9, strength: 1, dir: 0 }]), POSE_IDENTITY);
  assert.throws(() => registerMove({ id: 'lean', says: 'x', pose: () => ({}) }), /already registered/);
});

ok('a move into another layout: the whole stage goes there on an arc, stands, and comes home, with no jump', () => {
  const many = Array.from({ length: 60 }, (_, i) => ({
    ...marks[0],
    key: `p${i}`,
    x: 60 + ((i * 397) % (W - 120)),
    y: 60 + ((i * 241) % (H - 120)),
    scale: 0.6 + (i % 5) * 0.4,
  }));
  const places = listMoves().filter((m) => m.place);
  assert.deepEqual(places.map((m) => m.id), ['ring', 'wave']);
  const still = { levels: { breeze: 0 } };
  const at = (items, t, moves) => moveStage(items, frame(t, { choreo: { ...still, moves } }));
  for (const { id } of places) {
    const list = [{ id, at: 40, beats: 24, strength: 1.5, dir: 0 }];
    for (const t of [40, 64]) at(many, t, list).forEach((m, i) => assert.ok(Math.hypot(m.x - many[i].x, m.y - many[i].y) < 1e-6));
    let before = many;
    let far = 0;
    for (let t = 40; t <= 64; t += 1 / 30) {
      const now = at(many, t, list);
      now.forEach((m, i) => {
        far = Math.max(far, Math.hypot(m.x - many[i].x, m.y - many[i].y));
        assert.ok(Math.hypot(m.x - before[i].x, m.y - before[i].y) < 0.02 * H, `${id} jumps at ${t}`);
        assert.ok(m.x > 0 && m.x < W && m.y > 0 && m.y < H, `${id} stays on the stage`);
      });
      before = now;
    }
    assert.ok(far > 0.2 * H, `${id}: a real trip (${far})`);
    // finely: no step anywhere, for a heavy mark that waits either
    before = many;
    for (let t = 42; t < 44; t += 1 / 240) {
      const now = at(many, t, list);
      now.forEach((m, i) => assert.ok(Math.hypot(m.x - before[i].x, m.y - before[i].y) < 0.004 * H || t === 42, `${id} steps at ${t}`));
      before = now;
    }
    // a level turned up makes no trip longer than the way there
    const up = moveStage(many, frame(53, { choreo: { levels: { breeze: 0, all: 2, move: 2 }, moves: list } }));
    up.forEach((m) => assert.ok(m.x > 0 && m.x < W && m.y > 0 && m.y < H, `${id}: ${m.x}, ${m.y}`));
    // one mark drifting anywhere, over the seam of the bearings too, moves nobody far; few marks or many
    for (const n of [3, 12, 60]) {
      const some = (y) => [...many.slice(1, n), { ...many[0], key: 'drifts', x: W * 0.2, y }];
      const [up2, down] = [H / 2 - 1, H / 2 + 1].map((y) => at(some(y), 53, list));
      up2.forEach((m, i) => assert.ok(Math.hypot(m.x - down[i].x, m.y - down[i].y) < 12, `${id}, ${n} marks: ${i}`));
    }
    // a mark that is itself moving takes its new place along, and nobody else's jumps
    const a = at(many, 53, list);
    const b = at(many.map((m, i) => (i === 7 ? { ...m, x: m.x + 1, y: m.y + 1 } : m)), 53, list);
    a.forEach((m, i) => assert.ok(Math.hypot(m.x - b[i].x, m.y - b[i].y) < 24, `${id}: ${i}`));
  }
  const s = createChoreoScore();
  s.askMove('ring', { beats: 4 });
  assert.equal(s.input(10).choreo.moves[0].beats, PLACE_BEATS_MIN, 'never hurried');
});
ok('the score: nothing asked, no key; a level eases there; a move is stamped on the next beat', () => {
  const s = createChoreoScore();
  assert.deepEqual(s.input(10), {});
  assert.deepEqual(s.input(null), {});
  s.askLevel('breeze', 2);
  assert.deepEqual(s.input(11), {}, 'it starts from where it stood');
  let last = 1;
  for (let t = 11.1; t < 11 + LEVEL_EASE_BEATS; t += 0.1) {
    const v = s.input(t).choreo.levels.breeze;
    assert.ok(v >= last && v - last < 0.06);
    last = v;
  }
  assert.equal(s.input(16).choreo.levels.breeze, 2);
  s.reset();
  s.input(17);
  assert.deepEqual(s.input(22), {}, 'and back to no key');
  assert.equal(s.askMove('lean', { beats: 8, dir: -90 }), true);
  assert.deepEqual(s.input(22.3).choreo.moves, [{ id: 'lean', at: 23, beats: 8, strength: 1, dir: 270 }]);
  assert.equal(s.input(30.9).choreo.moves.length, 1);
  assert.deepEqual(s.input(31), {});
});

ok('the score: the personas share one big move every 16 bars; the artist asks when they like', () => {
  const s = createChoreoScore();
  // the movers' beats run at half pace here: the bars are the music's
  const at = (music) => s.frame(music / 2, null, 0, music);
  at(31.99);
  assert.equal(s.askMove('lean', { beats: 8, by: 'davis' }), true);
  at(40);
  assert.equal(s.askMove('open', { by: 'lois' }), false);
  assert.equal(s.takeBigMove(), false);
  assert.equal(s.askMove('open', {}), true, "the artist's own");
  at(90);
  assert.equal(s.askMove('open', { by: 'davis' }), false);
  at(95.98);
  assert.equal(s.takeBigMove(), true, 'sixteen bars on, even heard a frame early');
  assert.equal(s.askMove('open', { by: 'davis' }), false);
  at(0);
  assert.equal(s.askMove('open', { by: 'davis' }), true, 'the music started over');
  // a move that is refused for another reason costs the personas nothing
  const full = createChoreoScore();
  full.frame(1);
  for (let i = 0; i < 4; i++) full.askMove('lean', {});
  assert.equal(full.askMove('lean', { by: 'davis' }), false);
  assert.equal(full.takeBigMove(), true);
});
ok('the score: calm comes and goes, a restart drops what was playing, too many moves are refused', () => {
  const s = createChoreoScore();
  s.askCalm(16);
  s.input(0);
  const { levels } = s.input(8).choreo;
  assert.deepEqual(levels, { beat: CALM_LEVEL, breeze: CALM_LEVEL });
  s.input(16);
  assert.deepEqual(s.input(16 + LEVEL_EASE_BEATS), {});
  for (let k = 0; k < MOVES_MAX; k++) assert.equal(s.askMove('swell'), true);
  assert.equal(s.askMove('swell'), false);
  assert.equal(s.input(30).choreo.moves.length, MOVES_MAX);
  assert.deepEqual(s.input(1), {});
  assert.throws(() => s.askLevel('hand', 0), /no level/);
  for (const nothing of [null, '', false, [], undefined]) assert.throws(() => s.askLevel('breeze', nothing), /number/);
  assert.throws(() => s.askLevel('breeze', 'loud'), /number/);
  assert.throws(() => s.askMove('explode'), /no move/);
});

ok('a loop capture holds the levels of its first frame and carries no move; the live score goes on underneath', () => {
  const s = createChoreoScore();
  s.frame(10);
  s.askMove('gather', { beats: 16 });
  s.askLevel('breeze', 2);
  s.frame(10.2);
  s.frame(12);
  const capture = {};
  const first = s.frame(12.5, capture);
  assert.ok(first.choreo.levels.breeze > 1 && !first.choreo.moves);
  s.askLevel('breeze', 0);
  for (let t = 13; t < 20; t += 0.5) {
    assert.deepEqual(s.frame(t, capture), first);
    s.frame(t + 0.25); // the live stage runs between two captured frames
  }
  const after = s.frame(20);
  assert.deepEqual(after.choreo.levels, { breeze: 0 });
  assert.deepEqual(s.frame(20.1, {}).choreo, { levels: { breeze: 0 } }, 'the next capture holds its own');
  assert.deepEqual(after.choreo.moves.map((m) => m.id), ['gather'], 'the move was not lost');
});

ok('reset lets a playing move ease out from where it is, with no jump', () => {
  const s = createChoreoScore();
  s.askMove('lean', { beats: 32 });
  let before = null;
  for (let t = 40; t < 60; t += 1 / 30) {
    if (Math.abs(t - 52) < 1 / 60) s.reset();
    const now = moveStage(marks, frame(t, s.frame(t)));
    if (before) now.forEach((m, i) => assert.ok(Math.hypot(m.x - before[i].x, m.y - before[i].y) < 3, `a jump at ${t}`));
    before = now;
  }
  assert.deepEqual(s.frame(60), {});
});

ok('the API: plain data out, every ask answered, nothing thrown', () => {
  const d = choreoApi.describe();
  assert.deepEqual(JSON.parse(JSON.stringify(d)), d);
  assert.deepEqual(d.layers, [...CHOREO_LAYERS]);
  assert.ok(d.moves.length >= 4 && d.movers.length === 3);
  assert.equal(choreoApi.level('breeze', 1.4).levels.breeze, 1.4);
  assert.equal(choreoApi.level('breeze', 99).levels.breeze, 2);
  assert.equal(choreoApi.level('nobody', 1).ok, false);
  assert.deepEqual(choreoApi.move('gather', { beats: 8 }).moves, ['gather']);
  assert.equal(choreoApi.move('nope').ok, false);
  assert.equal(choreoApi.calm(8).ok, true);
  assert.deepEqual(choreoApi.reset().moves, []);
  assert.equal(choreoApi.read().levels.breeze, 1);
});

ok('the loudness rides the same record: absent in silence, held through a loop capture', () => {
  const score = createChoreoScore();
  assert.deepEqual(score.frame(4, null, 0), {});
  assert.deepEqual(score.frame(5, null, 0.4), { choreo: { loud: 0.4 } });
  assert.deepEqual(score.frame(null, null, 0.4), {}, 'no v1 clock, no choreo');
  const loop = {};
  assert.deepEqual(score.frame(6, loop, 0.7), { choreo: { loud: 0.7 } });
  assert.deepEqual(score.frame(7, loop, 0.1), { choreo: { loud: 0.7 } });
  assert.deepEqual(score.frame(8, null, 3), { choreo: { loud: 1 } });
});

ok('what is not in the sum gives way by the same rules: hits, pulses, and the gaits the graphics card draws', () => {
  assert.deepEqual(choreoGains(undefined, 40), { beat: 1, breeze: 1 });
  assert.deepEqual(choreoGains({ loud: 1 }, 40), { beat: 1, breeze: 1 });
  assert.deepEqual(choreoGains({ levels: { all: 0.5, breeze: 0.5 } }, 40), { beat: 0.5, breeze: 0.25 });
  assert.deepEqual(choreoGains({ levels: { all: 0 } }, null), { beat: 1, breeze: 1 }, 'no v1 clock, no choreo');
  const choreo = { moves: [{ id: 'lean', at: 40, beats: 8, strength: 1, dir: 0 }] };
  assert.deepEqual(choreoGains(choreo, 39), { beat: 1, breeze: 1 });
  let least = 1;
  let before = choreoGains(choreo, 40);
  for (let t = 40; t <= 48; t += 1 / 30) {
    const now = choreoGains(choreo, t);
    assert.ok(Math.abs(now.breeze - before.breeze) < 0.05 && Math.abs(now.beat - before.beat) < 0.05, `a jump at ${t}`);
    least = Math.min(least, now.beat);
    before = now;
  }
  assert.ok(Math.abs(least - 2 / 3) < 1e-9, 'a hit keeps two thirds, no less, even while the move swings past');
  assert.equal(shareOfSize(1.3, 1), 1.3);
  assert.ok(Math.abs(shareOfSize(1.3, 0.5) - 1.15) < 1e-12 && shareOfSize(1.3, 0) === 1);

  const table = [
    { kind: KINEME_KINDS.osc, period: 2, amp: 10 },
    { kind: KINEME_KINDS.spin, period: 4, amp: 1 },
    { kind: KINEME_KINDS.blink, period: 1, amp: 0.5, b: { kind: KINEME_KINDS.bob, period: 3, amp: 8 } },
  ];
  assert.equal(gaitsAt(table, 1), table);
  assert.equal(gaitsAt(null, 0.5), null);
  const half = gaitsAt(table, 0.5);
  assert.deepEqual(
    half.map((k) => [k.period, k.amp, k.b?.amp]),
    [
      [2, 5, undefined],
      [4, 1, undefined],
      [1, 0.5, 4],
    ],
    'the sizes halve; a turn, a blink and every pace stay',
  );
  assert.equal(table[0].amp, 10, 'the contract is never written to');
});

ok('wired: hits, breath, squash, PULSE and the gaits take their size from it, live and in a played take', () => {
  const loop = read('gl/liveLoop.mjs');
  for (const line of [
    'choreoGains(choreoNow.choreo, choreoBeatsOf(stageRec))',
    '(s.gardenLaw ?? 0) >= IDLE_GARDEN_LAW ? s.choreo : undefined',
    'beat.breath * gains.beat',
    'withLift(choreoNow, lift)',
    'const followed = carries ? 0 : routes.breathAudio * gains.beat;',
    '(routes.squash ?? 0) * gains.beat',
    'contract.kinemes = gaitsAt(contract.kinemes, gains.breeze, movePace)',
  ])
    assert.ok(loop.includes(line), line);
  assert.equal(loop.split('choreoInput(').length, 2, 'the score is read once a frame');
  assert.ok(read('gl/liveResolve.mjs').includes('kineme.amounts.pulse *= choreoGains(input.choreo, stageBeats).beat;'));
  assert.ok(read('gl/playback.mjs').includes('out.choreo = rec.choreo;'));
});

ok('wired: the resolver calls the one door, the loop records the score, the agent hook carries the API', () => {
  const resolve = read('gl/liveResolve.mjs');
  assert.ok(resolve.includes('moveStage(gardenPlaced, gardenOpts)') && !/\bapplyGarden\(/.test(resolve));
  assert.ok(read('gl/liveLoop.mjs').includes('choreoInput(choreoBeatsOf(stageRec), clockRec.loop?.anchor, windLoud, stageRec.beatPos, motion);'));
  assert.ok(read('agentUi/uiBridge.mjs').includes('choreo: choreoApi,'));
});

// ── the lock ────────────────────────────────────────────────────────────────────────────────────────────────────
const F = '(x|y|rotation|scale|scaleX|scaleY)';
const WRITES = [
  `\\.${F}\\[[^\\]]+\\]\\s*[-+*/]?=(?!=)`, // soa.x[k] = …
  `\\.${F}\\s*[-+*/]=(?!=)`, // it.rotation += …
  `\\.${F}\\s*=[^=;]*\\.\\1\\b[^;]*[-+*/]|\\.${F}\\s*=[^=;]*[-+*/][^;]*\\.\\2\\b`, // it.x = it.x + …, either way round
  `\\b${F}:[^,}]*\\.\\1\\b[^,}]*[-+*/]|\\b${F}:[^,}]*[-+*/][^,}]*\\.\\2\\b`, // { ...it, y: it.y + … }
].map((p) => new RegExp(p));
const writes = (line) => !/^\s*(?:\/\/|\*|\/\*)/.test(line) && WRITES.some((re) => re.test(line));
ok('the lock knows a moving line when it sees one', () => {
  for (const l of [
    'it.x += 1;',
    'soa.x[k] += dx;',
    'soa.scale[k] *= s;',
    'it.x /= 2;',
    'it.x = it.x + dx;',
    'it.y = dy + it.y;',
    'return { ...it, y: it.y + dy };',
    'return { ...it, x: (it.x ?? 0) + dx };',
    'return { ...it, rotation: a + it.rotation };',
    'return { ...it, scale: it.scale * k };',
  ])
    assert.ok(writes(l), l);
  for (const l of ['const x = it.x;', '// it.x += 1', 'if (it.x === 2) return;', 'at({ x: it.x, y: it.y });'])
    assert.ok(!writes(l), l);
});
ok('the lock: a new file that moves things fails by name, and no known one may do it more', () => {
  const census = JSON.parse(read('engine/choreo/census.json'));
  const known = { ...census.parts };
  for (const [f, m] of Object.entries(census.waiting)) {
    assert.ok(!(f in known), `${f} is on two lists`);
    assert.ok(CHOREO_LAYERS.includes(m.layer) && m.step >= 1 && m.step <= 7 && m.what, f);
    known[f] = m.lines;
  }
  const how =
    'write a mover instead (engine/choreo/index.mjs). Only code that builds a body, a grid or a picture, and never ' +
    'moves a placed mark, goes under "parts" in engine/choreo/census.json';
  const found = {};
  for (const f of readdirSync(SRC, { recursive: true })) {
    const file = f.split(path.sep).join('/');
    if (!/\.(?:js|mjs|jsx)$/.test(file) || /selfcheck|\.reference\.|testdata|^data\//.test(file)) continue;
    const lines = read(file).split('\n').filter(writes).length;
    if (!lines || census.itself.includes(file)) continue;
    found[file] = lines;
    assert.ok(file in known, `${file} moves something outside CHOREO: ${how}`);
    assert.ok(lines <= known[file], `${file} moves things in ${lines} lines, ${known[file]} before: ${how}`);
  }
  for (const [f, lines] of Object.entries(known))
    assert.equal(found[f] ?? 0, lines, `${f}: there are fewer now. Lower its number in the census, or take it off`);
  assert.ok(Object.keys(census.waiting).length <= WAITING_MAX, 'the waiting list only gets shorter');
});
ok('every Motion Core source says whose it is and how it answers', () => {
  const real = listMotionSources().filter((s) => !s.id.startsWith('test:'));
  assert.ok(real.length >= 2 && real.every((s) => CHOREO_LAYERS.includes(s.layer) && MOTION_KINDS.includes(s.kind)));
});

console.log(`choreo.selfcheck: ok (${n} checks)`);
