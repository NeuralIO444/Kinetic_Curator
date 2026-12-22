// gardenCouplings.selfcheck.mjs — GARDEN GD5 (#2841): centre waves, water carry, own-wake mask, lifecycle amplitude,
// each alone and together; GD1 parity when absent; one frame behind; no jump; the summed speed under the ceiling.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import {
  AMP_ORDER,
  CARRY_MAX_UNIT,
  createGardenCouplingState,
  gardenAmpScale,
  gardenCouplingFrame,
  gardenFrontRanks,
  gardenWakeTag,
  gardenWaterFrom,
  lifecycleAmp,
  pushGardenWave,
  restoreGardenCouplings,
  snapshotGardenCouplings,
  MAX_WAVES,
} from './gardenCouplings.mjs';
import { applyGarden, gardenOscillatePose } from './gardenOscillate.mjs';
import { waveRanks, euclidRank } from './wave.mjs';
import { lawFor } from './motionLaw.mjs';
import { createLifecycleStage } from './lifecycleStage.mjs';
import { createVortex, emitFromInstances, stepVortex, sampleCarry, hashVelocity } from '../gl/vortex.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log('ok —', name);
};

const W = 1000;
const H = 700;
const law = lawFor(1);
const secPerBeat = 0.5;
const FRAME = 1 / 60 / secPerBeat; // beats per 60 fps frame at 120 BPM
const STYLES = ['swiss', 'japanese', 'op', 'pixel'];
const ITEMS = Array.from({ length: 24 }, (_, i) => ({
  key: `k${i}`,
  assetId: STYLES[i % 4],
  x: 80 + (i % 6) * 168,
  y: 90 + Math.floor(i / 6) * 170,
  rotation: 0,
  scale: 1,
}));
const styleOf = (it) => it.assetId;
const base = { seed: 7, W, H, styleOf, secPerBeat, law };
const gd1 = (t, items = ITEMS) => applyGarden(items, { ...base, t });
const run = (state, t, inputs, items = ITEMS) => {
  const couplings = gardenCouplingFrame(state, { ...base, t, layerId: 'L', items, ...inputs });
  return applyGarden(items, { ...base, t, couplings });
};
const off = (out, i, items = ITEMS) => [out[i].x - items[i].x, out[i].y - items[i].y];
const flow = (u, v) => ({ at: () => [u, v], gain: 1 });

ok('A: one centre front — the ranks are engine/wave.mjs, as WASH and the STATE choreography', () => {
  assert.deepEqual(gardenFrontRanks(ITEMS, law), waveRanks(ITEMS).rank);
  assert.deepEqual(
    gardenFrontRanks(ITEMS, lawFor(0)),
    ITEMS.map((it) => euclidRank(it.x, it.y)),
  );
  const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  for (const p of ['./gardenCouplings.mjs', './kernel/beatChoreo.mjs', '../gl/tintWash.mjs'])
    assert.match(src(p), /import \{[^}]*waveRanks[^}]*\} from '[./]*(engine\/)?wave\.mjs'/, p);
});

ok('B: absent inputs are GD1, byte for byte, and hold no state', () => {
  const state = createGardenCouplingState();
  for (let t = FRAME; t < 40; t += 0.37) {
    assert.equal(gardenCouplingFrame(state, { ...base, t, layerId: 'L', items: ITEMS }), null);
    assert.equal(JSON.stringify(run(state, t, {})), JSON.stringify(gd1(t)));
  }
  assert.equal(snapshotGardenCouplings(state), null);
});

