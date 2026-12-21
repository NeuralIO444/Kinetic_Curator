// gl/takeManifest.selfcheck.mjs — #2444 migration step 3: the take contract manifest + the law pin.
//
// Pins the slice's contract (inventory §3.1 + §0's contract minimum; #2444 spec rulings 3–4,
// 2026-11-29), in the shape #2461 slice 4 set for the persona surface and steps 1–2 repeated:
//   A  the format is the ONE contract format (kc-surface-contract/1, imported from its
//      definition site — never re-typed) and the surface stamps the take format's own
//      version (kc-performance/4, from PERFORMANCE_FORMAT / PERFORMANCE_VERSION)
//   B  DRIFT: the committed contract file is byte-identical to a fresh generation — a format
//      change without regeneration fails here (#2444 ruling 4)
//   C  coverage: the sections stated are exactly the registry parsed from
//      PerformanceButton.jsx (names, factories, order), joined both ways to their record
//      modules; the core fields stated are exactly the key universe four recorder runs
//      produce (plain / world-stamped / initialState / motion-law-stamped / draw-law-stamped), and every key in both fixtures is
//      accounted for; the fixture list is the fixtures directory
//   D  the contract minimum: every Act with invocation + typed input + output + failure
//      modes; every Query with a typed output; Verify readback stated, naming verify:take
//   E  the schemas state the surface's own values — header values equal the format modules'
//      constants AND a fresh finish()'s values; section versions equal the record modules'
//      named exports; the Verify CLI's command is package.json's verbatim, its --json keys
//      are the keys it actually prints on the gate fixture, and verifyPerformance's answer
//      keys are the keys it actually returns
//   F  description only (#2444 ruling 3): no grant-shaped data anywhere in the manifest, and
//      the generator reads only the format modules, the record modules and the registry
//      source — it is not a call path into the instrument
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOTION_LAW_VERSION } from '../engine/motionLaw.mjs';
import { SURFACE_CONTRACT_FORMAT } from '../personas/personaManifest.mjs';
import {
  ATTACHED_SOURCES,
  SECTION_SOURCES,
  TAKE_CONTRACT_FILE,
  TAKE_MANIFEST_SURFACE_ID,
  TAKE_REGISTRY_SOURCE,
  buildTakeManifest,
  parseSectionRegistry,
  serializeTakeManifest,
} from './takeManifest.mjs';
import {
  CHECKPOINT_EVERY,
  MACHINE_KEYS,
  MAX_FRAMES,
  PERFORMANCE_FORMAT,
  PERFORMANCE_VERSION,
  createHashChain,
  createPerformanceRecorder,
  unpackPerformance,
  verifyPerformance,
} from './performanceFile.mjs';
import { createLiveResolver } from './liveResolve.mjs';
import { INPUT_LOG_VERSION } from '../engine/kernel/replay/inputLog.js';
import { KERNEL_VERSION } from '../engine/kernel/version.js';
import {
  DEFAULT_SIM_BACKENDS,
  KNOWN_SIM_BACKENDS,
  OPTIONAL_SIM_KERNELS,
  RUNNABLE_SIM_BACKENDS,
  SIM_KERNELS,
} from '../engine/kernel/simBackends.js';
import { HOUSE_WORLD } from '../data/world.js';
import { RECAP_VERSION } from '../curator/megamindRecap.mjs';

let passed = 0;
const ok = (name, fn) => {
  const r = fn();
  if (r && typeof r.then === 'function')
    return r.then(() => {
      passed++;
      console.log(`  ✓ ${name}`);
    });
  passed++;
  console.log(`  ✓ ${name}`);
};
console.log('takeManifest.selfcheck');

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..');
const APP = join(SRC, '..');
const MANIFEST = buildTakeManifest();
const REGISTRY = parseSectionRegistry(readFileSync(join(SRC, TAKE_REGISTRY_SOURCE), 'utf8'));
const json = (v) => JSON.parse(JSON.stringify(v));

