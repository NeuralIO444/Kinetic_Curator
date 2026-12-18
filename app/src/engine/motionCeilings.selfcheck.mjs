// node src/engine/motionCeilings.selfcheck.mjs
// teamLab TL1.3 (#2734, epic #2717, slice #2718) — the motion law's SPEED and TURN ceilings bind, from one table.
//
// Matt's rulings (2026-12-12, on #2734): this PR owns engine/particles.js and gl/liveResolve.mjs; liveLoop.mjs stays
// fenced (one line was ruled available for the renderer's kineme clock; it was not needed — the cap lives in
// gl/kinemeRateAudio.mjs, which only the loop calls). The v1 values are TL1.1's, as tabled: every ceiling 0.6× today.
//
//   A  the table reaches every copy: particles.js holds no ceiling literal, the GPU swarm, the CULTURE swarm, the beast
//      and both kineme clocks read the law's rows, and under v0 each reads today's number
//   B  the particle field: a fast cloud tops out at speed.cloud and a moth at speed.moth (8.0 / 1.65 under v0, 4.8 / 0.99
//      under v1), and a moth never turns faster than turn.degPerSec — measured on the system's own velocity and rotation
//   C  the resolver: a particle layout moves differently under v0 and v1, a static layout does not; the kineme-rate
//      ceiling binds on the driver clock under v1 (rate 4 ≡ rate 2.4) and not under v0
//   D  the replay law, both ways: the same fast session recorded under v0 and v1 verifies under its own stamp and fails
//      under the other's; the standing v4 fixtures still verify (v0)
//   E  the out-of-fence consumers: the GPU kernel params, the CULTURE world and its GPU mirror, the beast roam, the
//      renderer's kineme clock — each takes the law it is handed, and v0 leaves each exactly as it was
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lawFor, LIVE_MOTION_LAW } from './motionLaw.mjs';
import { ParticleSystem } from './particles.js';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { createPerformanceRecorder, verifyPerformance, unpackPerformance } from '../gl/performanceFile.mjs';
import { swarmCoreParams, organismCoreParams } from '../gl/gpuSwarmHost.mjs';
import { SWARM_CORE_CLOUD } from '../gl/swarmSim.mjs';
import { CULTURE_SWARM_PARAMS, cultureSwarmParamsFor } from './cultureSwarm.mjs';
import { createCultureWorld, stepCultureWorld, cultureWorldHash } from './cultureWorld.mjs';
import { cultureSwarmKernelParams } from '../gl/cultureSwarmHost.mjs';
import { sanitizeRoam, BEAST_ROAM } from './beastRoam.js';
import { lawRoamOpt } from './beastRoamLaw.mjs';
import { LINKAGE_CRANK_HZ } from './beastRig.js';
import { applyKinemeRateAudio } from '../gl/kinemeRateAudio.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..');
const read = (rel) => readFileSync(join(SRC, rel), 'utf8');
const V0 = lawFor(0);
const V1 = lawFor(1);

let passed = 0;
async function ok(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('motionCeilings.selfcheck');

// ── A ────────────────────────────────────────────────────────────────────────────────────────────────────────────
await ok('A1 particles.js holds no ceiling literal: the speed pick and the turn cap read the law', () => {
  const src = read('engine/particles.js');
  assert.ok(!/MAX_SPEED_CLOUD|MAX_SPEED_MOTH|MAX_TURN_DEG_PER_SEC/.test(src), 'the three constants are gone');
  assert.ok(/const maxSpeed = organism \? law\.speed\.moth : law\.speed\.cloud;/.test(src), 'speed from the law');
  assert.ok(/const maxTurn = law\.turn\.degPerSec \* dtSec;/.test(src), 'turn from the law');
  assert.ok(/dtSec = 1 \/ 60, law = LAW_V0\)/.test(src), 'update() takes the frame’s law; none named = v0');
  // the v0 rows are the numbers the constants held (Spine C #389: 600 deg/s; 8.0 / 1.65)
  assert.deepStrictEqual([V0.turn.degPerSec, V0.speed.cloud, V0.speed.moth], [600, 8.0, 1.65]);
});

