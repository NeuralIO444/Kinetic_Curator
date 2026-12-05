// kcProjectFormats.selfcheck.mjs — the drift selfcheck for the
// project/recipe formats contract (issue #2444 step 5, final slice).
//
// Every check RE-DERIVES its facts from the defining modules, the record
// index and the committed precedent contracts with this suite's own
// implementations — nothing here trusts the generator's derivations, only
// its output. The suite names no schema literal of any entered family:
// the record index reads registered suites' sources when it derives a
// schema's proving suites, and a literal typed here would move that
// derivation. Families are selected by bare name throughout.
//
//   A. the surface states the ONE format (imported, never re-typed), its
//      composed id, description-only — and the generator imports exactly
//      its stated set; the verb vocabulary equals the record contract's.
//   B. the committed contract is byte-identical to a fresh generation,
//      and generation is deterministic.
//   C. coverage: the recipe entries are exactly the index's recipe
//      family, carrying the index mapping verbatim; the project census
//      re-derived from the modules' own consts; the groups partition the
//      family; the discharge names exactly the record contract's
//      deferred recipe set; this suite is registered, and both
//      precedent artifacts (the index, the record contract) regenerate
//      byte-identical — this slice perturbs neither.
//   D. every entry's paths re-derived from its defining module.
//   E. every entry's fields and era re-derived from writers vs readers.
//   F. the contract minimum (surface + entries).
//   G. description only — no grant-shaped key anywhere.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import { buildRecordIndex, registeredSuites, serializeRecordIndex } from './kcRecordIndex.mjs';
import {
  READ_PREFIXES as RECORD_READ_PREFIXES,
  WRITE_PREFIXES as RECORD_WRITE_PREFIXES,
  DOOR_READ_PREFIXES as RECORD_DOOR_PREFIXES,
  serializeRecordContracts,
} from './kcRecordContracts.mjs';
import {
  buildProjectFormats,
  serializeProjectFormats,
  PROJECT_FORMATS_ID,
  PROJECT_FORMATS_FILE,
  PROJECT_FORMAT_SPECS,
  READ_PREFIXES,
  WRITE_PREFIXES,
  DOOR_READ_PREFIXES,
} from './kcProjectFormats.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const REPO = join(APP, '..');
const read = (rel) => readFileSync(join(REPO, rel), 'utf8');
const readApp = (rel) => readFileSync(join(APP, rel), 'utf8');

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

// --- this suite's own source-reading helpers ----------------------------

function strip(text) {
  let out = '';
  let i = 0;
  let mode = 'code';
  let quote = '';
  while (i < text.length) {
    const c = text[i];
    const n = text[i + 1] ?? '';
    if (mode === 'code') {
      if (c === '/' && n === '/') {
        mode = 'line';
        i += 2;
        continue;
      }
      if (c === '/' && n === '*') {
        mode = 'block';
        i += 2;
        continue;
      }
      if (c === "'" || c === '"' || c === '`') {
        mode = 'str';
        quote = c;
        out += c;
        i += 1;
        continue;
      }
      out += c;
      i += 1;
      continue;
    }
    if (mode === 'line') {
      if (c === '\n') {
        mode = 'code';
        out += c;
      }
      i += 1;
      continue;
    }
    if (mode === 'block') {
      if (c === '*' && n === '/') {
        mode = 'code';
        i += 2;
        continue;
      }
      if (c === '\n') out += c;
      i += 1;
      continue;
    }
    out += c;
    if (c === '\\') {
      out += n;
      i += 2;
      continue;
    }
    if (c === quote) mode = 'code';
    i += 1;
  }
  return out;
}

function blank(text) {
  return text.replace(
    /'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g,
    (m) => m[0] + ' '.repeat(Math.max(0, m.length - 2)) + (m.length > 1 ? m[m.length - 1] : ''),
  );
}

