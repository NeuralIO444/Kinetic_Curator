// scripts/selfcheckManifest.selfcheck.mjs — #2444 migration step 2: the selfcheck-system
// contract manifest + the law pin.
//
// Pins the slice's contract (inventory §2.1 + §0's contract minimum; #2444 spec rulings 3–4,
// 2026-11-29), in the shape #2461 slice 4 set for the persona surface and step 1 (§1.1)
// repeated for the agent UI surface:
//   A  the format is the ONE contract format (kc-surface-contract/1, imported from its
//      definition site — never re-typed) and the surface states its own version
//      (kc-selfcheck-system/1, the stamp §2.1 lacked)
//   B  DRIFT: the committed contract file is byte-identical to a fresh generation from the
//      one list — a suite-list change without regeneration fails here (#2444 ruling 4)
//   C  coverage: every manifest line is accounted for exactly once, in order — the parse is
//      pinned equal to the runner's own parseManifest, so the contract's reading of the list
//      and the runner's cannot drift apart; families are the mechanical path grouping,
//      recomputed here independently; the contract's own pin is itself a listed suite
//   D  the contract minimum: every Act with invocation + typed input + output + failure
//      modes; every Query with a typed output; Verify readback stated
//   E  the schemas state the surface's own values — run-one's file enum is the manifest's
//      own file list, and the npm Act commands are package.json's script values verbatim,
//      so a schema cannot drift from the surface it describes
//   F  description only (#2444 ruling 3): no grant-shaped data anywhere in the manifest, and
//      the generator reads only the one list (+ the format definition) — it is not a call
//      path into the runner or the suites
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import { parseManifest } from './runSelfcheck.mjs';
import {
  SELFCHECK_CONTRACT_FILE,
  SELFCHECK_LIST_FILE,
  SELFCHECK_MANIFEST_SURFACE_ID,
  SELFCHECK_SYSTEM_SCHEMA,
  buildSelfcheckManifest,
  familyOf,
  parseSuiteCommands,
  serializeSelfcheckManifest,
} from './selfcheckManifest.mjs';

let passed = 0;
const ok = (name, fn) => {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
};
console.log('selfcheckManifest.selfcheck');

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const LIST_TEXT = readFileSync(join(APP, SELFCHECK_LIST_FILE), 'utf8');
const COMMANDS = parseManifest(LIST_TEXT);
const MANIFEST = buildSelfcheckManifest();

// The family rule, restated independently (the generator's derivation is pinned against this
// second reading, not against itself): ../<area>/… → <area>; src/<area>/… → src/<area>; a loose
// file under src/ → src; anything else → its first path segment.
const familyExpected = (file) => {
  const parts = file.split('/');
  if (parts[0] === '..') return parts[1];
  if (parts[0] === 'src') return parts.length > 2 ? `src/${parts[1]}` : 'src';
  return parts[0];
};

// ── A · the format ───────────────────────────────────────────────────────────────────
ok('A1 one contract format, the surface states its own version, description only', () => {
  assert.equal(MANIFEST.format, SURFACE_CONTRACT_FORMAT);
  assert.equal(MANIFEST.format, 'kc-surface-contract/1');
  assert.equal(MANIFEST.surface.id, SELFCHECK_MANIFEST_SURFACE_ID);
  assert.equal(MANIFEST.surface.id, 'selfcheck-system');
  assert.equal(MANIFEST.surface.version, SELFCHECK_SYSTEM_SCHEMA);
  assert.equal(MANIFEST.surface.version, 'kc-selfcheck-system/1', "the surface's own version stamp (§2.1's SV gap)");
  assert.equal(MANIFEST.surface.manifest, SELFCHECK_LIST_FILE);
  assert.equal(MANIFEST.surface.runner.module, 'scripts/runSelfcheck.mjs');
  assert.equal(MANIFEST.surface.descriptionOnly, true);
  assert.match(MANIFEST.surface.effect, /grants nothing/);
});

