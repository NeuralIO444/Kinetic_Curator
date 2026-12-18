// node src/engine/cultureRock.selfcheck.mjs
// teamLab TL6.3 (#2748, epic #2717, slice #2723) — the performer as a rock in the dish, behind the cultureDish gate.
//
// The research update (2026-12-09) is the spec: no standing current. While the pointer is present and OBSTACLE is up, one
// short-life current is dealt per swarm step through the performer's own door, shaped as TL6.1's deflection. Never a body, never
// the Queen's.
//
//   A  no pointer or dial 0: the legacy world, whole-world hashes pinned from the tree BEFORE this slice (c0a2873), both laws
//   B  the current: one a step, its life, its push, its refusals, the living cap
//   C  the dish parts round the pointer: a streaming swarm, and the take's own creatures
//   D  the shell: the gate, the pointer and the hand, the dials, the mapping
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CULTURE_SWARM_STEP_DIVISOR,
  castCultureTake,
  createCultureWorld,
  cultureWorldHash,
  dealCultureField,
  dealCultureHandCurrent,
  setCultureRock,
  standingCultureWorld,
  stepCultureWorld,
} from './cultureWorld.mjs';
import {
  CULTURE_HAND_CAP,
  CULTURE_HAND_ROCK,
  CULTURE_ROCK_LIFE_STEPS,
  CULTURE_ROCK_STRENGTH,
  cultureHandHash,
} from './cultureHand.mjs';
import { CULTURE_TAKE_SHEET } from './cultureLab.mjs';
import { cultureContactPairs } from './cultureSwarm.mjs';
import { OBSTACLE_RADIUS, obstacleFor, pointerForce } from './obstacle.mjs';
import { peekPointer, publishPointer } from './pointerBus.mjs';
import { clearHandSample, publishHandSample } from './handBus.mjs';
import { HAND_STALE_MS, createDishRock, runCultureShell } from '../hooks/useCultureWorld.js';

let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('cultureRock.selfcheck');

const HAND = { x: 960, y: 540 };
const swarmStep = (w) => {
  for (let i = 0; i < CULTURE_SWARM_STEP_DIVISOR; i++) stepCultureWorld(w);
};
/** Put bodies straight in the table: [{ x, y, vx, vy, mass }]. */
function bodiesIn(world, list) {
  const b = world.bodies;
  list.forEach((p, i) => {
    b.alive[i] = 1;
    b.x[i] = p.x;
    b.y[i] = p.y;
    b.vx[i] = p.vx ?? 0;
    b.vy[i] = p.vy ?? 0;
    b.mass[i] = p.mass ?? 1;
    b.radius[i] = 8;
  });
  b.count = list.length;
  return world;
}

// ── A ──
/** Ten seconds of the take's own cast, stirred by three ordinary gusts; `each` runs before every step. */
function takeHash(law, seed, each = () => {}) {
  const w = createCultureWorld({ seed, motionLaw: law });
  castCultureTake(w, CULTURE_TAKE_SHEET);
  for (let k = 0; k < 1200; k++) {
    if (k === 100 || k === 103 || k === 600) dealCultureHandCurrent(w, { x: 700 + k / 4, y: 500, vx: 3, vy: 1 });
    each(w, k);
    stepCultureWorld(w);
  }
  return cultureWorldHash(w);
}
/**
 * Pinned on c0a2873, before the rock existed. Never re-pin these to land a rock change.
 * LOUD RE-PIN (not a rock change — Matt's ruling 2026-12-17 on #2744: the #2473 stamp trail is retired): the dish beast's
 * stamps no longer fold into the citizens hash, so the take's world hash moves (was 2916752460, 152426522, 241726808,
 * 3101525237). Re-pinned from origin/main 8baeb60 with only the stamp trail removed; A2 still holds every no-rock
 * variant to these, so the rock still adds nothing.
 */