// ── A · the format ───────────────────────────────────────────────────────────────────
await ok('A1 one contract format, the surface stamps the take format’s own version, description only', () => {
  assert.equal(MANIFEST.format, SURFACE_CONTRACT_FORMAT);
  assert.equal(MANIFEST.format, 'kc-surface-contract/1');
  assert.equal(MANIFEST.surface.id, TAKE_MANIFEST_SURFACE_ID);
  assert.equal(MANIFEST.surface.id, 'take');
  assert.equal(MANIFEST.surface.version, `${PERFORMANCE_FORMAT}/${PERFORMANCE_VERSION}`);
  assert.equal(MANIFEST.surface.version, 'kc-performance/4', 'the surface version is the format’s own stamp');
  assert.deepEqual(MANIFEST.surface.versions.format, { name: PERFORMANCE_FORMAT, version: PERFORMANCE_VERSION });
  assert.equal(MANIFEST.surface.file.extension, '.kcperf');
  assert.equal(MANIFEST.surface.descriptionOnly, true);
  assert.match(MANIFEST.surface.effect, /grants nothing/);
});

// ── B · drift ────────────────────────────────────────────────────────────────────────
await ok('B1 the committed contract is byte-identical to a fresh generation', () => {
  const committed = readFileSync(join(SRC, TAKE_CONTRACT_FILE), 'utf8');
  assert.equal(committed, serializeTakeManifest(), 'format drift: regenerate with scripts/writeTakeManifest.mjs');
  assert.deepEqual(JSON.parse(committed), MANIFEST, 'the committed file parses to the generated manifest');
});

await ok('B2 generation is deterministic: two generations are the same bytes', () => {
  assert.equal(serializeTakeManifest(), serializeTakeManifest());
});

// ── C · coverage ─────────────────────────────────────────────────────────────────────
await ok('C1 Discover states every registry section exactly once, in registry order, joined both ways', () => {
  const stated = MANIFEST.discover.subSurfaces.filter((s) => s.kind === 'section');
  assert.deepEqual(
    stated.map((s) => s.name),
    REGISTRY.map((r) => r.name),
    'stated sections are the parsed registry, in order, none dropped, none invented',
  );
  assert.deepEqual(
    stated.map((s) => s.factory),
    REGISTRY.map((r) => r.factory),
    'factories as registered',
  );
  assert.deepEqual(
    Object.keys(SECTION_SOURCES),
    REGISTRY.map((r) => r.name),
    'the join covers exactly the registry — a new section without a join entry fails here',
  );
  for (const s of stated) {
    const src = SECTION_SOURCES[s.name];
    assert.equal(s.record.module, src.module, `${s.name}: record module as joined`);
    assert.equal(s.record.versionExport, src.versionExport, `${s.name}: version export as joined`);
    assert.ok(s.note && s.note.length > 0, `${s.name}: section states what it carries`);
  }
  const attached = MANIFEST.discover.subSurfaces.filter((s) => s.kind === 'attached');
  assert.deepEqual(
    attached.map((s) => s.name),
    Object.keys(ATTACHED_SOURCES),
    'the attached records are stated once each',
  );
});

