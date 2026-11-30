// node src/gl/simBackends.selfcheck.mjs
// K1 slice 1 (#2186, K0 R1/R4): the sim stamp in a take.
//   A the pure module: the law follows the backends; a malformed or inconsistent stamp is refused; absent is lawful
//   B the committed fixtures parse and verify: replayGate is a STAMPED fixture (migrated to v4 carrying the stamp
//     the current recorder writes — 'js-exact', the default backends); creatureRepipe (re-enveloped only) is still
//     a pre-stamp specimen — absent is lawful and it reads as all-JS
//   C the file door is fail-closed: lone keys, unknown backends, a law that contradicts the backends all refuse
//   D a take naming a backend this build cannot run (the future GPU fluid) parses, and verify REPORTS it
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SIM_KERNELS,
  OPTIONAL_SIM_KERNELS,
  DEFAULT_SIM_BACKENDS,
  simLawFor,
  currentSimStamp,
  checkSimStamp,
  unrunnableSimBackends,
} from '../engine/kernel/simBackends.js';
import {
  unpackPerformance,
  checkPerformance,
  verifyPerformance,
  createPerformanceRecorder,
  PerformanceFileError,
} from './performanceFile.mjs';

let n = 0;
const ok = (name, fn) =>
  Promise.resolve(fn()).then(() => {
    n++;
    console.log(`  [ok] ${name}`);
  });

await ok('A: the law follows the backends; stamps are validated; absent is lawful', () => {
  assert.deepEqual(currentSimStamp(), { simLaw: 'js-exact', simBackends: DEFAULT_SIM_BACKENDS });
  assert.equal(simLawFor({ ...DEFAULT_SIM_BACKENDS, fluid: 'gpu.gs.v1' }), 'decisions-exact');
  assert.deepEqual(checkSimStamp(undefined, undefined), { simLaw: 'js-exact', simBackends: DEFAULT_SIM_BACKENDS });
  const gpu = currentSimStamp({ ...DEFAULT_SIM_BACKENDS, fluid: 'gpu.gs.v1' });
  assert.equal(gpu.simLaw, 'decisions-exact');
  assert.deepEqual(checkSimStamp(gpu.simLaw, gpu.simBackends), gpu);
  assert.throws(() => checkSimStamp('js-exact', undefined), /come together/);
  assert.throws(() => checkSimStamp(undefined, DEFAULT_SIM_BACKENDS), /come together/);
  assert.throws(() => checkSimStamp('js-exact', { fluid: 'js.gs.v1' }), /exactly/);
  assert.throws(() => checkSimStamp('js-exact', { ...DEFAULT_SIM_BACKENDS, swarm: 'warp.9' }), /not a known backend/);
  assert.throws(() => checkSimStamp('js-exact', gpu.simBackends), /does not match/);
  assert.throws(() => checkSimStamp('decisions-exact', DEFAULT_SIM_BACKENDS), /does not match/);
  assert.deepEqual(unrunnableSimBackends(DEFAULT_SIM_BACKENDS), []);
  // K1 4c: a gpu.gs.v1 take REPLAYS everywhere (its field is the recorded input.dishFluidCells); an id this build has never heard of cannot
  assert.deepEqual(unrunnableSimBackends(gpu.simBackends), []);
  assert.deepEqual(unrunnableSimBackends({ ...DEFAULT_SIM_BACKENDS, fluid: 'warp.9' }), ['fluid']);
  // K2 2b: a gpu.life.v1 take replays everywhere too (its grid is the recorded input.dishCultureCells), and implies decisions-exact
  const gl = currentSimStamp({ ...DEFAULT_SIM_BACKENDS, culture: 'gpu.life.v1' });
  assert.equal(gl.simLaw, 'decisions-exact');
  assert.deepEqual(checkSimStamp(gl.simLaw, gl.simBackends), gl);
  assert.deepEqual(unrunnableSimBackends(gl.simBackends), []);
  const both = currentSimStamp({ ...DEFAULT_SIM_BACKENDS, fluid: 'gpu.gs.v1', culture: 'gpu.life.v1' });
  assert.deepEqual(checkSimStamp(both.simLaw, both.simBackends), both);
  assert.deepEqual([...SIM_KERNELS], ['fluid', 'culture', 'swarm']);
});

