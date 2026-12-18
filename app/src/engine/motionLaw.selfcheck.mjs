// node src/engine/motionLaw.selfcheck.mjs
// teamLab TL1.1 (#2732, epic #2717, slice #2718) — the motion law's shared source + its stamp, NO behaviour change.
//
//   A  the table: versions, lawFor, deep-frozen, one shape across versions, v1 inside the spec's bounds (provisional)
//   B  v0 IS TODAY: every v0 row equals the constant it was taken from, read from its own source (an export where the
//      source exports it, the literal in the source text where it does not — particles.js and the liveResolve.mjs
//      squeeze are one-writer files this slice does not touch)
//   C  the ease is the house smootherstep, bit for bit (kernel morphEase = paletteMix mixEase = tintWash smootherstep)
//   D  clampSpeed / easeTransition / the stamp doors
//   E  NO BEHAVIOUR CHANGE, take side: the live law is v0; a default take carries no motionLaw key and is the same
//      bytes as an explicit-v0 take; the standing v4 fixtures load, verify, and re-record through a fresh resolver
//      onto their own committed checkpoints — unstamped AND law-stamped (the stamp is outside the frame hash)
//   F  NO BEHAVIOUR CHANGE, project side: a v0 project serializes and parses with no motionLaw key; a v1 stamp
//      round-trips; a malformed one is dropped and counted as a repair
//   G  nothing performs the law yet: the only runtime importers are the two stamp writers and the take contract
import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MOTION_LAW_VERSION,
  LIVE_MOTION_LAW,
  MOTION_LAW_VERSIONS,
  SPEED_CLASSES,
  isMotionLawVersion,
  lawFor,
  clampSpeed,
  easeTransition,
  motionLawStamp,
  checkMotionLawStamp,
  sanitizeMotionLawStamp,
} from './motionLaw.mjs';
import { morphEase } from './kernel/easing.mjs';
import { mixEase, MIX_MIN } from '../gl/paletteMix.mjs';
import { smootherstep } from '../gl/tintWash.mjs';
import { BEAT_GLITCH_CEILING_S } from '../gl/beatClock.mjs';
import { SWARM_CORE_CLOUD } from '../gl/swarmSim.mjs';
import { CULTURE_SWARM_PARAMS } from './cultureSwarm.mjs';
import { BEAST_ROAM } from './beastRoam.js';
import { BEAST } from './beastBuilder.js';
import { LINKAGE_CRANK_HZ } from './beastRig.js';
import { PARAM_SPEC } from '../data/layout-modes.js';
import {
  createPerformanceRecorder,
  checkPerformance,
  verifyPerformance,
  packPerformance,
  unpackPerformance,
} from '../gl/performanceFile.mjs';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { replayInputs } from './kernel/replay/inputLog.js';
import { serializeProject, parseProject, DOC_FIELD_CLASS } from '../state/projectDocument.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..');
const read = (rel) => readFileSync(join(SRC, rel), 'utf8');
const num = (src, re, what) => {
  const m = re.exec(src);
  assert.ok(m, `${what}: literal found in its source`);
  return Number(m[1]);
};