function braceEnd(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function topParts(text) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '{' || ch === '[' || ch === '(') depth += 1;
    else if (ch === '}' || ch === ']' || ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

const ID = '[A-Za-z_$][A-Za-z0-9_$]*';

function exportsOf(text) {
  const clean = blank(strip(text));
  const names = new Set();
  for (const m of clean.matchAll(new RegExp(`export\\s+(?:async\\s+)?function\\s+(${ID})`, 'g'))) names.add(m[1]);
  for (const m of clean.matchAll(new RegExp(`export\\s+const\\s+(${ID})`, 'g'))) names.add(m[1]);
  for (const m of clean.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(',')) {
      const name = part
        .trim()
        .split(/\s+as\s+/)
        .pop()
        .trim();
      if (name) names.add(name);
    }
  }
  return [...names].sort();
}

function paramsOf(text, fn) {
  const clean = blank(strip(text));
  const m =
    clean.match(new RegExp(`(?:export\\s+)?(?:async\\s+)?function\\s+${fn}\\s*\\(([^)]*)\\)`)) ||
    clean.match(new RegExp(`(?:export\\s+)?const\\s+${fn}\\s*=\\s*(?:async\\s*)?\\(([^)]*)\\)\\s*=>`));
  return m
    ? topParts(m[1])
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
}

function bodyOf(text, fn, keepStrings = false) {
  const clean = keepStrings ? strip(text) : blank(strip(text));
  const m =
    clean.match(new RegExp(`(?:export\\s+)?(?:async\\s+)?function\\s+${fn}\\s*\\([^)]*\\)\\s*\\{`)) ||
    clean.match(new RegExp(`(?:export\\s+)?const\\s+${fn}\\s*=\\s*(?:async\\s*)?\\([^)]*\\)\\s*=>\\s*\\{`));
  if (!m) return '';
  const open = m.index + m[0].length - 1;
  const close = braceEnd(clean, open);
  return close > open ? clean.slice(open + 1, close) : '';
}

function constVal(text, name) {
  const m = strip(text).match(
    new RegExp(`(?:export\\s+)?const\\s+${name}\\s*=\\s*('(?:[^'\\\\]|\\\\.)*'|"(?:[^"\\\\]|\\\\.)*"|[0-9]+)`),
  );
  if (!m) return null;
  return /^[0-9]+$/.test(m[1]) ? Number(m[1]) : m[1].slice(1, -1);
}

function keysAt(clean, open) {
  const close = braceEnd(clean, open);
  if (close < 0) return [];
  const keys = [];
  for (const seg of topParts(clean.slice(open + 1, close))) {
    if (seg.trim().startsWith('...')) continue;
    const km =
      seg.match(new RegExp(`^\\s*(?:(${ID})|'([^']+)'|"([^"]+)")\\s*:`)) || seg.match(new RegExp(`^\\s*(${ID})\\s*$`));
    if (km && (km[1] || km[2] || km[3])) keys.push(km[1] || km[2] || km[3]);
  }
  return keys;
}

function literalKeys(body, marker) {
  const m = body.match(marker);
  if (!m) return [];
  return keysAt(body, m.index + m[0].length - 1);
}

function walkSrc() {
  const out = [];
  const walk = (abs, rel) => {
    for (const name of readdirSync(abs).sort()) {
      const a = join(abs, name);
      const r = `${rel}/${name}`;
      if (statSync(a).isDirectory()) walk(a, r);
      else if (/\.(?:js|jsx|mjs)$/.test(name)) out.push(r);
    }
  };
  walk(join(APP, 'src'), 'app/src');
  return out.sort();
}

// --- the artifacts under test --------------------------------------------

const committedText = readApp(PROJECT_FORMATS_FILE);
const committed = JSON.parse(committedText);
const fresh = buildProjectFormats();
const entries = committed.discover.records;
const recipeEntries = entries.filter((e) => e.group === 'recipe-formats');
const projectEntries = entries.filter((e) => e.group === 'project-formats');
const index = buildRecordIndex();
const familyName = recipeEntries[0]?.name;
const indexFamily = index.discover.records.filter((r) => r.name === familyName);

