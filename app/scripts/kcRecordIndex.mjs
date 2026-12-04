// scripts/kcRecordIndex.mjs — #2444 migration step 5, FIRST slice (§3.3 + §10 step 5 of the
// contract surface inventory): the kc-* record INDEX, stated in the ONE contract format,
// kc-surface-contract/1 — the format #2461 slice 4 defined in personas/personaManifest.mjs,
// whose constant this module imports rather than re-typing (one format, defined once; the
// migration converges surfaces onto it, it does not fork per-surface dialects).
//
//   INDEX FIRST, PER-RECORD ENTRIES LATER (the inventory's §10 step 5, verbatim order):
//       this slice builds ONLY the generated index — a registry of every kc-<name>/<version>
//       schema in the instrument, mapping schema → defining module → validator/sanitizer →
//       selfcheck (where one exists; the entry says so honestly where none does). The
//       per-record contract entries and the project/recipe formats (§3.2) are LATER slices
//       in step 5 and are NOT built here. No record, validator, door or behaviour changes:
//       every module named below is read, never written, by this generator.
//
//   GENERATED, NEVER HAND-MAINTAINED (the inventory's §3.3 migration note): the schema set
//       is DISCOVERED by scanning the source tree, never listed by hand. The scan reads
//       code + data files (.mjs/.js/.jsx/.py/.json) under app/src, app/scripts, app/qa,
//       app/e2e, studio and scripts, EXCLUDING *.selfcheck.* files (a suite's negative
//       examples are refused shapes it feeds its door, not schemas) and
//       excluding *.manifest.json files (the generated contracts of steps 1–4, which
//       restate schemas other modules define). Every schema string the scan finds appears
//       in the index; kcRecordIndex.selfcheck.mjs re-scans independently and pins that
//       completeness, plus byte-identity of the committed file with a fresh generation
//       (#2444 ruling 4 — a new schema, a moved validator or a dropped selfcheck without
//       regeneration fails the build).
//
//   THE DEFINING MODULE, BY A STATED RULE (never a hand list): for each schema, the
//       defining module is the first file, in root order (app/src, app/scripts, studio,
//       app/qa, app/e2e, scripts) then alphabetically, that DEFINES it — tier A: a const
//       assignment of the literal (`export const X = '<schema>'`, or the Python
//       `X = "<schema>"`); tier B: an object field (`schema:` / `format:` / `kind:` /
//       `id:` carrying the literal); tier C, when no file defines it in either form: the
//       file that mentions it most (code files before data files; ties broken by the
//       same order). A few schemas are exceptions the rule cannot see whole, kept in
//       RECORD_SOURCE_OVERRIDES below and pinned by the drift selfcheck: two are
//       composed, not literal (the take format and the taste file — each module assigns
//       the name and the version as separate constants), and three are catalogue/canonical
//       definitions a consumer's EXPECTED_* constant would otherwise outrank (the MLX
//       schema catalogue's cost-model and golden-embeddings entries, and the declared
//       cost-tiers JSON its own header calls the canonical source). An override names
//       the defining module the code itself designates; it never invents one.
//
//   VALIDATOR / SELFCHECK, DERIVED THE SAME WAY: the validator entry lists the defining
//       module's own exported validate*/sanitize*/check*/parse*/sniff*/is*/verify* names
//       (the instrument's door vocabulary), extracted from its source — null, stated
//       as-is, when the defining module exports none. One validator lives in a different
//       module than its schema's prose home and rides VALIDATOR_OVERRIDES, pinned the
//       same way. The selfcheck list is every *.selfcheck.* suite registered in
//       app/selfcheck.manifest whose source names the schema, plus the defining
//       module's own suite (same directory, the module's stem) — an empty list is
//       stated, never padded.
//
//   #2444 ruling 3: DESCRIPTION ONLY. The index states what exists and grants nothing —
//       its one Act entry is the regeneration command itself; no acting is wired here,
//       and this module is imported by nothing in the live instrument (tooling + its
//       selfcheck only).

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';

/** This surface's id in the contract. */
export const RECORD_INDEX_SURFACE_ID = 'kc-record-index';
/** The surface's own version, introduced by this contract module (see the header note). */
export const RECORD_INDEX_SCHEMA = 'kc-record-index/1';
/** The committed contract file, relative to app/ (written by scripts/writeKcRecordIndex.mjs). */
export const RECORD_INDEX_FILE = 'scripts/kcRecordIndex.manifest.json';
/** The one suite list the selfcheck derivation reads, relative to app/. */
export const SELFCHECK_LIST_FILE = 'selfcheck.manifest';

