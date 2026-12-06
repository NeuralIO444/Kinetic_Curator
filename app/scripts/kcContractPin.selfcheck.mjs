// kcContractPin.selfcheck.mjs — the drift selfcheck for the
// full-instrument pin contract (issue #2444 step 11), and the pin
// itself: this suite running in the manifest is what makes a surface
// without a contract fail the build (ruling 4).
//
// Every check RE-DERIVES its facts — the inventory's surface
// enumeration and step assignments are re-parsed here with this
// suite's own implementations; the contract files and contract
// suites on disk are re-censused by scanning the tree; registrations
// are read from the one list. Nothing trusts the generator's
// derivations, only its output. The suite types no schema literal of
// any family (this surface's own stamp is composed): the record
// index reads registered suites' sources when it derives a schema's
// proving suites, and a literal typed here would move that
// derivation.
//
//   A. the surface states the ONE format (imported, never
//      re-typed), its composed id, description-only — the generator
//      imports exactly its stated set, types no joined surface
//      literal anywhere, and no scanned source of this slice
//      matches the record index's schema pattern.
//   B. the committed contract is byte-identical to a fresh
//      generation, and generation is deterministic.
//   C. coverage, re-derived both ways: the inventory's sections and
//      step assignments equal the contract's records; a section's
//      status is itself derived (assigned by the order, or the
//      header exception → covered; assigned to nothing → excluded,
//      and exactly one such section exists today, the MegaMind
//      section, carried on record); every covered contract exists,
//      states the one format, carries a unique id read from its own
//      file, and its generator's own header declares the sections
//      the mapping claims (the persona generator is the one stated
//      exception — its header predates the inventory's numbering);
//      the reverse censuses agree: the contract files on disk are
//      exactly the mapped files plus this pin's own, and the suites
//      on disk that state the one format are exactly the mapped
//      drift suites plus this one; this suite is registered and
//      present in step 2's regenerated contract; every other
//      contract artifact on this base regenerates byte-identical.
//   D. the contract minimum (surface + entries + the typed
//      Query / Act / Verify shape).
//   E. description only — no grant-shaped key anywhere.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import { serializeUiManifest } from '../src/agentUi/uiManifest.mjs';
import { serializePersonaManifest } from '../src/personas/personaManifest.mjs';
import { serializeTakeManifest } from '../src/gl/takeManifest.mjs';
import { serializeHeadManifest } from '../../studio/headManifest.mjs';
import { SCHEMA_RE, registeredSuites, serializeRecordIndex } from './kcRecordIndex.mjs';
import { serializeSelfcheckManifest } from './selfcheckManifest.mjs';
import { serializeRecordContracts } from './kcRecordContracts.mjs';
import { serializeProjectFormats } from './kcProjectFormats.mjs';
import { serializeTauriLoot } from './kcTauriLoot.mjs';
import { serializeKernelHosted } from './kcKernelHosted.mjs';
import { serializeToolingBelt } from './kcToolingBelt.mjs';
import { serializePanelsHooks } from './kcPanelsHooks.mjs';
import {
  serializeContractPin,
  CONTRACT_PIN_NAME,
  CONTRACT_PIN_VERSION,
  CONTRACT_PIN_ID,
  CONTRACT_PIN_FILE,
  COVERAGE,
  PIN_SELF,
} from './kcContractPin.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const REPO = join(APP, '..');
const read = (rel) => readFileSync(join(REPO, rel), 'utf8');
const readJson = (rel) => JSON.parse(read(rel));