// A — surface shape
check(
  'A1: the contract states the one surface format, imported never re-typed',
  committed.format === SURFACE_CONTRACT_FORMAT,
);
check(
  'A1: surface id is the composed generator id, version 1, description-only',
  committed.surface.id === PROJECT_FORMATS_ID &&
    committed.surface.version === 1 &&
    committed.surface.descriptionOnly === true,
);
{
  const genSrc = readApp('scripts/kcProjectFormats.mjs');
  const imports = [...genSrc.matchAll(/^import[\s\S]*?from\s+'([^']+)';/gm)].map((m) => m[1]).sort();
  check(
    'A2: the generator imports exactly its stated set',
    eq(
      imports,
      ['./kcRecordIndex.mjs', '../src/personas/personaManifest.mjs', 'node:fs', 'node:path', 'node:url'].sort(),
    ),
    imports.join(', '),
  );
}
check(
  'A3: the verb vocabulary equals the record contract’s exported vocabulary',
  eq(READ_PREFIXES, RECORD_READ_PREFIXES) &&
    eq(WRITE_PREFIXES, RECORD_WRITE_PREFIXES) &&
    eq(DOOR_READ_PREFIXES, RECORD_DOOR_PREFIXES),
);

// B — byte identity
check(
  'B1: the committed contract is byte-identical to a fresh generation',
  committedText === serializeProjectFormats(),
);
check('B2: generation is deterministic', serializeProjectFormats() === serializeProjectFormats());

// C — coverage and the discharge
check(
  'C1: the recipe entries are exactly the index’s recipe family',
  eq(recipeEntries.map((e) => e.schema).sort(), indexFamily.map((r) => r.schema).sort()),
  recipeEntries.map((e) => e.schema).join(', '),
);
{
  const doc = read('app/src/state/projectDocument.js');
  const file = read('app/src/state/projectFile.mjs');
  const lock = read('app/src/project/projectLock.mjs');
  const name = constVal(file, 'KCPROJECT_FORMAT');
  const expected = [
    `project-document/${constVal(doc, 'PROJECT_VERSION')}`,
    'project-document/legacy',
    `${name}/${constVal(file, 'KCPROJECT_VERSION')}`,
    `${name}/0`,
    `project-manifest/${constVal(file, 'MANIFEST_VERSION')}`,
    `project-lock/${constVal(lock, 'LOCK_VERSION')}`,
    'project-recents',
  ].sort();
  check(
    'C1: the project census re-derived from the modules’ own consts matches the entries',
    eq(projectEntries.map((e) => e.id).sort(), expected),
    projectEntries.map((e) => e.id).join(', '),
  );
}
{
  const bad = [];
  for (const e of recipeEntries) {
    const r = indexFamily.find((x) => x.schema === e.schema);
    if (!r) {
      bad.push(`${e.schema}: not in index`);
      continue;
    }
    if (!eq(e.definingModule, r.definingModule)) bad.push(`${e.schema}: definingModule`);
    if (!eq(e.door, r.validator ? { module: r.definingModule.module, exports: r.validator.exports } : null))
      bad.push(`${e.schema}: door`);
    if (!eq(e.verify.selfchecks, r.selfchecks)) bad.push(`${e.schema}: selfchecks`);
    if (!eq(e.appearsIn, r.appearsIn)) bad.push(`${e.schema}: appearsIn`);
  }
  check('C2: every recipe entry carries the index mapping verbatim', bad.length === 0, bad.join('; '));
}
{
  const grouped = committed.discover.subSurfaces.flatMap((g) => g.entries);
  const all = entries.map((e) => e.schema || e.id);
  check(
    'C3: the groups partition the family exactly',
    eq([...grouped].sort(), [...all].sort()) && grouped.length === all.length,
  );
  const recordContract = JSON.parse(readApp('scripts/kcRecordContracts.manifest.json'));
  const deferred = (recordContract.discover.deferred || [])
    .filter((d) => d.name === familyName)
    .map((d) => d.schema)
    .sort();
  check(
    'C3: the discharge names exactly the record contract’s deferred recipe set, and enters all of it',
    eq(committed.discover.discharges.schemas, deferred) && eq(deferred, recipeEntries.map((e) => e.schema).sort()),
    deferred.join(', '),
  );
}
{
  const manifest = readApp('selfcheck.manifest');
  check(
    'C4: this suite is registered in app/selfcheck.manifest',
    manifest.split('\n').some((l) => l.trim() === 'node scripts/kcProjectFormats.selfcheck.mjs'),
  );
  const system = JSON.parse(readApp('scripts/selfcheckSystem.manifest.json'));
  const systemText = JSON.stringify(system);
  check('C4: the regenerated step-2 contract carries this suite', systemText.includes('kcProjectFormats.selfcheck'));
  check(
    'C4: the committed record index regenerates byte-identical (this slice perturbs it not at all)',
    readApp('scripts/kcRecordIndex.manifest.json') === serializeRecordIndex(),
  );
  check(
    'C4: the committed record contract regenerates byte-identical (the deferral is discharged by pointer, not by edit)',
    readApp('scripts/kcRecordContracts.manifest.json') === serializeRecordContracts(),
  );
}

