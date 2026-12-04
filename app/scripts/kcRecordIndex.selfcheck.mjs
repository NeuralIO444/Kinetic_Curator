// scripts/kcRecordIndex.selfcheck.mjs — #2444 migration step 5 (first slice): the kc-*
// record index + the law pin.
//
// Pins the slice's contract (inventory §3.3 + §10 step 5; #2444 spec rulings 3–4,
// 2026-11-29), in the shape the earlier migration steps set:
//   A  the format is the ONE contract format (kc-surface-contract/1, imported from its
//      definition site — never re-typed) and the surface states its own version
//      (kc-record-index/1, the stamp this slice introduces)
//   B  DRIFT: the committed index is byte-identical to a fresh generation — a schema,
//      validator or selfcheck change without regeneration fails here (#2444 ruling 4)
//   C  COMPLETENESS BY CONSTRUCTION: an independent re-scan of the source tree (this
//      file's own walk, not the generator's) finds exactly the schemas the index lists,
//      with exactly the same appearsIn files — no schema omitted, none invented
//   D  the defining module is the stated rule's answer, recomputed here independently;
//      the override exceptions are pinned against the modules they name (both composing
//      constants present with their values; the catalogue literal present)
//   E  the validator entry is the defining module's own door-vocabulary exports,
//      recomputed here; a null validator / empty selfcheck list is stated in the entry,
//      and the selfcheck list is recomputed from the one suite list the same way
//   F  the contract minimum: every Act with invocation + typed input + output + failure
//      modes; every Query with a typed output; Verify readback stated
//   G  description only (#2444 ruling 3): no grant-shaped data anywhere in the index,
//      and the generator reads only the tree + the format definition — it is not a call
//      path into any record, validator or door
import assert from 'node:assert';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import {
  RECORD_INDEX_FILE,
  RECORD_INDEX_SCHEMA,
  RECORD_INDEX_SURFACE_ID,
  RECORD_SOURCE_OVERRIDES,
  SCAN_ROOTS,
  VALIDATOR_OVERRIDES,
  buildRecordIndex,
  serializeRecordIndex,
} from './kcRecordIndex.mjs';

let passed = 0;
const ok = (name, fn) => {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
};
console.log('kcRecordIndex.selfcheck');

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const REPO = join(APP, '..');
const readRepo = (rel) => readFileSync(join(REPO, rel), 'utf8');
const INDEX = buildRecordIndex();
const RECORDS = INDEX.discover.records;
const bySchema = Object.fromEntries(RECORDS.map((r) => [r.schema, r]));

// ── the independent re-scan (restated, not imported: the two readings cannot drift) ──
const EXT2 = new Set(['.mjs', '.js', '.jsx', '.py', '.json']);
const files2 = [];
const walk2 = (rel) => {
  for (const e of readdirSync(join(REPO, rel), { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  )) {
    const p = `${rel}/${e.name}`;
    if (e.isDirectory()) walk2(p);
    else if (
      EXT2.has(e.name.slice(e.name.lastIndexOf('.'))) &&
      !e.name.includes('.selfcheck.') &&
      !e.name.endsWith('.manifest.json')
    )
      files2.push(p);
  }
};
for (const root of SCAN_ROOTS) walk2(root);
const found2 = new Map();
for (const f of files2) {
  for (const m of readRepo(f).matchAll(/kc-[a-z0-9][a-z0-9-]*\/[0-9]+/g)) {
    if (!found2.has(m[0])) found2.set(m[0], []);
    if (!found2.get(m[0]).includes(f)) found2.get(m[0]).push(f);
  }
}
const suites2 = readRepo('app/selfcheck.manifest')
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'))
  .map((l) => {
    const f = l.split(/\s+/)[1];
    return f.startsWith('../') ? f.slice(3) : `app/${f}`;
  });
const tier2 = (text, schema) => {
  const lit = schema.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`(?:export\\s+const|const|export\\s+let|let|var)\\s+[A-Za-z0-9_$]+\\s*=\\s*['"]${lit}['"]`).test(text))
    return 'A';
  if (new RegExp(`^[A-Z0-9_]+\\s*=\\s*"${lit}"`, 'm').test(text)) return 'A';
  if (new RegExp(`(?:id|schema|format|kind)\\s*:\\s*['"]${lit}['"]`).test(text)) return 'B';
  return null;
};
const defining2 = (schema, files) => {
  if (RECORD_SOURCE_OVERRIDES[schema]) return { module: RECORD_SOURCE_OVERRIDES[schema].module, how: 'override' };
  const tiers = files.map((f) => ({ file: f, tier: tier2(readRepo(f), schema) }));
  const a = tiers.filter((t) => t.tier === 'A');
  if (a.length) return { module: a[0].file, how: 'const' };
  const b = tiers.filter((t) => t.tier === 'B');
  if (b.length) return { module: b[0].file, how: 'field' };
  const codeFirst = [...files].sort((x, y) => (x.endsWith('.json') ? 1 : 0) - (y.endsWith('.json') ? 1 : 0));
  let best = codeFirst[0];
  let bestCount = -1;
  for (const f of codeFirst) {
    const c = readRepo(f).split(schema).length - 1;
    if (c > bestCount) {
      best = f;
      bestCount = c;
    }
  }
  return { module: best, how: 'most-occurrences' };
};
const validators2 = (module) =>
  [
    ...readRepo(module).matchAll(
      /export\s+(?:async\s+)?(?:function|const|let)\s+((?:validate|sanitize|check|parse|sniff|verify)[A-Za-z0-9]*|is[A-Z][A-Za-z0-9]*)/g,
    ),
  ].map((m) => m[1]);
