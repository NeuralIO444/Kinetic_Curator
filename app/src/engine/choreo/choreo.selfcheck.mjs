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
import { CHOREO_ITSELF, PARTS, WAITING } from './census.mjs';
import { createChoreoScore, LEVEL_EASE_BEATS, CALM_LEVEL, MOVES_MAX } from './score.mjs';
import { listMoves, movePath, movePathFor, movesPose, registerMove } from './moves.mjs';
import { listStageMovers, moveStage } from './stage.mjs';
import { choreoApi } from './api.mjs';
import { CANON_STYLE_IDS } from '../../data/canon/styles.js';
import { LIVE_GARDEN_LAW, STACK_GARDEN_LAW } from '../garden.js';
import { POSE_IDENTITY, getMotionSource } from '../motionCore/index.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`ok ${name}`);
};
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => readFileSync(path.join(SRC, f), 'utf8');
const W = 1000;
const H = 700;
const mark = (i = 0) => ({ key: `m${i}`, x: 100 + i * 150, y: 80 + i * 90, scale: 0.5 + i * 0.3, rotation: 10, alpha: 80 });
const marks = Array.from({ length: 6 }, (_, i) => mark(i));
const frame = (t, over = {}) => ({ t, seed: 5, W, H, styleOf: () => null, secPerBeat: 0.5, gardenLaw: LIVE_GARDEN_LAW, ...over });
const SOURCE = 'choreo:moves';
const mover = (id, layer, pose, presence) => ({
  id,
  layer,
  source: SOURCE,
  says: 'a test',
  prepare: () => ({ pose: () => ({ ...POSE_IDENTITY, ...pose }), presence }),
});