// D — paths re-derived independently
function classify2(moduleRel, doorExports) {
  const text = read(moduleRel);
  const doorSet = new Set(doorExports);
  const query = [];
  const act = [];
  const other = [];
  for (const name of exportsOf(text)) {
    const params = paramsOf(text, name);
    if (doorSet.has(name)) {
      if (DOOR_READ_PREFIXES.some((p) => name.startsWith(p))) {
        query.push({ source: { module: moduleRel, export: name }, params, door: true });
      }
      continue;
    }
    if (READ_PREFIXES.some((p) => name.startsWith(p)))
      query.push({ source: { module: moduleRel, export: name }, params });
    else if (WRITE_PREFIXES.some((p) => name.startsWith(p)))
      act.push({ source: { module: moduleRel, export: name }, params });
    else other.push(name);
  }
  return { door: { module: moduleRel, exports: [...doorExports].sort() }, query, act, otherExports: other };
}

function specEntry(spec) {
  const text = read(spec.module);
  if (spec.kind === 'document')
    return projectEntries.find((e) => e.id === `project-document/${constVal(text, spec.versionConst)}`);
  if (spec.kind === 'document-legacy') return projectEntries.find((e) => e.id === 'project-document/legacy');
  if (spec.kind === 'session')
    return projectEntries.find(
      (e) => e.id === `${constVal(text, spec.nameConst)}/${constVal(text, spec.versionConst)}`,
    );
  if (spec.kind === 'session-zero')
    return projectEntries.find((e) => e.id === `${constVal(text, 'KCPROJECT_FORMAT')}/0`);
  if (spec.kind === 'manifest')
    return projectEntries.find((e) => e.id === `project-manifest/${constVal(text, spec.versionConst)}`);
  if (spec.kind === 'lock')
    return projectEntries.find((e) => e.id === `project-lock/${constVal(text, spec.versionConst)}`);
  return projectEntries.find((e) => e.id === 'project-recents');
}

{
  const bad = [];
  for (const e of recipeEntries) {
    const r = indexFamily.find((x) => x.schema === e.schema);
    const c = classify2(r.definingModule.module, r.validator ? r.validator.exports : []);
    if (!eq(e.query, c.query)) bad.push(`${e.schema}: query`);
    if (!eq(e.act, c.act)) bad.push(`${e.schema}: act`);
    if (!eq(e.otherExports, c.otherExports)) bad.push(`${e.schema}: otherExports`);
  }
  for (const spec of PROJECT_FORMAT_SPECS) {
    const e = specEntry(spec);
    if (!e) {
      bad.push(`${spec.id}: entry missing`);
      continue;
    }
    const c = classify2(spec.module, spec.doorExports);
    if (!eq(e.door, c.door)) bad.push(`${e.id}: door`);
    if (!eq(e.query, c.query)) bad.push(`${e.id}: query`);
    if (!eq(e.act, c.act)) bad.push(`${e.id}: act`);
    if (!eq(e.otherExports, c.otherExports)) bad.push(`${e.id}: otherExports`);
    if (!eq(e.definingModule, { module: spec.module, how: 'spec' })) bad.push(`${e.id}: definingModule`);
  }
  check(
    'D1: every entry’s door/query/act/otherExports re-derive from its defining module',
    bad.length === 0,
    bad.join('; '),
  );
}