const selfchecks2 = (schema, definingModule) => {
  const base = definingModule.split('/').pop();
  const stem = base.slice(0, base.lastIndexOf('.'));
  const dir = definingModule.slice(0, definingModule.lastIndexOf('/'));
  return suites2.filter((s) => {
    if (!s.includes('.selfcheck.')) return false;
    if (readRepo(s).includes(schema)) return true;
    return s.slice(0, s.lastIndexOf('/')) === dir && s.split('/').pop().startsWith(`${stem}.selfcheck.`);
  });
};

// ── A · the format ───────────────────────────────────────────────────────────────────
ok('A1 one contract format, the surface states its own version, description only', () => {
  assert.equal(INDEX.format, SURFACE_CONTRACT_FORMAT);
  assert.equal(INDEX.format, 'kc-surface-contract/1');
  assert.equal(INDEX.surface.id, RECORD_INDEX_SURFACE_ID);
  assert.equal(INDEX.surface.id, 'kc-record-index');
  assert.equal(INDEX.surface.version, RECORD_INDEX_SCHEMA);
  assert.equal(INDEX.surface.version, 'kc-record-index/1', "the surface's own version stamp, introduced by this slice");
  assert.equal(INDEX.surface.descriptionOnly, true);
  assert.match(INDEX.surface.effect, /grants nothing/);
  assert.deepEqual(INDEX.discover.scan.roots, SCAN_ROOTS, 'the scan roots are stated in the contract');
});

// ── B · drift ────────────────────────────────────────────────────────────────────────
ok('B1 the committed index is byte-identical to a fresh generation from the scan', () => {
  const committed = readFileSync(join(APP, RECORD_INDEX_FILE), 'utf8');
  assert.equal(committed, serializeRecordIndex(), 'index drift: regenerate with scripts/writeKcRecordIndex.mjs');
  assert.deepEqual(JSON.parse(committed), INDEX, 'the committed file parses to the generated index');
});

ok('B2 generation is deterministic: two generations are the same bytes', () => {
  assert.equal(serializeRecordIndex(), serializeRecordIndex());
});

// ── C · completeness by construction ─────────────────────────────────────────────────
ok('C1 the index lists exactly the schemas an independent re-scan finds, in sorted order', () => {
  assert.deepEqual(
    RECORDS.map((r) => r.schema),
    [...found2.keys()].sort(),
    'no schema omitted from the index, none invented by it',
  );
  for (const r of RECORDS) {
    assert.deepEqual(r.appearsIn, found2.get(r.schema), `${r.schema}: appearsIn is the re-scan's file list`);
    const [name, version] = r.schema.split('/');
    assert.equal(r.name, name, `${r.schema}: name is the schema's name part`);
    assert.equal(r.version, Number(version), `${r.schema}: version is the schema's version part`);
  }
  const fams = [];
  for (const r of RECORDS) {
    const f = fams.find((x) => x.id === r.name);
    if (f) f.versions.push(r.version);
    else fams.push({ id: r.name, versions: [r.version] });
  }
  assert.deepEqual(INDEX.discover.subSurfaces, fams, 'sub-surfaces are the schema families, first-appearance order');
});