const BEFORE = [
  [0, 7, 157722506],
  [0, 42, 1491034087],
  [1, 7, 2405456629],
  [1, 42, 2657021469],
];
ok('A1 no rock: the whole world hashes as it did before this slice, ordinary gusts included, under both laws', () => {
  for (const [law, seed, hash] of BEFORE) assert.equal(takeHash(law, seed), hash, `law v${law}, seed ${seed}`);
});
ok(
  'A2 dial 0, junk, no place, or a rock that came and went before the first step: the same legacy world, with no key',
  () => {
    const [law, seed, hash] = BEFORE[2];
    for (const at of [
      null,
      undefined,
      { ...HAND, dial: 0 },
      { ...HAND, dial: NaN },
      { ...HAND },
      { x: NaN, y: 5, dial: 1 },
    ]) {
      const w = createCultureWorld({ seed: 1 });
      setCultureRock(w, { ...HAND, dial: 1 });
      assert.ok(w.rock);
      setCultureRock(w, at);
      assert.ok(!('rock' in w), JSON.stringify(at));
      assert.equal(cultureWorldHash(w), cultureWorldHash(createCultureWorld({ seed: 1 })));
    }
    assert.equal(
      takeHash(law, seed, (w) => setCultureRock(w, { ...HAND, dial: 0 })),
      hash,
      'dial 0 asked for on every step',
    );
  },
);

