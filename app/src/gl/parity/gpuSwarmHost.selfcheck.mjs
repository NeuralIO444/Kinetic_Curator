// node src/gl/parity/gpuSwarmHost.selfcheck.mjs — K3 wiring (#2188): the GPU swarm SHADOW. Pure half: the flag, the eligibility
// gate, the param mapping. GL half (skips cleanly with no Playwright browser): the shadow over a real ParticleSystem agrees with
// the JS step to float noise, skips what the kernel doesn't cover, and never changes the JS swarm.
import assert from 'node:assert/strict';
import {
  gpuSwarmWanted,
  gpuSwarmLiveWanted,
  swarmIneligibleReason,
  swarmCoreParams,
  organismCoreParams,
} from '../gpuSwarmHost.mjs';
import { SWARM_CORE_CLOUD, ATTRACTOR_GAIN } from '../swarmSim.mjs';
import { BEHAVE_IDS, resolveBehave, resolveSeekGain } from '../../engine/organisms/behave.js';
import { openHarnessPage, closeGlDriver } from './glDriver.mjs';

// ---- pure: the flag (ON by default since Matt's 2026-12-10 ruling on #2801; layout param / window flag / URL
// still ask for it, and an explicit window false — the ?perf=1 toggle row's off — beats the default)
{
  assert.equal(gpuSwarmWanted({}, null), false, 'no window, no shadow');
  assert.equal(gpuSwarmWanted({}, { location: { search: '' } }), true, 'the default: on with nothing asked');
  assert.equal(gpuSwarmWanted({ gpuSwarm: true }, null), true, 'the per-Look layout param');
  assert.equal(gpuSwarmWanted({}, { __KC_GPU_SWARM: true }), true, 'the window flag');
  assert.equal(gpuSwarmWanted({}, { location: { search: '?a=1&gpuSwarm=1' } }), true, 'the URL override');
  assert.equal(
    gpuSwarmWanted({}, { location: { search: '?gpuSwarm=10' } }),
    true,
    'a non-1 URL value does not ask — and does not veto the default either',
  );
  assert.equal(
    gpuSwarmWanted({}, { __KC_GPU_SWARM: false, location: { search: '' } }),
    false,
    'the explicit off (the toggle row writes false) beats the default',
  );
  assert.equal(
    gpuSwarmWanted({}, { __KC_GPU_SWARM: false, location: { search: '?gpuSwarm=1' } }),
    true,
    'an explicit URL ask still beats the property off (the toggle row’s documented honesty)',
  );
  assert.equal(
    gpuSwarmWanted({ gpuSwarm: true }, { __KC_GPU_SWARM: false }),
    true,
    'the per-Look layout param still beats the property off',
  );
  console.log('  [ok] the flag is on by default, off only on an explicit false');
}