ok('C2 the contract describes its own pin: this suite is itself a listed, registered suite', () => {
  assert.ok(
    suites2.includes('app/scripts/kcRecordIndex.selfcheck.mjs'),
    'the drift suite is registered in the one list',
  );
  assert.ok(
    bySchema['kc-record-index/1'].selfchecks.includes('app/scripts/kcRecordIndex.selfcheck.mjs'),
    "the index's own entry names this suite (registration preceded the final generation)",
  );
});

// ── D · the defining module ──────────────────────────────────────────────────────────
ok('D1 every defining module is the stated rule’s answer, recomputed independently', () => {
  for (const r of RECORDS) {
    const expected = defining2(r.schema, found2.get(r.schema));
    assert.equal(r.definingModule.module, expected.module, `${r.schema}: defining module by the rule`);
    assert.equal(r.definingModule.how, expected.how, `${r.schema}: how by the rule`);
    assert.ok(existsSync(join(REPO, r.definingModule.module)), `${r.schema}: the defining module exists`);
    if (!RECORD_SOURCE_OVERRIDES[r.schema])
      assert.ok(
        r.appearsIn.includes(r.definingModule.module),
        `${r.schema}: the defining module is one of the scanned files carrying the schema`,
      );
  }
});

ok('D2 the overrides are pinned against the modules they name', () => {
  assert.deepEqual(Object.keys(RECORD_SOURCE_OVERRIDES).sort(), [
    'kc-cost-model/1',
    'kc-declared-cost-tiers/1',
    'kc-golden-embeddings/1',
    'kc-performance/4',
    'kc-taste/1',
  ]);
  for (const [schema, o] of Object.entries(RECORD_SOURCE_OVERRIDES)) {
    assert.equal(bySchema[schema].definingModule.module, o.module, `${schema}: the entry names the override module`);
    const text = readRepo(o.module);
    if (o.kind === 'composed') {
      const nameRe = new RegExp(`export const ${o.nameConstant.export} = '${o.nameConstant.value}'`);
      const verRe = new RegExp(`export const ${o.versionConstant.export} = ${o.versionConstant.value};`);
      assert.ok(nameRe.test(text), `${schema}: ${o.nameConstant.export} carries the name in ${o.module}`);
      assert.ok(verRe.test(text), `${schema}: ${o.versionConstant.export} carries the version in ${o.module}`);
      assert.equal(`${o.nameConstant.value}/${o.versionConstant.value}`, schema, `${schema}: the constants compose it`);
    } else {
      assert.ok(text.includes(schema), `${schema}: the catalogue/canonical module carries the literal`);
    }
  }
});

// ── E · validator + selfcheck, derived ───────────────────────────────────────────────
ok('E1 every validator entry is the defining module’s own door exports, recomputed; absences are stated', () => {
  for (const r of RECORDS) {
    const expected = validators2(r.definingModule.module);
    const also = VALIDATOR_OVERRIDES[r.schema] ?? [];
    if (!expected.length && !also.length) {
      assert.equal(
        r.validator,
        null,
        `${r.schema}: no door exports in the defining module, so no validator is claimed`,
      );
      assert.ok(
        r.validatorNote && /no validator\/sanitizer/.test(r.validatorNote),
        `${r.schema}: the absence is stated`,
      );
    } else {
      assert.equal(r.validator.module, r.definingModule.module, `${r.schema}: the validator rides the defining module`);
      assert.deepEqual(
        r.validator.exports,
        expected,
        `${r.schema}: validator exports are the module's own, in source order`,
      );
      assert.deepEqual(r.validator.also ?? [], also, `${r.schema}: validator overrides as pinned`);
    }
  }
  for (const [schema, list] of Object.entries(VALIDATOR_OVERRIDES)) {
    for (const v of list) {
      assert.ok(
        new RegExp(`export\\s+(?:async\\s+)?(?:function|const|let)\\s+${v.export}\\b`).test(readRepo(v.module)),
        `${schema}: the override export ${v.export} exists in ${v.module}`,
      );
      assert.ok(bySchema[schema], `${schema}: the override names an indexed schema`);
    }
  }
});