// ── B · drift ────────────────────────────────────────────────────────────────────────
ok('B1 the committed contract is byte-identical to a fresh generation from the one list', () => {
  const committed = readFileSync(join(APP, SELFCHECK_CONTRACT_FILE), 'utf8');
  assert.equal(
    committed,
    serializeSelfcheckManifest(),
    'list drift: regenerate with scripts/writeSelfcheckManifest.mjs',
  );
  assert.deepEqual(JSON.parse(committed), MANIFEST, 'the committed file parses to the generated manifest');
});

ok('B2 generation is deterministic: two generations are the same bytes', () => {
  assert.equal(serializeSelfcheckManifest(), serializeSelfcheckManifest());
});

// ── C · coverage ─────────────────────────────────────────────────────────────────────
ok("C1 Discover states every manifest line exactly once, in execution order, under the runner's own parse", () => {
  assert.deepEqual(parseSuiteCommands(LIST_TEXT), COMMANDS, "the generator's parse is the runner's parse");
  assert.deepEqual(
    MANIFEST.discover.suites.map((s) => s.command),
    COMMANDS,
    'discover suites are the manifest lines, in order, none dropped, none invented',
  );
  MANIFEST.discover.suites.forEach((s, i) => {
    assert.equal(s.order, i + 1, `${s.command}: order is its line position`);
    assert.equal(s.file, s.command.split(/\s+/)[1], `${s.command}: file is the command's file token`);
    const args = s.command.split(/\s+/).slice(2);
    assert.deepEqual(s.args ?? [], args, `${s.command}: args as listed`);
  });
});