await ok('A2 the resolver hands every particle step the frame’s law, and caps the kineme driver with it', () => {
  const src = read('gl/liveResolve.mjs');
  assert.ok(
    /const frameLaw = isMotionLawVersion\(input\.motionLaw\) \? lawFor\(input\.motionLaw\) : resolverLaw;/.test(src),
  );
  assert.ok(/ctx\.dtSec,\n\s+ctx\.law,/.test(src), 'system.update(…, ctx.dtSec, ctx.law)');
  assert.ok(/law: frameLaw,/.test(src), 'the layer context carries it');
  assert.ok(/law: ctx\.law,/.test(src), 'the GPU shadow’s context carries it');
  assert.ok(
    /clampSpeed\('kinemeRate', input\.layoutParams\?\.kinemeRate \?\? 1, frameLaw\)/.test(src),
    'kineme driver',
  );
});

await ok('A3 liveLoop.mjs is untouched by TL1.3 (the ruled one line was not needed)', () => {
  const src = read('gl/liveLoop.mjs');
  assert.ok(!/clampSpeed|lawRoamOpt|motionLaw\.mjs/.test(src), 'no law read in the loop');
  assert.ok(
    /applyKinemeRateAudio\(layoutParams\.kinemeRate \?\? 1, routes\.kinemeRate\)/.test(src),
    'the call is as before',
  );
});

// ── B ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const PAL = { id: 'test', bg: '#000000', swatches: ['#ff0000', '#00ff00', '#0000ff'], leak: 0 };
const ASSETS = [{ id: 'a' }, { id: 'b' }];
const lpOf = (over) => ({
  mode: 'hype',
  behave: 'seek',
  particleCount: 60,
  metabolism: 0,
  breath: 0,
  graze: 0,
  noiseFreq: 0.005,
  noiseSpeed: 0.5,
  damping: 0.99,
  scale: [0.4, 1.6],
  alpha: [40, 100],
  wind: 4,
  body: 3,
  tight: 0.55,
  gravityWells: 6,
  ...over,
});
/** Drive a field hard (a fast-moving attractor, strong wells and wind) and measure its own top speed and turn step. */
function drive(lp, law, frames = 240) {
  const ps = new ParticleSystem();
  ps.init(60, 1000, 700, ASSETS, PAL, 42, null, { graze: 0 });
  let top = 0;
  let turn = 0;
  let prev = null;
  for (let k = 0; k < frames; k++) {
    const att = { x: 500 + 300 * Math.cos(k / 10), y: 350 + 200 * Math.sin(k / 7) };
    ps.update(lp, ASSETS, PAL, 42, k * 16.7, att, null, 1 / 60, law);
    for (let i = 0; i < ps.n; i++) top = Math.max(top, Math.hypot(ps.vx[i], ps.vy[i]));
    if (prev)
      for (let i = 0; i < ps.n; i++) {
        const d = Math.abs(ps.rotation[i] - prev[i]) % 360;
        turn = Math.max(turn, Math.min(d, 360 - d)); // the wrapped step
      }
    prev = Float64Array.from(ps.rotation.subarray(0, ps.n));
  }
  return { top, turn, n: ps.n };
}

await ok('B1 a fast cloud tops out at the law’s speed.cloud — 8.0 under v0, 4.8 under v1', () => {
  const lp = lpOf({ mode: 'swarm', noiseSpeed: 3 });
  const a = drive(lp, V0);
  const b = drive(lp, V1);
  assert.ok(a.n > 0 && b.n > 0);
  assert.ok(Math.abs(a.top - V0.speed.cloud) < 1e-9, `v0 reaches its ceiling exactly (${a.top})`);
  assert.ok(Math.abs(b.top - V1.speed.cloud) < 1e-9, `v1 is held at its ceiling (${b.top})`);
});

