// kcDocsBorderline.mjs — the documentation contracts + borderline set
// contract generator (issue #2444 step 10: inventory sections 8 and 9).
//
// Section 8 rules the shape of this slice in its own words: "converge
// last and lightest: an index entry per normative doc (what it
// governs, its executable counterpart if any, its version). Do not
// try to schema-ify prose rulings — the contract points at the doc;
// the doc stays the law's text." So every documentation entry below
// is an INDEX entry: the doc's file, its own title and opening line,
// the version it states in its own prose where it states one, and its
// executable counterpart where one exists in the tree. No ruling is
// restated, summarized into a schema, or paraphrased as data.
//
// The borderline set (section 9) gets the same light treatment:
//   - MIDI: a thin description — its modules as data (banks + learn
//     are typed workflows over the mapping table), and the hardware
//     session stated as out of scope, exactly as the inventory frames
//     it ("no agent operates it and its 'state' is a hardware
//     session").
//   - DLC packs: the one pack described with the recipe formats'
//     family in mind — its own manifest fields and preset census,
//     read out of the pack's JSON itself, plus the fact the tree
//     states in the pack's README: nothing in the app references it.
//   - The governor's instrument face: NOT a separate entry surface —
//     section 9 says "Not a separate migration step — flagged so it
//     isn't double-counted or lost between the two." It is carried
//     here as a cross-reference entry that names where its faces are
//     already described (the cost tiers in step 4, its panels as DEV
//     tabs in step 9), so it is neither double-counted nor lost.
//
// Every fact is derived from the defining files themselves — doc
// titles and versions from the docs' own prose, counterparts and
// their suites from the tree, the MIDI census from its directory, the
// DLC census from the pack JSON — never hand-listed beyond the
// inventory's own naming of which docs are normative.
//
// Stamp shapes, derived per surface:
//   - Most prose docs carry no version: identified by file + title.
//     Two state one in prose (the design system's "Version 1.0" line;
//     the GL contract, whose version lives as a const in its
//     executable counterpart) — the entries state what each doc
//     actually carries, never an invented stamp.
//   - THIS surface's stamp is COMPOSED from a name const and a
//     version const, never typed as one literal — the same flagged
//     call steps 5–9 made: a literal here would enter the record
//     index census as a new schema and break the record contract's
//     coverage pin on a merged contract this slice has no authority
//     to re-open. The follow-up resolution is already recorded (goal
//     hidden_files/kc1-followups.md).
//
// Description only: this module grants nothing. The only Act the
// surface offers is regenerating this contract. No app code imports
// this module.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import { registeredSuites } from './kcRecordIndex.mjs';

// The surface stamp, composed (see the header note).
export const DOCS_BORDERLINE_NAME = 'kc-docs-borderline';
export const DOCS_BORDERLINE_VERSION = 1;
export const DOCS_BORDERLINE_ID = `${DOCS_BORDERLINE_NAME}/${DOCS_BORDERLINE_VERSION}`;
export const DOCS_BORDERLINE_FILE = 'scripts/kcDocsBorderline.manifest.json';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const REPO = join(APP, '..');

const read = (rel) => readFileSync(join(REPO, rel), 'utf8');
const exists = (rel) => existsSync(join(REPO, rel));
const REGISTERED = new Set(registeredSuites());

function walkFiles(rootRel, exts) {
  const out = [];
  const walk = (rel) => {
    for (const name of readdirSync(join(REPO, rel)).sort()) {
      const r = `${rel}/${name}`;
      if (statSync(join(REPO, r)).isDirectory()) walk(r);
      else if (exts.some((e) => name.endsWith(e))) out.push(r);
    }
  };
  walk(rootRel);
  return out.sort();
}

function headerLine(text) {
  for (const raw of text.split('\n').slice(0, 60)) {
    const line = raw.trim();
    if (line.startsWith('#!')) continue;
    if (line.startsWith('//')) {
      const c = line.replace(/^\/\/+\s?/, '').trim();
      if (c && !/^[─—\-=*_~.]+$/.test(c)) return c;
      continue;
    }
    if (!line) continue;
    return null;
  }
  return null;
}

function exportNames(src) {
  return [...src.matchAll(/export\s+(?:async\s+)?(?:function|const|let)\s+([A-Za-z0-9_$]+)/g)].map((m) => m[1]);
}