let failures = 0;
function check(name, ok, detail = '') {
  if (!ok) {
    failures += 1;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    console.log(`ok   ${name}`);
  }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const schemaRe = () => new RegExp(SCHEMA_RE.source, 'g');

const committedText = read(`app/${CONTRACT_PIN_FILE}`);
const committed = JSON.parse(committedText);

// --- this suite's own inventory parse (the generator's is pinned against it) ---

function parseSections(text) {
  const out = [];
  for (const line of text.split('\n')) {
    const sub = line.match(/^### ([1-7])\.([0-9]+)\s+(.*)$/);
    if (sub) {
      out.push({ section: `${sub[1]}.${sub[2]}`, title: sub[3].trim() });
      continue;
    }
    const part = line.match(/^## ([89])\.\s+(.*)$/);
    if (part) out.push({ section: part[1], title: part[2].trim() });
  }
  return out;
}

function parseSteps(text) {
  const idx = text.indexOf('\n## 10.');
  const head = text.slice(idx + 1).split('\n')[0];
  const exc = head.match(/except §([0-9]+(?:\.[0-9]+)?)/);
  const bySection = new Map();
  const stepRe = /^([0-9]+)\.\s+\*\*([\s\S]*?)\*\*/gm;
  let m;
  const body = text.slice(idx + 1);
  while ((m = stepRe.exec(body)) !== null) {
    for (const ref of m[2].matchAll(/§([0-9]+(?:\.[0-9]+)?)/g)) {
      if (!bySection.has(ref[1])) bySection.set(ref[1], Number(m[1]));
    }
  }
  return { bySection, headerException: exc ? exc[1] : null };
}

const inventoryText = read('docs/design/contract-surface-inventory.md');
const sections = parseSections(inventoryText);
const surfaceSet = new Set(sections.map((s) => s.section));
const { bySection, headerException } = parseSteps(inventoryText);
const registered = new Set(registeredSuites());

// The sections a contract's generator declares for itself, read from its
// header (the family's house style: the first lines name the sections, by
// section-mark or by an "inventory section(s)" list), intersected with the
// surface set so a reference to the migration order itself never counts.
function headerSections(genRel) {
  const head = read(genRel).split('\n').slice(0, 6).join('\n');
  const found = new Set();
  for (const m of head.matchAll(/§([0-9]+(?:\.[0-9]+)?)/g)) found.add(m[1]);
  for (const m of head.matchAll(/inventory sections? ([0-9][0-9.,\s and]*)/g)) {
    for (const n of m[1].matchAll(/[0-9]+(?:\.[0-9]+)?/g)) found.add(n[0]);
  }
  return [...found].filter((s) => surfaceSet.has(s)).sort();
}

function walk(dir, ext, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'dist' || e.name === '.git') continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, ext, out);
    else if (e.name.endsWith(ext)) out.push(p);
  }
  return out;
}
const repoRel = (abs) => abs.slice(REPO.length + 1);

// A — surface shape
check(
  'A1: the contract states the one surface format, imported never re-typed',
  committed.format === SURFACE_CONTRACT_FORMAT,
);
check(
  'A1: surface id is the composed generator id, version 1, description-only',
  committed.surface.id === CONTRACT_PIN_ID &&
    CONTRACT_PIN_ID === `${CONTRACT_PIN_NAME}/${CONTRACT_PIN_VERSION}` &&
    committed.surface.version === CONTRACT_PIN_VERSION &&
    CONTRACT_PIN_VERSION === 1 &&
    committed.surface.descriptionOnly === true,
);
{
  const genSrc = read(PIN_SELF.generator);
  const imports = [...genSrc.matchAll(/^import[\s\S]*?from\s+'([^']+)';/gm)].map((m) => m[1]).sort();
  check(
    'A2: the generator imports exactly its stated set',
    eq(
      imports,
      ['./kcRecordIndex.mjs', '../src/personas/personaManifest.mjs', 'node:fs', 'node:path', 'node:url'].sort(),
    ),
    imports.join(', '),
  );
  check('A3: the generator types no joined surface literal (the stamp is composed)', !genSrc.includes(CONTRACT_PIN_ID));
  const selfSrc = readFileSync(fileURLToPath(import.meta.url), 'utf8');
  check(
    'A3: neither scanned source of this slice matches the record index’s schema pattern',
    !schemaRe().test(genSrc) && !schemaRe().test(selfSrc),
  );
}

// B — byte identity
check('B1: the committed contract is byte-identical to a fresh generation', committedText === serializeContractPin());
check('B2: generation is deterministic', serializeContractPin() === serializeContractPin());