await ok(
  'B2 a moth tops out at speed.moth (1.65 / 0.99) and never turns faster than turn.degPerSec (10 / 6 deg a frame)',
  () => {
    const lp = lpOf({ mode: 'hype' });
    const a = drive(lp, V0);
    const b = drive(lp, V1);
    assert.ok(Math.abs(a.top - V0.speed.moth) < 1e-9, `v0 moth top speed ${a.top}`);
    assert.ok(Math.abs(b.top - V1.speed.moth) < 1e-9, `v1 moth top speed ${b.top}`);
    assert.ok(Math.abs(a.turn - V0.turn.degPerSec / 60) < 1e-9, `v0 turn step ${a.turn}`);
    assert.ok(Math.abs(b.turn - V1.turn.degPerSec / 60) < 1e-9, `v1 turn step ${b.turn}`);
  },
);

await ok('B3 update() with no law named is v0 exactly (absent = v0)', () => {
  const lp = lpOf({ mode: 'swarm', noiseSpeed: 3 });
  const sys = () => {
    const ps = new ParticleSystem();
    ps.init(60, 1000, 700, ASSETS, PAL, 42, null, { graze: 0 });
    return ps;
  };
  const a = sys();
  const b = sys();
  for (let k = 0; k < 60; k++) {
    const att = { x: 500 + 300 * Math.cos(k / 10), y: 350 };
    a.update(lp, ASSETS, PAL, 42, k * 16.7, att, null, 1 / 60);
    b.update(lp, ASSETS, PAL, 42, k * 16.7, att, null, 1 / 60, V0);
  }
  assert.deepStrictEqual(Array.from(a.x.subarray(0, a.n)), Array.from(b.x.subarray(0, b.n)));
  assert.deepStrictEqual(Array.from(a.vx.subarray(0, a.n)), Array.from(b.vx.subarray(0, b.n)));
});

// ── C ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const inputAt = (f, over = {}) => ({
  layers: [
    { id: 'lyr-a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 },
    { id: 'lyr-fx', name: 'FX', visible: true, type: 'fx', layerBlendMode: 'normal', layerOpacity: 1 },
  ],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 1234,
  paletteId: 'bone',
  paletteOverrides: null,
  userPalettes: [],
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS, count: 60, ...over },
  caGrid: null,
  enabledAssets: null,
  assetWeightOverrides: {},
  customAssets: [],
  quality: 'balanced',
  lockedParams: {},
  batchPaused: false,
  focusSwap: false,
  loopTimeMs: (f * 1000) / 60,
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
  attractor: { x: 500 + 300 * Math.cos(f / 10), y: 350 + 200 * Math.sin(f / 7) },
  mixSeconds: 0,
  beatMs: 500,
});
const FAST = Object.freeze({ mode: 'swarm', behave: 'seek', gravityWells: 6, wind: 4 });
function stage(law, over, frames = 120) {
  const r = createLiveResolver({ motionLaw: law });
  try {
    return Array.from({ length: frames }, (_, f) =>
      JSON.stringify(r.resolveLayers(inputAt(f, over)).find((l) => l.id === 'lyr-a').items),
    );
  } finally {
    r.dispose();
  }
}

await ok(
  'C1 a fast particle layout moves differently under v0 and v1; a static layout is untouched by the ceilings',
  () => {
    const a = stage(0, FAST);
    const b = stage(1, FAST);
    assert.ok(
      a.some((x, i) => x !== b[i]),
      'the swarm layout differs',
    );
    const s0 = stage(0, { mode: 'scatter' }, 60);
    const s1 = stage(1, { mode: 'scatter' }, 60);
    assert.deepStrictEqual(s1, s0, 'scatter (no particle field, no kineme motion) is identical under both laws');
  },
);

await ok('C2 the kineme-rate ceiling binds on the driver clock under v1 (rate 4 ≡ 2.4) and not under v0', () => {
  const k = { mode: 'scatter', kinemeBreath: 1, kinemeDrift: 1 };
  const v1a = stage(1, { ...k, kinemeRate: 4 }, 90);
  const v1b = stage(1, { ...k, kinemeRate: V1.speed.kinemeRate }, 90);
  const v0a = stage(0, { ...k, kinemeRate: 4 }, 90);
  const v0b = stage(0, { ...k, kinemeRate: V1.speed.kinemeRate }, 90);
  assert.deepStrictEqual(v1a, v1b, 'v1: a dial at 4 runs the drivers at 2.4');
  assert.ok(
    v0a.some((x, i) => x !== v0b[i]),
    'v0: 4 and 2.4 are different rates',
  );
});