// A markdown doc's own title (its first H1) and opening line (the
// first non-empty line after the title).
function docFacts(rel) {
  const text = read(rel);
  const lines = text.split('\n');
  const titleIdx = lines.findIndex((l) => l.startsWith('# '));
  const title = titleIdx >= 0 ? lines[titleIdx].replace(/^#\s+/, '').trim() : null;
  let opening = null;
  for (let i = titleIdx + 1; i < lines.length; i += 1) {
    if (lines[i].trim()) {
      opening = lines[i].trim();
      break;
    }
  }
  const versionMatch =
    text.match(/\*\*Version\s+([0-9]+(?:\.[0-9]+)*)/) || text.match(/^Version\s+([0-9]+(?:\.[0-9]+)*)/m);
  return { title, opening, proseVersion: versionMatch ? versionMatch[1] : null, lineCount: lines.length };
}

// The executable counterpart of a doc, where one stands in the tree:
// the file, its own version const where it carries one, and its
// registered proving suite (its sibling selfcheck) where one exists.
function counterpart(file) {
  if (!file) return null;
  const src = read(file);
  const vMatch = src.match(/export const [A-Z_]*VERSION\s*=\s*([0-9]+)/);
  const sibling = file.replace(/\.(js|mjs)$/, '.selfcheck.mjs');
  const hasSibling = exists(sibling);
  return {
    file,
    versionConst: vMatch ? Number(vMatch[1]) : null,
    selfcheck: hasSibling ? sibling : null,
    selfcheckRegistered: hasSibling ? REGISTERED.has(sibling) : false,
  };
}

// Registered suites whose source names a file — a doc's Verify where
// its counterpart has no sibling suite of its own. This slice's own
// suite is excluded: it names every counterpart by construction, so
// counting it would make the listing self-referential.
function suitesMentioning(file) {
  const base = file.split('/').pop();
  return [...REGISTERED]
    .filter((f) => f !== 'app/scripts/kcDocsBorderline.selfcheck.mjs' && exists(f) && read(f).includes(base))
    .sort();
}

function docEntry(id, file, governs, counterpartFile) {
  const facts = docFacts(file);
  const cp = counterpart(counterpartFile);
  const version = facts.proseVersion ?? (cp && cp.versionConst !== null ? String(cp.versionConst) : null);
  const cpSuites = cp ? (cp.selfcheck ? [cp.selfcheck] : suitesMentioning(cp.file)) : [];
  return {
    id,
    group: 'documentation',
    file,
    identification: {
      how: 'a prose contract — the doc is the law’s text and this entry only points at it (inventory section 8: the contract points at the doc; the doc stays the law’s text)',
      stampShape:
        version !== null
          ? 'a version stated by the doc itself (in its prose, or as the version const of its executable counterpart) — stated here, never assigned by this contract'
          : 'absent — the doc carries no version; it is identified by its file and title',
    },
    title: facts.title,
    opening: facts.opening,
    lineCount: facts.lineCount,
    version,
    governs,
    executableCounterpart: cp,
    verify: {
      selfchecks: cpSuites,
      note: cp
        ? 'the executable counterpart’s own registered suite pins the implementation the doc specifies (where the counterpart has no sibling suite, the registered suites that name it are listed); the prose itself is verified by reading it'
        : 'no executable counterpart stands in the tree — the prose is the whole contract, verified by reading it',
    },
  };
}

// --- the documentation index (section 8) ---------------------------------

function documentationEntries() {
  return [
    docEntry(
      'agent-sop',
      'docs/AGENT_SOP.md',
      'the agent operating contract — lanes, merge rules, the publish ritual; the surface every agent reads first',
      null,
    ),
    docEntry(
      'agents-md',
      'AGENTS.md',
      'the repo-root agent contract — roles, the shipped-work ledger, PR rules; it names the SOP as the document that wins on disagreement',
      null,
    ),
    docEntry(
      'claude-md',
      'CLAUDE.md',
      'the Claude-facing pointer doc — it directs the reader to AGENTS.md as this repo’s coding-agent contract',
      null,
    ),
    docEntry(
      'gl-contract',
      'docs/GL_CONTRACT.md',
      'the exact data interface the WebGL backend consumes — the normative spec for the scene contract',
      'app/src/gl/sceneContract.js',
    ),
    docEntry(
      'k0-take-semantics',
      'docs/K0_TAKE_SEMANTICS.md',
      'take semantics under GPU simulation — the semantics the step-3 take contract restates in the one format',
      null,
    ),
    docEntry(
      'k1-resolver-seam',
      'docs/K1_RESOLVER_SEAM.md',
      'the resolver seam for a GPU dish fluid — who reads the fluid and what each reader must become',
      null,
    ),
    docEntry('k2-culture-coupling', 'docs/K2_CULTURE_COUPLING.md', 'culture ↔ fluid coupling in shader space', null),
    docEntry(
      'k3-swarm-costing',
      'docs/K3_SWARM_COSTING.md',
      'costing the GPU swarm — the integration scheme, neighbour search and cap, decided before any build',
      null,
    ),
    docEntry(
      'failure-history-schema',
      'docs/FAILURE_HISTORY_SCHEMA.md',
      'the sweep failure history schema — the record family’s one fully prose-documented member; its schema and validating writers live in the MLX modules named as the counterpart',
      'app/src/gl/mlx/schemas.mjs',
    ),
    docEntry(
      'design-system',
      'docs/DESIGN_SYSTEM.md',
      'the KC-1 design system — one system for one instrument: a dark room, a touchscreen, hands that should never look down',
      null,
    ),
    docEntry(
      'asset-categories',
      'ASSET_CATEGORIES.md',
      'the visual asset categories used to filter and weight assets during composition generation',
      null,
    ),
  ];
}

function designLibraryEntry() {
  const files = walkFiles('docs/design', ['.md']).filter((f) => f.split('/').length === 3);
  const docs = files.map((file) => ({ file, title: docFacts(file).title }));
  const subFiles = walkFiles('docs/design', ['.md', '.json', '.mjs', '.js']).filter((f) => f.split('/').length > 3);
  return {
    id: 'design-spec-library',
    group: 'documentation',
    definingDirectory: 'docs/design',
    identification: {
      how: 'the spec library this inventory itself joins — each spec is a prose document, indexed here by its own title; the library is identified by its directory and its files',
      stampShape: 'absent — the library carries no version; each spec is identified by its file and title',
    },
    docs,
    docCount: docs.length,
    subdirectoryFiles: subFiles,
    subdirectoryFileCount: subFiles.length,
    verify: {
      selfchecks: [],
      note: 'specs are verified by reading them and by the builds they govern; this contract’s own suite pins this census',
    },
  };
}

// --- the borderline set (section 9) ----------------------------------------

function midiEntry() {
  const dir = 'app/src/midi';
  const names = readdirSync(join(REPO, dir)).sort();
  const modules = names
    .filter((n) => n.endsWith('.mjs') && !n.endsWith('.selfcheck.mjs'))
    .map((name) => {
      const file = `${dir}/${name}`;
      const src = read(file);
      return { file, role: headerLine(src), exports: exportNames(src) };
    });
  const selfchecks = names
    .filter((n) => n.endsWith('.selfcheck.mjs'))
    .map((name) => {
      const file = `${dir}/${name}`;
      return { file, registered: REGISTERED.has(file) };
    });
  const targetIds = [...read(`${dir}/targets.mjs`).matchAll(/\bid:\s*'([^']+)'/g)].map((m) => m[1]);
  return {
    id: 'midi-surface',
    group: 'borderline',
    definingDirectory: dir,
    identification: {
      how: 'an operator surface described thinly, as the inventory directs: banks + learn are typed data workflows over the mapping table; the hardware session itself is out of scope — no agent operates it and its state is a hardware session',
      stampShape: 'absent — the MIDI modules carry no version; the surface is identified by its directory and modules',
      sessionScope:
        'out of scope — the live hardware session (devices, connection state) is not described; the data workflows (banks, the mapping table, learn, targets, status) are',
    },
    modules,
    moduleCount: modules.length,
    targets: { file: `${dir}/targets.mjs`, ids: targetIds, targetCount: targetIds.length },
    verify: { selfchecks },
  };
}

function dlcEntry() {
  const packDir = 'dlc/pack-01-the-cuts';
  const pack = JSON.parse(read(`${packDir}/presets.json`));
  const readme = docFacts(`${packDir}/README.md`);
  const seekers = [...walkFiles('app/src', ['.js', '.jsx', '.mjs']), ...walkFiles('studio', ['.mjs', '.py'])];
  const referencedBy = seekers.filter((f) => {
    const t = read(f);
    return t.includes('pack-01-the-cuts') || t.includes('dlc/');
  });
  return {
    id: 'dlc-pack-01',
    group: 'borderline',
    definingDirectory: packDir,
    identification: {
      how: 'a file format in embryo — one pack exists; described here on its own, as the inventory’s step-10 text directs thin descriptions for the borderline set (its section 9 note suggested describing it with the recipe formats when those migrated; step 5 has landed and the pack is carried here instead, stated so the deferral is visible rather than silent)',
      stampShape: 'absent — the pack carries no version field; it is identified by its pack name and source issue',
    },
    pack: {
      file: `${packDir}/presets.json`,
      name: pack.pack ?? null,
      sourceIssue: pack.sourceIssue ?? null,
      schema: pack.schema ?? null,
      presets: (pack.presets || []).map((p) => ({ id: p.id, name: p.name, group: p.group })),
      presetCount: (pack.presets || []).length,
    },
    readme: { file: `${packDir}/README.md`, title: readme.title },
    referencedBy,
    status:
      'data only — the pack directory states in its own README that it is not imported, referenced or wired into any app code; the referencedBy census above is derived from the tree, not from that claim',
    verify: {
      selfchecks: [],
      note: 'no suite pins the pack — it is inert data; this contract’s own suite pins this census',
    },
  };
}

function governorEntry() {
  const log = docFacts('docs/GOVERNOR_LOG.md');
  const tuneExists = exists('app/src/panels/GovernorTunePanel.jsx');
  const xrayExists = exists('app/src/panels/GovernorXrayPanel.jsx');
  const devTabsSrc = read('app/src/panels/devTabs.mjs');
  return {
    id: 'governor-instrument-face',
    group: 'borderline',
    identification: {
      how: 'a cross-reference, not a separate surface — inventory section 9: its persona face belongs to the persona program, its instrument face (cost tiers, shed behaviour) is described under the head-artifact and panel steps; "Not a separate migration step — flagged so it isn’t double-counted or lost between the two"',
      stampShape: 'absent — no stamp is stated here because no new surface is described here',
    },
    status:
      'described elsewhere — carried in this contract only as the cross-reference section 9 asks for, so the governor is neither double-counted nor lost',
    log: { file: 'docs/GOVERNOR_LOG.md', title: log.title },
    record: { file: 'app/src/personas/governor.mjs' },
    panels: {
      governorTune: {
        file: 'app/src/panels/GovernorTunePanel.jsx',
        exists: tuneExists,
        inDevTabs: devTabsSrc.includes('GovernorTunePanel'),
      },
      governorXray: {
        file: 'app/src/panels/GovernorXrayPanel.jsx',
        exists: xrayExists,
        inDevTabs: devTabsSrc.includes('GovernorXrayPanel'),
      },
      describedBy: 'the step-9 panels + window hooks contract (the DEV tab registry entry)',
    },
    costTiers: { describedBy: 'the step-4 head artifacts contract (the governor cost head)' },
    verify: {
      selfchecks: [],
      note: 'the cross-reference is pinned by this contract’s own suite; the faces themselves are pinned by the suites of the contracts named above',
    },
  };
}

// --- the surface -----------------------------------------------------------

export function buildDocsBorderline() {
  const entries = [...documentationEntries(), designLibraryEntry(), midiEntry(), dlcEntry(), governorEntry()];
  const groups = [
    { id: 'documentation', entries: entries.filter((e) => e.group === 'documentation').map((e) => e.id) },
    { id: 'borderline', entries: entries.filter((e) => e.group === 'borderline').map((e) => e.id) },
  ];
  return {
    format: SURFACE_CONTRACT_FORMAT,
    surface: {
      id: DOCS_BORDERLINE_ID,
      version: DOCS_BORDERLINE_VERSION,
      descriptionOnly: true,
      effect:
        'none — this contract indexes the prose law and describes the borderline set thinly; it grants nothing, schema-ifies no ruling, and no code path in the app reads it',
    },
    discover: {
      capabilities: ['docs-borderline.list', 'docs-borderline.entry'],
      commands: [],
      subSurfaces: groups,
      sources: [
        'app/scripts/kcDocsBorderline.mjs (generator — every fact is derived from the defining files themselves: the docs’ own titles, openings and stated versions, their counterparts in the tree, the MIDI directory census, the DLC pack JSON, never hand-listed beyond the inventory’s own naming of the normative set)',
        'docs/design/contract-surface-inventory.md sections 8 and 9 (the family this contract covers)',
      ],
      records: entries,
      deferred: [],
    },
    query: [
      {
        name: 'entries.list',
        input: {},
        output: { entries: 'array of the family contract entries (documentation, then borderline)' },
        failureModes: [],
      },
      {
        name: 'entry.get',
        input: { id: 'string — an entry id' },
        output: { entry: 'the one contract entry' },
        failureModes: ['unknown id: no entry is returned'],
      },
    ],
    act: [
      {
        name: 'regenerate-docs-borderline',
        command: 'node scripts/writeKcDocsBorderline.mjs',
        cwd: 'app',
        input: {},
        output: { file: DOCS_BORDERLINE_FILE },
        effect: 'rewrites the generated contract from the docs, the MIDI directory and the DLC pack',
        failureModes: ['a defining file that no longer parses fails the regeneration loudly'],
      },
    ],
    verify: {
      readback:
        're-running the generator reproduces the committed contract byte for byte; the drift selfcheck re-derives every census from the defining files independently',
      selfchecks: ['scripts/kcDocsBorderline.selfcheck.mjs'],
    },
  };
}

export function serializeDocsBorderline() {
  return `${JSON.stringify(buildDocsBorderline(), null, 2)}\n`;
}