// ── B ──
ok('B1 no standing current: one is dealt per swarm step and each retires after its short life', () => {
  const w = setCultureRock(createCultureWorld({ seed: 3 }), { ...HAND, dial: 0.5, radius: 200 });
  stepCultureWorld(w);
  assert.equal(w.hand.count, 0, 'an odd world step deals nothing: the swarm’s cadence');
  stepCultureWorld(w);
  for (let k = 0; k < 200; k++) {
    const living = [...w.hand.active].filter(Boolean).length;
    assert.ok(living >= 1 && living <= CULTURE_ROCK_LIFE_STEPS, `${living} living after a step`);
    swarmStep(w);
  }
  assert.ok(w.hand.count <= CULTURE_ROCK_LIFE_STEPS + 1, 'the slots are reused, the table stays a gesture’s size');
  const i = w.hand.active.indexOf(1);
  assert.equal(w.hand.shape[i], CULTURE_HAND_ROCK);
  assert.equal(w.hand.life[i], CULTURE_ROCK_LIFE_STEPS);
  assert.equal(w.hand.strength[i], Math.fround(0.5 * CULTURE_ROCK_STRENGTH), 'the dial is its strength');
  assert.deepEqual([w.hand.x[i], w.hand.y[i]], [HAND.x, HAND.y], 'it does not travel');
  setCultureRock(w, null);
  for (let k = 0; k <= CULTURE_ROCK_LIFE_STEPS; k++) swarmStep(w);
  assert.equal([...w.hand.active].filter(Boolean).length, 0, 'the pointer leaves, and the last current ends with it');
});
ok('B2 its push is TL6.1’s deflection of each body’s own velocity, along nothing of its own and free of mass', () => {
  const list = [
    { x: 860, y: 520, vx: 2, vy: 0 }, // approaching
    { x: 1060, y: 560, vx: 2, vy: 0 }, // leaving
    { x: 860, y: 520, vx: 2, vy: 0, mass: 60 }, // a citizen's head
    { x: 960, y: 650 }, // at rest, clear of the others' flocking range
  ];
  const w = bodiesIn(createCultureWorld({ seed: 3 }), list);
  const c = dealCultureHandCurrent(w, {
    shape: 'rock',
    ...HAND,
    radius: 200,
    strength: 1,
    side: 1,
    swell: 0,
    lifeSteps: 1,
  });
  assert.equal(c, 0);
  const bare = bodiesIn(createCultureWorld({ seed: 3 }), list);
  swarmStep(w);
  swarmStep(bare);
  const out = { x: 0, y: 0 };
  const rock = { ...obstacleFor({ dial: 1, radius: 200 }), side: 1, swell: 0 };
  assert.ok(pointerForce(rock, { ...HAND, pulls: false }, 860, 520, 2, 0, 1, 2, 0, out));
  assert.ok(out.y < 0 && out.x < 0, 'above the axis it is turned up and round');
  // the swarm damps what it integrates: the difference the rock made is the push times that damping
  const made = (i) => [w.bodies.vx[i] - bare.bodies.vx[i], w.bodies.vy[i] - bare.bodies.vy[i]];
  const keep = made(0)[1] / out.y;
  assert.ok(keep > 0.9 && keep <= 1, `the push reached the integrator (${keep})`);
  assert.ok(Math.abs(made(0)[0] - out.x * keep) < 1e-5, 'along the deflection');
  assert.ok(Math.hypot(...made(1)) < 1e-6, 'a body already leaving is let go');
  assert.ok(Math.hypot(made(2)[0] - made(0)[0], made(2)[1] - made(0)[1]) < 1e-5, 'sixty times the mass, the same turn');
  assert.deepEqual(made(3), [0, 0], 'a body at rest has nothing to deflect: a rock does not push');
});
ok('B3 the door refuses a rock that is not one, loudly, and writes nothing', () => {
  const w = createCultureWorld({ seed: 3 });
  const good = { shape: 'rock', x: 1, y: 2, strength: 1, side: 1, swell: 0 };
  for (const [bad, why] of [
    [{ shape: 'wall' }, /unknown current shape/],
    [{ vx: 1, vy: 0 }, /no flow/],
    [{ strength: 1.5 }, /rock strength/],
    [{ strength: undefined }, /rock strength/],
    [{ side: 0 }, /rock wake/],
    [{ swell: NaN }, /rock wake/],
    [{ x: NaN }, /finite coordinates/],
    [{ radius: 0 }, /greater than zero/],
    [{ lifeSteps: 0 }, /whole number/],
  ])
    assert.throws(() => dealCultureHandCurrent(w, { ...good, ...bad }), why);
  assert.equal(w.hand.count, 0);
});
ok('B4 a table full of living gestures keeps them: the rock waits, and the world still steps', () => {
  const w = createCultureWorld({ seed: 3 });
  for (let k = 0; k < CULTURE_HAND_CAP; k++) dealCultureHandCurrent(w, { x: k, y: k, vx: 1, vy: 0, lifeSteps: 4 });
  setCultureRock(w, { ...HAND, dial: 1 });
  swarmStep(w);
  assert.ok(![...w.hand.shape].includes(CULTURE_HAND_ROCK), 'none of the performer’s gestures was taken');
  for (let k = 0; k < 6; k++) swarmStep(w);
  assert.ok([...w.hand.shape].includes(CULTURE_HAND_ROCK), 'it stands once there is room');
});
ok('B5 never a body, never the Queen’s: no contact, no static, no field, no request, and her doors refuse it', () => {
  const w = bodiesIn(createCultureWorld({ seed: 3 }), [{ x: HAND.x + 4, y: HAND.y }]);
  setCultureRock(w, { ...HAND, dial: 1 });
  swarmStep(w);
  assert.equal(cultureContactPairs(w.bodies).length, 0, 'a body standing on the pointer touches nothing');
  assert.deepEqual(
    [w.bodies.count, w.statics.count, w.links.count, w.fields.count, w.fieldRequests.count],
    [1, 0, 0, 0, 0],
  );
  assert.throws(() => dealCultureField(w, { kind: 'rock', ...HAND }), /unknown field kind/);
});
ok('B6 the hand’s hash covers a rock’s shape and wake, and nothing about a gust moved', () => {
  const of = (extra) => {
    const w = createCultureWorld({ seed: 3 });
    dealCultureHandCurrent(w, { shape: 'rock', ...HAND, strength: 1, side: 1, swell: 0.5, ...extra });
    return cultureHandHash(w.hand);
  };
  assert.equal(of({}), of({}));
  assert.notEqual(of({}), of({ side: -1 }));
  assert.notEqual(of({}), of({ swell: 0.25 }));
  const gust = createCultureWorld({ seed: 3 });
  dealCultureHandCurrent(gust, { x: 10, y: 20, vx: 1, vy: 2 });
  assert.equal(cultureHandHash(gust.hand), 113240285, 'pinned on c0a2873');
});

