// node src/engine/particles.obstacle.selfcheck.mjs
// teamLab TL6.2 (#2753, epic #2717, slice #2723) — the swarm reads the OBSTACLE dial: the rock (obstacle.mjs), wired.
//
// Matt's rulings (2026-12-16, on #2753): the stream is the body's own velocity, wind and flocking together, so the rock parts any
// moving swarm; it deflects what approaches; the dials save with the scene, per layer, and travel with recipes and takes.
//
//   A  dial 0 is bit-identical: motion hashes with a pointer on the stage, pinned from the tree BEFORE this slice (4a103b2)
//   B  the real swarm parts round the pointer: every kind of swarm, wind or no wind, under the live motion law
//   C  the dials: absent at rest, clamped, saved, in a recipe link, per layer, in a take
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ParticleSystem } from './particles.js';
import { OBSTACLE_COUPLING, OBSTACLE_MAX_SHARE, OBSTACLE_RADIUS, SHED_STEPS, WAKE_CURL } from './obstacle.mjs';
import { lawFor } from './motionLaw.mjs';
import { DEFAULT_LAYOUT_PARAMS, PARAM_REST, normalizeLayoutParams } from '../data/layout-modes.js';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { createPerformanceRecorder, verifyPerformance } from '../gl/performanceFile.mjs';
import { decodeRecipeUrl, encodeRecipeUrl } from '../state/recipeUrls.js';
import { recipeFieldsFromState } from '../state/recipeLive.js';
import { parseProject, serializeProject } from '../state/projectDocument.js';
import { useStore } from '../state/store.js';