let passed = 0;
async function ok(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('motionLaw.selfcheck');

const V0 = lawFor(0);
const V1 = lawFor(1);

// ── A ────────────────────────────────────────────────────────────────────────────────────────────────────────────
await ok('A1 versions: v2 is the newest defined law (#2868), v0 is absent, unknown versions throw', () => {
  assert.strictEqual(MOTION_LAW_VERSION, 2);
  assert.deepStrictEqual([...MOTION_LAW_VERSIONS], [0, 1, 2]);
  assert.strictEqual(lawFor(undefined), V0, 'absent (undefined) is v0');
  assert.strictEqual(lawFor(null), V0, 'absent (null) is v0');
  assert.strictEqual(V0.version, 0);
  assert.strictEqual(V1.version, 1);
  assert.strictEqual(lawFor(MOTION_LAW_VERSION).version, 2); // #2868
  for (const bad of [3, -1, 0.5, '1', NaN, Infinity, true, {}, []]) {
    assert.throws(() => lawFor(bad), /not a known law version/, `lawFor(${String(bad)}) throws`);
    assert.strictEqual(isMotionLawVersion(bad), false);
  }
});

await ok('A2 every table is deep-frozen and every version has the same shape', () => {
  const shape = (o, p = '') =>
    Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? shape(v, `${p}${k}.`) : [`${p}${k}`]));
  const deepFrozen = (o) =>
    Object.isFrozen(o) && Object.values(o).every((v) => !v || typeof v !== 'object' || deepFrozen(v));
  for (const v of MOTION_LAW_VERSIONS) assert.ok(deepFrozen(lawFor(v)), `v${v} is deep-frozen`);
  assert.deepStrictEqual(shape(V1), shape(V0), 'v1 has exactly v0’s rows');
  assert.deepStrictEqual(Object.keys(V0.speed), [...SPEED_CLASSES], 'the speed table is the clampSpeed vocabulary');
});

await ok('A3 v1 (provisional) is inside the spec: floors everything, ceilings ≤ 0.6× today, never freezes', () => {
  assert.ok(V1.mixFloorBeats >= 1 && V1.squeezeFloorBeats >= 1, 'MIX and squeeze floor at one beat (R1)');
  assert.strictEqual(V1.glitchCeilingSeconds, 0, 'no beat length writes a hard cut under v1');
  assert.ok(V1.relaxBeats > 0 && V1.driftFloor > 0 && V1.driftFloor < 1, 'cut 6 relaxes to a drift, never to zero');
  for (const k of SPEED_CLASSES)
    assert.ok(V1.speed[k] > 0 && V1.speed[k] <= 0.6 * V0.speed[k] + 1e-12, `speed.${k} ≤ 0.6× today`);
  for (const k of Object.keys(V0.turn))
    assert.ok(V1.turn[k] > 0 && V1.turn[k] <= 0.6 * V0.turn[k] + 1e-12, `turn.${k} ≤ 0.6× today`);
});

// ── B ────────────────────────────────────────────────────────────────────────────────────────────────────────────
await ok('B1 v0 speed + turn ceilings are today’s constants, read from their sources', () => {
  // TL1.3 (#2734) moved particles.js's three constants (MAX_SPEED_CLOUD 8.0, MAX_SPEED_MOTH 1.65, MAX_TURN_DEG_PER_SEC
  // 600 — Spine C #389) into this table: the v0 rows are those numbers, and particles.js now reads the law's rows.
  const particles = read('engine/particles.js');
  assert.deepStrictEqual([V0.speed.cloud, V0.speed.moth, V0.turn.degPerSec], [8.0, 1.65, 600]);
  assert.ok(/law\.speed\.moth : law\.speed\.cloud/.test(particles), 'particles.js reads the speed rows');
  assert.ok(/law\.turn\.degPerSec \* dtSec/.test(particles), 'particles.js reads the turn row');
  assert.strictEqual(V0.speed.swarm, SWARM_CORE_CLOUD.maxSpeed, 'swarmSim.mjs u_maxSpeed');
  assert.strictEqual(V0.speed.cultureSwarm, CULTURE_SWARM_PARAMS.maxSpeed, 'cultureSwarm.mjs maxSpeed');
  assert.strictEqual(V0.speed.kinemeRate, PARAM_SPEC.kinemeRate.max, 'layout-modes.js kinemeRate.max');
  assert.strictEqual(V0.speed.beastCrankHz, BEAST.crankHz, 'beastBuilder.js BEAST.crankHz');
  assert.strictEqual(V0.speed.beastCrankHz, LINKAGE_CRANK_HZ, 'beastRig.js LINKAGE_CRANK_HZ');
  assert.strictEqual(V0.turn.beastTurnGain, BEAST_ROAM.turnGain, 'beastRoam.js BEAST_ROAM.turnGain');
});

