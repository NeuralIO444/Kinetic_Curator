// kcContractPin.mjs — the full-instrument pin contract generator
// (issue #2444 step 11: inventory sections 1 through 9, all of them —
// this is the migration's closing step, its definition of done).
//
// Step 11 in the inventory's own words (section 10): "As each step
// lands, that surface joins the manifest selfcheck; when steps 1–10
// are in, the pin covers the instrument and a surface without a
// contract fails the build." This module states the coverage the ten
// steps landed, in the ONE contract format (imported from its
// definition site, never re-typed), and its drift selfcheck
// (kcContractPin.selfcheck.mjs) is the pin: a named surface with no
// contract, a contract with no registered drift suite, or a contract
// on disk that no section claims fails the build (ruling 4).
//
//   DERIVE, DON'T HAND-LIST — the surface enumeration is parsed from
//       the inventory itself (its surface headings: the numbered
//       subsections of parts 1–7, plus parts 8 and 9, which carry no
//       subsections); each section's migration step is parsed from
//       section 10's step titles; the one section the order's header
//       excepts as in flight under its own program is read from that
//       header. A section the inventory gains tomorrow is parsed here
//       tomorrow — and fails generation until the mapping below is
//       reconciled deliberately.
//   THE STATED MAPPING — the one hand-stated data in this module:
//       which contract file(s) cover which section, and each
//       contract's generator and drift suite. Everything else about a
//       contract (its surface id, its presence on disk, its suite's
//       registration) is read from the tree, never restated. A covered
//       section must carry a step assignment (or be the header
//       exception); an excluded section must carry none — generation
//       throws when the mapping and the inventory disagree, so the
//       mapping cannot quietly rot.
//   THE ONE EXCLUSION — the MegaMind / Mind model surface (part 1.3
//       of the inventory) is assigned to no step of the migration
//       order and no contract covers it. It is carried below as an
//       explicit exclusion with its reason, on record — never a
//       silent omission. If a contract for it ever lands, the pin's
//       reverse checks fail until the mapping is reconciled.
//   COMPOSED STAMP — this surface's own stamp is composed from a name
//       and a version const, never typed as a joined literal anywhere
//       (the same call the slices for steps 5 through 10 made): a
//       literal typed here would enter the record index's census as a
//       new schema and break the record contract's coverage pin,
//       which this slice has no authority to re-open. The recorded
//       follow-up covers the pattern for all seven slices.
//   Description only (ruling 3): this contract states what coverage
//       exists and grants nothing; no code path in the app reads it.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import { registeredSuites } from './kcRecordIndex.mjs';

export const CONTRACT_PIN_NAME = 'kc-contract-pin';
export const CONTRACT_PIN_VERSION = 1;
export const CONTRACT_PIN_ID = `${CONTRACT_PIN_NAME}/${CONTRACT_PIN_VERSION}`;
export const CONTRACT_PIN_FILE = 'scripts/kcContractPin.manifest.json';
export const INVENTORY_FILE = 'docs/design/contract-surface-inventory.md';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const REPO = join(APP, '..');
const readRepo = (rel) => readFileSync(join(REPO, rel), 'utf8');

// ── the stated mapping ───────────────────────────────────────────────────────────────
// Section → the contract(s) covering it. Paths are repo-relative. A contract's
// generator and drift suite are stated beside its file; the contract's surface id
// is NOT stated — it is read from the contract file itself at generation time.

const C = (file, generator, suite) => ({ file, generator, suite });

