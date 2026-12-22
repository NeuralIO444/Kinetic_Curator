// node src/gl/handVortex.selfcheck.mjs
// teamLab TL10.1 (#2758, epic #2717, slice #2723) — movement makes vortices: the pure emitter. Not wired (TL10.2, #2759).
//
//   A  a still hand emits nothing: present, trembling, gone, or after a jump
//   B  a moving hand emits pairs, the field's own way: + then −, perpendicular, net circulation 0
//   C  deterministic from recorded inputs, and the same circulation whatever the frame rate
//   D  emission capped: one pair per field step at most, each no stronger than a stroke at the speed cap
//   E  into the field: circulation only (no water, no pigment), and when the hand stops the flow dies away
//   F  pure, and nothing live uses it yet
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  HAND_VORTEX_FLOOR,
  HAND_VORTEX_GAIN,
  HAND_VORTEX_GAP_MS,
  HAND_VORTEX_MAX_GAMMA,
  createHandVortex,
} from './handVortex.mjs';
import {
  VORTEX_DT,
  VORTEX_GAMMA_PER_SPEED,
  VORTEX_PAIR_SEP,
  createVortex,
  emitVortons,
  hashPigment,
  hashVelocity,
  stepVortex,
} from './vortex.mjs';
import { SMEAR_MAX_SPEED } from './velocitySmear.mjs';

let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('handVortex.selfcheck');

const F60 = 1000 / 60;
/** Play a recorded hand from 0 to `ms` at `step` ms frames. Returns every vorton, with its frame time. */
const play = (hand, ms, step = F60, em = createHandVortex()) => {
  const out = [];
  const n = Math.round(ms / step);
  for (let i = 0; i <= n; i++) {
    const t = i * step;
    for (const v of em.input({ hand: hand(t), loopMs: t })) out.push({ ...v, t });
  }
  return out;
};
const circulation = (vs) => vs.reduce((g, v) => g + Math.abs(v.gamma), 0);
const sweep = (pxPerSec) => (t) => ({ x: 100 + (t / 1000) * pxPerSec, y: 350 });

// ── A ──
ok('A1 a hand that is there but still emits nothing, for a minute', () => {
  assert.deepEqual(
    play(() => ({ x: 500, y: 350 }), 60000),
    [],
  );
});
ok('A2 a tremor under the floor stirs nothing; the floor is per second, not per frame', () => {
  assert.equal(HAND_VORTEX_FLOOR, 120);
  const tremor = (t) => ({ x: 500 + 0.8 * Math.sin(t / 40), y: 350 + 0.8 * Math.cos(t / 31) });
  assert.deepEqual(play(tremor, 30000), []);
  for (const step of [F60 / 2, F60, 2 * F60]) {
    assert.deepEqual(play(sweep(HAND_VORTEX_FLOOR * 0.9), 5000, step), [], `${step}`);
    assert.ok(play(sweep(HAND_VORTEX_FLOOR * 1.1), 5000, step).length > 0, `${step}`);
  }
});
ok('A3 no hand, or no clock: nothing; a hand that comes back somewhere else does not emit its jump', () => {
  assert.deepEqual(
    play(() => null, 5000),
    [],
  );
  assert.deepEqual(
    play(() => ({ x: NaN, y: 1 }), 5000),
    [],
  );
  const em = createHandVortex();
  assert.deepEqual(em.input({ hand: { x: 1, y: 1 } }), []);
  const blink = (t) => (t < 1000 ? { x: 100, y: 100 } : t < 1500 ? null : { x: 900, y: 600 });
  assert.deepEqual(play(blink, 3000), []);
  const stall = (t) => (t < 1000 ? { x: 100, y: 100 } : { x: 900, y: 600 });
  assert.deepEqual(play(stall, 3000, HAND_VORTEX_GAP_MS + 1), [], 'a stalled frame is a new stroke');
  const flick = (t) => (t < 1000 ? { x: 100, y: 100 } : t < 1000 + F60 ? null : { x: 900, y: 600 });
  assert.deepEqual(play(flick, 3000), [], 'gone for one frame is gone: the stroke starts again');
  // a loop clock that starts over, somewhere else: the stroke starts again, and carries no jump
  const em2 = createHandVortex();
  play(() => ({ x: 100, y: 100 }), 5000, F60, em2);
  const after = [];
  for (let t = 0; t <= 1000; t += F60) after.push(...em2.input({ hand: { x: 900 + t * 0.2, y: 600 }, loopMs: t }));
  const steady = play(sweep(200), 1000)[2].gamma;
  assert.ok(after.length > 0 && after.every((v) => Math.abs(Math.abs(v.gamma) - steady) < 1e-6));
});