await ok('C2 the stated core fields are exactly the key universe the recorder itself produces', async () => {
  const finishKeys = (opts) => {
    const r = createPerformanceRecorder(opts);
    r.onInput({ seed: 1 });
    r.onOutput({});
    return Object.keys(r.finish());
  };
  const plain = finishKeys({ motionLaw: 0, drawLaw: 0, clockLaw: 0, garden: 0 }); // TL1.2 (#2733) / DO1 (#2895): a law-0 baseline (both live laws stamp)
  const world = finishKeys({ world: HOUSE_WORLD });
  const law = finishKeys({ motionLaw: MOTION_LAW_VERSION }); // teamLab TL1.1 (#2732) — the motion-law stamp
  const film = finishKeys({ film: true }); // #2794 — the FILM render-law stamp
  assert.ok(film.includes('film') && !plain.includes('film'), 'film is optional: only a stamped finish has it');
  const dither = finishKeys({ dither: 'stbn' }); // #2795 — the STBN dither stamp joins the key universe
  assert.ok(
    dither.includes('dither') && !plain.includes('dither'),
    'dither is optional: only an stbn-stamped finish has it',
  );
  assert.ok(
    law.includes('motionLaw') && !plain.includes('motionLaw'),
    'motionLaw is optional: only a stamped finish has it',
  );
  const resolver = createLiveResolver();
  let mid;
  try {
    mid = finishKeys({
      initialState: { atFrame: 0, chainSeed: createHashChain().value(), snapshot: resolver.snapshotState() },
    });
  } finally {
    resolver.dispose();
  }
  // teamLab TL5.2 (#2747) — the colour-mode stamp: optional, present only on a WASH / INJECT finish.
  const wash = finishKeys({ colorMode: 'WASH' });
  assert.ok(
    wash.includes('colorMode') && !plain.includes('colorMode'),
    'colorMode is optional: only a stamped finish has it',
  );
  // WEAVE DO0 (#2894) — the draw-law stamp: optional, present only on a law-1 finish (the live law stays 0 until DO1).
  const draw = finishKeys({ drawLaw: 1 });
  assert.ok(
    draw.includes('drawLaw') && !plain.includes('drawLaw'),
    'drawLaw is optional: only a stamped finish has it',
  );
  // Beat clock BC2c (#2814) — the clock-law stamp: optional, present only on a law-1 finish (the live law since BC2c).
  const clock = finishKeys({ clockLaw: 1 });
  assert.ok(
    clock.includes('clockLaw') && !plain.includes('clockLaw'),
    'clockLaw is optional: only a stamped finish has it',
  );
  // GARDEN GD1 (#2837) — the garden stamp: optional, present only on a law-1+ finish (the live law since GD1).
  const gardenKeys = finishKeys({ garden: 1 });
  assert.ok(
    gardenKeys.includes('garden') && !plain.includes('garden'),
    'garden is optional: only a stamped finish has it',
  );
  const universe = [
    ...new Set([...plain, ...world, ...mid, ...law, ...film, ...dither, ...wash, ...draw, ...clock, ...gardenKeys]),
  ];
  const fields = MANIFEST.discover.header.fields;
  assert.deepEqual(
    fields.map((f) => f.key).sort(),
    universe.sort(),
    'every key a finish() can produce is stated, and nothing else is',
  );
  assert.deepEqual(
    fields.filter((f) => f.presence === 'always').map((f) => f.key),
    plain,
    'the always fields are the plain finish() keys, in emission order',
  );
  assert.deepEqual(
    fields
      .filter((f) => f.presence === 'optional')
      .map((f) => f.key)
      .sort(),
    universe.filter((k) => !plain.includes(k)).sort(),
    'the optional fields are exactly the keys only a stamped finish produces',
  );
  for (const f of fields) {
    assert.ok(f.note && f.note.length > 0, `${f.key}: field states what it is`);
    assert.ok(f.source && f.source.length > 0, `${f.key}: field names its source`);
  }
  // Every key in both standing fixtures is accounted for — a core field, a section, or the
  // attached summary. A format change that adds a key fails here until the contract states it.
  const accounted = new Set([...fields.map((f) => f.key), ...MANIFEST.discover.subSurfaces.map((s) => s.name)]);
  for (const fx of MANIFEST.discover.fixtures) {
    const perf = await unpackPerformance(new Uint8Array(readFileSync(join(SRC, fx.file))));
    for (const k of Object.keys(perf)) assert.ok(accounted.has(k), `${fx.file}: key "${k}" is accounted for`);
  }
});

await ok('C3 the fixture list is the fixtures directory; commands and capabilities name the Act and Query sets', () => {
  const onDisk = readdirSync(join(HERE, 'fixtures'))
    .filter((f) => f.endsWith('.kcperf'))
    .sort()
    .map((f) => `gl/fixtures/${f}`);
  assert.deepEqual(
    MANIFEST.discover.fixtures.map((f) => f.file),
    onDisk,
    'fixtures as they lie on disk',
  );
  assert.deepEqual(
    MANIFEST.discover.commands,
    MANIFEST.act.map((a) => a.id),
    'discover commands are the act ids',
  );
  assert.deepEqual(
    MANIFEST.discover.capabilities,
    MANIFEST.query.map((q) => q.id),
    'discover capabilities are the query ids',
  );
});