// E — fields and era re-derived independently
function recipeFields2(text, version) {
  const body = bodyOf(text, 'parseRecipe');
  const m = body.match(/const\s+recipe\s*=\s*\{/);
  if (!m) return [];
  const open = m.index + m[0].length - 1;
  const close = braceEnd(body, open);
  const base = [];
  let spread = [];
  for (const seg of topParts(body.slice(open + 1, close))) {
    const sm = seg.match(/\.\.\.\(\s*\w+\s*\?\s*\{([\s\S]*)\}\s*:\s*\{\}\s*\)/);
    if (sm) {
      spread = [...sm[1].matchAll(new RegExp(`(${ID})\\s*:`, 'g'))].map((x) => x[1]);
      continue;
    }
    const km = seg.match(new RegExp(`^\\s*(${ID})\\s*:`));
    if (km) base.push(km[1]);
  }
  const branch = bodyOf(text, 'parseRecipe', true).match(/key === 'stack'[^)]*\)/);
  const stackFor = [];
  if (branch) {
    if (/RECIPE_VERSION_2/.test(branch[0])) stackFor.push(2);
    if (/\bv3\b/.test(branch[0])) stackFor.push(3);
  }
  const keys = [...base];
  if (stackFor.includes(version)) keys.push('stack');
  if (version === 3) keys.push(...spread);
  return [...new Set(keys)];
}