// ── D ────────────────────────────────────────────────────────────────────────────────────────────────────────────
function record(law, frames = 180) {
  const r = createLiveResolver({ motionLaw: law });
  const rec = createPerformanceRecorder({ motionLaw: law });
  try {
    for (let f = 0; f < frames; f++) {
      const inp = inputAt(f, FAST);
      rec.onInput(inp);
      rec.onOutput(r.resolveLayers(inp));
    }
  } finally {
    r.dispose();
  }
  return rec.finish();
}

await ok(
  'D1 replay law, both ways: a fast session verifies under its own law’s ceilings and fails under the other’s',
  () => {
    const t0 = record(0);
    const t1 = record(1);
    assert.ok(!('motionLaw' in t0) && t1.motionLaw === 1);
    assert.notDeepStrictEqual(t0.checkpoints, t1.checkpoints, 'the ceilings change the outputs');
    assert.ok(verifyPerformance(t0).ok, 'v0 take under v0 ceilings');
    assert.ok(verifyPerformance(t1).ok, 'v1 take under v1 ceilings');
    assert.strictEqual(verifyPerformance({ ...t0, motionLaw: 1 }).ok, false, 'v0 take relabelled v1 fails');
    assert.strictEqual(verifyPerformance({ ...t1, motionLaw: 0 }).ok, false, 'v1 take relabelled v0 fails');
  },
);

await ok('D2 the standing v4 fixtures (v0 takes) still replay onto every checkpoint', async () => {
  const dir = join(SRC, 'gl/fixtures');
  const files = readdirSync(dir).filter((f) => f.endsWith('.kcperf'));
  assert.ok(files.length >= 2);
  for (const f of files) {
    const perf = await unpackPerformance(new Uint8Array(readFileSync(join(dir, f))));
    const r = verifyPerformance(perf);
    assert.ok(r.ok && r.checked === perf.checkpoints.length, `${f}: ${r.checked}/${perf.checkpoints.length}`);
  }
});

// ── E ────────────────────────────────────────────────────────────────────────────────────────────────────────────
await ok('E1 the GPU swarm kernel caps at the law it is handed (cloud and organism); no law = v0, today’s 8.0', () => {
  const lp = { behave: 'flock' };
  const ctx = { canvasW: 1000, canvasH: 700, loopTimeMs: 0, dtSec: 1 / 60, attractor: null };
  assert.strictEqual(swarmCoreParams(lp, ctx, {}).maxSpeed, SWARM_CORE_CLOUD.maxSpeed);
  assert.strictEqual(swarmCoreParams(lp, { ...ctx, law: V0 }, {}).maxSpeed, 8);
  assert.strictEqual(swarmCoreParams(lp, { ...ctx, law: V1 }, {}).maxSpeed, V1.speed.swarm);
  const src = read('gl/gpuSwarmHost.mjs');
  assert.ok(/maxSpeed: lawSwarmMax\(c\.law\)/.test(src), 'the organism params read the step’s law');
  assert.strictEqual(typeof organismCoreParams, 'function');
});