/** Scan roots, in defining-module priority order, relative to the repo root. */
export const SCAN_ROOTS = ['app/src', 'app/scripts', 'studio', 'app/qa', 'app/e2e', 'scripts'];
const SCAN_EXTS = new Set(['.mjs', '.js', '.jsx', '.py', '.json']);
/** The schema-string shape the whole family rides: kc-<name>/<version>. */
export const SCHEMA_RE = /kc-[a-z0-9][a-z0-9-]*\/[0-9]+/g;

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const REPO = join(APP, '..');
const readRepo = (rel) => readFileSync(join(REPO, rel), 'utf8');

const extOf = (file) => file.slice(file.lastIndexOf('.'));

/** Every scanned file, repo-relative, in scan order (root order, then alphabetical). */
export function scanFiles() {
  const out = [];
  const walk = (rel) => {
    for (const e of readdirSync(join(REPO, rel), { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    )) {
      const p = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(p);
      else if (SCAN_EXTS.has(extOf(e.name)) && !e.name.includes('.selfcheck.') && !e.name.endsWith('.manifest.json'))
        out.push(p);
    }
  };
  for (const root of SCAN_ROOTS) walk(root);
  return out;
}

/**
 * The scan itself: schema string → the scanned files that carry it (scan order).
 * Deterministic; the drift selfcheck re-implements it independently and pins equality.
 */
export function scanRecordSchemas() {
  const found = new Map();
  for (const file of scanFiles()) {
    const text = readRepo(file);
    for (const m of text.matchAll(SCHEMA_RE)) {
      if (!found.has(m[0])) found.set(m[0], []);
      const files = found.get(m[0]);
      if (!files.includes(file)) files.push(file);
    }
  }
  return found;
}

// ── the composed-schema exceptions (the one hand-kept join, pinned both ways) ─────────────────

/**
 * The rule's exceptions (see the header note). A 'composed' entry names the module whose
 * two constants compose the schema string — the drift selfcheck pins both constants in
 * the named module with the stated values. A 'catalogue' entry names the module the code
 * itself designates as the definition (a schema catalogue entry, a canonical data file);
 * the drift selfcheck pins the schema literal in the named module.
 */
export const RECORD_SOURCE_OVERRIDES = {
  'kc-performance/4': {
    kind: 'composed',
    module: 'app/src/gl/performanceFile.mjs',
    nameConstant: { export: 'PERFORMANCE_FORMAT', value: 'kc-performance' },
    versionConstant: { export: 'PERFORMANCE_VERSION', value: 4 },
    note: 'the take format: PERFORMANCE_FORMAT + PERFORMANCE_VERSION in the format module compose the schema string; takeManifest.mjs (step 3) restates it as a literal, which is where the scan finds it',
  },
  'kc-taste/1': {
    kind: 'composed',
    module: 'app/src/curator/tasteHead.js',
    nameConstant: { export: 'TASTE_KIND', value: 'kc-taste' },
    versionConstant: { export: 'TASTE_VERSION', value: 1 },
    note: 'the taste file: TASTE_KIND + TASTE_VERSION in the taste gate compose the schema string; headManifest.mjs (step 4) restates it as a literal, which is where the scan finds it',
  },
  'kc-cost-model/1': {
    kind: 'catalogue',
    module: 'app/src/gl/mlx/schemas.mjs',
    note: 'the MLX schema catalogue (SCHEMAS.costModel) defines this schema; the same literal in app/scripts/predictCostTier.mjs is that gate’s EXPECTED_SCHEMA — a consumer’s expectation, not the definition',
  },
  'kc-golden-embeddings/1': {
    kind: 'catalogue',
    module: 'app/src/gl/mlx/schemas.mjs',
    note: 'the MLX schema catalogue (SCHEMAS.goldenEmbeddings) defines this schema; the same literal in app/scripts/checkSemanticGoldens.mjs is that checker’s EXPECTED_SCHEMA — a consumer’s expectation, not the definition',
  },
  'kc-declared-cost-tiers/1': {
    kind: 'catalogue',
    module: 'app/src/gl/mlx/declaredCostTiers.json',
    note: 'this data file is the definition: its own header calls it the canonical source of truth for the declared side of the cost-tier gate',
  },
};

/**
 * Validators that live in a different module than the schema's defining module.
 * Pinned by the drift selfcheck (the named export must exist in the named module).
 */
export const VALIDATOR_OVERRIDES = {
  'kc-voice/1': [
    {
      module: 'app/src/curator/mindContract.js',
      export: 'validateReply',
      note: 'the kc-voice/1 reply shape is validated by the mind contract; the defining module named in the entry grades replies through it',
    },
  ],
};

// ── derivation ────────────────────────────────────────────────────────────────────────────────

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Tier A/B defining candidates for one schema in one file's text (see the header rule). */
export function definingTier(text, schema) {
  const lit = escapeRe(schema);
  if (new RegExp(`(?:export\\s+const|const|export\\s+let|let|var)\\s+[A-Za-z0-9_$]+\\s*=\\s*['"]${lit}['"]`).test(text))
    return 'A';
  if (new RegExp(`^[A-Z0-9_]+\\s*=\\s*"${lit}"`, 'm').test(text)) return 'A';
  if (new RegExp(`(?:id|schema|format|kind)\\s*:\\s*['"]${lit}['"]`).test(text)) return 'B';
  return null;
}

const VALIDATOR_EXPORT_RE =
  /export\s+(?:async\s+)?(?:function|const|let)\s+((?:validate|sanitize|check|parse|sniff|verify)[A-Za-z0-9]*|is[A-Z][A-Za-z0-9]*)/g;

/** The defining module's exported door-vocabulary names, in source order. */
export function validatorExportsOf(text) {
  return [...text.matchAll(VALIDATOR_EXPORT_RE)].map((m) => m[1]);
}

/** The registered selfcheck suites, repo-relative, in manifest order. */
export function registeredSuites() {
  return readRepo(`app/${SELFCHECK_LIST_FILE}`)
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => {
      const file = l.split(/\s+/)[1];
      return file.startsWith('../') ? file.slice(3) : `app/${file}`;
    });
}