// ── D · the contract minimum ─────────────────────────────────────────────────────────
await ok('D1 every Act states its invocation, typed input + output, and failure modes', () => {
  assert.deepEqual(
    MANIFEST.act.map((a) => a.id),
    ['record-take', 'save-retro', 'play-take', 'seek-take', 'pack-take'],
  );
  for (const a of MANIFEST.act) {
    assert.ok(a.description && a.description.length > 0, `${a.id}: act states a description`);
    assert.ok(a.via && a.via.length > 0, `${a.id}: act states how it is invoked`);
    assert.ok(a.source && a.source.module && a.source.export, `${a.id}: act names its source export`);
    assert.ok(a.input && typeof a.input === 'object', `${a.id}: act states a typed input`);
    assert.ok(a.output && typeof a.output === 'object', `${a.id}: act states a typed output`);
    assert.ok(Array.isArray(a.failureModes) && a.failureModes.length > 0, `${a.id}: act states failure modes`);
  }
  const captureSrc = readFileSync(join(HERE, 'performanceCapture.mjs'), 'utf8');
  assert.match(
    captureSrc,
    /kc-performance-\$\{seed\.toString\(16\)\}-\$\{perf\.frames\}f\.kcperf/,
    'the record filename template is the module’s own',
  );
  assert.match(
    captureSrc,
    /kc-performance-retro-\$\{perf\.frames\}f\.kcperf/,
    'the retro filename template is the module’s own',
  );
  assert.equal(
    MANIFEST.act.find((a) => a.id === 'record-take').filename,
    'kc-performance-<seed hex>-<frames>f.kcperf',
    'record-take states that template',
  );
  assert.equal(
    MANIFEST.act.find((a) => a.id === 'save-retro').filename,
    'kc-performance-retro-<frames>f.kcperf',
    'save-retro states that template',
  );
  assert.deepEqual(
    MANIFEST.act.find((a) => a.id === 'play-take').input.required,
    ['perf'],
    'play-take requires the performance object',
  );
});

await ok(
  'D2 every Query states a typed output and its source; Verify states the readback and names verify:take',
  () => {
    assert.deepEqual(
      MANIFEST.query.map((q) => q.id),
      ['unpack-take', 'check-take', 'capture-state', 'playback-state'],
    );
    for (const q of MANIFEST.query) {
      assert.ok(q.output && typeof q.output === 'object', `${q.id}: query states a typed output`);
      assert.ok(q.source && q.source.module && q.source.export, `${q.id}: query names its source export`);
      assert.ok(q.note && q.note.length > 0, `${q.id}: query states what it reads`);
    }
    assert.deepEqual(
      MANIFEST.verify.map((v) => v.id),
      ['verify-take', 'checkpoint-chain', 'replay-gate'],
    );
    for (const v of MANIFEST.verify) {
      assert.ok(v.source && v.source.module, `${v.id}: verify names a source`);
      assert.ok(v.note && v.note.length > 0, `${v.id}: verify states what it proves`);
    }
    const vt = MANIFEST.verify.find((v) => v.id === 'verify-take');
    assert.equal(vt.cli.via, 'npm run verify:take', 'the Verify of this surface is the verify:take CLI');
    assert.deepEqual(Object.keys(vt.cli.exitCodes).sort(), ['0', '1', '2'], 'the CLI’s three exits are stated');
  },
);