// ── B ──
ok('B1 a moving hand lays a pair per field step: + then −, VORTEX_PAIR_SEP apart, across the motion', () => {
  const vs = play(sweep(600), 1000);
  assert.ok(vs.length >= 116 && vs.length <= 120, String(vs.length));
  for (let i = 0; i < vs.length; i += 2) {
    const [a, b] = [vs[i], vs[i + 1]];
    assert.ok(a.gamma > 0 && b.gamma === -a.gamma);
    assert.ok(Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - VORTEX_PAIR_SEP) < 1e-9);
    assert.ok(Math.abs(a.x - b.x) < 1e-9, 'moving along x: the pair stands across it');
  }
  assert.ok(Math.abs(vs.reduce((g, v) => g + v.gamma, 0)) < 1e-6, 'net circulation 0');
});
ok('B2 the pair turns with the stroke, and its sides follow the direction of travel', () => {
  const down = play((t) => ({ x: 400, y: 100 + t * 0.6 }), 500);
  assert.ok(down.every((v, i) => i % 2 || Math.abs(v.y - down[i + 1].y) < 1e-9));
  const [r] = play(sweep(600), 100);
  const [l] = play((t) => ({ x: 900 - t * 0.6, y: 350 }), 100);
  assert.ok(r.y > 350 !== l.y > 350, 'the positive vorton changes side when the hand turns round');
});
ok('B2b on a diagonal the pair stands square across it, the + vorton always on the same side', () => {
  for (const [ux, uy] of [
    [0.6, 0.8],
    [-0.8, 0.6],
    [-0.6, -0.8],
  ]) {
    const vs = play((t) => ({ x: 500 + t * ux * 0.5, y: 350 + t * uy * 0.5 }), 400);
    for (let i = 0; i < vs.length; i += 2) {
      const [ax, ay] = [vs[i].x - vs[i + 1].x, vs[i].y - vs[i + 1].y];
      assert.ok(Math.abs(ax * ux + ay * uy) < 1e-9, 'square');
      assert.ok(ux * ay - uy * ax > 0, 'the + vorton to the left of travel, as emitFromInstances lays it');
    }
  }
});
ok('B3 strength follows speed at the field’s own rate, times the hand’s gain', () => {
  const g = (pxs) => play(sweep(pxs), 1000)[2].gamma;
  const perFrame = 600 / 60;
  assert.ok(Math.abs(g(600) - VORTEX_GAMMA_PER_SPEED * perFrame * HAND_VORTEX_GAIN) < 1e-6);
  assert.ok(Math.abs(g(1200) / g(600) - 2) < 1e-9);
});
ok('B4 the pair sits on the path walked, not on a short-cut across a curve', () => {
  const circle = (t) => ({ x: 500 + 200 * Math.cos(t / 300), y: 350 + 200 * Math.sin(t / 300) });
  for (let i = 0; i < 40; i += 2) {
    const [a, b] = play(circle, 2000).slice(i, i + 2);
    assert.ok(Math.abs(Math.hypot((a.x + b.x) / 2 - 500, (a.y + b.y) / 2 - 350) - 200) < 1);
  }
});

// ── C ──
const stroke = (t) => ({ x: 200 + 400 * Math.sin(t / 900), y: 350 + 150 * Math.sin(t / 410) });
ok('C1 the same recorded hand gives the same vortons, bit for bit', () => {
  assert.deepEqual(play(stroke, 8000), play(stroke, 8000));
});
ok('C2 120, 60 and 30 fps lay the same circulation along the same stroke', () => {
  const at = (step) => circulation(play(stroke, 8000, step));
  const [a, b, c] = [at(F60 / 2), at(F60), at(2 * F60)];
  assert.ok(Math.abs(a / b - 1) < 0.02 && Math.abs(c / b - 1) < 0.03, `${a} ${b} ${c}`);
  const count = (step) => play(stroke, 8000, step).length;
  assert.ok(count(F60 / 2) <= count(F60) + 2, '120 fps does not double the pairs');
});
ok('C3 a reset forgets the stroke: the next frame begins one', () => {
  const em = createHandVortex();
  em.input({ hand: { x: 0, y: 0 }, loopMs: 0 });
  em.reset();
  assert.deepEqual(em.input({ hand: { x: 500, y: 0 }, loopMs: 20 }), []);
});