// ── C ──
/** 140 bodies carried left to right past the pointer by one wide gust, under the live motion law. */
function stream(seed, dial) {
  let s = seed + 9;
  const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const n = 140;
  const w = bodiesIn(
    createCultureWorld({ seed, motionLaw: 1 }),
    Array.from({ length: n }, () => ({ x: 150 + r() * 420, y: 300 + r() * 480, vx: 3 })),
  );
  dealCultureHandCurrent(w, { x: 360, y: 540, vx: 3.2, vy: 0, strength: 0.2, radius: 700, lifeSteps: 400 });
  setCultureRock(w, { ...HAND, dial, radius: 230 });
  const b = w.bodies;
  const was = new Float64Array(n);
  const t = { close: 0, above: 0, below: 0 };
  for (let k = 0; k < 460; k++) {
    for (let i = 0; i < n; i++) was[i] = b.x[i];
    stepCultureWorld(w);
    for (let i = 0; i < n; i++) {
      assert.ok(Number.isFinite(b.x[i]) && Number.isFinite(b.y[i]));
      if (Math.hypot(b.x[i] - HAND.x, b.y[i] - HAND.y) < 96) t.close += 1 / 460;
      if (was[i] < HAND.x && b.x[i] >= HAND.x) t[b.y[i] < HAND.y ? 'above' : 'below'] += 1;
    }
  }
  return { ...t, hash: cultureWorldHash(w) };
}
ok('C1 a dish swarm parts round the pointer: none near it, every body past, both sides', () => {
  const split = { 0.5: 0, 1: 0 };
  const seeds = [3, 5, 8, 13, 21, 34, 55, 89];
  for (const seed of seeds) {
    const open = stream(seed, 0);
    assert.ok(open.close > 3, `seed ${seed}: with no rock it runs over the pointer (${open.close})`);
    for (const dial of [0.5, 1]) {
      const rock = stream(seed, dial);
      assert.ok(rock.close < 0.1, `seed ${seed}, dial ${dial}: ${rock.close} near the pointer`);
      assert.equal(rock.above + rock.below, 140, 'nothing is stopped');
      if (rock.above > 10 && rock.below > 10) split[dial] += 1;
    }
  }
  assert.deepEqual(split, { 0.5: 8, 1: 8 }, 'on both sides, all 8 swarms');
});
ok('C2 the take’s own swimmers go round it, and no creature’s joints are pulled apart', () => {
  /** 45 s of three takes (with no audio the dish starves after that): living part-steps within 96 units of the pointer, by plan.
   *  No strandbeest comes by in these three, rock or not: the walker is measured in the staging report, not pinned here. */
  const visits = (dial) => {
    const near = { dish: 0, moth: 0, strandbeest: 0 };
    let stretch = 0;
    for (const seed of [5, 8, 42]) {
      const w = createCultureWorld({ seed, motionLaw: 1 });
      castCultureTake(w, CULTURE_TAKE_SHEET);
      setCultureRock(w, { ...HAND, dial, radius: 230 });
      const { alive, x, y } = w.bodies;
      for (let k = 0; k < 5400; k++) {
        stepCultureWorld(w);
        if (k % 4) continue;
        for (const c of w.citizens.list) {
          if (!c.alive) continue;
          for (let i = c.first; i < c.first + c.body.parts.length; i++)
            if (Math.hypot(x[i] - HAND.x, y[i] - HAND.y) < 96) near[c.plan] += 1;
        }
        for (let l = 0; l < w.links.count; l++) {
          const [p, q] = [w.links.a[l], w.links.b[l]];
          const d = Math.hypot(x[p] - x[q], y[p] - y[q]);
          if (alive[p] && alive[q] && d < 600) stretch = Math.max(stretch, d / w.links.rest[l]);
        }
      }
    }
    return { ...near, stretch };
  };
  const open = visits(0);
  const rock = visits(1);
  console.log(`      near the pointer: ${JSON.stringify(open)} with no rock, ${JSON.stringify(rock)} with`);
  const swim = (v) => v.dish + v.moth;
  assert.ok(swim(open) > 500 && swim(rock) < swim(open) * 0.05, 'swimmers');
  assert.ok(rock.stretch < open.stretch * 1.15, 'no creature is pulled apart');
});
ok('C3 new goldens: the parted stream, bit for bit, under the gate', () => {
  assert.equal(stream(3, 1).hash, stream(3, 1).hash);
  assert.deepEqual([stream(3, 0.5).hash, stream(3, 1).hash], [3703283896, 479441161]);
});