ok('C: lifecycle scales the amplitude by stage, and the later multipliers slot in', () => {
  const amp = (phase, progress) => lifecycleAmp({ phase, progress });
  assert.deepEqual(
    [amp('grow', 0), amp('grow', 0.5), amp('live', 1), amp('wither', 0.5), amp('wither', 1), amp('rest', 0.5)],
    [0, 0.5, 1, 0.5, 0, 0],
  );
  assert.equal(amp('regrow', 0.25), 0.25);
  assert.equal(amp('scatter', 0.25), 0.75);
  assert.equal(lifecycleAmp(null), 1);
  assert.deepEqual(AMP_ORDER, ['lifecycle', 'season', 'damp', 'swell', 'relax']);
  assert.equal(gardenAmpScale({ lifecycle: 0.5, damp: 0.75 }), 0.375);
  assert.equal(gardenAmpScale(undefined), 1);
  const t = 9.3;
  const rec = (phase, progress) => () => ({ phase, progress });
  const full = gd1(t);
  const liveOut = run(createGardenCouplingState(), t, { lifecycle: rec('live', 1) });
  assert.equal(JSON.stringify(liveOut), JSON.stringify(full));
  const half = run(createGardenCouplingState(), t, { lifecycle: rec('grow', 0.5) });
  const still = run(createGardenCouplingState(), t, { lifecycle: rec('rest', 0) });
  let moved = 0;
  ITEMS.forEach((_, i) => {
    const [fx, fy] = off(full, i);
    const [hx, hy] = off(half, i);
    assert.ok(Math.abs(hx - fx / 2) < 1e-9 && Math.abs(hy - fy / 2) < 1e-9);
    assert.deepEqual(off(still, i), [0, 0]);
    moved += Math.hypot(fx, fy);
  });
  assert.ok(moved > 1);
});

ok("C2: the lifecycle stage's own records feed it by layerId|key", () => {
  const stage = createLifecycleStage({ seed: 1 });
  stage.begin({ nowMs: 0, beatMs: 500, seed: 1 });
  stage.apply('L', ITEMS);
  assert.equal(stage.stateOf('L|nobody'), null);
  stage.apply('L', [...ITEMS, { key: 'new', assetId: 'op', x: 10, y: 10 }]);
  assert.ok(['grow', 'live'].includes(stage.stateOf('L|new').phase));
});

ok('D: a centre wave re-phases each mark as it passes, on its held rank', () => {
  const waves = pushGardenWave([], 8, 4);
  const rank = waveRanks(ITEMS).rank;
  const state = createGardenCouplingState();
  const before = run(state, 7.9, { waves });
  assert.equal(JSON.stringify(before), JSON.stringify(gd1(7.9)));
  // ranks were taken at first sight: a later frame with moved marks keeps them
  const moved = ITEMS.map((it) => ({ ...it, x: W - it.x }));
  run(state, 8, { waves }, moved);
  ITEMS.forEach((it, i) => assert.equal(state.ranks['8'][`L|${it.key}`], rank[i]));
  // well past the last arrival every mark runs on its pool's spread + its arrival time
  const fresh = createGardenCouplingState();
  const t = 14.3;
  let seen = null;
  const spy = gardenCouplingFrame(fresh, { ...base, t, layerId: 'L', items: ITEMS, waves });
  applyGarden(ITEMS, {
    ...base,
    t,
    couplings: {
      pose: (it, style, tNow, args) => {
        const got = spy.pose(it, style, tNow, args);
        const i = ITEMS.indexOf(it);
        const want = gardenOscillatePose(tNow, { ...args, shiftBeats: 8 + rank[i] * 4 });
        assert.ok(Math.abs(got.dx - want.dx) < 1e-9 && Math.abs(got.dy - want.dy) < 1e-9);
        seen = true;
        return got;
      },
    },
  });
  assert.ok(seen);
  assert.notEqual(JSON.stringify(run(createGardenCouplingState(), t, { waves })), JSON.stringify(gd1(t)));
  let list = [];
  for (let i = 0; i < 20; i++) list = pushGardenWave(list, i, 1);
  assert.equal(list.length, MAX_WAVES);
  assert.equal(pushGardenWave(list, NaN, 1), list);
});

ok('E: the water carries pool marks, within its bound, and lets them home', () => {
  const state = createGardenCouplingState();
  let t = 8;
  let out;
  for (let f = 0; f < 600; f++, t += FRAME) out = run(state, t, { water: flow(10, 0) });
  t -= FRAME;
  const want = gd1(t);
  ITEMS.forEach((_, i) => assert.ok(Math.abs(out[i].x - want[i].x - CARRY_MAX_UNIT * H) < 0.5, `carry ${i}`));
  for (let f = 0; f < 1500; f++) {
    t += FRAME;
    out = run(state, t, {});
  }
  assert.equal(JSON.stringify(out), JSON.stringify(gd1(t)));
  assert.equal(snapshotGardenCouplings(state), null);
});

