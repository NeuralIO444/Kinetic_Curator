// kcProjectFormats.mjs — the project/recipe formats contract generator
// (issue #2444 step 5, final slice: inventory section 3.2).
//
// Gives the project file machinery (app/src/project/, app/src/state/) and
// the recipe text family their contract entries in the one surface format.
// Unlike the kc-* record families, the project formats mostly carry NO
// schema string of their own: the session file composes its tag from a
// name const and a version const, the manifest and the lock carry a kind
// string plus a numeric v, the project document carries a bare numeric
// version, and the recents list is unversioned. So this generator states
// each format's identification exactly as the code states it (in each
// entry's identification block) and derives everything else — door,
// fields, paths, era, proving suites — from the defining module's own
// source, the way the per-record contract generator does for its family.
//
// The recipe entries are read out of the kc-* record index at generation
// time (selected by family name, never by a typed schema literal): this
// contract is where that family's deferred contract entries land, and the
// index mapping is carried verbatim, exactly as the record contract pins
// it for the schemas it enters itself.
//
// Era honesty is this family's hazard and is derived, never assumed:
// an era is written only where a writer in the tree can still emit it
// (the writer's own emission expression, plus a census of its live
// callers), and load-only where only the door still recognises it.
//
// Description only: this module grants nothing. The only Act the surface
// offers is regenerating this contract. No app code imports this module.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import { buildRecordIndex, registeredSuites } from './kcRecordIndex.mjs';

// The surface stamp is COMPOSED from a name const and a version const,
// never typed as one literal: the record index censuses schema-shaped
// literals across app/scripts, and a literal stamp here would enter that
// census as a schema with no defining module and break the record
// contract's coverage pin (its entries and deferred set must equal the
// index census exactly). Composing the stamp is the same shape the
// performance and taste records' own defining modules use. Flagged for
// QA in the staging report.
export const PROJECT_FORMATS_NAME = 'kc-project-formats';
export const PROJECT_FORMATS_VERSION = 1;
export const PROJECT_FORMATS_ID = `${PROJECT_FORMATS_NAME}/${PROJECT_FORMATS_VERSION}`;
export const PROJECT_FORMATS_FILE = 'scripts/kcProjectFormats.manifest.json';

// The family name the recipe entries are selected by (a bare family name
// carries no version and is not a schema literal).
export const RECIPE_FAMILY = 'kc-recipe';

// The verb vocabulary, restated as this generator's own constants (the
// per-record contract generator exports the same values; this slice's
// selfcheck pins the two sets equal so the family contracts cannot drift
// apart silently).
export const READ_PREFIXES = [
  'parse',
  'sniff',
  'load',
  'read',
  'decode',
  'unpack',
  'extract',
  'describe',
  'list',
  'resolve',
  'boot',
  'get',
  'find',
  'scan',
];
export const WRITE_PREFIXES = [
  'save',
  'write',
  'encode',
  'pack',
  'serialize',
  'stringify',
  'build',
  'make',
  'create',
  'compose',
  'stamp',
  'emit',
  'record',
  'capture',
  'export',
  'set',
  'add',
  'append',
  'log',
];
export const DOOR_READ_PREFIXES = ['parse', 'sniff', 'load', 'read', 'decode', 'unpack'];

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const REPO = join(APP, '..');

const read = (rel) => readFileSync(join(REPO, rel), 'utf8');
const readApp = (rel) => readFileSync(join(APP, rel), 'utf8');

// --- source-reading helpers (this module's own implementations) --------

function stripComments(src) {
  let out = '';
  let i = 0;
  let state = 'code';
  let quote = '';
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1] ?? '';
    if (state === 'code') {
      if (c === '/' && n === '/') {
        state = 'line';
        i += 2;
        continue;
      }
      if (c === '/' && n === '*') {
        state = 'block';
        i += 2;
        continue;
      }
      if (c === "'" || c === '"' || c === '`') {
        state = 'string';
        quote = c;
        out += c;
        i += 1;
        continue;
      }
      out += c;
      i += 1;
      continue;
    }
    if (state === 'line') {
      if (c === '\n') {
        state = 'code';
        out += c;
      }
      i += 1;
      continue;
    }
    if (state === 'block') {
      if (c === '*' && n === '/') {
        state = 'code';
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
    if (c === quote) state = 'code';
    i += 1;
  }
  return out;
}