/** One schema's index entry, derived from the scan (see the header rules). */
export function recordEntry(schema, files, suites) {
  const override = RECORD_SOURCE_OVERRIDES[schema] ?? null;
  let definingModule;
  let how;
  if (override) {
    definingModule = override.module;
    how = 'override';
  } else {
    const tiers = files.map((f) => ({ file: f, tier: definingTier(readRepo(f), schema) }));
    const a = tiers.filter((t) => t.tier === 'A');
    const b = tiers.filter((t) => t.tier === 'B');
    if (a.length) {
      definingModule = a[0].file;
      how = 'const';
    } else if (b.length) {
      definingModule = b[0].file;
      how = 'field';
    } else {
      const codeFirst = [...files].sort((x, y) => (x.endsWith('.json') ? 1 : 0) - (y.endsWith('.json') ? 1 : 0));
      let best = codeFirst[0];
      let bestCount = -1;
      for (const f of codeFirst) {
        const count = readRepo(f).split(schema).length - 1;
        if (count > bestCount) {
          best = f;
          bestCount = count;
        }
      }
      definingModule = best;
      how = 'most-occurrences';
    }
  }
  const ownValidators = validatorExportsOf(readRepo(definingModule));
  const extraValidators = VALIDATOR_OVERRIDES[schema] ?? [];
  const validator =
    ownValidators.length || extraValidators.length
      ? {
          module: definingModule,
          exports: ownValidators,
          ...(extraValidators.length ? { also: extraValidators } : {}),
        }
      : null;
  const base = definingModule.split('/').pop();
  const stem = base.slice(0, base.lastIndexOf('.'));
  const dir = definingModule.slice(0, definingModule.lastIndexOf('/'));
  const selfchecks = suites.filter((s) => {
    if (!s.includes('.selfcheck.')) return false;
    if (readRepo(s).includes(schema)) return true;
    // the defining module's own suite: same directory, the module's stem, then .selfcheck.
    return s.slice(0, s.lastIndexOf('/')) === dir && s.split('/').pop().startsWith(`${stem}.selfcheck.`);
  });
  const [name, version] = schema.split('/');
  return {
    schema,
    name,
    version: Number(version),
    definingModule: { module: definingModule, how, ...(override ? { note: override.note } : {}) },
    validator,
    ...(validator ? {} : { validatorNote: 'the defining module exports no validator/sanitizer — stated as-is' }),
    selfchecks,
    ...(selfchecks.length
      ? {}
      : { selfcheckNote: 'no registered selfcheck names this schema or its defining module — stated as-is' }),
    appearsIn: files,
  };
}