ok('E2 every selfcheck list is the registered suites the rule names, recomputed; absences are stated', () => {
  for (const r of RECORDS) {
    assert.deepEqual(
      r.selfchecks,
      selfchecks2(r.schema, r.definingModule.module),
      `${r.schema}: selfchecks by the stated rule, from the one suite list`,
    );
    for (const s of r.selfchecks) {
      assert.ok(s.includes('.selfcheck.'), `${s}: a listed proof is a selfcheck suite`);
      assert.ok(suites2.includes(s), `${s}: a listed proof is registered in the one list`);
      assert.ok(existsSync(join(REPO, s)), `${s}: a listed proof exists`);
    }
    if (!r.selfchecks.length)
      assert.ok(
        r.selfcheckNote && /no registered selfcheck/.test(r.selfcheckNote),
        `${r.schema}: the absence is stated`,
      );
  }
});

// ── F · the contract minimum ─────────────────────────────────────────────────────────
ok('F1 every Act states its invocation, typed input + output, and failure modes', () => {
  assert.deepEqual(
    INDEX.act.map((a) => a.id),
    ['regenerate-index'],
  );
  for (const a of INDEX.act) {
    assert.ok(a.description && a.description.length > 0, `${a.id}: act states a description`);
    assert.ok(a.via && a.via.length > 0, `${a.id}: act states how it is invoked`);
    assert.ok(a.command && a.command.length > 0, `${a.id}: act states the command`);
    assert.ok(a.input && typeof a.input === 'object', `${a.id}: act states a typed input`);
    assert.ok(a.output && typeof a.output === 'object', `${a.id}: act states a typed output`);
    assert.deepEqual(a.output.required, ['exitCode'], `${a.id}: the answer is the exit code`);
    assert.ok(Array.isArray(a.failureModes) && a.failureModes.length > 0, `${a.id}: act states failure modes`);
  }
  assert.deepEqual(
    INDEX.discover.commands,
    INDEX.act.map((a) => a.id),
    'discover commands are the act ids',
  );
});

ok('F2 every Query states a typed output and its source; Verify states the readback', () => {
  assert.deepEqual(
    INDEX.query.map((q) => q.id),
    ['records.list', 'record.entry'],
  );
  assert.deepEqual(
    INDEX.discover.capabilities,
    INDEX.query.map((q) => q.id),
    'discover capabilities are the query ids',
  );
  for (const q of INDEX.query) {
    assert.ok(q.output && typeof q.output === 'object', `${q.id}: query states a typed output`);
    assert.ok(q.source, `${q.id}: query names its source`);
    assert.ok(q.note && q.note.length > 0, `${q.id}: query states what it reads`);
  }
  assert.deepEqual(
    INDEX.verify.map((v) => v.id),
    ['drift-and-completeness', 'per-record-selfchecks'],
  );
  for (const v of INDEX.verify) {
    assert.ok(v.source, `${v.id}: verify names a source`);
    assert.ok(v.note && v.note.length > 0, `${v.id}: verify states what it proves`);
  }
});

// ── G · description only ─────────────────────────────────────────────────────────────
ok('G1 the index grants nothing: no grant-shaped key exists anywhere in it', () => {
  const banned = /^(grant|grants|permission|permissions|handler|execute|invoke|authority)$/;
  const walk = (v, path) => {
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, `${path}[${i}]`));
    if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) {
        assert.ok(!banned.test(k), `${path}.${k}: an index describes; it never grants or wires`);
        walk(x, `${path}.${k}`);
      }
  };
  walk(JSON.parse(serializeRecordIndex()), 'index');
});

ok('G2 the generator reads only the tree and the format definition — no record, validator or door', () => {
  const src = readRepo('app/scripts/kcRecordIndex.mjs')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.replace(/(^|\s)\/\/.*$/, '$1'))
    .join('\n');
  const imports = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(imports, ['../src/personas/personaManifest.mjs', 'node:fs', 'node:path', 'node:url']);
  assert.match(src, /import \{ SURFACE_CONTRACT_FORMAT \} from '\.\.\/src\/personas\/personaManifest\.mjs'/);
});

console.log(`kcRecordIndex.selfcheck: ${passed} checks passed`);