function blankStrings(src) {
  return src.replace(
    /'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g,
    (m) => m[0] + ' '.repeat(Math.max(0, m.length - 2)) + (m.length > 1 ? m[m.length - 1] : ''),
  );
}

function matchBrace(src, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitTop(text) {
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

const IDENT = '[A-Za-z_$][A-Za-z0-9_$]*';

function exportsOf(src) {
  const clean = blankStrings(stripComments(src));
  const names = new Set();
  for (const m of clean.matchAll(new RegExp(`export\\s+(?:async\\s+)?function\\s+(${IDENT})`, 'g'))) names.add(m[1]);
  for (const m of clean.matchAll(new RegExp(`export\\s+const\\s+(${IDENT})`, 'g'))) names.add(m[1]);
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

function signatureOf(src, fn) {
  const clean = blankStrings(stripComments(src));
  const re = new RegExp(`(?:export\\s+)?(?:async\\s+)?function\\s+${fn}\\s*\\(([^)]*)\\)`);
  const m = clean.match(re);
  if (m)
    return splitTop(m[1])
      .map((s) => s.trim())
      .filter(Boolean);
  const re2 = new RegExp(`(?:export\\s+)?const\\s+${fn}\\s*=\\s*(?:async\\s*)?\\(([^)]*)\\)\\s*=>`);
  const m2 = clean.match(re2);
  if (m2)
    return splitTop(m2[1])
      .map((s) => s.trim())
      .filter(Boolean);
  return [];
}

// A function body with comments stripped but strings INTACT — for the
// writers whose stamped literal rides inside a template literal, where
// blanking the strings would blank the very literal being derived. Only
// used on writer bodies, whose literals carry no braces inside strings.
function fnBodyText(src, fn) {
  const clean = stripComments(src);
  const re = new RegExp(`(?:export\\s+)?(?:async\\s+)?function\\s+${fn}\\s*\\([^)]*\\)\\s*\\{`);
  const m = clean.match(re);
  if (!m) return '';
  const open = m.index + m[0].length - 1;
  const close = matchBrace(clean, open);
  return close > open ? clean.slice(open + 1, close) : '';
}

function fnBody(src, fn) {
  const clean = blankStrings(stripComments(src));
  const re = new RegExp(`(?:export\\s+)?(?:async\\s+)?function\\s+${fn}\\s*\\([^)]*\\)\\s*\\{`);
  const m = clean.match(re);
  if (m) {
    const open = m.index + m[0].length - 1;
    const close = matchBrace(clean, open);
    return close > open ? clean.slice(open + 1, close) : '';
  }
  const re2 = new RegExp(`(?:export\\s+)?const\\s+${fn}\\s*=\\s*(?:async\\s*)?\\([^)]*\\)\\s*=>\\s*\\{`);
  const m2 = clean.match(re2);
  if (m2) {
    const open = m2.index + m2[0].length - 1;
    const close = matchBrace(clean, open);
    return close > open ? clean.slice(open + 1, close) : '';
  }
  return '';
}

// The string/numeric value of a module-level const, read from the raw
// source (comments stripped, strings intact).
function constValue(src, name) {
  const clean = stripComments(src);
  const re = new RegExp(`(?:export\\s+)?const\\s+${name}\\s*=\\s*('(?:[^'\\\\]|\\\\.)*'|"(?:[^"\\\\]|\\\\.)*"|[0-9]+)`);
  const m = clean.match(re);
  if (!m) return null;
  if (/^[0-9]+$/.test(m[1])) return Number(m[1]);
  return m[1].slice(1, -1);
}

// Top-level keys of the object literal whose opening brace is at openIdx
// in comment-stripped, string-blanked source.
function objectKeys(clean, openIdx) {
  const close = matchBrace(clean, openIdx);
  if (close < 0) return [];
  const inner = clean.slice(openIdx + 1, close);
  const keys = [];
  for (const seg of splitTop(inner)) {
    if (seg.trim().startsWith('...')) continue;
    const km =
      seg.match(new RegExp(`^\\s*(?:(${IDENT})|'([^']+)'|"([^"]+)")\\s*:`)) ||
      seg.match(new RegExp(`^\\s*(${IDENT})\\s*$`));
    if (km && (km[1] || km[2] || km[3])) keys.push(km[1] || km[2] || km[3]);
  }
  return keys;
}

function literalKeysInBody(body, markerRe) {
  const m = body.match(markerRe);
  if (!m) return [];
  const open = m.index + m[0].length - 1;
  return objectKeys(body, open);
}

function verbOf(name) {
  if (READ_PREFIXES.some((p) => name.startsWith(p))) return 'read';
  if (WRITE_PREFIXES.some((p) => name.startsWith(p))) return 'write';
  return 'other';
}

function isDoorRead(name) {
  return DOOR_READ_PREFIXES.some((p) => name.startsWith(p));
}

// The path classification, the same rule the record contract states:
// door exports that read are the format's query paths through the door
// (flagged as such); every other door export lives only in the entry's
// door block; non-door exports split by verb into query / act /
// otherExports. A classification is always re-derived from the source —
// nothing is stated here.
function classifyPaths(moduleRel, doorExports) {
  const src = read(moduleRel);
  const doorSet = new Set(doorExports);
  const door = { module: moduleRel, exports: [...doorExports].sort() };
  const query = [];
  const act = [];
  const other = [];
  for (const name of exportsOf(src)) {
    const params = signatureOf(src, name);
    if (doorSet.has(name)) {
      if (isDoorRead(name)) query.push({ source: { module: moduleRel, export: name }, params, door: true });
      continue;
    }
    const verb = verbOf(name);
    if (verb === 'read') query.push({ source: { module: moduleRel, export: name }, params });
    else if (verb === 'write') act.push({ source: { module: moduleRel, export: name }, params });
    else other.push(name);
  }
  return { door, query, act, otherExports: other };
}

// --- tree walking (caller census / operator census) --------------------

function walkFiles(rootAbs, rootRel) {
  const out = [];
  const walk = (abs, rel) => {
    for (const name of readdirSync(abs).sort()) {
      const a = join(abs, name);
      const r = `${rel}/${name}`;
      if (statSync(a).isDirectory()) walk(a, r);
      else if (/\.(?:js|jsx|mjs)$/.test(name)) out.push(r);
    }
  };
  walk(rootAbs, rootRel);
  return out.sort();
}

const SRC_FILES = walkFiles(join(APP, 'src'), 'app/src');
const OPERATOR_FILES = [...SRC_FILES, ...walkFiles(join(APP, 'scripts'), 'app/scripts')].filter(
  (f) => !f.includes('.selfcheck.'),
);

function importersOf(moduleRel) {
  const out = [];
  for (const f of OPERATOR_FILES) {
    if (f === moduleRel) continue;
    const src = read(f);
    for (const m of src.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
      const spec = m[1];
      if (!spec.startsWith('.')) continue;
      const parts = join(dirname(f), spec).split('/').join('/');
      if (parts === moduleRel || `${parts}.js` === moduleRel || `${parts}.mjs` === moduleRel) {
        out.push(f);
        break;
      }
    }
  }
  return out.sort();
}

// Registered suites (from app/selfcheck.manifest) whose source includes
// a literal — the format-discriminator evidence for a proving suite.
function suitesNaming(literal) {
  return registeredSuites().filter((s) => read(s).includes(literal));
}

function ownSuites(moduleRel) {
  const dir = dirname(moduleRel);
  const stem = moduleRel
    .split('/')
    .pop()
    .replace(/\.(?:js|mjs)$/, '');
  return registeredSuites().filter((s) => {
    const file = s.split('/').pop();
    return (
      dirname(s) === dir &&
      (file === `${stem}.selfcheck.mjs` || (file.startsWith(`${stem}.`) && file.includes('.selfcheck.')))
    );
  });
}

function suitesImporting(moduleRel) {
  return registeredSuites().filter((s) => {
    const src = read(s);
    for (const m of src.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
      const spec = m[1];
      if (!spec.startsWith('.')) continue;
      const parts = join(dirname(s), spec).split('/').join('/');
      if (parts === moduleRel || `${parts}.js` === moduleRel || `${parts}.mjs` === moduleRel) return true;
    }
    return false;
  });
}

function verifySuites(spec, moduleRel) {
  const set = new Set();
  const rule = spec.suiteRule || {};
  if (rule.own) for (const s of ownSuites(moduleRel)) set.add(s);
  if (rule.discriminator) for (const s of suitesNaming(rule.discriminator)) set.add(s);
  if (rule.importing) for (const s of suitesImporting(moduleRel)) set.add(s);
  const order = registeredSuites();
  return [...set].sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

// --- the recipe family ---------------------------------------------------

// The writer's emission expression, read out of the writer's body: the
// first array element of the emitted lines is a ternary over the legacy
// opt and the stack's presence whose leaves are the version consts.
// Returns { default, legacyWithStack, legacyWithoutStack } as const names.
function recipeEmission(writerBody) {
  const m = writerBody.match(/lines\s*=\s*\[\s*([^,\]]+),/);
  if (!m) return null;
  const expr = m[1];
  const consts = [...expr.matchAll(/RECIPE_VERSION[0-9_]*/g)].map((x) => x[0]);
  // Shape: legacy ? ( stack ? A : B ) : C — default C, legacy+stack A,
  // legacy without stack B.
  if (consts.length !== 3) return null;
  return { legacyWithStack: consts[0], legacyWithoutStack: consts[1], default: consts[2] };
}

// Live callers of the recipe writer (selfchecks excluded, the defining
// module itself excluded), with whether the call passes the legacy opt.
function recipeWriterCensus(writerName, selfModule) {
  const out = [];
  const re = new RegExp(`\\b${writerName}\\s*\\(`);
  for (const f of SRC_FILES) {
    if (f === selfModule || f.includes('.selfcheck.')) continue;
    const src = read(f);
    for (const line of src.split('\n')) {
      if (re.test(line) && !line.trim().startsWith('//')) {
        out.push({ file: f, legacyOpt: /\blegacy\b/.test(line) });
      }
    }
  }
  return out;
}

// The versions whose door branch admits the stack key, read from the
// branch condition in the string-intact door body (the key name the
// branch compares against is a string literal, so a string-blanked body
// cannot see this branch at all).
function recipeStackVersions(doorTextBody) {
  const branch = doorTextBody.match(/key === 'stack'[^)]*\)/);
  const versions = [];
  if (branch) {
    if (/RECIPE_VERSION_2/.test(branch[0])) versions.push(2);
    if (/\bv3\b/.test(branch[0])) versions.push(3);
  }
  return versions;
}

// The fields one recipe version's door record carries: the keys of the
// record literal the door builds, plus the conditionally accepted stack
// key, plus the newest version's conditional spread keys.
function recipeFields(doorBody, version, stackVersions) {
  const clean = doorBody;
  const m = clean.match(/const\s+recipe\s*=\s*\{/);
  if (!m) return [];
  const open = m.index + m[0].length - 1;
  const close = matchBrace(clean, open);
  const inner = clean.slice(open + 1, close);
  const base = [];
  let spreadKeys = [];
  for (const seg of splitTop(inner)) {
    const spread = seg.match(/\.\.\.\(\s*\w+\s*\?\s*\{([\s\S]*)\}\s*:\s*\{\}\s*\)/);
    if (spread) {
      spreadKeys = [...spread[1].matchAll(new RegExp(`(${IDENT})\\s*:`, 'g'))].map((x) => x[1]);
      continue;
    }
    const km = seg.match(new RegExp(`^\\s*(${IDENT})\\s*:`));
    if (km) base.push(km[1]);
  }
  const keys = [...base];
  if (stackVersions.includes(version)) keys.push('stack');
  if (version === 3) keys.push(...spreadKeys);
  return [...new Set(keys)];
}

function recipeEntries(index) {
  const family = index.discover.records.filter((r) => r.name === RECIPE_FAMILY);
  const byVersion = new Map(family.map((r) => [r.version, r]));
  const moduleRel = family[0].definingModule.module;
  const src = read(moduleRel);
  const clean = blankStrings(stripComments(src));
  const doorBody = fnBody(src, 'parseRecipe');
  const stackVersions = recipeStackVersions(fnBodyText(src, 'parseRecipe'));
  const emission = recipeEmission(fnBody(src, 'encodeRecipe'));
  const census = recipeWriterCensus('encodeRecipe', moduleRel);
  const versionByConst = {};
  for (const r of family) {
    for (const m of stripComments(src).matchAll(
      new RegExp(`(?:export\\s+)?const\\s+(${IDENT})\\s*=\\s*'${r.name.replace(/[/]/g, '\\/')}\\/${r.version}'`, 'g'),
    )) {
      versionByConst[m[1]] = r.version;
    }
  }
  const emittedByConst = {};
  if (emission) {
    emittedByConst[versionByConst[emission.default]] = 'the default emission (no legacy opt)';
    emittedByConst[versionByConst[emission.legacyWithStack]] = 'the legacy emission when a stack rides';
    emittedByConst[versionByConst[emission.legacyWithoutStack]] = 'the legacy emission without a stack';
  }
  const liveCallers = census.map((c) => c.file);
  return family.map((r) => {
    const paths = classifyPaths(moduleRel, r.validator.exports);
    const emitted = emittedByConst[r.version];
    const eraNote =
      r.version === Math.max(...family.map((x) => x.version))
        ? `Written today: the writer's default emission stamps this version, and its live callers (${liveCallers.join(', ') || 'none'}) pass no legacy opt. The door reads it back.`
        : `Written, legacy path only: the writer can still emit this version (${emitted || 'emission expression not found'}), but no live caller passes the legacy opt — the live callers (${liveCallers.join(', ') || 'none'}) all take the default emission. The era survives in link compatibility, pinned by the recipe suites; it is NOT load-only, because the writer's legacy branch still produces it.`;
    return {
      schema: r.schema,
      name: r.name,
      version: r.version,
      group: 'recipe-formats',
      definingModule: r.definingModule,
      door: paths.door.exports.length ? { module: moduleRel, exports: r.validator.exports } : null,
      fields: {
        names: recipeFields(doorBody, r.version, stackVersions),
        sources: [`the record literal the door builds in ${moduleRel}`],
      },
      query: paths.query,
      act: paths.act,
      otherExports: paths.otherExports,
      era: {
        state: 'written',
        producedBy: [moduleRel],
        recognizedBy: [moduleRel],
        note: eraNote,
      },
      verify: { selfchecks: r.selfchecks },
      appearsIn: r.appearsIn,
      dataFiles: r.appearsIn.filter((f) => f.endsWith('.json')),
    };
  });
}

// --- the project formats -------------------------------------------------
//
// The project formats carry no census-visible schema string, so there is
// no index mapping to read them from: each format's SPEC below is a
// stated constant of this generator (the same pattern the record index
// uses for its stated source overrides — a pinned join where a rule
// cannot see whole). Every load-bearing fact the spec names — the door,
// the writer, the version consts — is then DERIVED from the defining
// module's source by the builders below, and this slice's selfcheck
// re-derives each one independently.

export const PROJECT_FORMAT_SPECS = [
  {
    id: 'project-document',
    kind: 'document',
    module: 'app/src/state/projectDocument.js',
    versionConst: 'PROJECT_VERSION',
    doorExports: ['parseProject'],
    writerExport: 'serializeProject',
    catalogueConst: 'DOC_FIELD_CLASS',
    suiteRule: { own: true, discriminator: 'all-era-project' },
  },
  {
    id: 'project-document-legacy',
    kind: 'document-legacy',
    module: 'app/src/state/projectDocument.js',
    doorExports: ['parseProject'],
    suiteRule: { own: true, discriminator: 'all-era-project' },
  },
  {
    id: 'session-file',
    kind: 'session',
    module: 'app/src/state/projectFile.mjs',
    nameConst: 'KCPROJECT_FORMAT',
    versionConst: 'KCPROJECT_VERSION',
    doorExports: ['readSessionFile', 'isProjectId'],
    writerExport: 'writeSessionFile',
    fieldsFunction: 'writeSessionFile',
    suiteRule: { own: true, discriminator: 'kcproject' },
  },
  {
    id: 'session-file-zero',
    kind: 'session-zero',
    module: 'app/src/state/projectFile.mjs',
    doorExports: ['readSessionFile'],
    suiteRule: { own: true, discriminator: 'kcproject' },
  },
  {
    id: 'project-manifest',
    kind: 'manifest',
    module: 'app/src/state/projectFile.mjs',
    kindConst: 'MANIFEST_KIND',
    versionConst: 'MANIFEST_VERSION',
    fileConst: 'MANIFEST_FILE',
    doorExports: ['readManifest', 'isProjectId'],
    writerExport: 'writeManifest',
    fieldsFunction: 'writeManifest',
    suiteRule: { own: true, discriminator: 'project.kc.json' },
  },
  {
    id: 'project-lock',
    kind: 'lock',
    module: 'app/src/project/projectLock.mjs',
    kindConst: 'LOCK_KIND',
    versionConst: 'LOCK_VERSION',
    fileConst: 'LOCK_FILE',
    doorExports: ['readLock'],
    writerExport: 'writeLock',
    fieldsFunction: 'writeLock',
    suiteRule: { importing: true },
  },
  {
    id: 'project-recents',
    kind: 'recents',
    module: 'app/src/project/projectRecents.mjs',
    doorExports: ['parseRecents', 'sanitizeRecents'],
    writerExport: 'touchRecents',
    fieldsFunction: 'sanitizeRecents',
    suiteRule: { own: true },
  },
];

function catalogueKeys(moduleRel, constName) {
  const clean = blankStrings(stripComments(read(moduleRel)));
  const m = clean.match(new RegExp(`const\\s+${constName}\\s*=\\s*(?:Object\\.freeze\\s*\\(\\s*)?\\{`));
  if (!m) return [];
  return objectKeys(clean, m.index + m[0].length - 1);
}

// The keys of the object literal a writer hands to JSON.stringify, or
// builds into a named envelope it then stringifies.
function writerLiteralKeys(body) {
  const direct = literalKeysInBody(body, /JSON\.stringify\(\s*\{/);
  if (direct.length) return direct;
  return literalKeysInBody(body, /(?:const|let)\s+[A-Za-z_$][A-Za-z0-9_$]*\s*=\s*\{/);
}

// Every raw.<key> property read inside a source block, plus the reads of
// one-hop same-module helpers the block calls with raw (their first
// parameter stands in for raw).
function legacyBlockReads(moduleRel, doorName) {
  const src = read(moduleRel);
  const clean = blankStrings(stripComments(src));
  const body = fnBody(src, doorName);
  const start = body.indexOf('isLegacy');
  if (start < 0) return [];
  const open = body.indexOf('{', start);
  const close = matchBrace(body, open);
  const block = body.slice(open + 1, close);
  const keys = new Set();
  const collect = (text, param) => {
    for (const m of text.matchAll(new RegExp(`\\b${param}\\.(${IDENT})`, 'g'))) {
      const after = text.slice(m.index + m[0].length).trimStart();
      if (!after.startsWith('(')) keys.add(m[1]);
    }
  };
  collect(block, 'raw');
  for (const m of block.matchAll(new RegExp(`\\b(${IDENT})\\(\\s*raw\\b`, 'g'))) {
    if (['if', 'for', 'while', 'switch'].includes(m[1])) continue;
    const params = signatureOf(src, m[1]);
    if (params.length) collect(fnBody(src, m[1]), params[0].split('=')[0].trim());
  }
  return [...keys].sort();
}

function migrationsKeys(moduleRel) {
  const clean = blankStrings(stripComments(read(moduleRel)));
  const m = clean.match(/const\s+MIGRATIONS\s*=\s*(?:Object\.freeze\s*\(\s*)?\{/);
  if (!m) return [];
  const open = m.index + m[0].length - 1;
  const close = matchBrace(clean, open);
  if (close < 0) return [];
  const inner = clean.slice(open + 1, close);
  return [...inner.matchAll(/(?:^|,)\s*(\d+)\s*:/g)].map((x) => Number(x[1]));
}

function projectEntry(spec) {
  const moduleRel = spec.module;
  const src = read(moduleRel);
  const paths = classifyPaths(moduleRel, spec.doorExports);
  const base = {
    group: 'project-formats',
    definingModule: { module: moduleRel, how: 'spec' },
    door: paths.door.exports.length ? paths.door : null,
    query: paths.query,
    act: paths.act,
    otherExports: paths.otherExports,
    verify: { selfchecks: verifySuites(spec, moduleRel) },
    operatedBy: importersOf(moduleRel),
  };
  const writerBody = spec.writerExport ? fnBodyText(src, spec.writerExport) : '';
  const doorBody = fnBody(src, spec.doorExports[0]);
  if (spec.kind === 'document') {
    const version = constValue(src, spec.versionConst);
    return {
      ...base,
      id: `project-document/${version}`,
      version,
      identification: {
        how: 'a numeric version field on the document, stamped by the writer from the module version const and checked by the door',
        versionConst: spec.versionConst,
        versionValue: version,
      },
      fields: {
        names: catalogueKeys(moduleRel, spec.catalogueConst),
        sources: [`the frozen field catalogue ${spec.catalogueConst} in ${moduleRel}`],
      },
      era: {
        state: 'written',
        producedBy: writerBody.includes('version') && writerBody.includes(spec.versionConst) ? [moduleRel] : [],
        recognizedBy: doorBody.includes(spec.versionConst) ? [moduleRel] : [],
        note: 'Written today: the writer stamps the current version on every document it serialises, and the door refuses any other version. The checked-in all-era fixture is a document of this version (the pre-flagship-maps era shape the golden suite keeps byte-identical), not a separate era.',
      },
    };
  }
  if (spec.kind === 'document-legacy') {
    return {
      ...base,
      id: 'project-document/legacy',
      version: 'legacy',
      identification: {
        how: 'the ABSENCE of the version field, with at least one of layout, palette or seed present — the door’s isLegacy test; the door normalises it to the current version on load',
      },
      fields: {
        names: legacyBlockReads(moduleRel, 'parseProject'),
        sources: [`the reads of the door's legacy branch in ${moduleRel}, including its one-hop helpers`],
      },
      era: {
        state: 'load-only',
        producedBy: [],
        recognizedBy: [moduleRel],
        note: 'Load-only: no writer in the tree emits a version-less document — the one writer stamps the version field unconditionally — while the door still recognises the shape and normalises it forward. This is the inventory’s era hazard, and here it is real.',
      },
    };
  }
  if (spec.kind === 'session') {
    const name = constValue(src, spec.nameConst);
    const version = constValue(src, spec.versionConst);
    return {
      ...base,
      id: `${name}/${version}`,
      version,
      identification: {
        how: 'the file opens with a tag line the writer composes from the name const and the version const (the joined literal never appears in the code) and the door matches with its format regex',
        nameConst: spec.nameConst,
        nameValue: name,
        versionConst: spec.versionConst,
        versionValue: version,
      },
      fields: {
        names: writerLiteralKeys(writerBody),
        sources: [`the envelope literal the writer builds in ${moduleRel}`],
      },
      era: {
        state: 'written',
        producedBy: writerBody.includes('formatTag') ? [moduleRel] : [],
        recognizedBy: doorBody.includes('versionOf') || fnBody(src, 'versionOf').length ? [moduleRel] : [],
        note: 'Written today: the writer stamps the current composed tag on every session file; the door refuses a newer version plainly rather than guessing.',
      },
    };
  }
  if (spec.kind === 'session-zero') {
    const mig = migrationsKeys(moduleRel);
    return {
      ...base,
      id: `${constValue(src, 'KCPROJECT_FORMAT')}/0`,
      version: 0,
      identification: {
        how: 'any parsed object WITHOUT the format tag is version 0 to the door’s classifier; the migrations table carries exactly one key, 0, which lifts the shape forward on open',
        migrationKeys: mig,
      },
      fields: {
        names: writerLiteralKeys(fnBody(read('app/src/state/projectDocument.js'), 'writeAutosave')),
        sources: ['the browser-autosave envelope literal writeAutosave builds in app/src/state/projectDocument.js'],
      },
      era: {
        state: 'load-only',
        producedBy: [],
        recognizedBy: [moduleRel],
        note: 'Load-only as a session file: the writer always stamps the composed tag, so no session file is ever written tag-less; the tag-less envelope survives as the browser autosave (a different surface, written by writeAutosave and read back by readAutosave) and as pre-format files the migration still lifts.',
      },
    };
  }
  if (spec.kind === 'manifest' || spec.kind === 'lock') {
    const kindValue = constValue(src, spec.kindConst);
    const version = constValue(src, spec.versionConst);
    const fileValue = spec.fileConst ? constValue(src, spec.fileConst) : null;
    const checksVersion = doorBody.includes(spec.versionConst);
    return {
      ...base,
      id: `${spec.id}/${version}`,
      version,
      identification: {
        how: 'a kind string field plus a numeric v field, both stamped from the module consts',
        kindConst: spec.kindConst,
        kindValue,
        versionConst: spec.versionConst,
        versionValue: version,
        ...(fileValue ? { file: fileValue } : {}),
      },
      fields: {
        names: writerLiteralKeys(writerBody),
        sources: [`the literal the writer hands to JSON.stringify in ${moduleRel}`],
      },
      era: {
        state: 'written',
        producedBy: writerBody.includes(spec.kindConst) && writerBody.includes(spec.versionConst) ? [moduleRel] : [],
        recognizedBy: doorBody.includes(spec.kindConst) ? [moduleRel] : [],
        note:
          spec.kind === 'lock'
            ? checksVersion
              ? 'Written today: the writer stamps kind and v on every lock, and the door checks both on read.'
              : 'Written today: the writer stamps kind and v on every lock. Stated as found: the door checks the kind, the owner and the timestamp — it does NOT check the v field.'
            : checksVersion
              ? 'Written today: the writer stamps kind and v on every manifest, and the door checks both on read.'
              : 'Written today: the writer stamps kind and v on every manifest; the door checks the kind on read.',
      },
    };
  }
  // recents
  const keyModule = 'app/src/project/projectFolderLive.mjs';
  const storageKey = constValue(read(keyModule), 'RECENTS_KEY');
  return {
    ...base,
    id: 'project-recents',
    version: null,
    identification: {
      how: 'unversioned: the entries carry no version stamp at all; the list lives in browser storage under a stated key and the sanitizer is the whole contract',
      storageKeyConst: `RECENTS_KEY in ${keyModule}`,
      storageKey,
    },
    fields: {
      names: literalKeysInBody(fnBody(src, spec.fieldsFunction), /push\(\s*\{/),
      sources: [`the entry literal the sanitizer pushes in ${moduleRel}`],
    },
    era: {
      state: 'written',
      producedBy: [moduleRel],
      recognizedBy: [moduleRel],
      note: 'Written today and unversioned: the writer-side touch and the sanitizer produce exactly this shape; with no version field there is no older era for the door to be load-only against.',
    },
  };
}

function projectEntries() {
  return PROJECT_FORMAT_SPECS.map(projectEntry);
}

// --- the surface -----------------------------------------------------------

export function buildProjectFormats() {
  const index = buildRecordIndex();
  const recipes = recipeEntries(index);
  const projects = projectEntries();
  const entries = [...recipes, ...projects];
  const recordContract = JSON.parse(readApp('scripts/kcRecordContracts.manifest.json'));
  const discharged = (recordContract.discover.deferred || [])
    .filter((d) => d.name === RECIPE_FAMILY)
    .map((d) => d.schema)
    .sort();
  const groups = [
    { id: 'recipe-formats', entries: recipes.map((e) => e.schema) },
    { id: 'project-formats', entries: projects.map((e) => e.id) },
  ];
  return {
    format: SURFACE_CONTRACT_FORMAT,
    surface: {
      id: PROJECT_FORMATS_ID,
      version: PROJECT_FORMATS_VERSION,
      descriptionOnly: true,
      effect:
        'none — this contract describes the project and recipe formats; it grants nothing and no code path in the app reads it',
    },
    discover: {
      capabilities: ['project-formats.list', 'project-formats.entry'],
      commands: [],
      subSurfaces: groups,
      sources: [
        'app/scripts/kcProjectFormats.mjs (generator — the formats are derived from the defining modules and the record index, never hand-listed)',
        'docs/design/contract-surface-inventory.md section 3.2 (the family this contract covers)',
      ],
      records: entries,
      deferred: [],
      discharges: {
        contract: 'scripts/kcRecordContracts.manifest.json',
        schemas: discharged,
        statement:
          'The record contract carries the recipe schemas as deferred, pointing at this slice. This contract enters them in full (the recipe-formats group above, derived from the record index mapping verbatim); the deferred entries stand as pointers to this contract and are not modified.',
      },
    },
    query: [
      {
        name: 'formats.list',
        input: {},
        output: { entries: 'array of the family contract entries (recipes, then project formats)' },
        failureModes: [],
      },
      {
        name: 'format.entry',
        input: { id: 'string — an entry schema (recipes) or id (project formats)' },
        output: { entry: 'the one contract entry' },
        failureModes: ['unknown id: no entry is returned'],
      },
    ],
    act: [
      {
        name: 'regenerate-project-formats',
        command: 'node scripts/writeKcProjectFormats.mjs',
        cwd: 'app',
        input: {},
        output: { file: PROJECT_FORMATS_FILE },
        effect: 'rewrites the generated contract from the defining modules and the record index',
        failureModes: ['a defining module that no longer parses fails the regeneration loudly'],
      },
    ],
    verify: {
      readback:
        're-running the generator reproduces the committed contract byte for byte; the drift selfcheck re-derives the fields, eras, paths and discharge independently',
      selfchecks: ['scripts/kcProjectFormats.selfcheck.mjs'],
    },
  };
}

export function serializeProjectFormats() {
  return `${JSON.stringify(buildProjectFormats(), null, 2)}\n`;
}