await ok(
  'E2 the CULTURE swarm: v0 is the standing params object itself; v1 caps at speed.cultureSwarm, JS and GPU alike',
  () => {
    assert.strictEqual(cultureSwarmParamsFor(V0), CULTURE_SWARM_PARAMS, 'v0: the same frozen object');
    assert.strictEqual(cultureSwarmParamsFor(null), CULTURE_SWARM_PARAMS, 'no law = v0');
    assert.strictEqual(cultureSwarmParamsFor(V1).maxSpeed, V1.speed.cultureSwarm);
    assert.strictEqual(cultureSwarmKernelParams().maxSpeed, CULTURE_SWARM_PARAMS.maxSpeed);
    assert.strictEqual(
      cultureSwarmKernelParams(V1).maxSpeed,
      V1.speed.cultureSwarm,
      'the GPU mirror reads the same law',
    );
    const w0 = createCultureWorld({ seed: 7 });
    const w0b = createCultureWorld({ seed: 7, motionLaw: 0 });
    assert.ok(!('motionLaw' in w0) && !('motionLaw' in w0b), 'a v0 world carries no key');
    const w1 = createCultureWorld({ seed: 7, motionLaw: 1 });
    assert.strictEqual(w1.motionLaw, 1);
    assert.throws(() => createCultureWorld({ seed: 7, motionLaw: 9 }), /not a known law version/);
    for (let k = 0; k < 40; k++) {
      stepCultureWorld(w0);
      stepCultureWorld(w0b);
      stepCultureWorld(w1);
    }
    assert.strictEqual(cultureWorldHash(w0b), cultureWorldHash(w0), 'an explicit v0 world steps exactly as before');
    const b = w1.bodies;
    for (let i = 0; i < b.count; i++)
      assert.ok(Math.hypot(b.vx[i], b.vy[i]) <= V1.speed.cultureSwarm + 1e-4, `v1 body ${i} within the ceiling`);
  },
);

await ok('E3 the beast: the law caps the crank rate and turn gain; an unbound roam comes back untouched', () => {
  assert.strictEqual(lawRoamOpt(null, V0), null, 'v0 with the ruled tuning: untouched');
  assert.strictEqual(lawRoamOpt(false, V1), false, 'walk in place passes through');
  const v1 = lawRoamOpt(null, V1);
  const p = sanitizeRoam(v1);
  assert.ok(Math.abs(p.drive * LINKAGE_CRANK_HZ - V1.speed.beastCrankHz) < 1e-12, 'crank rate at speed.beastCrankHz');
  assert.strictEqual(p.turnGain, V1.turn.beastTurnGain, 'turn gain at turn.beastTurnGain');
  const slow = { drive: 0.4, turnGain: 0.1 };
  assert.strictEqual(lawRoamOpt(slow, V1), slow, 'a slower override is the law’s already');
  const fast = { drive: 2, turnGain: 1, holdMin: 3 };
  const capped = sanitizeRoam(lawRoamOpt(fast, V0));
  assert.strictEqual(capped.drive, 1, 'v0 caps a fast override at today’s default crank rate (the tabled 0.18 Hz)');
  assert.strictEqual(capped.turnGain, BEAST_ROAM.turnGain);
  assert.strictEqual(capped.holdMin, 3, 'the other tuning travels');
  // bound where the roam is consumed (creatureRig), so the scene contract — and its pinned hash — is unchanged
  const rig = read('engine/creatureRig.js');
  assert.ok(/sanitizeRoam\(lawRoamOpt\(roamOpt, roamLaw\)\)/.test(rig), 'creatureRig caps the roam');
  assert.ok(/motionLaw = LIVE_MOTION_LAW,/.test(rig), 'the expansion’s law defaults to the live law');
  const contract = read('gl/sceneContract.js');
  assert.ok(!/lawRoamOpt/.test(contract), 'the contract carries the roam option as before');
  assert.ok(/motionLaw: doc\.motionLaw,/.test(contract), 'the contract hands the doc’s law (none live = the live law)');
});

await ok('E4 the renderer’s kineme clock caps the base rate under the live law, before the audio multiplier', () => {
  assert.strictEqual(LIVE_MOTION_LAW, 2); // #2868: v2 keeps every v1 ceiling
  assert.deepStrictEqual(lawFor(2).speed, V1.speed);
  assert.strictEqual(applyKinemeRateAudio(4, 0), V1.speed.kinemeRate, 'the dial at 4 runs at 2.4');
  assert.strictEqual(applyKinemeRateAudio(4, 2), V1.speed.kinemeRate * 2, 'audio still rides on top');
  assert.strictEqual(applyKinemeRateAudio(1.5, 2), 3, 'under the ceiling nothing changes');
  assert.strictEqual(applyKinemeRateAudio(4, 2, V0), 8, 'v0: the dial’s own max passes');
});

console.log(`motionCeilings.selfcheck: ${passed} checks passed`);