const fixtures = ['replayGate', 'creatureRepipe'];
const perfs = {};
for (const f of fixtures)
  perfs[f] = await unpackPerformance(
    new Uint8Array(fs.readFileSync(new URL(`./fixtures/${f}.kcperf`, import.meta.url))),
  );

await ok('B: the fixtures parse and verify — replayGate stamped, creatureRepipe the pre-stamp specimen', () => {
  // replayGate was migrated to PERFORMANCE_VERSION 4 carrying the stamp the current recorder writes
  const rg = perfs.replayGate;
  assert.equal(rg.simLaw, 'js-exact', 'replayGate carries the stamp the current recorder writes');
  assert.deepEqual(rg.simBackends, DEFAULT_SIM_BACKENDS);
  const rv = verifyPerformance(rg);
  assert.equal(rv.ok, true, 'replayGate verifies');
  assert.equal(rv.simLaw, 'js-exact');
  assert.deepEqual(rv.simBackends, DEFAULT_SIM_BACKENDS);
  assert.deepEqual(rv.simUnrunnable, []);
  // creatureRepipe was only re-enveloped: still the pre-stamp specimen — absent is lawful, reads as all-JS
  const cr = perfs.creatureRepipe;
  assert.equal(cr.simLaw, undefined, 'creatureRepipe was recorded before the stamp');
  const cv = verifyPerformance(cr);
  assert.equal(cv.ok, true, 'creatureRepipe verifies');
  assert.equal(cv.simLaw, 'js-exact');
  assert.deepEqual(cv.simBackends, DEFAULT_SIM_BACKENDS);
  assert.deepEqual(cv.simUnrunnable, []);
});

await ok('C: the file door is fail-closed', () => {
  // replayGate is a stamped fixture now (group B): strip its stamp so the lone-key cases below stay lone-key
  const { simLaw: _stampedLaw, simBackends: _stampedBackends, ...base } = perfs.replayGate;
  const bad = (patch, re) =>
    assert.throws(
      () => checkPerformance({ ...base, ...patch }),
      (e) => e instanceof PerformanceFileError && re.test(e.message),
    );
  bad({ simLaw: 'js-exact' }, /come together/);
  bad({ simBackends: DEFAULT_SIM_BACKENDS }, /come together/);
  bad({ simLaw: 'js-exact', simBackends: { ...DEFAULT_SIM_BACKENDS, culture: 'nope' } }, /not a known backend/);
  bad({ simLaw: 'decisions-exact', simBackends: DEFAULT_SIM_BACKENDS }, /does not match/);
  checkPerformance({ ...base, ...currentSimStamp() }); // a well-formed stamp passes
});

await ok(
  'D: a gpu.gs.v1 take parses, verifies, and reports itself runnable (its field is a recorded input — K1 4c)',
  () => {
    const stamp = currentSimStamp({ ...DEFAULT_SIM_BACKENDS, fluid: 'gpu.gs.v1' });
    const p = { ...perfs.replayGate, ...stamp };
    checkPerformance(p);
    const v = verifyPerformance(p);
    assert.equal(v.simLaw, 'decisions-exact');
    assert.deepEqual(v.simUnrunnable, [], 'every known backend replays here; the unrunnable report is pinned in A');
    assert.equal(v.ok, true, 'the decision chain still verifies — nothing here re-ran the fluid on another backend');
  },
);