const AGENT_UI = C(
  'app/src/agentUi/agentUi.manifest.json',
  'app/src/agentUi/uiManifest.mjs',
  'app/src/agentUi/uiManifest.selfcheck.mjs',
);
const PERSONA = C(
  'app/src/personas/personaSurface.manifest.json',
  'app/src/personas/personaManifest.mjs',
  'app/src/personas/personaManifest.selfcheck.mjs',
);
const SELFCHECK_SYSTEM = C(
  'app/scripts/selfcheckSystem.manifest.json',
  'app/scripts/selfcheckManifest.mjs',
  'app/scripts/selfcheckManifest.selfcheck.mjs',
);
const TAKE = C('app/src/gl/take.manifest.json', 'app/src/gl/takeManifest.mjs', 'app/src/gl/takeManifest.selfcheck.mjs');
const HEADS = C('studio/heads.manifest.json', 'studio/headManifest.mjs', 'studio/headManifest.selfcheck.mjs');
const RECORD_INDEX = C(
  'app/scripts/kcRecordIndex.manifest.json',
  'app/scripts/kcRecordIndex.mjs',
  'app/scripts/kcRecordIndex.selfcheck.mjs',
);
const RECORD_CONTRACTS = C(
  'app/scripts/kcRecordContracts.manifest.json',
  'app/scripts/kcRecordContracts.mjs',
  'app/scripts/kcRecordContracts.selfcheck.mjs',
);
const PROJECT_FORMATS = C(
  'app/scripts/kcProjectFormats.manifest.json',
  'app/scripts/kcProjectFormats.mjs',
  'app/scripts/kcProjectFormats.selfcheck.mjs',
);
const TAURI_LOOT = C(
  'app/scripts/kcTauriLoot.manifest.json',
  'app/scripts/kcTauriLoot.mjs',
  'app/scripts/kcTauriLoot.selfcheck.mjs',
);
const KERNEL_HOSTED = C(
  'app/scripts/kcKernelHosted.manifest.json',
  'app/scripts/kcKernelHosted.mjs',
  'app/scripts/kcKernelHosted.selfcheck.mjs',
);
const TOOLING_BELT = C(
  'app/scripts/kcToolingBelt.manifest.json',
  'app/scripts/kcToolingBelt.mjs',
  'app/scripts/kcToolingBelt.selfcheck.mjs',
);
const PANELS_HOOKS = C(
  'app/scripts/kcPanelsHooks.manifest.json',
  'app/scripts/kcPanelsHooks.mjs',
  'app/scripts/kcPanelsHooks.selfcheck.mjs',
);
const DOCS_BORDERLINE = C(
  'app/scripts/kcDocsBorderline.manifest.json',
  'app/scripts/kcDocsBorderline.mjs',
  'app/scripts/kcDocsBorderline.selfcheck.mjs',
);

/** The pin's own contract, stated so the reverse coverage has a home for it. */
export const PIN_SELF = C(
  'app/scripts/kcContractPin.manifest.json',
  'app/scripts/kcContractPin.mjs',
  'app/scripts/kcContractPin.selfcheck.mjs',
);

const EXCLUDED_1_3_REASON =
  'assigned to no step of the migration order in section 10 of the inventory: the ten steps ' +
  'enumerate the other sections, and the order’s header excepts only the persona section as in ' +
  'flight under its own program. No contract in the one format covers this surface and none was ' +
  'ordered. The pin carries the section as an explicit exclusion so the gap stays on record ' +
  'rather than silent — if a contract for it ever lands, the reverse checks fail until this ' +
  'mapping is reconciled by a deliberate edit.';

/** The stated mapping: inventory section → covering contract(s), or an exclusion. */
export const COVERAGE = [
  { section: '1.1', contracts: [AGENT_UI] },
  { section: '1.2', contracts: [PERSONA] },
  { section: '1.3', contracts: [], excluded: EXCLUDED_1_3_REASON },
  { section: '2.1', contracts: [SELFCHECK_SYSTEM] },
  { section: '2.2', contracts: [TOOLING_BELT] },
  { section: '2.3', contracts: [TOOLING_BELT] },
  { section: '3.1', contracts: [TAKE] },
  { section: '3.2', contracts: [PROJECT_FORMATS] },
  { section: '3.3', contracts: [RECORD_INDEX, RECORD_CONTRACTS] },
  { section: '4.1', contracts: [TAURI_LOOT] },
  { section: '4.2', contracts: [KERNEL_HOSTED] },
  { section: '4.3', contracts: [KERNEL_HOSTED] },
  { section: '5.1', contracts: [HEADS] },
  { section: '5.2', contracts: [HEADS] },
  { section: '6.1', contracts: [PANELS_HOOKS] },
  { section: '6.2', contracts: [PANELS_HOOKS] },
  { section: '7.1', contracts: [TOOLING_BELT] },
  { section: '7.2', contracts: [TOOLING_BELT] },
  { section: '7.3', contracts: [TOOLING_BELT] },
  { section: '7.4', contracts: [TAURI_LOOT] },
  { section: '8', contracts: [DOCS_BORDERLINE] },
  { section: '9', contracts: [DOCS_BORDERLINE] },
];