// ── D ──
const dials = (o) => () => ({ dial: 1, radius: undefined, handOn: false, canvasW: 1000, ...o });
ok('D1 the pointer maps by canvas fraction, RADIUS by the width; a dial at 0 reads nothing', () => {
  publishPointer({ x: 500, y: 175 }, 1000, 700);
  assert.deepEqual(peekPointer(), { nx: 0.5, ny: 0.25 });
  assert.deepEqual(createDishRock(dials({}))(0), { x: 960, y: 270, dial: 1, radius: 230.4 });
  assert.equal(createDishRock(dials({ radius: 200 }))(0).radius, 384);
  for (const dial of [0, undefined, NaN]) assert.equal(createDishRock(dials({ dial }))(0), null);
  for (const gone of [null, { x: NaN, y: 1 }]) {
    publishPointer(gone, 1000, 700);
    assert.equal(createDishRock(dials({}))(0), null, 'no pointer, no rock');
  }
});
ok('D2 a fresh hand outranks the pointer; a hand switched off, lost or gone stale does not', () => {
  publishPointer({ x: 500, y: 350 }, 1000, 700);
  const at = (f, now) => f(now).x / 1920;
  const on = createDishRock(dials({ handOn: true }));
  publishHandSample({ present: true, nx: 0.1, ny: 0.1 });
  assert.equal(at(on, 1000), 0.1);
  assert.equal(at(createDishRock(dials({})), 1000), 0.5, 'HAND off');
  assert.equal(at(on, 1000 + HAND_STALE_MS), 0.5, 'a frozen sample is no hand');
  publishHandSample({ present: true, nx: 0.2, ny: 0.1 });
  assert.equal(at(on, 2000), 0.2);
  publishHandSample({ present: false });
  assert.equal(at(on, 2001), 0.5, 'lost');
  clearHandSample();
});
ok('D3 the shell stands a rock only behind the gate, moves it with the pointer, and drops it with the dial', () => {
  const host = (rock) => {
    const h = { pending: null, rock };
    h.requestAnimationFrame = (f) => ((h.pending = f), 1);
    h.cancelAnimationFrame = () => {};
    h.listen = () => () => {};
    h.frame = (t) => h.pending(t);
    return h;
  };
  let reads = 0;
  runCultureShell(
    false,
    7,
    host(() => ((reads += 1), null)),
  );
  assert.equal(standingCultureWorld(), null);
  assert.equal(reads, 0, 'gate off: the pointer is never asked for');

  let dial = 1;
  publishPointer({ x: 100, y: 350 }, 1000, 700);
  const h = host(createDishRock(() => dials({ dial })()));
  const stop = runCultureShell(true, 7, h);
  const w = standingCultureWorld();
  h.frame(1000);
  h.frame(1050);
  assert.equal(w.rock.x, 192);
  assert.equal(w.hand.shape[w.hand.active.indexOf(1)], CULTURE_HAND_ROCK);
  publishPointer({ x: 900, y: 350 }, 1000, 700);
  h.frame(1100);
  assert.equal(w.rock.x, 1728, 'it follows');
  dial = 0;
  h.frame(1150);
  assert.ok(!('rock' in w), 'and goes');
  stop();
  publishPointer(null);
});
ok('D4 the wiring: the canvas publishes its pointer and clears it, and the hook reads TL6.2’s own dials', () => {
  const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const view = read('../hooks/useCanvasViewport.js');
  assert.match(view, /publishPointer\(attractorRef\.current, canvasW, canvasH\)/);
  assert.equal(view.split('publishPointer(null)').length - 1, 2, 'on leave and on unmount');
  const hook = read('../hooks/useCultureWorld.js');
  assert.match(hook, /rock: createDishRock\(/);
  assert.match(hook, /const \{ obstacle, obstacleRadius \} = s\.layoutParams/);
});

console.log(`cultureRock.selfcheck: ${passed} checks passed`);
process.exit(0);