await ok(
  'B2 v0 transitions are today’s: MIX 0 hard-cuts, BEAT’s glitch ceiling, the ×0.65 / 0.5 squeeze, cut 6 freezes',
  () => {
    assert.strictEqual(V0.mixFloorSeconds, MIX_MIN, 'paletteMix.mjs MIX_MIN (0 = a hard cut)');
    assert.strictEqual(V0.mixFloorBeats, 0);
    assert.strictEqual(V0.glitchCeilingSeconds, BEAT_GLITCH_CEILING_S, 'beatClock.mjs BEAT_GLITCH_CEILING_S');
    // TL1.2 (#2733) moved the #951 squeeze literals (0.5 / 0.65) into the law: the resolver now reads law.squeeze.*
    // for v0 and v1 alike, so the table IS the source. Pin the read and the values #951 shipped.
    const resolve = read('gl/liveResolve.mjs');
    assert.ok(
      /Math\.max\(law\.squeeze\.floor, \(inFlight\.squeeze \|\| 1\) \* law\.squeeze\.factor\)/.test(resolve),
      'the item-morph squeeze reads the law’s rows',
    );
    assert.strictEqual(V0.squeeze.floor, 0.5, 'squeeze floor (#951)');
    assert.strictEqual(V0.squeeze.factor, 0.65, 'squeeze factor (#951)');
    assert.strictEqual(V0.squeezeFloorBeats, 0, 'no absolute floor today');
    assert.ok(/cut 6: freeze motion via slowRender/.test(read('hooks/governorCuts.js')), 'cut 6 still freezes');
    assert.strictEqual(V0.relaxBeats, 0);
    assert.strictEqual(V0.driftFloor, 0);
  },
);

// ── C ────────────────────────────────────────────────────────────────────────────────────────────────────────────
await ok('C1 the ease is one curve: kernel morphEase = paletteMix mixEase = tintWash smootherstep, bit for bit', () => {
  const same = (a, b) => Object.is(a, b);
  for (let i = -500; i <= 10500; i++) {
    const t = i / 10000;
    for (const law of [V0, V1]) {
      const e = easeTransition(t, law);
      assert.ok(same(e, morphEase(t)) && same(e, mixEase(t)) && same(e, smootherstep(t)), `t=${t}`);
    }
  }
  assert.strictEqual(easeTransition(0), 0);
  assert.strictEqual(easeTransition(1), 1);
  assert.throws(() => easeTransition(0.5, { ease: 'linear' }), /unknown ease/);
});

// ── D ────────────────────────────────────────────────────────────────────────────────────────────────────────────
await ok(
  'D1 clampSpeed caps magnitude per class, keeps sign, passes in-range values exactly, refuses unknown classes',
  () => {
    for (const law of [V0, V1])
      for (const k of SPEED_CLASSES) {
        const cap = law.speed[k];
        assert.strictEqual(clampSpeed(k, cap * 2, law), cap);
        assert.strictEqual(clampSpeed(k, -cap * 2, law), -cap);
        assert.strictEqual(clampSpeed(k, cap * 0.37, law), cap * 0.37);
        assert.strictEqual(clampSpeed(k, 0, law), 0);
      }
    assert.strictEqual(clampSpeed('cloud', 7.99, V0), 7.99, 'v0: 7.99 < 8 passes');
    assert.strictEqual(clampSpeed('cloud', 9, V0), 8);
    assert.strictEqual(
      clampSpeed('cloud', 9),
      V1.speed.cloud,
      'default law = the live law (v2 since #2868: v1’s ceilings)',
    );
    assert.throws(() => clampSpeed('koi', 1), /unknown speed class/);
  },
);