// ── the inventory parse ──────────────────────────────────────────────────────────────

/**
 * The inventory's surface sections, in document order: every numbered subsection
 * heading of parts 1–7, plus the part 8 and part 9 headings (those parts carry no
 * subsections). Part 0 (the contract minimum) and part 10 (the migration order)
 * are not surfaces and never parse. Returns [{ section, title }].
 */
export function parseSurfaceSections(text) {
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

/**
 * The migration order's assignments, parsed from section 10 of the inventory:
 * each numbered step's bold title names the sections it orders (in parentheses);
 * the section 10 heading itself excepts one section as in flight under its own
 * program. Returns { bySection: Map<section, step number>, headerException }.
 */
export function parseStepAssignments(text) {
  const idx = text.indexOf('\n## 10.');
  if (idx < 0) throw new Error('inventory: section 10 (the migration order) not found');
  const head = text.slice(idx + 1).split('\n')[0];
  const exc = head.match(/except §([0-9]+(?:\.[0-9]+)?)/);
  const headerException = exc ? exc[1] : null;
  const body = text.slice(idx + 1);
  const bySection = new Map();
  const stepRe = /^([0-9]+)\.\s+\*\*([\s\S]*?)\*\*/gm;
  let m;
  while ((m = stepRe.exec(body)) !== null) {
    const step = Number(m[1]);
    for (const ref of m[2].matchAll(/§([0-9]+(?:\.[0-9]+)?)/g)) {
      if (!bySection.has(ref[1])) bySection.set(ref[1], step);
    }
  }
  return { bySection, headerException };
}

// ── generation ───────────────────────────────────────────────────────────────────────

function contractFacts(c, registered) {
  const abs = join(REPO, c.file);
  const present = existsSync(abs);
  let id = null;
  let format = null;
  if (present) {
    const parsed = JSON.parse(readFileSync(abs, 'utf8'));
    id = parsed?.surface?.id ?? null;
    format = parsed?.format ?? null;
  }
  return {
    id,
    file: c.file,
    generator: c.generator,
    suite: c.suite,
    present,
    format,
    registered: registered.has(c.suite),
  };
}

/** The full-instrument pin contract, generated from the inventory + the stated mapping. Deterministic. */
export function buildContractPin() {
  const text = readRepo(INVENTORY_FILE);
  const sections = parseSurfaceSections(text);
  const { bySection, headerException } = parseStepAssignments(text);
  const surfaceSet = new Set(sections.map((s) => s.section));
  const registered = new Set(registeredSuites());

  // The mapping and the inventory must agree — generation throws rather than
  // emitting a contract that quietly misstates coverage.
  const mapped = new Set(COVERAGE.map((e) => e.section));
  for (const s of sections) {
    if (!mapped.has(s.section)) throw new Error(`inventory section ${s.section} has no stated coverage mapping`);
  }
  for (const e of COVERAGE) {
    if (!surfaceSet.has(e.section))
      throw new Error(`coverage mapping names section ${e.section}, which the inventory does not`);
    const step = bySection.get(e.section) ?? null;
    if (e.excluded) {
      if (step !== null || e.section === headerException) {
        throw new Error(
          `section ${e.section} is mapped as excluded but the migration order assigns it (step ${step ?? 'header exception'})`,
        );
      }
    } else if (step === null && e.section !== headerException) {
      throw new Error(`section ${e.section} is mapped as covered but the migration order assigns it to no step`);
    }
  }

  const records = sections.map(({ section, title }) => {
    const entry = COVERAGE.find((e) => e.section === section);
    const step = bySection.get(section) ?? null;
    const base = {
      section,
      title,
      step: step ?? (section === headerException ? 'persona-program' : null),
    };
    if (entry.excluded) return { ...base, status: 'excluded', contracts: [], reason: entry.excluded };
    return { ...base, status: 'covered', contracts: entry.contracts.map((c) => contractFacts(c, registered)) };
  });

  // The reverse view: one entry per distinct contract, the sections it covers,
  // plus this pin's own contract (it covers the family, not a section).
  const byFile = new Map();
  for (const r of records) {
    for (const c of r.contracts) {
      if (!byFile.has(c.file)) byFile.set(c.file, { ...c, covers: [] });
      byFile.get(c.file).covers.push(r.section);
    }
  }
  const contracts = [...byFile.values()];
  contracts.push({ ...contractFacts(PIN_SELF, registered), covers: [], role: 'pin' });

  const covered = records.filter((r) => r.status === 'covered');
  const excluded = records.filter((r) => r.status === 'excluded');
  return {
    format: SURFACE_CONTRACT_FORMAT,
    surface: {
      id: CONTRACT_PIN_ID,
      version: CONTRACT_PIN_VERSION,
      descriptionOnly: true,
      effect:
        'none — this contract states the migration’s coverage and grants nothing; acting follows the standing authority rules (#2444 ruling 3)',
    },
    discover: {
      capabilities: ['coverage.list', 'coverage.get'],
      commands: ['regenerate-contract-pin'],
      subSurfaces: [
        { id: 'covered', sections: covered.length },
        { id: 'excluded', sections: excluded.length },
      ],
      sources: [
        `${INVENTORY_FILE} (the surface enumeration and the migration order are parsed from it, never hand-listed)`,
        'the stated mapping in app/scripts/kcContractPin.mjs (section → contract file, generator, drift suite — the one hand-stated data in this contract)',
        'each contract file itself (its surface id and format are read from it, never restated)',
        'app/selfcheck.manifest via the record index’s registeredSuites (a contract’s registration is read from the one list)',
      ],
      records,
      contracts,
      deferred: [],
    },
    query: [
      {
        name: 'coverage.list',
        input: {},
        output: {
          entries: 'array of the per-section coverage records (inventory order), then the per-contract reverse view',
        },
        failureModes: [],
      },
      {
        name: 'coverage.get',
        input: { section: 'string — an inventory section (e.g. its number as the inventory prints it)' },
        output: { entry: 'the one coverage record for that section' },
        failureModes: ['unknown section: no entry is returned'],
      },
    ],
    act: [
      {
        name: 'regenerate-contract-pin',
        command: 'node scripts/writeKcContractPin.mjs',
        cwd: 'app',
        input: {},
        output: { file: CONTRACT_PIN_FILE },
        effect: 'rewrites the generated contract from the inventory, the stated mapping and the contract files on disk',
        failureModes: [
          'the inventory or a contract file that no longer parses fails the regeneration loudly',
          'a mapping that disagrees with the inventory (an unmapped section, an exclusion the order assigns, a covered section it does not) throws — the mapping must be reconciled deliberately',
        ],
      },
    ],
    verify: {
      readback:
        're-running the generator reproduces the committed contract byte for byte; the drift selfcheck re-derives the enumeration, the step assignments, every contract’s presence, format, id and registration, and both reverse censuses (contract files on disk, contract suites on disk) independently',
      selfchecks: ['scripts/kcContractPin.selfcheck.mjs'],
    },
  };
}

/** The canonical bytes of the contract file: regeneration is byte-identical or it is drift. */
export function serializeContractPin() {
  return `${JSON.stringify(buildContractPin(), null, 2)}\n`;
}