let passed = 0;
async function ok(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('particles.obstacle.selfcheck');

const ASSETS = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
const PALETTE = { swatches: ['#ff0000', '#00ff00', '#0000ff'] };
const SWARMS = {
  cloud: { mode: 'swarm', wind: 0 },
  murmuration: { mode: 'murmuration', behave: 'flock' },
  cruise: { mode: 'hype', behave: 'cruise', wind: 0 },
  flock: { mode: 'hype', behave: 'flock', wind: 1 },
  flee: { mode: 'swarm', behave: 'flee' },
  dish: { mode: 'hype', behave: 'cruise', contactRadius: 14 },
};

// ── A ──
/** 240 steps of the real engine with a drifting pointer: the hash of every body's position and velocity at every step. */
function motionHash(scene, law, extra = {}, pointer = (k) => ({ x: 420 + k * 0.5, y: 350 })) {
  const lp = {
    ...normalizeLayoutParams({ ...DEFAULT_LAYOUT_PARAMS, ...scene, particleCount: 80 }),
    maxParticles: 400,
    ...extra,
  };
  const s = new ParticleSystem();
  s.init(80, 1000, 700, ASSETS, PALETTE, 2753);
  const h = createHash('sha256');
  for (let k = 0; k < 240; k++) {
    s.update(lp, ASSETS, PALETTE, 2753, 1000 + (k * 1000) / 60, pointer(k), null, 1 / 60, lawFor(law));
    for (const c of [s.x, s.y, s.vx, s.vy]) h.update(new Uint8Array(Float64Array.from(c.subarray(0, s.n)).buffer));
  }
  return h.digest('hex').slice(0, 16);
}
/** Pinned on 4a103b2, before particles.js changed. Never re-pin these to land a rock change. */
const BEFORE = [
  ['cloud', 0, 'e49281934c3a29da'],
  ['cloud', 1, 'f2263d79f6a4f749'],
  ['murmuration', 0, 'ac9865abf5e48ada'],
  ['murmuration', 1, '1f4f860b873e6ca1'],
  ['cruise', 0, '24e4ed7e8b78a0ef'],
  ['cruise', 1, 'df69ebb73776bbe6'],
  ['flock', 0, '9c8a623df7ac27ba'],
  ['flock', 1, '69770c073120f9a3'],
  ['flee', 0, '6a1a2e7a979bfa08'],
  ['flee', 1, '09de593032495414'],
  ['dish', 0, 'b2e29688e075116b'],
  ['dish', 1, '65a500ff0ad31d60'],
];
await ok('A1 dial 0: every swarm moves exactly as it did before the rock was wired, under both laws', () => {
  for (const [name, law, hash] of BEFORE) assert.equal(motionHash(SWARMS[name], law), hash, `${name}, law v${law}`);
});
await ok('A2 a dial written as 0, or junk, or a RADIUS on its own, is the same nothing', () => {
  for (const extra of [
    { obstacle: 0 },
    { obstacle: -1 },
    { obstacle: NaN },
    { obstacle: null },
    { obstacleRadius: 280 },
  ])
    for (const [name, law, hash] of BEFORE.filter(([n]) => n === 'cloud' || n === 'dish'))
      assert.equal(motionHash(SWARMS[name], law, extra), hash, `${name} ${JSON.stringify(extra)}`);
});
await ok('A3 no pointer, no rock: OBSTACLE up with nobody at the stage changes nothing', () => {
  for (const name of ['cloud', 'flock', 'dish']) {
    const none = motionHash(SWARMS[name], 1, {}, () => null);
    assert.equal(
      motionHash(SWARMS[name], 1, { obstacle: 1 }, () => null),
      none,
      name,
    );
    assert.notEqual(
      motionHash(SWARMS[name], 1, { obstacle: 1 }),
      motionHash(SWARMS[name], 1),
      `${name}: with one it does`,
    );
  }
});

// ── B ──
const HAND = { x: 500, y: 350 };
/** Mean bodies within `within` units of the hand's place, and the fastest body, over four seeds of the real engine. */
function crowd(scene, { dial = 0, pointer = HAND, law = 1, fps = 60, radius, within = 50 } = {}) {
  let close = 0;
  let frames = 0;
  let top = 0;
  for (const seed of [11, 222, 3333, 44]) {
    const lp = {
      ...normalizeLayoutParams({ ...DEFAULT_LAYOUT_PARAMS, ...scene, particleCount: 150, metabolism: 0 }),
      maxParticles: 400,
      obstacle: dial,
      obstacleRadius: radius,
    };
    const s = new ParticleSystem();
    s.init(150, 1000, 700, ASSETS, PALETTE, seed);
    for (let k = 0; k < 2000; k++) {
      s.update(lp, ASSETS, PALETTE, seed, 1000 + (k * 1000) / fps, pointer, null, 1 / fps, lawFor(law));
      if (k < 600 || k % 5) continue;
      frames += 1;
      for (let i = 0; i < s.n; i++) {
        const r = Math.hypot(s.x[i] - HAND.x, s.y[i] - HAND.y);
        const v = Math.hypot(s.vx[i], s.vy[i]);
        assert.ok(Number.isFinite(r) && Number.isFinite(v), 'every body stays finite');
        if (r < within) close += 1;
        top = Math.max(top, v);
      }
    }
  }
  return { close: close / frames, top };
}
await ok('B1 the values Matt approved', () => {
  assert.deepEqual(
    [OBSTACLE_COUPLING, OBSTACLE_MAX_SHARE, OBSTACLE_RADIUS, WAKE_CURL, SHED_STEPS],
    [0.6, 0.5, 120, 0.8, 90],
  );
});
await ok('B2 at dial 1 every kind of swarm parts round the pointer, with no wind too', () => {
  // how much of the no-pointer crowd may be left at the pointer: fast swarms all but clear it, slow ones thin out
  const left = { cloud: 0.2, murmuration: 0.25, flock: 0.3, cruise: 0.8, dish: 0.8 };
  for (const [name, most] of Object.entries(left)) {
    const open = crowd(SWARMS[name], { pointer: null }).close;
    const rock = crowd(SWARMS[name], { dial: 1 }).close;
    console.log(`      ${name}: ${open.toFixed(2)} with no pointer, ${rock.toFixed(2)} round the rock`);
    assert.ok(rock < open * most, `${name}: ${rock} of ${open}`);
  }
});
await ok('B3 the dial blends: a pull at 0, less of one halfway, a rock at 1', () => {
  const [pull, half, rock] = [0, 0.5, 1].map((dial) => crowd(SWARMS.cloud, { dial }).close);
  assert.ok(pull > half && half > rock, `${pull} > ${half} > ${rock}`);
});
await ok('B3b RADIUS is the reach: a wider rock keeps a wider ring clear', () => {
  const [small, wide] = [60, 200].map((radius) => crowd(SWARMS.cloud, { dial: 1, radius, within: 120 }).close);
  assert.ok(wide < small * 0.6, `${wide} at 200, ${small} at 60`);
});
await ok('B4 it parts at 30 fps as at 60, and no body passes the law’s speed', () => {
  for (const [law, fps] of [
    [1, 60],
    [1, 30],
    [0, 60],
  ]) {
    const r = crowd(SWARMS.cloud, { dial: 1, law, fps });
    assert.ok(r.close < 0.3, `law v${law} at ${fps}: ${r.close}`);
    assert.ok(r.top <= lawFor(law).speed.swarm + 1e-9, `law v${law} at ${fps}: top speed ${r.top}`);
  }
});

// ── C ──
await ok('C1 at rest the dials are absent: a project, or a recorded input, keeps the shape it had', () => {
  assert.equal(PARAM_REST.obstacleRadius, OBSTACLE_RADIUS, 'one reach, two modules');
  const plain = normalizeLayoutParams({});
  assert.ok(!('obstacle' in plain) && !('obstacleRadius' in plain));
  assert.deepEqual(normalizeLayoutParams({ obstacle: 0, obstacleRadius: 120 }), plain);
  assert.deepEqual(normalizeLayoutParams({ obstacle: 'x', obstacleRadius: NaN }), plain, 'junk drops');
  const on = normalizeLayoutParams({ obstacle: 7, obstacleRadius: 9999 });
  assert.deepEqual([on.obstacle, on.obstacleRadius], [1, 300], 'and the rest clamps');
});
await ok('C2 through the store: up, back to 0, and undo', async () => {
  const S = useStore.getState;
  S().setLayoutParam('obstacle', 0.55);
  S().setLayoutParam('obstacleRadius', 160);
  assert.deepEqual([S().layoutParams.obstacle, S().layoutParams.obstacleRadius], [0.55, 160]);
  await new Promise((done) => setTimeout(done, 900)); // a second gesture: the store folds quick edits into one undo step
  S().setLayoutParam('obstacle', 0);
  assert.ok(!('obstacle' in S().layoutParams), 'off leaves no key behind');
  S().undo();
  assert.equal(S().layoutParams.obstacle, 0.55, 'one undo step');
});
await ok('C3 it saves with the scene and travels in a recipe link', async () => {
  const state = useStore.getState();
  const saved = parseProject(JSON.parse(JSON.stringify(serializeProject(state))));
  const doc = saved.project ?? saved.doc ?? saved;
  assert.deepEqual([doc.layoutParams.obstacle, doc.layoutParams.obstacleRadius], [0.55, 160], 'project');
  const link = await decodeRecipeUrl(await encodeRecipeUrl(recipeFieldsFromState(state)));
  const lp = (link.recipe ?? link).layoutParams;
  assert.deepEqual([lp.obstacle, lp.obstacleRadius], [0.55, 160], 'recipe');
});

const layoutOf = (extra) =>
  normalizeLayoutParams({ ...DEFAULT_LAYOUT_PARAMS, ...SWARMS.cloud, particleCount: 60, ...extra });
/** A two-layer stage, a cloud on each: layer b is the one on the bench, layer a comes from its snapshot. */
function stageInput(f, a, b) {
  const row = (id) => ({ id, name: id, visible: true, layerBlendMode: 'normal', layerOpacity: 1 });
  const shared = {
    seed: 1234,
    paletteId: 'bone',
    paletteOverrides: null,
    enabledAssets: null,
    assetWeightOverrides: {},
  };
  return {
    ...shared,
    layers: [row('lyr-a'), row('lyr-b')],
    activeLayerId: 'lyr-b',
    layerSnapshots: { 'lyr-a': { ...shared, layoutParams: layoutOf(a) } },
    userPalettes: [],
    layoutParams: layoutOf(b),
    caGrid: null,
    customAssets: [],
    quality: 'balanced',
    lockedParams: {},
    batchPaused: false,
    focusSwap: false,
    loopTimeMs: f * (1000 / 60),
    dtSec: 1 / 60,
    perfClampOverride: null,
    perfTier1: false,
    assetThin: false,
    slowRender: false,
    scaleMul: 1,
    alphaBoost: 0,
    effectiveScale: [0.5, 1.5],
    effectiveAlpha: [20, 100],
    phraseWrapGen: 0,
    attractor: HAND,
    mixSeconds: 0,
    beatMs: 500,
  };
}
function play(a, b) {
  const r = createLiveResolver({ motionLaw: 1 });
  const rec = createPerformanceRecorder({ motionLaw: 1 });
  let last = null;
  try {
    for (let f = 0; f < 90; f++) {
      const input = stageInput(f, a, b);
      rec.onInput(input);
      last = r.resolveLayers(input);
      rec.onOutput(last);
    }
  } finally {
    r.dispose();
  }
  const spots = (id) => JSON.stringify(last.find((l) => l.id === id).items.map((it) => [it.x, it.y]));
  return { take: rec.finish(), a: spots('lyr-a'), b: spots('lyr-b') };
}
await ok('C4 per layer: the dial moves its own layer and leaves the other alone', () => {
  const off = play({}, {});
  const one = play({ obstacle: 1 }, {});
  assert.notEqual(one.a, off.a, 'the layer with the dial parts');
  assert.equal(one.b, off.b, 'the other is untouched');
});
await ok('C5 a take carries the dial and replays it; at rest the take has no trace of it', () => {
  const rock = play({}, { obstacle: 1, obstacleRadius: 160 }).take;
  const plain = play({}, {}).take;
  assert.ok(verifyPerformance(rock).ok && verifyPerformance(plain).ok);
  assert.ok(JSON.stringify(rock.inputs).includes('"obstacle":1'));
  assert.ok(!JSON.stringify(plain).includes('obstacle'));
  assert.equal(verifyPerformance({ ...rock, inputs: plain.inputs }).ok, false, 'the dial decides the frames');
});

console.log(`particles.obstacle.selfcheck: ${passed} checks passed`);