const tagged = (tag, x, y, vx, key) => ({ layer: 'L', key, x, y, vx, vy: 0, wakeTag: tag });
const sim = (list) => {
  const v = createVortex({ seed: 970 });
  emitFromInstances(v, list);
  return v;
};

ok('F: one frame behind — the carry reads the field the last step left', () => {
  const field = sim([tagged(1, 500, 350, 40, 'a')]);
  const state = createGardenCouplingState();
  const at = [{ key: 'm', assetId: 'japanese', x: 500, y: 380, rotation: 0, scale: 1 }];
  const frame = (t) => run(state, t, { water: gardenWaterFrom(field) }, at);
  frame(8);
  frame(8 + FRAME); // the marks are stamped, nothing has stepped: no velocity yet
  assert.equal(state.marks['L|m'].cx, 0);
  stepVortex(field); // the loop steps after the resolve
  frame(8 + 2 * FRAME);
  assert.ok(Math.abs(state.marks['L|m'].cx) > 0, 'the next frame reads it');
  assert.equal(gardenWaterFrom(null), null);
  assert.equal(gardenWaterFrom(field, { strength: 0 }), null); // the QUEEN's strength at 0 = no water
});

ok("G: a pool's own wake is masked out of its carry; other pools feel it", () => {
  const a = gardenWakeTag('swiss');
  const b = gardenWakeTag('op');
  assert.ok(a > 0 && b > 0 && a !== b);
  assert.equal(gardenWakeTag('nope'), 0);
  const marks = [tagged(a, 500, 350, 40, 'a'), tagged(b, 560, 350, -25, 'b')];
  const both = sim(marks);
  const plain = sim(marks.map(({ wakeTag, ...m }) => m));
  for (let f = 0; f < 3; f++) {
    stepVortex(both);
    stepVortex(plain);
  }
  assert.equal(hashVelocity(both), hashVelocity(plain), 'tags never change the water');
  assert.equal(plain.wake, null);
  const only = sim([marks[0]]);
  stepVortex(only);
  stepVortex(only);
  const [x, y] = [500, 385];
  const near = (u, v) => Math.hypot(u, v);
  assert.ok(near(...sampleCarry(only, x, y, 0)) > 1e-3);
  assert.ok(near(...sampleCarry(only, x, y, a)) < 1e-6, 'its own wake alone carries it nowhere');
  assert.ok(near(...sampleCarry(only, x, y, b)) > 1e-3, 'another pool is pushed');
  // linearity: with both pools, a's carry is b's share
  const all = sampleCarry(both, x, y, 0);
  const notA = sampleCarry(both, x, y, a);
  const notB = sampleCarry(both, x, y, b);
  assert.ok(Math.abs(notA[0] + notB[0] - all[0]) < 1e-4 && Math.abs(notA[1] + notB[1] - all[1]) < 1e-4);
  assert.deepEqual(sampleCarry(both, -5, 0, a), [0, 0]);
});

// everything at once: flipping water, a wave every 4 beats, lifecycle phases that jump
const storm = (f, t) => {
  let waves = [];
  for (let at = 4; at <= t; at += 4) waves = pushGardenWave(waves, at, 2);
  const flip = Math.floor(f / 45) % 2 ? -1 : 1;
  const phase = ['live', 'wither', 'rest', 'grow'][Math.floor(f / 90) % 4];
  return { waves, water: flow(8 * flip, -5 * flip), lifecycle: () => ({ phase, progress: (f % 90) / 90 }) };
};

ok('H: together — no jump, the summed speed stays under the law at any tempo', () => {
  for (const spb of [0.25, 0.5, 1]) {
    const state = createGardenCouplingState();
    const step = 1 / 60 / spb;
    const cap = law.speed.garden * (1 + 1e-6); // px per 60 fps frame
    let prev = null;
    let peak = 0;
    let t = 3;
    for (let f = 0; f < 1200; f++, t += step) {
      const inputs = { ...storm(f, t), secPerBeat: spb };
      const couplings = gardenCouplingFrame(state, { ...base, ...inputs, t, layerId: 'L', items: ITEMS });
      const out = applyGarden(ITEMS, { ...base, secPerBeat: spb, t, couplings });
      const now = ITEMS.map((_, i) => off(out, i));
      if (prev) now.forEach(([x, y], i) => (peak = Math.max(peak, Math.hypot(x - prev[i][0], y - prev[i][1]))));
      prev = now;
    }
    assert.ok(peak > 0.5 && peak <= cap, `spb ${spb}: ${peak} px/frame`);
  }
});