// ---- pure: eligibility — only what the kernel fully covers
{
  const sys = { n: 10 };
  assert.equal(swarmIneligibleReason(sys, { behave: 'cruise' }, {}), null);
  assert.equal(swarmIneligibleReason({ n: 0 }, {}, {}), 'empty');
  // a cloud swarm reads its behave row for the seek gain only, so every verb is covered
  for (const id of BEHAVE_IDS) assert.equal(swarmIneligibleReason(sys, { behave: id }, {}), null, id);
  // ...and the wind kernel the verb rides (#392): curl for flock / mold or an explicit windMode, point otherwise
  for (const id of BEHAVE_IDS)
    assert.equal(
      swarmCoreParams({ behave: id }, { canvasW: 100, canvasH: 100, loopTimeMs: 0 }, { _noiseSeed: 9 }).wind.curl,
      id === 'flock' || id === 'mold',
      id,
    );
  assert.equal(swarmCoreParams({ windMode: 'curl' }, { loopTimeMs: 0 }, { _noiseSeed: 9 }).wind.curl, true);
  assert.equal(
    swarmCoreParams({ behave: 'flock', windType: 'point' }, { loopTimeMs: 0 }, { _noiseSeed: 9 }).wind.curl,
    false,
  );
  for (const id of BEHAVE_IDS)
    assert.equal(
      swarmCoreParams({ behave: id }, { attractor: { x: 1, y: 1 }, canvasW: 100, canvasH: 100 }, { _noiseSeed: 9 })
        .attractStrength,
      ATTRACTOR_GAIN * resolveSeekGain(resolveBehave(id)),
      id,
    );
  assert.equal(
    swarmIneligibleReason(sys, { contactRadius: 8 }, {}),
    null,
    'dish layers are covered since the force seam',
  );
  // the resolver hands EVERY layer a dishSession and the shared scent field: neither says anything about the layer
  assert.equal(
    swarmIneligibleReason(sys, { dishSession: {}, scentField: {}, mode: 'swarm' }, {}),
    null,
    'a session / scent field alone is not a blocker',
  );
  assert.equal(swarmIneligibleReason(sys, { mode: 'hype' }, {}), 'organism', 'the organism mode is');
  assert.equal(swarmIneligibleReason(sys, { organism: true }, {}), 'organism');
  // the takeover's callback seam covers an organism layer (the shadow, which compares a whole step, still sits it out)
  assert.equal(swarmIneligibleReason(sys, { mode: 'hype', behave: 'mold' }, {}, { organisms: true }), null);
  assert.equal(swarmIneligibleReason(sys, { mode: 'hype' }, { slowRender: true }, { organisms: true }), 'slowRender');
  assert.equal(swarmIneligibleReason(sys, { modSteer: {} }, {}), null, 'MOD steering folds into the weights');
  assert.equal(swarmIneligibleReason(sys, {}, { slowRender: true }), 'slowRender');
  // teamLab TL6.2 (#2753): the kernel has no rock, so a pointer with OBSTACLE up sends the layer to the CPU, shadow and takeover both
  const hand = { attractor: { x: 1, y: 1 } };
  assert.equal(swarmIneligibleReason(sys, { obstacle: 0.5 }, hand), 'obstacle');
  assert.equal(swarmIneligibleReason(sys, { mode: 'hype', obstacle: 1 }, hand, { organisms: true }), 'obstacle');
  for (const obstacle of [undefined, 0, NaN, -1]) assert.equal(swarmIneligibleReason(sys, { obstacle }, hand), null);
  assert.equal(swarmIneligibleReason(sys, { obstacle: 1 }, { attractor: null }), null, 'no pointer, no rock');
  console.log('  [ok] eligibility gate');
}

// ---- pure: the takeover flag
{
  assert.equal(gpuSwarmLiveWanted({}, null), false);
  assert.equal(
    gpuSwarmLiveWanted({ gpuSwarm: true }, { __KC_GPU_SWARM: true }),
    false,
    'the shadow flag is NOT the takeover',
  );
  assert.equal(gpuSwarmLiveWanted({ gpuSwarmLive: true }, null), true);
  assert.equal(gpuSwarmLiveWanted({}, { __KC_GPU_SWARM_LIVE: true }), true);
  assert.equal(gpuSwarmLiveWanted({}, { location: { search: '?gpuSwarmLive=1' } }), true);
  assert.equal(gpuSwarmLiveWanted({}, { location: { search: '?gpuSwarmLive=2' } }), false);
  console.log('  [ok] takeover flag');
}

// ---- pure: the param mapping
{
  const ctx = { attractor: { x: 3, y: 4 }, canvasW: 1000, canvasH: 700, loopTimeMs: 2000, seedOffsets: { noise: 2 } };
  const p = swarmCoreParams(
    { behave: 'seek', gravityWells: 2, swarmCohesion: 1.1, noiseFreq: 0.01, noiseSpeed: 0.25 },
    ctx,
    { _noiseSeed: 9 },
  );
  assert.equal(p.cohW, 1.1);
  assert.equal(p.attractStrength, 2 * ATTRACTOR_GAIN * 1.6);
  assert.equal(p.damping, SWARM_CORE_CLOUD.damping);
  assert.deepEqual(p.wind, { seed: 9, freq: 0.01, offX: 200, offY: 200, nt: 2000 * 0.25 * 0.001, curl: false });
  // takeover: the kernel takes the step's real dt and the world noise's seed (a system on the shared world noise has none of its own)
  const r = swarmCoreParams({}, { ...ctx, dtSec: 1 / 30, noiseSeed: 77 }, { _noiseSeed: null });
  assert.ok(Math.abs(r.dtFrames - 2) < 1e-12 && r.wind.seed === 77);
  assert.equal(swarmCoreParams({}, ctx, { _noiseSeed: 9 }).dtFrames, 1, 'no dtSec = one frame');
  // MOD steering multiplies the three weights; outside the dish there are no currents
  const ms = swarmCoreParams({ modSteer: { sep: 2, ali: 0.5, coh: 3 }, swarmCohesion: 1 }, ctx, { _noiseSeed: 9 });
  assert.deepEqual([ms.sepW, ms.aliW, ms.cohW, ms.currents], [3.6, 0.5, 3, null]);
  // in the dish (#1414): wind and well become currents; the drift flips for a fleeing layer
  const dc = swarmCoreParams({ contactRadius: 8, behave: 'flee', gravityWells: 2 }, ctx, { _noiseSeed: 9 });
  assert.ok(Math.abs(dc.currents.wind - 0.02) < 1e-12 && Math.abs(dc.currents.attract - 0.02 * 2 * 1.6) < 1e-12);
  assert.equal(dc.currents.drift, -0.9);
  assert.equal(swarmCoreParams({ contactRadius: 8, gravityWells: 0 }, ctx, { _noiseSeed: 9 }).currents.attract, 0);
  const q = swarmCoreParams({ behave: 'flee' }, { ...ctx, attractor: null }, { _noiseSeed: 9 });
  assert.equal(q.attractStrength, 0);
  assert.equal(swarmCoreParams({ behave: 'flee' }, ctx, { _noiseSeed: 9 }).attractStrength, 1 * ATTRACTOR_GAIN * -1.6);
  console.log('  [ok] param mapping');
}