// ── generation ────────────────────────────────────────────────────────────────────────────────

/** The kc-* record index as data, generated from the source-tree scan. Deterministic. */
export function buildRecordIndex() {
  const found = scanRecordSchemas();
  const suites = registeredSuites();
  const records = [...found.keys()].sort().map((schema) => recordEntry(schema, found.get(schema), suites));
  const families = [];
  for (const r of records) {
    const f = families.find((x) => x.id === r.name);
    if (f) f.versions.push(r.version);
    else families.push({ id: r.name, versions: [r.version] });
  }
  return {
    format: SURFACE_CONTRACT_FORMAT,
    surface: {
      id: RECORD_INDEX_SURFACE_ID,
      version: RECORD_INDEX_SCHEMA,
      descriptionOnly: true,
      effect:
        'none — a manifest states what a surface can do and grants nothing; acting follows the standing authority rules (#2444 ruling 3)',
    },
    discover: {
      capabilities: ['records.list', 'record.entry'],
      commands: ['regenerate-index'],
      subSurfaces: families,
      scan: {
        roots: SCAN_ROOTS,
        extensions: [...SCAN_EXTS],
        exclusions: [
          '*.selfcheck.* files — a suite’s negative examples are refused shapes, not schemas',
          '*.manifest.json files — the generated contracts of the earlier migration steps restate schemas other modules define',
        ],
        note: 'every schema string the scan finds appears under discover.records — completeness by construction, pinned by the drift selfcheck’s independent re-scan',
      },
      records,
    },
    query: [
      {
        id: 'records.list',
        source: 'this contract (discover.records), generated from the source-tree scan',
        note: 'every kc-<name>/<version> schema in the instrument: its defining module, its validator/sanitizer where one exists, its registered selfchecks where any name it, and every scanned file that carries it',
        output: {
          type: 'array',
          description: 'one entry per schema, sorted by schema string',
          items: { type: 'object' },
        },
      },
      {
        id: 'record.entry',
        source: 'this contract (discover.records), by schema string',
        note: 'one schema’s entry: the mapping the inventory’s §3.3 calls for (schema → module → validator → selfcheck), with absences stated in the entry itself (validatorNote / selfcheckNote) rather than filled in',
        output: { type: 'object', description: 'the entry for the named schema' },
      },
    ],
    act: [
      {
        id: 'regenerate-index',
        description:
          'regenerate this index from the source tree: re-scan, re-derive, and rewrite the committed contract file. This is the index’s only verb, and it is a tooling verb — it changes no record, validator or behaviour in the instrument',
        via: 'node scripts/writeKcRecordIndex.mjs (from app/)',
        command: 'node scripts/writeKcRecordIndex.mjs',
        input: { type: 'object', properties: {}, required: [] },
        output: {
          type: 'object',
          description: 'the process result: an exit code and the streamed output',
          properties: {
            exitCode: { type: 'integer', description: '0 = the contract file was rewritten from a fresh scan' },
            stdout: { type: 'string', description: 'the writer’s own line, naming the file and its size' },
            stderr: { type: 'string' },
          },
          required: ['exitCode'],
        },
        failureModes: [
          'a scanned file that cannot be read, or a defining module that disappears between scan and derivation, throws and nothing is written — generation fails loudly, never with a partial index',
        ],
      },
    ],
    verify: [
      {
        id: 'drift-and-completeness',
        source: { module: 'scripts/kcRecordIndex.selfcheck.mjs' },
        note: 'the drift pin (#2444 ruling 4): the committed contract is byte-identical to a fresh generation, and an independent re-scan of the source tree finds no schema the index omits and none it invents — a new schema without regeneration fails the build here',
      },
      {
        id: 'per-record-selfchecks',
        source: 'the registered suites named in each entry’s selfchecks list',
        note: 'each record’s own proof, where one exists: the entry names the suites; the suites themselves are the readback, run through app/selfcheck.manifest like every other suite',
      },
    ],
  };
}

/** The canonical bytes of the contract file: regeneration is byte-identical or it is drift. */
export const serializeRecordIndex = () => `${JSON.stringify(buildRecordIndex(), null, 2)}\n`;