// C — coverage, re-derived
check(
  'C1: the contract’s records are the inventory’s surface sections, in order, with its titles',
  eq(
    committed.discover.records.map((r) => ({ section: r.section, title: r.title })),
    sections,
  ),
);
check(
  'C1: each record’s step is the migration order’s own assignment (title-parsed; the header exception is the persona program)',
  committed.discover.records.every((r) => {
    const step = bySection.get(r.section) ?? null;
    const expected = step ?? (r.section === headerException ? 'persona-program' : null);
    return r.step === expected;
  }),
);
check(
  'C2: a section’s status is derived, not asserted — assigned or header-excepted means covered, assigned to nothing means excluded',
  committed.discover.records.every((r) => {
    const assigned = bySection.has(r.section) || r.section === headerException;
    return assigned ? r.status === 'covered' : r.status === 'excluded';
  }),
);
{
  const excluded = committed.discover.records.filter((r) => r.status === 'excluded');
  check(
    'C2: exactly one section stands excluded today — the MegaMind section, on record with its reason',
    excluded.length === 1 &&
      /MegaMind/.test(excluded[0].title) &&
      excluded[0].contracts.length === 0 &&
      typeof excluded[0].reason === 'string' &&
      excluded[0].reason.length > 0,
    excluded.map((r) => r.section).join(', '),
  );
}
check(
  'C2: the records’ contract files are exactly the stated mapping’s (the mapping cannot be edited in the JSON alone)',
  eq(
    committed.discover.records.map((r) => ({ section: r.section, files: r.contracts.map((c) => c.file) })),
    COVERAGE.map((e) => ({ section: e.section, files: e.contracts.map((c) => c.file) })),
  ),
);
{
  const problems = [];
  const ids = new Map();
  const byContract = new Map();
  for (const r of committed.discover.records) {
    for (const c of r.contracts) {
      if (!byContract.has(c.file)) byContract.set(c.file, { entry: c, sections: [] });
      byContract.get(c.file).sections.push(r.section);
    }
  }
  for (const { entry: c } of byContract.values()) {
    if (!c.present) problems.push(`${c.file}: contract file missing from disk`);
    if (!existsSync(join(REPO, c.generator))) problems.push(`${c.generator}: generator missing`);
    if (!existsSync(join(REPO, c.suite))) problems.push(`${c.suite}: drift suite missing`);
    if (!c.registered || !registered.has(c.suite))
      problems.push(`${c.suite}: drift suite not registered in the one list`);
    if (c.present) {
      let parsed = null;
      try {
        parsed = readJson(c.file);
      } catch {
        problems.push(`${c.file}: does not parse`);
      }
      if (parsed) {
        if (parsed.format !== SURFACE_CONTRACT_FORMAT) problems.push(`${c.file}: does not state the one format`);
        if (parsed.surface?.id !== c.id) problems.push(`${c.file}: the pin’s carried id disagrees with the file’s own`);
        if (ids.has(parsed.surface?.id))
          problems.push(`${c.file}: surface id also carried by ${ids.get(parsed.surface.id)}`);
        ids.set(parsed.surface?.id, c.file);
      }
    }
  }
  check(
    'C3: every covered contract exists, states the one format, carries a unique id, and its drift suite is registered',
    problems.length === 0,
    problems.join('; '),
  );
  const headerProblems = [];
  for (const { entry, sections: claimed } of byContract.values()) {
    if (!existsSync(join(REPO, entry.generator))) continue; // already reported above
    const declared = headerSections(entry.generator);
    if (entry.generator === 'app/src/personas/personaManifest.mjs') {
      if (declared.length !== 0)
        headerProblems.push('the persona generator’s header now declares sections — re-derive its corroboration');
    } else if (!eq(declared, [...claimed].sort())) {
      headerProblems.push(
        `${entry.generator}: header declares [${declared.join(', ')}], mapping claims [${claimed.join(', ')}]`,
      );
    }
  }
  check(
    'C3: each contract generator’s own header declares the sections the mapping claims (persona’s header, which predates the numbering, declares none)',
    headerProblems.length === 0,
    headerProblems.join('; '),
  );
}
{
  const onDisk = walk(join(REPO, 'app'), '.json')
    .concat(walk(join(REPO, 'studio'), '.json'))
    .map(repoRel)
    .filter((rel) => {
      try {
        return JSON.parse(read(rel))?.format === SURFACE_CONTRACT_FORMAT;
      } catch {
        return false;
      }
    })
    .sort();
  const mapped = [...new Set(COVERAGE.flatMap((e) => e.contracts.map((c) => c.file)).concat([PIN_SELF.file]))].sort();
  check(
    'C4: the contract files on disk are exactly the mapped files plus this pin’s own — no orphan contracts',
    eq(onDisk, mapped),
    `disk-only: ${onDisk.filter((f) => !mapped.includes(f)).join(', ')}; mapped-only: ${mapped.filter((f) => !onDisk.includes(f)).join(', ')}`,
  );
}
{
  const importers = walk(join(REPO, 'app'), '.selfcheck.mjs')
    .concat(walk(join(REPO, 'studio'), '.selfcheck.mjs'))
    .map(repoRel)
    .filter((rel) => {
      const src = read(rel);
      return src.includes('SURFACE_CONTRACT_FORMAT') && src.includes('personaManifest.mjs');
    })
    .sort();
  const mapped = [...new Set(COVERAGE.flatMap((e) => e.contracts.map((c) => c.suite)).concat([PIN_SELF.suite]))].sort();
  check(
    'C5: the suites on disk that state the one format are exactly the mapped drift suites plus this one',
    eq(importers, mapped),
    `disk-only: ${importers.filter((f) => !mapped.includes(f)).join(', ')}; mapped-only: ${mapped.filter((f) => !importers.includes(f)).join(', ')}`,
  );
}
{
  const system = readJson('app/scripts/selfcheckSystem.manifest.json');
  check(
    'C6: this suite is registered in the one list and present in step 2’s regenerated contract',
    registered.has(PIN_SELF.suite) &&
      system.discover.suites.some((s) => s.file === 'scripts/kcContractPin.selfcheck.mjs'),
  );
}
{
  // Every other contract artifact on this base regenerates byte-identical —
  // this slice perturbs none of them. The two regenerated consequences of
  // this slice (step 2's system contract, step 8's belt contract) are pinned
  // in their fresh form: their committed files equal their own generators'
  // fresh serializations on this tree.
  const pins = [
    ['app/src/agentUi/agentUi.manifest.json', serializeUiManifest],
    ['app/src/personas/personaSurface.manifest.json', serializePersonaManifest],
    ['app/src/gl/take.manifest.json', serializeTakeManifest],
    ['studio/heads.manifest.json', serializeHeadManifest],
    ['app/scripts/selfcheckSystem.manifest.json', serializeSelfcheckManifest],
    ['app/scripts/kcRecordIndex.manifest.json', serializeRecordIndex],
    ['app/scripts/kcRecordContracts.manifest.json', serializeRecordContracts],
    ['app/scripts/kcProjectFormats.manifest.json', serializeProjectFormats],
    ['app/scripts/kcTauriLoot.manifest.json', serializeTauriLoot],
    ['app/scripts/kcKernelHosted.manifest.json', serializeKernelHosted],
    ['app/scripts/kcToolingBelt.manifest.json', serializeToolingBelt],
    ['app/scripts/kcPanelsHooks.manifest.json', serializePanelsHooks],
  ];
  const drift = [];
  for (const [file, serialize] of pins) {
    if (read(file) !== serialize()) drift.push(file);
  }
  if (existsSync(join(REPO, 'app/scripts/kcDocsBorderline.mjs'))) {
    const { serializeDocsBorderline } = await import('./kcDocsBorderline.mjs');
    if (read('app/scripts/kcDocsBorderline.manifest.json') !== serializeDocsBorderline()) {
      drift.push('app/scripts/kcDocsBorderline.manifest.json');
    }
  }
  check(
    'C7: every other contract artifact on this base regenerates byte-identical',
    drift.length === 0,
    drift.join('; '),
  );
}