ok('H2: the ceiling binds — a fast current under a low ceiling is held to it', () => {
  const tight = { ...law, speed: { ...law.speed, garden: 0.5 } };
  const peakUnder = (use) => {
    const state = createGardenCouplingState();
    let prev = null;
    let peak = 0;
    for (let f = 0, t = 8; f < 300; f++, t += FRAME) {
      const water = flow(f % 90 < 45 ? 8 : -8, 0);
      const out = run(state, t, { law: use, water });
      const now = ITEMS.map((_, i) => off(out, i));
      if (prev) now.forEach(([x, y], i) => (peak = Math.max(peak, Math.hypot(x - prev[i][0], y - prev[i][1]))));
      prev = now;
    }
    return peak;
  };
  assert.ok(peakUnder(law) > 0.5 * 2, 'the current alone would break the low ceiling');
  assert.ok(peakUnder(tight) <= 0.5 * (1 + 1e-6));
});

ok('I: deterministic, and a snapshot resumes the same frames', () => {
  const play = (state, from, to) => {
    let out;
    for (let f = from; f < to; f++) out = run(state, 3 + f * FRAME, storm(f, 3 + f * FRAME));
    return JSON.stringify(out);
  };
  const one = createGardenCouplingState();
  const whole = play(one, 0, 500);
  const two = createGardenCouplingState();
  play(two, 0, 250);
  const resumed = restoreGardenCouplings(JSON.parse(JSON.stringify(snapshotGardenCouplings(two))));
  assert.equal(play(resumed, 250, 500), whole);
  // a seek restarts a mark's state rather than gliding from a stale place
  const later = run(one, 200, { water: flow(5, 0) });
  assert.equal(JSON.stringify(later), JSON.stringify(gd1(200)));
});

const liveInput = (mb) => ({
  layers: [{ id: 'lyr-a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 }],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 1234,
  paletteId: 'bone',
  paletteOverrides: null,
  userPalettes: [],
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'scatter', count: 24, lifeDrift: 0, kinemeBreath: 0, kinemeDrift: 0 },
  caGrid: null,
  enabledAssets: null,
  assetWeightOverrides: {},
  customAssets: [],
  quality: 'balanced',
  lockedParams: {},
  batchPaused: false,
  focusSwap: false,
  loopTimeMs: mb * 500,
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
  attractor: null,
  mixSeconds: 2,
  beatMs: 500,
  lifecycle: true,
  frameClock: { law: 1, beatPos: mb, motionBeats: mb, bpm: 120, rateStep: 1 },
});
// Wired (2026-12-21, garden law 5): the resolver couples only at law 5+, never feeds water (the vortex carry waits
// until its field is recorded), and with no wave and no lifecycle change in flight law 5 is law 4 byte for byte.
ok('wired: law 5 couples, law 4 does not; a steady stage is law 4; no water fed', () => {
  const run = (garden) => {
    const r = createLiveResolver({ garden });
    const out = [];
    for (let f = 0; f < 90; f++) {
      const res = r.resolveLayers(liveInput(6 + f / 30));
      out.push(JSON.stringify((Array.isArray(res) ? res : res.layers)[0].items.map((it) => [it.x, it.y])));
    }
    return out;
  };
  assert.deepEqual(run(5), run(4), 'every mark live, no wave in flight');
  const lr = readFileSync(new URL('../gl/liveResolve.mjs', import.meta.url), 'utf8');
  assert.ok(lr.includes('frameGarden >= COUPLE_GARDEN_LAW'));
  assert.ok(lr.includes('couplings: gardenCouplings,'));
  assert.ok(/water: null,/.test(lr), 'water is not fed until its field is recorded');
  assert.ok(lr.includes('pushGardenWave('), 'STATE waves start a centre wave');
});

console.log(`gardenCouplings selfcheck: ${n} checks OK`);