ok('one door: a mover without a layer, a Motion Core source or a sentence is refused', () => {
  const { registerMover } = createChoreo();
  const good = mover('a', 'beat', { dx: 1 });
  registerMover(good);
  assert.throws(() => registerMover(good), /already registered/);
  assert.throws(() => registerMover({ ...good, id: 'b', layer: 'top' }), /unknown layer/);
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

ok('the move wins, the hit softens to a third, the breeze to half; the hand wins over all', () => {
  assert.deepEqual([...CHOREO_LAYERS], ['hand', 'move', 'beat', 'breeze', 'layout']);
  const dx = (under, over, presence) => {
    const c = createChoreo();
    c.registerMover(mover('under', under, { dx: 30 }));
    c.registerMover(mover('over', over, {}, presence));
    return c.apply(marks, frame(9))[0].x - marks[0].x;
  };
  assert.ok(Math.abs(dx('beat', 'move', 1) - 10) < 1e-9);
  assert.ok(Math.abs(dx('beat', 'move', 0.5) - 20) < 1e-9, 'half way in, half way down');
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
    order,
    prepare: () => ({
      pose: (it) => {
        if (it.key === 'm0') seen.push([id, it.x]);
        return { ...POSE_IDENTITY, dx: push(it) };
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
  assert.throws(() => c.registerForce(force('third', 20, () => 0)), /order 20 is taken/);
  assert.throws(() => c.registerForce(force('third', undefined, () => 0)), /needs an order/);
  assert.throws(() => c.registerForce(force('free', 30, () => 0)), /already registered/);
  const hard = createChoreo();
  for (let k = 0; k < 5; k++) hard.registerForce(force(`f${k}`, k, () => 400));
  assert.ok(hard.apply(marks, frame(9))[0].x - 100 <= CHOREO_LIMIT.shift[1] * H, 'the limit holds after them too');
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
    ['breeze', 'moves'],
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
  for (const { id } of listMoves()) {
    const list = [{ id, at: 40, beats: 8, strength: 1.5, dir: 200 }];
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
  assert.throws(() => s.askLevel('breeze', 'loud'), /number/);
  assert.throws(() => s.askMove('explode'), /no move/);
});

ok('the API: plain data out, every ask answered, nothing thrown', () => {
  const d = choreoApi.describe();
  assert.deepEqual(JSON.parse(JSON.stringify(d)), d);
  assert.deepEqual(d.layers, [...CHOREO_LAYERS]);
  assert.ok(d.moves.length >= 4 && d.movers.length === 2);
  assert.equal(choreoApi.level('breeze', 1.4).levels.breeze, 1.4);
  assert.equal(choreoApi.level('breeze', 99).levels.breeze, 2);
  assert.equal(choreoApi.level('nobody', 1).ok, false);
  assert.deepEqual(choreoApi.move('gather', { beats: 8 }).moves, ['gather']);
  assert.equal(choreoApi.move('nope').ok, false);
  assert.equal(choreoApi.calm(8).ok, true);
  assert.deepEqual(choreoApi.reset().moves, []);
  assert.equal(choreoApi.read().levels.breeze, 1);
});

ok('wired: the resolver calls the one door, the loop records the score, the agent hook carries the API', () => {
  const resolve = read('gl/liveResolve.mjs');
  assert.ok(resolve.includes('moveStage(gardenPlaced, gardenOpts)') && !/\bapplyGarden\(/.test(resolve));
  assert.ok(read('gl/liveLoop.mjs').includes('...choreoInput(motionBeatsOf(clockRec)),'));
  assert.ok(read('agentUi/uiBridge.mjs').includes('choreo: choreoApi,'));
});

// ── the lock ────────────────────────────────────────────────────────────────────────────────────────────────────
const WRITES = [
  /\.(?:x|y|rotation)\[[^\]]+\]\s*[-+*]?=(?!=)/, // soa.x[k] += …
  /\bx:\s*[\w.]+\.x\s*[-+]/, // { ...it, x: it.x + … }
  /\.(?:x|y|rotation)\s*[-+*]=(?!=)/, // it.rotation += …
];
function movingLines(file) {
  return read(file)
    .split('\n')
    .filter((l) => !/^\s*(?:\/\/|\*|\/\*)/.test(l) && WRITES.some((re) => re.test(l))).length;
}
ok('the lock: no file moves a mark on its own unless the census already knows it, and none does it more', () => {
  const found = new Map();
  for (const dir of ['engine', 'gl', 'curator', 'composition', 'state'])
    for (const f of readdirSync(path.join(SRC, dir), { recursive: true })) {
      const file = path.posix.join(dir, f.split(path.sep).join('/'));
      if (!/\.(?:js|mjs|jsx)$/.test(file) || /selfcheck|\.reference\./.test(file)) continue;
      const lines = movingLines(file);
      if (lines) found.set(file, lines);
    }
  const known = new Set([...CHOREO_ITSELF, ...PARTS, ...Object.keys(WAITING)]);
  const strangers = [...found.keys()].filter((f) => !known.has(f));
  assert.deepEqual(
    strangers,
    [],
    'these move something outside CHOREO: write a mover instead (engine/choreo/index.mjs), or add it to PARTS in ' +
      'engine/choreo/census.mjs if it only builds a body or a grid',
  );
  for (const [file, { lines }] of Object.entries(WAITING)) {
    const now = found.get(file) || 0;
    assert.ok(now <= lines, `${file} moves marks in ${now} places, ${lines} before: put the new motion in a mover`);
    assert.ok(now === lines, `${file} is down to ${now}: lower its count in the census, or take it off the list`);
  }
  for (const f of PARTS) assert.ok(found.has(f), `${f} no longer matches: take it off PARTS`);
  assert.ok(Object.keys(WAITING).length <= 23, 'the waiting list only gets shorter');
});
ok('the census: every file still waiting has a layer, a step and a plain word for what it does', () => {
  for (const [f, m] of Object.entries(WAITING)) {
    assert.ok(CHOREO_LAYERS.includes(m.layer) && m.step >= 1 && m.step <= 6 && m.what && m.lines > 0, f);
  }
});

console.log(`choreo.selfcheck: ok (${n} checks)`);