// ── E · the schemas state the surface's own values ───────────────────────────────────
await ok(
  'E1 header values, sim stamp, section versions and the Verify CLI are the surface’s own, verified live',
  async () => {
    const h = MANIFEST.discover.header;
    assert.equal(h.format, PERFORMANCE_FORMAT);
    assert.equal(h.version, PERFORMANCE_VERSION);
    assert.equal(h.kernelVersion, KERNEL_VERSION);
    assert.equal(h.checkpointEvery, CHECKPOINT_EVERY);
    assert.equal(h.maxFrames, MAX_FRAMES);
    assert.deepEqual(h.machineKeys, [...MACHINE_KEYS], 'the machine keys are the module’s own list');
    assert.equal(MANIFEST.surface.versions.inputs, INPUT_LOG_VERSION, 'the input-log version is its module’s');
    assert.deepEqual(h.simStamp.kernels, [...SIM_KERNELS]);
    assert.deepEqual(h.simStamp.optionalKernels, [...OPTIONAL_SIM_KERNELS]);
    assert.deepEqual(h.simStamp.knownBackends, json(KNOWN_SIM_BACKENDS), 'known backends are simBackends’ own table');
    assert.deepEqual(
      h.simStamp.runnableBackends,
      json(RUNNABLE_SIM_BACKENDS),
      'runnable backends are simBackends’ own table',
    );
    assert.deepEqual(h.simStamp.defaults, { ...DEFAULT_SIM_BACKENDS }, 'the default stamp is the all-JS stamp');
    // …and against a fresh finish(): the header a real take carries.
    const r = createPerformanceRecorder({});
    r.onInput({ seed: 1 });
    r.onOutput({});
    const perf = r.finish();
    assert.equal(perf.format, h.format, 'a finish() carries the stated format');
    assert.equal(perf.version, h.version, 'a finish() carries the stated version');
    assert.equal(perf.kernelVersion, h.kernelVersion, 'a finish() carries the stated kernel version');
    assert.equal(perf.checkpointEvery, h.checkpointEvery, 'a finish() carries the stated checkpoint interval');
    assert.deepEqual(perf.machineKeys, h.machineKeys, 'a finish() carries the stated machine keys');
    assert.equal(perf.simLaw, 'js-exact', 'a plain take is js-exact');
    assert.deepEqual(perf.simBackends, h.simStamp.defaults, 'a plain take carries the default stamp');
    // Section versions: each stated version equals the named module's named export, read here
    // independently of the generator.
    for (const s of MANIFEST.discover.subSurfaces) {
      const mod = await import(join(SRC, s.record.module));
      assert.equal(
        s.record.version,
        mod[s.record.versionExport],
        `${s.name}: stated version is ${s.record.module}'s ${s.record.versionExport}`,
      );
    }
    assert.equal(ATTACHED_SOURCES.summary.version, RECAP_VERSION, 'the summary version is the recap module’s');
    // The Verify CLI: its command is package.json's script verbatim, and its --json answer on
    // the gate fixture carries exactly the stated keys.
    const pkg = JSON.parse(readFileSync(join(APP, 'package.json'), 'utf8'));
    const vt = MANIFEST.verify.find((v) => v.id === 'verify-take');
    assert.ok(
      vt.cli.command.startsWith(`${pkg.scripts['verify:take']} `),
      'the stated CLI command is the verify:take script verbatim, plus its arguments',
    );
    const fixture = join(SRC, 'gl/fixtures/replayGate.kcperf');
    const out = execFileSync('node', ['scripts/verifyPerformance.mjs', fixture, '--json'], {
      cwd: APP,
      encoding: 'utf8',
    });
    const summary = JSON.parse(out);
    assert.equal(summary.ok, true, 'the gate fixture verifies through the CLI');
    assert.deepEqual(
      Object.keys(summary).sort(),
      [...vt.cli.jsonSummary].sort(),
      'the CLI’s --json keys are the stated keys',
    );
    const v = verifyPerformance(await unpackPerformance(new Uint8Array(readFileSync(fixture))));
    assert.equal(v.ok, true, 'the gate fixture verifies through the function');
    assert.deepEqual(
      Object.keys(v).sort(),
      [...vt.returns].sort(),
      'verifyPerformance’s answer keys are the stated keys',
    );
  },
);

// ── F · description only ─────────────────────────────────────────────────────────────
await ok('F1 the manifest grants nothing: no grant-shaped key exists anywhere in it', () => {
  const banned = /^(grant|grants|permission|permissions|handler|execute|invoke|authority)$/;
  const walk = (v, path) => {
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, `${path}[${i}]`));
    if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) {
        assert.ok(!banned.test(k), `${path}.${k}: a manifest describes; it never grants or wires`);
        walk(x, `${path}.${k}`);
      }
  };
  walk(JSON.parse(serializeTakeManifest()), 'manifest');
});

await ok('F2 the generator reads only the format modules, the record modules and the registry source', () => {
  const src = readFileSync(join(HERE, 'takeManifest.mjs'), 'utf8').replace(/\/\/.*$/gm, '');
  const imports = [...src.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(imports.sort(), [
    '../curator/birthRecord.mjs',
    '../curator/clockRecord.js',
    '../curator/davisShift.js',
    '../curator/formation.js',
    '../curator/gaitRecord.mjs',
    '../curator/megamindRecap.mjs',
    '../curator/mindRecord.js',
    '../curator/spectrumRecord.js',
    '../curator/stressRecord.js',
    '../curator/treatmentRecord.mjs',
    '../data/world.js',
    '../engine/clockLaw.mjs', // Beat clock BC2c (#2814) — the clock-law stamp's format module
    '../engine/drawBands.mjs', // WEAVE DO0 (#2894) — the draw-law stamp's format module
    '../engine/garden.js', // GARDEN GD1 (#2837) — the garden stamp's format module
    '../engine/kernel/replay/inputLog.js',
    '../engine/kernel/simBackends.js',
    '../engine/kernel/version.js',
    '../engine/motionLaw.mjs', // teamLab TL1.1 (#2732) — the motion-law stamp's format module
    '../personas/bandRecord.mjs',
    '../personas/personaActionRecord.mjs',
    '../personas/personaManifest.mjs',
    '../personas/wireRecord.mjs',
    './gestureRecord.mjs',
    './performanceFile.mjs',
    './routeRecord.mjs',
    'node:fs',
    'node:path',
    'node:url',
  ]);
});

console.log(`takeManifest.selfcheck: ${passed} checks passed`);