ok('C2 families are the mechanical path grouping; commands and capabilities name the Act and Query sets', () => {
  for (const s of MANIFEST.discover.suites) {
    assert.equal(s.family, familyExpected(s.file), `${s.file}: family by the stated rule`);
    assert.equal(s.family, familyOf(s.file), `${s.file}: the two readings of the rule agree`);
  }
  const expected = [];
  for (const s of MANIFEST.discover.suites) {
    const f = expected.find((x) => x.id === s.family);
    if (f) f.suites += 1;
    else expected.push({ id: s.family, suites: 1 });
  }
  assert.deepEqual(MANIFEST.discover.subSurfaces, expected, 'sub-surfaces are the families, first-appearance order');
  assert.equal(
    MANIFEST.discover.subSurfaces.reduce((n, f) => n + f.suites, 0),
    COMMANDS.length,
    'family counts sum to the suite count',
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

ok('C3 the contract describes its own pin: this suite is itself a listed suite in the manifest', () => {
  assert.ok(
    COMMANDS.includes('node scripts/selfcheckManifest.selfcheck.mjs'),
    'the drift suite is registered in the one list (registration preceded generation)',
  );
  const entry = MANIFEST.discover.suites.find((s) => s.file === 'scripts/selfcheckManifest.selfcheck.mjs');
  assert.equal(entry.family, 'scripts');
});

// ── D · the contract minimum ─────────────────────────────────────────────────────────
ok('D1 every Act states its invocation, typed input + output, and failure modes', () => {
  assert.deepEqual(
    MANIFEST.act.map((a) => a.id),
    ['run-all', 'run-one', 'sweep', 'cost-tiers'],
  );
  for (const a of MANIFEST.act) {
    assert.ok(a.description && a.description.length > 0, `${a.id}: act states a description`);
    assert.ok(a.via && a.via.length > 0, `${a.id}: act states how it is invoked`);
    assert.ok(a.command && a.command.length > 0, `${a.id}: act states the command`);
    assert.ok(a.input && typeof a.input === 'object', `${a.id}: act states a typed input`);
    assert.ok(a.output && typeof a.output === 'object', `${a.id}: act states a typed output`);
    assert.deepEqual(a.output.required, ['exitCode'], `${a.id}: the answer is the exit code`);
    assert.ok(Array.isArray(a.failureModes) && a.failureModes.length > 0, `${a.id}: act states failure modes`);
  }
  const runOne = MANIFEST.act.find((a) => a.id === 'run-one');
  assert.deepEqual(runOne.input.required, ['file'], 'run-one requires the suite file');
  const runAll = MANIFEST.act.find((a) => a.id === 'run-all');
  assert.deepEqual(runAll.input.required, [], 'run-all requires nothing');
  assert.ok(
    runAll.failureModes.some((f) => /exits 2/.test(f)),
    'run-all states the validation exit',
  );
  assert.ok(
    runAll.failureModes.some((f) => /stops at the first failure/.test(f)),
    'run-all states stop-at-first-failure',
  );
});

ok('D2 every Query states a typed output and its source; Verify states the readback', () => {
  assert.deepEqual(
    MANIFEST.query.map((q) => q.id),
    ['manifest.list', 'manifest.problems', 'suite.source'],
  );
  for (const q of MANIFEST.query) {
    assert.ok(q.output && typeof q.output === 'object', `${q.id}: query states a typed output`);
    assert.ok(q.source, `${q.id}: query names its source`);
    assert.ok(q.note && q.note.length > 0, `${q.id}: query states what it reads`);
  }
  const problems = MANIFEST.query.find((q) => q.id === 'manifest.problems');
  assert.deepEqual(problems.source, { module: 'scripts/runSelfcheck.mjs', export: 'manifestProblems' });
  assert.ok(MANIFEST.verify.length >= 3, 'verify readback stated');
  assert.deepEqual(
    MANIFEST.verify.map((v) => v.id),
    ['exit-code', 'verdict-line', 'manifest-completeness'],
  );
  for (const v of MANIFEST.verify) {
    assert.ok(
      v.source && typeof v.source.module === 'string' && v.source.module.length > 0,
      `${v.id}: verify names a source`,
    );
    assert.ok(v.note && v.note.length > 0, `${v.id}: verify states what it proves`);
  }
  const completeness = MANIFEST.verify.find((v) => v.id === 'manifest-completeness');
  assert.deepEqual(completeness.source, { module: 'scripts/runSelfcheck.mjs', export: 'manifestProblems' });
});

// ── E · the schemas state the surface's own values ───────────────────────────────────
ok("E1 run-one's file enum is the manifest's own file list; the npm Act commands are package.json's verbatim", () => {
  const runOne = MANIFEST.act.find((a) => a.id === 'run-one');
  assert.deepEqual(
    runOne.input.properties.file.enum,
    COMMANDS.map((c) => c.split(/\s+/)[1]),
    "the enum is the list's files, in list order — generated, never re-typed",
  );
  const pkg = JSON.parse(readFileSync(join(APP, 'package.json'), 'utf8'));
  const byId = Object.fromEntries(MANIFEST.act.map((a) => [a.id, a]));
  assert.equal(byId['run-all'].command, pkg.scripts['selfcheck'], 'run-all command is the selfcheck script verbatim');
  assert.equal(
    byId['sweep'].command,
    pkg.scripts['selfcheck:sweep'],
    'sweep command is the selfcheck:sweep script verbatim',
  );
  assert.equal(
    byId['cost-tiers'].command,
    pkg.scripts['selfcheck:cost-tiers'],
    'cost-tiers command is the selfcheck:cost-tiers script verbatim',
  );
  assert.equal(byId['run-all'].via, 'npm run selfcheck');
  assert.equal(byId['sweep'].via, 'npm run selfcheck:sweep');
  assert.equal(byId['cost-tiers'].via, 'npm run selfcheck:cost-tiers');
});

// ── F · description only ─────────────────────────────────────────────────────────────
ok('F1 the manifest grants nothing: no grant-shaped key exists anywhere in it', () => {
  const banned = /^(grant|grants|permission|permissions|handler|execute|invoke|authority)$/;
  const walk = (v, path) => {
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, `${path}[${i}]`));
    if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) {
        assert.ok(!banned.test(k), `${path}.${k}: a manifest describes; it never grants or wires`);
        walk(x, `${path}.${k}`);
      }
  };
  walk(JSON.parse(serializeSelfcheckManifest()), 'manifest');
});

ok('F2 the generator reads only the one list and the format definition — no runner, no suites', () => {
  const src = readFileSync(join(HERE, 'selfcheckManifest.mjs'), 'utf8').replace(/\/\/.*$/gm, '');
  const imports = [...src.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(imports.sort(), ['../src/personas/personaManifest.mjs', 'node:fs', 'node:path', 'node:url']);
});

console.log(`selfcheckManifest.selfcheck: ${passed} checks passed`);