// D — the contract minimum
{
  const problems = [];
  if (!committed.surface.id || committed.surface.version !== 1 || committed.surface.descriptionOnly !== true) {
    problems.push('surface minimum');
  }
  for (const r of committed.discover.records) {
    if (!r.section || !r.title || !r.status) problems.push(`record ${r.section ?? '?'}: minimum`);
    for (const c of r.contracts) {
      if (
        !c.id ||
        !c.file ||
        !c.generator ||
        !c.suite ||
        typeof c.present !== 'boolean' ||
        typeof c.registered !== 'boolean'
      ) {
        problems.push(`record ${r.section}: contract minimum`);
      }
    }
  }
  for (const c of committed.discover.contracts) {
    if (!c.file || !Array.isArray(c.covers)) problems.push(`contract view ${c.file ?? '?'}: minimum`);
  }
  check('D1: every record and contract entry carries the contract minimum', problems.length === 0, problems.join('; '));
  const q = committed.query;
  const a = committed.act;
  check(
    'D2: the Query and Act shapes are the family’s (typed reads; the one Act is regeneration, with failure modes)',
    Array.isArray(q) &&
      q.length === 2 &&
      q.every((x) => x.name && x.input && x.output && Array.isArray(x.failureModes)) &&
      Array.isArray(a) &&
      a.length === 1 &&
      a[0].command === 'node scripts/writeKcContractPin.mjs' &&
      Array.isArray(a[0].failureModes) &&
      a[0].failureModes.length > 0 &&
      committed.verify.selfchecks.length === 1 &&
      committed.verify.selfchecks[0] === 'scripts/kcContractPin.selfcheck.mjs',
  );
}

// E — description only
{
  const banned = /^(grant|grants|permission|permissions|handler|execute|invoke|authority)$/i;
  const bad = [];
  const walkObj = (v, path) => {
    if (Array.isArray(v)) return v.forEach((x, i) => walkObj(x, `${path}[${i}]`));
    if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (banned.test(k)) bad.push(`${path}.${k}`);
        walkObj(x, `${path}.${k}`);
      }
    }
  };
  walkObj(committed, 'contract');
  check('E1: description only — no grant-shaped key anywhere in the contract', bad.length === 0, bad.join('; '));
}

console.log(
  failures === 0
    ? `kcContractPin selfcheck OK — ${committed.discover.records.length} sections (${committed.discover.records.filter((r) => r.status === 'covered').length} covered, ${committed.discover.records.filter((r) => r.status === 'excluded').length} excluded), ${committed.discover.contracts.length} contracts pinned, byte-pinned to a fresh generation.`
    : `kcContractPin selfcheck FAILED — ${failures} check(s) failed.`,
);
process.exit(failures === 0 ? 0 : 1);