// ── D ──
ok('D1 one pair per field step at most, however fast the frames come', () => {
  const vs = play(sweep(900), 2000, 1);
  const times = new Set(vs.map((v) => v.t));
  assert.ok(times.size <= Math.ceil(2000 / (VORTEX_DT * 1000)) + 1);
  assert.ok(vs.length === times.size * 2);
});
ok('D2 a fling past the speed cap is held at the cap; a long slow frame never carries more than the cap', () => {
  assert.equal(HAND_VORTEX_MAX_GAMMA, VORTEX_GAMMA_PER_SPEED * SMEAR_MAX_SPEED * HAND_VORTEX_GAIN);
  for (const [hand, step] of [
    [sweep(1e7), F60],
    [sweep(1e5), HAND_VORTEX_GAP_MS - 1],
    [sweep(5000), 200],
  ])
    for (const v of play(hand, 3000, step)) assert.ok(Math.abs(v.gamma) <= HAND_VORTEX_MAX_GAMMA + 1e-9);
});
ok('D3 hostile options never pass the cap', () => {
  for (const gain of [1e9, Infinity])
    for (const v of play(sweep(2000), 1000, F60, createHandVortex({ gain })))
      assert.ok(Math.abs(v.gamma) <= HAND_VORTEX_MAX_GAMMA);
});

// ── E ──
ok('E1 into the field: the hand stirs the water and adds no water and no pigment', () => {
  const field = createVortex({ seed: 7, width: 1000, height: 700 });
  const still = hashVelocity(stepVortex(createVortex({ seed: 7, width: 1000, height: 700 })));
  const em = createHandVortex();
  let landed = 0;
  for (let i = 0; i <= 60; i++) {
    landed += emitVortons(field, em.input({ hand: sweep(600)(i * F60), loopMs: i * F60 }));
    stepVortex(field);
  }
  assert.ok(landed >= 116);
  assert.notEqual(hashVelocity(field), still);
  assert.ok(
    field.wet.every((w) => w === 0),
    'no water',
  );
  assert.ok(!field.pigmentLive && hashPigment(field) === hashPigment(createVortex({ seed: 7 })), 'no pigment');
});
ok('E2 when the hand stops, the flow dies away', () => {
  const field = createVortex({ seed: 7, width: 1000, height: 700 });
  const em = createHandVortex();
  const speed = () => field.vx.reduce((s, v, i) => s + Math.hypot(v, field.vy[i]), 0);
  for (let i = 0; i <= 90; i++) {
    emitVortons(field, em.input({ hand: stroke(i * F60), loopMs: i * F60 }));
    stepVortex(field);
  }
  const moving = speed();
  const held = stroke(90 * F60);
  for (let i = 91; i <= 90 + 600; i++) {
    assert.equal(em.input({ hand: held, loopMs: i * F60 }).length, 0);
    stepVortex(field);
  }
  assert.ok(moving > 0 && speed() < moving * 0.01, `${moving} → ${speed()}`);
});
ok('E3 emitVortons lands only real vortons, and the ring stays inside its cap', () => {
  const field = createVortex({ seed: 1 });
  assert.equal(emitVortons(field, null), 0);
  assert.equal(emitVortons(field, [{ x: NaN, y: 0, gamma: 1 }, null, { x: 1, y: 1, gamma: Infinity }]), 0);
  for (let i = 0; i < 3000; i++)
    emitVortons(field, [
      { x: i, y: 1, gamma: 1 },
      { x: i, y: 2, gamma: -1 },
    ]);
  assert.equal(field.count, field.vortons.length / 4);
});

// ── F ──
ok('F1 pure: no clock, no dice, no store, no GL; nothing live uses it yet', () => {
  const src = readFileSync(new URL('./handVortex.mjs', import.meta.url), 'utf8').replace(
    /\/\*[\s\S]*?\*\/|\/\/.*$/gm,
    '',
  );
  assert.ok(!/Math\.random|Date\b|performance\.|requestAnimationFrame|window|document\.|useStore|gl\./.test(src));
  const root = new URL('../', import.meta.url);
  const users = readdirSync(root, { recursive: true })
    .map((f) => String(f).replaceAll('\\', '/'))
    .filter((f) => /\.(mjs|js|jsx)$/.test(f) && !f.endsWith('.selfcheck.mjs'))
    .filter((f) => /handVortex\.mjs'|emitVortons/.test(readFileSync(new URL(f, root), 'utf8')))
    .sort();
  assert.deepEqual(
    users,
    ['gl/vortex.mjs', 'gl/wetFrame.mjs'],
    'TL10.2 (#2759): the wet frame service feeds it, through noteWetFrame',
  );
});
console.log(`handVortex.selfcheck: ${passed} checks passed`);