await ok('D2 the stamp doors: v0 writes nothing; the take door is fail-closed; the project door sanitizes', () => {
  assert.deepStrictEqual(motionLawStamp(), { motionLaw: 2 }, 'the live law (v2 since #2868) stamps itself');
  assert.deepStrictEqual(motionLawStamp(2), { motionLaw: 2 });
  assert.deepStrictEqual(motionLawStamp(0), {});
  assert.deepStrictEqual(motionLawStamp(1), { motionLaw: 1 });
  assert.throws(() => motionLawStamp(7), /not a known law version/);
  assert.strictEqual(checkMotionLawStamp(undefined), 0, 'absent = v0');
  assert.strictEqual(checkMotionLawStamp(0), 0);
  assert.strictEqual(checkMotionLawStamp(1), 1);
  assert.strictEqual(checkMotionLawStamp(2), 2); // #2868
  for (const bad of [null, 3, -1, 1.5, '1', true])
    assert.throws(() => checkMotionLawStamp(bad), /not a known law version/);
  assert.strictEqual(sanitizeMotionLawStamp(1), 1);
  assert.strictEqual(sanitizeMotionLawStamp(0), 0);
  assert.strictEqual(sanitizeMotionLawStamp(2), 2); // #2868
  for (const bad of [undefined, null, 3, '1', -1]) assert.strictEqual(sanitizeMotionLawStamp(bad), null);
});

// ── E ────────────────────────────────────────────────────────────────────────────────────────────────────────────
await ok('E0 #2868: v2 is v1 exactly but for its version and liveMorph; only v2 keeps the live stage plain', () => {
  const { version: a, liveMorph: am, ...v2 } = lawFor(2);
  const { version: b, liveMorph: bm, ...v1 } = lawFor(1);
  assert.deepStrictEqual(v2, v1);
  assert.deepStrictEqual([a, am, b, bm, lawFor(0).liveMorph], [2, false, 1, true, true]);
  assert.ok(Object.isFrozen(lawFor(2)) && Object.isFrozen(lawFor(2).speed));
});
await ok(
  'E1 the stage runs law v2 since #2868 (v1 since TL1.2); v0 stays the law an unstamped take replays under',
  () => {
    assert.strictEqual(LIVE_MOTION_LAW, 2, '#2868 moved the live law to v2');
    assert.strictEqual(lawFor(undefined), V0);
  },
);

/** Record a take's own inputs through a FRESH resolver, as the live loop does: onInput, resolve, onOutput. */
function rerecord(perf, opts) {
  // TL1.2 (#2733) — the standing fixtures are v0 takes: re-record them under their own law (v0), as verify does
  const resolver = createLiveResolver({ motionLaw: 0 });
  const rec = createPerformanceRecorder({ checkpointEvery: perf.checkpointEvery, ...opts });
  try {
    for (const input of replayInputs(perf.inputs)) {
      rec.onInput(input);
      rec.onOutput(resolver.resolveLayers(input));
    }
  } finally {
    resolver.dispose();
  }
  return rec.finish();
}

const FIXTURES = readdirSync(join(SRC, 'gl/fixtures'))
  .filter((f) => f.endsWith('.kcperf'))
  .sort();

await ok('E2 the standing v4 takes load and replay byte-identical; their missing stamp reads as v0', async () => {
  assert.ok(FIXTURES.length >= 2, `standing fixtures found (${FIXTURES.join(', ')})`);
  for (const f of FIXTURES) {
    const perf = await unpackPerformance(new Uint8Array(readFileSync(join(SRC, 'gl/fixtures', f))));
    assert.strictEqual(perf.version, 4, `${f} is a v4 take`);
    assert.ok(!('motionLaw' in perf), `${f} predates the stamp`);
    assert.strictEqual(checkMotionLawStamp(perf.motionLaw), 0, `${f} reads as law v0`);
    const r = verifyPerformance(perf);
    assert.ok(r.ok && r.checked === perf.checkpoints.length, `${f} replays onto every checkpoint (${r.checked})`);
    // pack → unpack is the identity on the stamp-free file: the doors changed nothing about how it is stored
    const again = await unpackPerformance(await packPerformance(perf));
    assert.strictEqual(JSON.stringify(again), JSON.stringify(perf), `${f} round-trips byte-identical`);
  }
});