let harness;
try {
  harness = await openHarnessPage('/parity/swarmSim.html');
} catch (e) {
  if (String(e && e.message).includes("Executable doesn't exist")) {
    console.log('  [skip] GPU swarm shadow: Playwright browser not installed in this environment');
    process.exit(0);
  }
  throw e;
}
const { page, close } = harness;
// ---- pure: the organism params are a rename of what particles.js resolved for the step
{
  const sys = { canvasW: 1000, canvasH: 700 };
  const base = {
    system: sys,
    seed: 0x2188,
    step: 7,
    dtFrames: 1,
    noiseSeed: null,
    noiseFreq: 0.01,
    domainOffsetX: 3,
    domainOffsetY: 4,
    nt: 0.5,
    useCurl: true,
    windMul: 0.22,
    windCurrents: { on: false, coupling: 0 },
    attractorCurrents: { on: false, coupling: 0 },
    sepRadius: 64,
    aliRadius: 48,
    cohRadius: 52,
    sepW: 3.1,
    aliW: 0.28,
    cohW: 0.12,
    attractor: { x: 1, y: 2 },
    attractStrength: 8 * 0.45,
    attractDrift: 0.5,
    meta: 1,
    chemotaxis: 0,
    levy: null,
    lorenz: null,
    leak: 0.4,
  };
  const p = organismCoreParams(base, 999);
  assert.equal(p.sepR, 64);
  assert.equal(p.cohW, 0.12);
  assert.deepEqual(
    p.wind,
    { seed: 999, freq: 0.01, offX: 3, offY: 4, nt: 0.5, curl: true, mul: 0.22 },
    'world noise: the resolver seed',
  );
  assert.equal(organismCoreParams({ ...base, noiseSeed: 5 }, 999).wind.seed, 5, 'a system with its own noise keeps it');
  assert.equal(p.currents, null, 'outside the dish: legacy forces');
  assert.equal(p.attractStrength, 8 * 0.45);
  assert.equal(organismCoreParams({ ...base, attractor: null }).attractStrength, 0);
  assert.deepEqual(p.drives, { meta: 1, step: 7, base: p.drives.base });
  assert.equal(organismCoreParams({ ...base, meta: 0 }).drives, null);
  assert.equal(p.leak, 0.4);
  assert.equal(p.levy, null);
  assert.equal(organismCoreParams({ ...base, levy: { gain: 2, alpha: 1.5 } }).levy.step, 7);
  assert.deepEqual(organismCoreParams({ ...base, lorenz: { rho: 28, gain: 0.5 } }).lorenz, { rho: 28, gain: 0.5 });
  const dish = organismCoreParams({
    ...base,
    windCurrents: { on: true, coupling: 0.1 },
    attractorCurrents: { on: false, coupling: 0 },
  });
  assert.deepEqual(dish.currents, { wind: 0.1, attract: 0, drift: 0.5 });
}