// K3 slice 2c/2d (Matt, 2026-11-16: optional key) — `contacts` is an OPTIONAL simBackends key.
await ok(
  'E: the optional contacts key — absent = the JS-era header unchanged; present validates, implies decisions-exact, replays',
  async () => {
    // absent: the stamp is byte-for-byte what it was
    const plain = currentSimStamp();
    assert.deepEqual(Object.keys(plain.simBackends), ['fluid', 'culture', 'swarm']);
    assert.equal(plain.simLaw, 'js-exact');
    assert.deepEqual([...OPTIONAL_SIM_KERNELS], ['contacts']);
    // present, GPU: decisions-exact, validates, round-trips, runnable (its list is the recorded input.dishContactStamps)
    const gc = currentSimStamp({ ...DEFAULT_SIM_BACKENDS, contacts: 'gpu.contacts.v1' });
    assert.equal(gc.simLaw, 'decisions-exact');
    assert.equal(gc.simBackends.contacts, 'gpu.contacts.v1');
    assert.deepEqual(checkSimStamp(gc.simLaw, gc.simBackends), gc);
    assert.deepEqual(unrunnableSimBackends(gc.simBackends), []);
    // present, JS: still js-exact
    const jc = currentSimStamp({ ...DEFAULT_SIM_BACKENDS, contacts: 'js.contacts.v1' });
    assert.equal(jc.simLaw, 'js-exact');
    assert.deepEqual(checkSimStamp(jc.simLaw, jc.simBackends), jc);
    // fail closed: an unknown contacts backend, an unknown extra key, a missing required key
    assert.throws(
      () => checkSimStamp('js-exact', { ...DEFAULT_SIM_BACKENDS, contacts: 'nope' }),
      /not a known backend/,
    );
    assert.throws(() => checkSimStamp('js-exact', { ...DEFAULT_SIM_BACKENDS, grid: 'js.x.v1' }), /must name/);
    const { fluid: _f, ...noFluid } = DEFAULT_SIM_BACKENDS;
    assert.throws(() => checkSimStamp('js-exact', noFluid), /must name/);
    assert.deepEqual(unrunnableSimBackends({ ...DEFAULT_SIM_BACKENDS, contacts: 'warp.9' }), ['contacts']);
    // the recorder stamps it exactly when a frame carried a contact list
    const stamps = { nb: 4, a: Uint16Array.of(0), b: Uint16Array.of(2) };
    const rec = (withStamps) => {
      const r = createPerformanceRecorder();
      r.onInput({ loopTimeMs: 0, ...(withStamps ? { dishContactStamps: stamps } : {}) });
      r.onOutput({ layers: [] });
      return r.finish();
    };
    const g = rec(true);
    assert.equal(g.simBackends.contacts, 'gpu.contacts.v1');
    assert.equal(g.simLaw, 'decisions-exact');
    assert.equal(checkPerformance(JSON.parse(JSON.stringify(g))).simBackends.contacts, 'gpu.contacts.v1');
    const j = rec(false);
    assert.equal('contacts' in j.simBackends, false, 'no GPU contact list = the unchanged all-JS header');
    assert.equal(j.simLaw, 'js-exact');
  },
);

// K3 swarm takeover (#2188) — the swarm backend may now be 'gpu.swarm.v1': a take whose frames carried the swarmGpu marker.
await ok(
  'F: the swarm takeover stamp — gpu.swarm.v1 is known, decisions-exact, stamped exactly when a frame carried the marker',
  async () => {
    const gs = currentSimStamp({ ...DEFAULT_SIM_BACKENDS, swarm: 'gpu.swarm.v1' });
    assert.equal(gs.simLaw, 'decisions-exact');
    assert.deepEqual(checkSimStamp(gs.simLaw, gs.simBackends), gs);
    assert.deepEqual(
      unrunnableSimBackends(gs.simBackends),
      [],
      "a take that names it still replays here (the JS swarm runs; sim outcomes are the device's own)",
    );
    const rec = (marker) => {
      const r = createPerformanceRecorder();
      r.onInput({ loopTimeMs: 0, ...(marker ? { swarmGpu: 1 } : {}) });
      r.onOutput({ layers: [] });
      return r.finish();
    };
    const g = rec(true);
    assert.equal(g.simBackends.swarm, 'gpu.swarm.v1');
    assert.equal(g.simLaw, 'decisions-exact');
    assert.equal(checkPerformance(JSON.parse(JSON.stringify(g))).simBackends.swarm, 'gpu.swarm.v1');
    const j = rec(false);
    assert.equal(j.simBackends.swarm, 'js.swarm.v1', 'no marker = the unchanged all-JS header');
    assert.equal(j.simLaw, 'js-exact');
  },
);

console.log(`simBackends.selfcheck: OK (${n} groups) — K1 slice 1 #2186`);