await ok(
  'E3 re-recorded through the branch’s recorder, each take lands on its own committed checkpoints — stamped or not',
  async () => {
    for (const f of FIXTURES) {
      const perf = await unpackPerformance(new Uint8Array(readFileSync(join(SRC, 'gl/fixtures', f))));
      if (perf.initialState) continue; // a mid-session take needs its snapshot; none stands today
      const plain = rerecord(perf, { motionLaw: 0 });
      const zero = rerecord(perf, { motionLaw: 0 });
      const lawed = rerecord(perf, { motionLaw: MOTION_LAW_VERSION });
      assert.deepStrictEqual(plain.checkpoints, perf.checkpoints, `${f}: identical outputs, every checkpoint`);
      assert.deepStrictEqual(lawed.checkpoints, perf.checkpoints, `${f}: the law stamp is outside the frame hash`);
      assert.ok(!('motionLaw' in plain), `${f}: a v0 take carries no motionLaw key`);
      assert.strictEqual(JSON.stringify(zero), JSON.stringify(plain), `${f}: an explicit v0 take is the same bytes`);
      // a default recorder stamps the live law (v1 since TL1.2) — the stamp a live take carries
      assert.strictEqual(rerecord(perf, {}).motionLaw, LIVE_MOTION_LAW, `${f}: a default take carries the live law`);
      assert.strictEqual(lawed.motionLaw, MOTION_LAW_VERSION, `${f}: a law-stamped take carries the stamp`);
      const { motionLaw, ...rest } = lawed;
      assert.strictEqual(motionLaw, 2); // #2868: new takes stamp v2
      assert.strictEqual(JSON.stringify(rest), JSON.stringify(plain), `${f}: the stamp is the ONLY difference`);
      // the take's own content equals the committed file's (format-era notes — machineKeys, simLaw, kernelVersion —
      // are the recording build's, and a fixture older than a later note simply differs there)
      for (const k of ['frames', 'truncated', 'checkpointEvery', 'checkpoints', 'inputs'])
        assert.strictEqual(JSON.stringify(plain[k]), JSON.stringify(perf[k]), `${f}: ${k} identical`);
    }
  },
);

await ok(
  'E4 a stamped take passes the door, packs and verifies; a malformed stamp is refused fail-closed',
  async () => {
    const perf = await unpackPerformance(new Uint8Array(readFileSync(join(SRC, 'gl/fixtures', FIXTURES[0]))));
    const stamped = { ...perf, motionLaw: 1 };
    assert.strictEqual(checkPerformance(stamped), stamped);
    const back = await unpackPerformance(await packPerformance(stamped));
    assert.strictEqual(back.motionLaw, 1, 'the stamp survives the stored form');
    assert.ok(verifyPerformance(back).ok, 'a stamped take verifies (the stamp is a note)');
    assert.doesNotThrow(() => checkPerformance({ ...perf, motionLaw: 0 }), 'an explicit v0 is lawful');
    assert.doesNotThrow(() => checkPerformance({ ...perf, motionLaw: 2 }), '#2868: v2 is lawful');
    for (const bad of [3, -1, '1', 1.5, null])
      assert.throws(
        () => checkPerformance({ ...perf, motionLaw: bad }),
        /\[performance\] motionLaw/,
        `motionLaw ${bad}`,
      );
  },
);