let failed = 0;
const check = (name, cond, detail) => {
  console.log(`  [${cond ? 'ok' : 'FAIL'}] ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) failed++;
};
try {
  const r = await page.evaluate(() => window.__kcShadowRun({ n: 200, steps: 30, seed: 0x2188 }));
  check('the shadow ran every frame', r.frames === 30 && r.toks === 30, `${r.frames} frames`);
  check(
    'every step agrees with the JS swarm to float noise',
    r.driftPosMax < 5e-3 && r.driftVelMax < 5e-3,
    `pos ${r.driftPosMax.toExponential(2)}, vel ${r.driftVelMax.toExponential(2)}`,
  );
  check(
    'it measures its own cost',
    Number.isFinite(r.gpuMsAvg) && r.gpuMsAvg > 0,
    `${r.gpuMsAvg.toFixed(2)} ms avg (software GL: not device truth)`,
  );
  // takeover: the GPU's steering drives the system (the CPU integrates). Early on it tracks a pure-JS twin to float noise; later the two diverge as any
  // pair of float32/float64 swarms does (a neighbour crossing a force radius flips a whole force term), so the long run is judged
  // by properties, as K0 rules for sim outcomes.
  const t5 = await page.evaluate(() => window.__kcShadowRun({ n: 200, steps: 5, seed: 0x2188, live: true }));
  check('takeover applied the GPU steering every frame', t5.applied === 5, `${t5.applied}/5`);
  check(
    'takeover tracks the pure-JS twin to float noise over 5 steps',
    t5.drift < 5e-2,
    `max |dpos| ${t5.drift.toExponential(2)} px`,
  );
  const t90 = await page.evaluate(() => window.__kcShadowRun({ n: 200, steps: 90, seed: 0x2188, live: true }));
  check(
    'takeover, 90 steps: applied every frame, finite, speed within the clamp',
    t90.applied === 90 && t90.finite && t90.speedMax <= 8 + 1e-6,
    `${t90.applied}/90, max speed ${t90.speedMax.toFixed(3)}`,
  );
  // a population with dead slots (breeding / culling stays on the CPU): the dead are parked for the GPU and the living still match
  const d5 = await page.evaluate(() =>
    window.__kcShadowRun({ n: 200, steps: 5, seed: 0x2188, live: true, kill: [3, 17, 18, 64, 120, 199] }),
  );
  check(
    'takeover with dead slots: applied every frame, 6 parked',
    d5.applied === 5 && d5.dead === 6,
    `${d5.applied}/5, ${d5.dead} dead`,
  );
  check(
    'takeover with dead slots: the living track the pure-JS twin',
    d5.drift < 5e-2,
    `max |dpos| ${d5.drift.toExponential(2)} px`,
  );
  // a dish layer (contact radius > 0): the kernel runs the #1414 currents, the CPU keeps its own contact pass, impulses compose
  for (const [label, extra] of [
    ['dish layer, wind current', { lp: { contactRadius: 8 } }],
    ['dish layer, seeking a well', { lp: { contactRadius: 8, behave: 'seek' }, attractor: { x: 700, y: 250 } }],
    ['dish layer, fleeing a well', { lp: { contactRadius: 8, behave: 'flee' }, attractor: { x: 400, y: 350 } }],
    ['MOD-steered layer', { lp: { modSteer: { sep: 1.5, ali: 0.6, coh: 2 } } }],
    ['flock verb on a cloud layer', { lp: { behave: 'flock' }, attractor: { x: 500, y: 300 } }],
    ['lorenz verb on a cloud layer', { lp: { behave: 'lorenz' } }],
    ['mold verb in the dish (curl wind as a current)', { lp: { behave: 'mold', contactRadius: 8 } }],
    ['explicit curl wind on a cruise layer', { lp: { windMode: 'curl' } }],
  ]) {
    const r5 = await page.evaluate(
      (x) => window.__kcShadowRun({ n: 200, steps: 5, seed: 0x2188, live: true, ...x }),
      extra,
    );
    check(
      `takeover, ${label}: applied every frame and tracks the pure-JS twin`,
      r5.applied === 5 && r5.drift < 5e-2,
      `${r5.applied}/5, max |dpos| ${r5.drift.toExponential(2)} px`,
    );
  }
  // dense contacts (discs 30 px: every agent touches several others): the legacy contact pass, with the wet medium's cling, runs on the
  // CPU after the kernel's steering, so the takeover composes with it. A collision amplifies any float32/float64 difference ~30x a step
  // (1.7e-5 px after one step, 1.7e-3 after two, 5e-2 after three), so the contact cases are held to two steps; the long run is judged by properties.
  for (const [label, lp, steps] of [
    ['dense dish, dry', { contactRadius: 30, contactMode: 'bounce', contactRestitution: 0.7 }, 2],
    [
      'dense dish, wet (cling)',
      { contactRadius: 30, contactMode: 'bounce', contactRestitution: 0.7, accumulationWetness: 0.8 },
      2,
    ],
    ['dense dish, wet impulse mode', { contactRadius: 30, contactMode: 'impulse', accumulationWetness: 0.8 }, 2],
  ]) {
    const r = await page.evaluate((x) => window.__kcShadowRun({ n: 200, seed: 0x2188, live: true, ...x }), {
      lp,
      steps,
    });
    check(
      `takeover, ${label}: contacts and cling compose with the kernel's steering (${steps} steps)`,
      r.applied === steps && r.drift < 1e-2,
      `${r.applied}/${steps}, max |dpos| ${r.drift.toExponential(2)} px`,
    );
  }
  // an ORGANISM layer (hype): the callback seam hands the kernel the step's own resolved values; positions AND the slow state
  // (drives, Lorenz phase, pigment) track the pure-JS twin
  const SC = Array.from({ length: 60 }, (_, k) => ({ x: 0.3 + 0.006 * k, y: 0.4 + 0.004 * k, amount: 2 }));
  const A = { x: 500, y: 300 };
  for (const [label, extra] of [
    ['cruise', { lp: { mode: 'hype' } }],
    ['flock, drawn to a well', { lp: { mode: 'hype', behave: 'flock' }, attractor: A }],
    ['orbit (the centre pull)', { lp: { mode: 'hype', behave: 'orbit' } }],
    ['scatter', { lp: { mode: 'hype', behave: 'scatter' } }],
    ['levy', { lp: { mode: 'hype', behave: 'levy' } }],
    ['lorenz', { lp: { mode: 'hype', behave: 'lorenz' } }],
    ['mold (chemotaxis up a laid scent)', { lp: { mode: 'hype', behave: 'mold' }, scentDeposits: SC }],
    ['seek', { lp: { mode: 'hype', behave: 'seek' }, attractor: A }],
    [
      'drives on (feeding on scent, vigor)',
      { lp: { mode: 'hype', behave: 'flock', metabolism: 1.5 }, scentDeposits: SC },
    ],
    ['pigment leak', { lp: { mode: 'hype', behave: 'flock' }, palette: { leak: 0.6 } }],
    [
      'dead slots (parked for the GPU, state not written back)',
      { lp: { mode: 'hype', behave: 'flock', metabolism: 1 }, kill: [3, 17, 18, 150] },
    ],
    ['in the dish', { lp: { mode: 'hype', behave: 'flock', contactRadius: 8 } }],
    [
      'mold + drives + leak in the dish',
      {
        lp: { mode: 'hype', behave: 'mold', metabolism: 1, contactRadius: 8 },
        palette: { leak: 0.5 },
        scentDeposits: SC,
      },
    ],
  ]) {
    const r = await page.evaluate(
      (x) => window.__kcShadowRun({ n: 200, steps: 5, seed: 0x2188, live: true, ...x }),
      extra,
    );
    const slow = Math.max(r.slow.energy, r.slow.drive, r.slow.lorenz, r.slow.leak / 255);
    check(
      `organism takeover, ${label}: applied every frame, positions and slow state track the twin`,
      r.applied === 5 && r.drift < 5e-2 && slow < 1e-3,
      `${r.applied}/5, max |dpos| ${r.drift.toExponential(2)} px, slow state ${slow.toExponential(1)}`,
    );
  }
  // the shadow (no takeover) sits a dish layer out: the kernel has no contact impulses, so a whole-step comparison would be noise
  const c = await page.evaluate(() => window.__kcShadowRun({ n: 100, steps: 5, seed: 7, lp: { contactRadius: 8 } }));
  check('the shadow skips a dish layer (the takeover covers it)', c.frames === 0 && c.skipped.contacts === 5);
} finally {
  await close();
  await closeGlDriver();
}
if (failed) {
  console.error(`gpuSwarmHost.selfcheck: ${failed} FAILED`);
  process.exit(1);
}
console.log('gpuSwarmHost.selfcheck: ok — K3 wiring #2188');