{
  const bad = [];
  const mod = indexFamily[0].definingModule.module;
  const text = read(mod);
  // the writer's emission ternary, re-read
  const em = bodyOf(text, 'encodeRecipe').match(/lines\s*=\s*\[\s*([^,\]]+),/);
  const ternary = em ? [...em[1].matchAll(/RECIPE_VERSION[0-9_]*/g)].map((x) => x[0]) : [];
  const valByConst = {};
  for (const r of indexFamily) {
    for (const m of strip(text).matchAll(new RegExp(`const\\s+(${ID})\\s*=\\s*'${r.name}\\/${r.version}'`, 'g'))) {
      valByConst[m[1]] = r.version;
    }
  }
  const emittedDefault = valByConst[ternary[2]];
  const emittedLegacy = [valByConst[ternary[0]], valByConst[ternary[1]]];
  // live callers of the writer, re-censused
  const callers = [];
  for (const f of walkSrc()) {
    if (f === mod || f.includes('.selfcheck.')) continue;
    for (const line of read(f).split('\n')) {
      if (/\bencodeRecipe\s*\(/.test(line) && !line.trim().startsWith('//')) {
        callers.push({ file: f, legacy: /\blegacy\b/.test(line) });
      }
    }
  }
  for (const e of recipeEntries) {
    if (!eq(e.fields.names, recipeFields2(text, e.version))) bad.push(`${e.schema}: fields`);
    if (e.era.state !== 'written' || !eq(e.era.producedBy, [mod]) || !eq(e.era.recognizedBy, [mod])) {
      bad.push(`${e.schema}: era shape`);
    }
    if (e.version === emittedDefault) {
      if (!callers.length || callers.some((c) => c.legacy)) bad.push(`${e.schema}: default era census`);
    } else if (!emittedLegacy.includes(e.version)) {
      bad.push(`${e.schema}: not emittable by the writer at all`);
    }
  }
  check(
    'E1: recipe fields and eras re-derive (all three written; only the newest by default)',
    bad.length === 0,
    bad.join('; '),
  );
}

function legacyReads2(moduleRel) {
  const text = read(moduleRel);
  const body = bodyOf(text, 'parseProject');
  const start = body.indexOf('isLegacy');
  if (start < 0) return [];
  const open = body.indexOf('{', start);
  const block = body.slice(open + 1, braceEnd(body, open));
  const keys = new Set();
  const collect = (t, param) => {
    for (const m of t.matchAll(new RegExp(`\\b${param}\\.(${ID})`, 'g'))) {
      if (
        !t
          .slice(m.index + m[0].length)
          .trimStart()
          .startsWith('(')
      )
        keys.add(m[1]);
    }
  };
  collect(block, 'raw');
  for (const m of block.matchAll(new RegExp(`\\b(${ID})\\(\\s*raw\\b`, 'g'))) {
    if (['if', 'for', 'while', 'switch'].includes(m[1])) continue;
    const params = paramsOf(text, m[1]);
    if (params.length) collect(bodyOf(text, m[1]), params[0].split('=')[0].trim());
  }
  return [...keys].sort();
}

{
  const bad = [];
  const docRel = 'app/src/state/projectDocument.js';
  const docText = read(docRel);
  const docEntry = projectEntries.find((e) => e.id.startsWith('project-document/') && e.version !== 'legacy');
  const cat = blank(strip(docText)).match(/const\s+DOC_FIELD_CLASS\s*=\s*(?:Object\.freeze\s*\(\s*)?\{/);
  const catKeys = cat ? keysAt(blank(strip(docText)), cat.index + cat[0].length - 1) : [];
  if (!eq(docEntry.fields.names, catKeys)) bad.push('document: fields != the frozen catalogue');
  const ser = bodyOf(docText, 'serializeProject');
  if (!(ser.includes('version') && ser.includes('PROJECT_VERSION')))
    bad.push('document: writer does not stamp the version');
  if (docEntry.era.state !== 'written') bad.push('document: era not written');
  const fixture = JSON.parse(read('app/src/state/fixtures/all-era-project.json'));
  if (fixture.version !== docEntry.version) bad.push('document: the all-era fixture is not of this version');
  if (!Object.keys(fixture).every((k) => catKeys.includes(k))) bad.push('document: fixture keys escape the catalogue');

  const legacy = projectEntries.find((e) => e.id === 'project-document/legacy');
  if (!eq(legacy.fields.names, legacyReads2(docRel))) bad.push('legacy: fields != the legacy branch reads');
  if (legacy.era.state !== 'load-only' || legacy.era.producedBy.length !== 0) bad.push('legacy: era not load-only');
  if (!/version\s*:/.test(ser)) bad.push('legacy: the writer can omit the version after all');

  const fileRel = 'app/src/state/projectFile.mjs';
  const fileText = read(fileRel);
  const session = projectEntries.find((e) => e.version === 1 && e.identification.nameConst === 'KCPROJECT_FORMAT');
  const envKeys = literalKeys(bodyOf(fileText, 'writeSessionFile', true), /(?:const|let)\s+env\s*=\s*\{/);
  if (!eq(session.fields.names, envKeys)) bad.push('session: fields != the writer envelope');
  if (session.identification.nameValue !== constVal(fileText, 'KCPROJECT_FORMAT')) bad.push('session: name const');
  if (session.identification.versionValue !== constVal(fileText, 'KCPROJECT_VERSION'))
    bad.push('session: version const');
  if (!bodyOf(fileText, 'writeSessionFile', true).includes('formatTag'))
    bad.push('session: writer does not compose the tag');
  if (session.era.state !== 'written') bad.push('session: era not written');

  const zero = projectEntries.find((e) => e.version === 0);
  const autoKeys = literalKeys(bodyOf(docText, 'writeAutosave', true), /JSON\.stringify\(\s*\{/);
  if (!eq(zero.fields.names, autoKeys)) bad.push('session-zero: fields != the autosave envelope');
  if (!eq(zero.identification.migrationKeys, [0])) bad.push('session-zero: migrations keys not exactly [0]');
  if (zero.era.state !== 'load-only' || zero.era.producedBy.length !== 0) bad.push('session-zero: era not load-only');

  const manifest = projectEntries.find((e) => e.id.startsWith('project-manifest/'));
  const manKeys = literalKeys(bodyOf(fileText, 'writeManifest', true), /JSON\.stringify\(\s*\{/);
  if (!eq(manifest.fields.names, manKeys)) bad.push('manifest: fields != the writer literal');
  if (manifest.identification.kindValue !== constVal(fileText, 'MANIFEST_KIND')) bad.push('manifest: kind const');
  if (!bodyOf(fileText, 'readManifest').includes('MANIFEST_VERSION'))
    bad.push('manifest: door does not check the version');

  const lockRel = 'app/src/project/projectLock.mjs';
  const lockText = read(lockRel);
  const lock = projectEntries.find((e) => e.id.startsWith('project-lock/'));
  const lockKeys = literalKeys(bodyOf(lockText, 'writeLock', true), /JSON\.stringify\(\s*\{/);
  if (!eq(lock.fields.names, lockKeys)) bad.push('lock: fields != the writer literal');
  if (lock.identification.kindValue !== constVal(lockText, 'LOCK_KIND')) bad.push('lock: kind const');
  if (lock.identification.file !== constVal(lockText, 'LOCK_FILE')) bad.push('lock: file const');
  if (bodyOf(lockText, 'readLock').includes('LOCK_VERSION')) bad.push('lock: the door checks the version after all');
  if (!lock.era.note.includes('does NOT check')) bad.push('lock: the as-found note is missing');

  const recRel = 'app/src/project/projectRecents.mjs';
  const rec = projectEntries.find((e) => e.id === 'project-recents');
  const recKeys = literalKeys(bodyOf(read(recRel), 'sanitizeRecents'), /push\(\s*\{/);
  if (!eq(rec.fields.names, recKeys)) bad.push('recents: fields != the sanitizer literal');
  if (rec.identification.storageKey !== constVal(read('app/src/project/projectFolderLive.mjs'), 'RECENTS_KEY')) {
    bad.push('recents: storage key');
  }
  if (rec.era.state !== 'written' || rec.version !== null) bad.push('recents: era/version shape');
  check(
    'E1: every project entry’s fields, identification and era re-derive from writers vs readers',
    bad.length === 0,
    bad.join('; '),
  );
}

// F — the contract minimum
{
  const act = committed.act.find((a) => a.name === 'regenerate-project-formats');
  check(
    'F1: the surface Act is the regeneration command, typed, with failure modes',
    !!act &&
      act.command === 'node scripts/writeKcProjectFormats.mjs' &&
      act.input !== undefined &&
      act.output !== undefined &&
      Array.isArray(act.failureModes),
  );
  check(
    'F1: every surface Query is typed (input, output, failure modes)',
    committed.query.every((q) => q.input !== undefined && q.output !== undefined && Array.isArray(q.failureModes)),
  );
  check(
    'F1: Verify names this suite as the readback',
    eq(committed.verify.selfchecks, ['scripts/kcProjectFormats.selfcheck.mjs']),
  );
  const bad = [];
  for (const e of recipeEntries) {
    for (const k of [
      'schema',
      'name',
      'version',
      'group',
      'definingModule',
      'door',
      'fields',
      'query',
      'act',
      'otherExports',
      'era',
      'verify',
      'appearsIn',
      'dataFiles',
    ]) {
      if (!(k in e)) bad.push(`${e.schema}: missing ${k}`);
    }
  }
  for (const e of projectEntries) {
    for (const k of [
      'id',
      'version',
      'group',
      'identification',
      'definingModule',
      'door',
      'fields',
      'query',
      'act',
      'otherExports',
      'era',
      'verify',
      'operatedBy',
    ]) {
      if (!(k in e)) bad.push(`${e.id}: missing ${k}`);
    }
  }
  check('F2: every entry carries the contract minimum', bad.length === 0, bad.join('; '));
}

// G — description only
{
  const banned = /^(grant|grants|permission|permissions|handler|execute|invoke|authority)$/i;
  const badKeys = [];
  const walk = (value, path) => {
    if (Array.isArray(value)) return value.forEach((v, i) => walk(v, `${path}[${i}]`));
    if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) {
        if (banned.test(k)) badKeys.push(`${path}.${k}`);
        walk(v, `${path}.${k}`);
      }
    }
  };
  walk(committed, '$');
  check(
    'G1: description only — no grant-shaped key anywhere in the contract',
    badKeys.length === 0,
    badKeys.join(', '),
  );
}

console.log(
  failures === 0
    ? `\nkcProjectFormats selfcheck OK — ${entries.length} entries (${recipeEntries.length} recipe formats + ${projectEntries.length} project formats), byte-pinned to a fresh generation.`
    : `\nkcProjectFormats selfcheck FAILED — ${failures} check(s).`,
);
process.exit(failures === 0 ? 0 : 1);