// ── F ────────────────────────────────────────────────────────────────────────────────────────────────────────────
await ok(
  'F1 project: this build stamps the live law (v2 since #2868); an unstamped project reads as v0; a malformed stamp is a repair',
  () => {
    assert.strictEqual(DOC_FIELD_CLASS.motionLaw, 'scene', 'the field is classed (Choice for Matt: scene vs rig)');
    const blank = parseProject({ version: 1, seed: 42 });
    assert.ok(blank.ok);
    assert.ok(!('motionLaw' in blank.doc), 'an unstamped project parses with no key');
    const doc = serializeProject({ ...blank.doc, enabledAssets: blank.doc.enabledAssets });
    assert.strictEqual(doc.motionLaw, LIVE_MOTION_LAW, 'TL1.2: a project saved by this build carries the live law');
    const re = parseProject(JSON.parse(JSON.stringify(doc)));
    assert.strictEqual(JSON.stringify(serializeProject(re.doc)), JSON.stringify(doc), 'save → load → save is stable');
    assert.ok(!('motionLaw' in parseProject({ version: 1, seed: 42, motionLaw: 0 }).doc), 'an explicit v0 adds no key');
    const v1 = parseProject({ version: 1, seed: 42, motionLaw: 1 });
    assert.strictEqual(v1.doc.motionLaw, 1, 'a v1 stamp is kept');
    assert.strictEqual(v1.sanitized, blank.sanitized, 'a lawful stamp is not a repair');
    assert.strictEqual(
      parseProject({ version: 1, seed: 42, motionLaw: 2 }).doc.motionLaw,
      2,
      '#2868: a v2 stamp is kept',
    );
    for (const bad of [3, '1', -1, 1.5, null]) {
      const r = parseProject({ version: 1, seed: 42, motionLaw: bad });
      assert.ok(r.ok, `motionLaw ${bad}: the project still loads`);
      assert.ok(!('motionLaw' in r.doc), `motionLaw ${bad}: dropped (reads as v0)`);
      assert.strictEqual(r.sanitized, blank.sanitized + 1, `motionLaw ${bad}: counted as a repair`);
    }
  },
);

// ── G ────────────────────────────────────────────────────────────────────────────────────────────────────────────
await ok(
  'G1 the law’s runtime readers are exactly the stamp writers, the take contract and TL1.2’s transition sites',
  () => {
    const walk = (dir) =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(join(dir, e.name)) : /\.(m?js|jsx)$/.test(e.name) ? [join(dir, e.name)] : [],
      );
    const importers = walk(SRC)
      .filter((p) => !/\.selfcheck\.mjs$/.test(p))
      .filter((p) => /from '[^']*motionLaw\.mjs'/.test(readFileSync(p, 'utf8')))
      .map((p) => relative(SRC, p).replaceAll('\\', '/'))
      .sort();
    // TL1.2 (#2733) added the transition sites: the resolver (item morph), the MIX/BEAT store floor (paletteMix's
    // lawStoredMixSeconds, and the BEAT clock), playback (a take's own law per frame) and the retro ring's stamp.
    // TL1.3 (#2734) added the ceilings: particles.js (cloud/moth speed, turn), the GPU swarm host (u_maxSpeed), the
    // CULTURE world, its GPU mirror and the live hook that births it, creatureRig (the beast roam; the scene contract only
    // passes the doc's law through) and the renderer's kineme clock. TL1.4 (#2735) added the governor relax: engine/governorRelax.mjs (the curve) and hooks/governorCuts.js (cut 6's copy).
    assert.deepStrictEqual(importers, [
      'engine/creatureRig.js',
      'engine/cultureWorld.mjs',
      'engine/governorRelax.mjs',
      'engine/lifecycle.mjs', // TL3.1 (#2739): the lifecycle record's progress ease (pure, not wired)
      'engine/particles.js',
      'gl/cultureSwarmHost.mjs',
      'gl/gpuSwarmHost.mjs',
      'gl/kinemeRateAudio.mjs',
      'gl/liveResolve.mjs',
      'gl/paletteMix.mjs',
      'gl/performanceFile.mjs',
      'gl/playback.mjs',
      'gl/retroCapture.mjs',
      'gl/takeManifest.mjs',
      'gl/tintWash.mjs', // TL5.2 (#2747): the WASH spans and rank law (the live loop calls the wash, never reads the law itself)
      'hooks/governorCuts.js',
      'hooks/useCultureWorld.js',
      'state/projectDocument.js',
      'state/slices/layoutSlice.js', // the BEAT clock; both MIX setters floor through paletteMix.lawStoredMixSeconds
    ]);
  },
);

console.log(`motionLaw.selfcheck: ${passed} checks passed`);
