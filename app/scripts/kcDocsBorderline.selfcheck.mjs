// kcDocsBorderline.selfcheck.mjs — the drift selfcheck for the
// documentation contracts + borderline set contract (issue #2444
// step 10).
//
// Every check RE-DERIVES its facts from the defining files — the
// normative docs and their counterparts, the design library, the
// MIDI directory, the DLC pack JSON, the governor's files — with
// this suite's own implementations; nothing here trusts the
// generator's derivations, only its output. The suite types no
// schema literal of any entered family (the docs, MIDI modules and
// DLC pack carry none as a contract stamp, and this surface's own
// stamp is composed): the record index reads registered suites'
// sources when it derives a schema's proving suites, and a literal
// typed here would move that derivation.
//
//   A. the surface states the ONE format (imported, never re-typed),
//      its composed id, description-only — the generator imports
//      exactly its stated set, types no joined surface literal
//      anywhere, and no scanned source of this slice matches the
//      record index's schema pattern.
//   B. the committed contract is byte-identical to a fresh generation,
//      and generation is deterministic.
//   C. coverage: the groups partition the family; this suite is
//      registered and present in step 2's regenerated contract; all
//      seven on-base precedent artifacts (the index, the record
//      contract, the project-formats contract, the tauri-loot
//      contract, the kernel-hosted contract, the tooling-belt
//      contract, the panels-hooks contract) regenerate
//      byte-identical — this slice perturbs none of them (the
//      tooling-belt contract itself is regenerated with this slice
//      as a mechanical consequence of the new script files, and its
//      fresh generation is what is pinned here).
//   D. every documentation fact re-derived: each normative doc's
//      title, opening, line count, stated version and executable
//      counterpart (file, version const, registered sibling suite);
//      the design library census.
//   E. every borderline fact re-derived: the MIDI module census,
//      exports, target ids and registered suites; the DLC pack
//      census and its referenced-by census; the governor
//      cross-reference's files.
//   F. the contract minimum (surface + entries).
//   G. description only — no grant-shaped key anywhere. The MIDI
//      entry must carry its out-of-scope session statement and the
//      governor entry its described-elsewhere statement: those two
//      statements are the borderline rulings, stated in the contract
//      in so many words.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import { SCHEMA_RE, registeredSuites, serializeRecordIndex } from './kcRecordIndex.mjs';
import { serializeRecordContracts } from './kcRecordContracts.mjs';
import { serializeProjectFormats } from './kcProjectFormats.mjs';
import { serializeTauriLoot } from './kcTauriLoot.mjs';
import { serializeKernelHosted } from './kcKernelHosted.mjs';
import { serializeToolingBelt } from './kcToolingBelt.mjs';
import { serializePanelsHooks } from './kcPanelsHooks.mjs';
import {
  buildDocsBorderline,
  serializeDocsBorderline,
  DOCS_BORDERLINE_ID,
  DOCS_BORDERLINE_FILE,
} from './kcDocsBorderline.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const REPO = join(APP, '..');
const read = (rel) => readFileSync(join(REPO, rel), 'utf8');
const readApp = (rel) => readFileSync(join(APP, rel), 'utf8');
const exists2 = (rel) => existsSync(join(REPO, rel));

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
const REGISTERED2 = new Set(registeredSuites());

function walk2(rootRel, exts) {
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

function header2(text) {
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

function docFacts2(rel) {
  const text = read(rel);
  const lines = text.split('\n');
  const ti = lines.findIndex((l) => l.startsWith('# '));
  const title = ti >= 0 ? lines[ti].replace(/^#\s+/, '').trim() : null;
  let opening = null;
  for (let i = ti + 1; i < lines.length; i += 1) {
    if (lines[i].trim()) {
      opening = lines[i].trim();
      break;
    }
  }
  const vm = text.match(/\*\*Version\s+([0-9]+(?:\.[0-9]+)*)/) || text.match(/^Version\s+([0-9]+(?:\.[0-9]+)*)/m);
  return { title, opening, proseVersion: vm ? vm[1] : null, lineCount: lines.length };
}

function counterpart2(file) {
  if (!file) return null;
  const src = read(file);
  const vm = src.match(/export const [A-Z_]*VERSION\s*=\s*([0-9]+)/);
  const sibling = file.replace(/\.(js|mjs)$/, '.selfcheck.mjs');
  const has = exists2(sibling);
  return {
    file,
    versionConst: vm ? Number(vm[1]) : null,
    selfcheck: has ? sibling : null,
    selfcheckRegistered: has ? REGISTERED2.has(sibling) : false,
  };
}

// The normative set, as the inventory's section 8 names it:
// [entry id, file, executable counterpart or null]
const DOC_SET = [
  ['agent-sop', 'docs/AGENT_SOP.md', null],
  ['agents-md', 'AGENTS.md', null],
  ['claude-md', 'CLAUDE.md', null],
  ['gl-contract', 'docs/GL_CONTRACT.md', 'app/src/gl/sceneContract.js'],
  ['k0-take-semantics', 'docs/K0_TAKE_SEMANTICS.md', null],
  ['k1-resolver-seam', 'docs/K1_RESOLVER_SEAM.md', null],
  ['k2-culture-coupling', 'docs/K2_CULTURE_COUPLING.md', null],
  ['k3-swarm-costing', 'docs/K3_SWARM_COSTING.md', null],
  ['failure-history-schema', 'docs/FAILURE_HISTORY_SCHEMA.md', 'app/src/gl/mlx/schemas.mjs'],
  ['design-system', 'docs/DESIGN_SYSTEM.md', null],
  ['asset-categories', 'ASSET_CATEGORIES.md', null],
];

const committedText = readApp(DOCS_BORDERLINE_FILE);
const committed = JSON.parse(committedText);
const entries = committed.discover.records;
const byId = Object.fromEntries(entries.map((e) => [e.id, e]));

// A — surface shape
check(
  'A1: the contract states the one surface format, imported never re-typed',
  committed.format === SURFACE_CONTRACT_FORMAT,
);
check(
  'A1: surface id is the composed generator id, version 1, description-only',
  committed.surface.id === DOCS_BORDERLINE_ID &&
    committed.surface.version === 1 &&
    committed.surface.descriptionOnly === true,
);
{
  const genSrc = readApp('scripts/kcDocsBorderline.mjs');
  const imports = [...genSrc.matchAll(/^import[\s\S]*?from\s+'([^']+)';/gm)].map((m) => m[1]).sort();
  check(
    'A2: the generator imports exactly its stated set',
    eq(
      imports,
      ['./kcRecordIndex.mjs', '../src/personas/personaManifest.mjs', 'node:fs', 'node:path', 'node:url'].sort(),
    ),
    imports.join(', '),
  );
  check(
    'A3: the generator types no joined surface literal (the stamp is composed)',
    !genSrc.includes(DOCS_BORDERLINE_ID),
  );
  const selfSrc = readFileSync(fileURLToPath(import.meta.url), 'utf8');
  check(
    'A3: neither scanned source of this slice matches the record index’s schema pattern',
    !SCHEMA_RE.test(genSrc) && !SCHEMA_RE.test(selfSrc),
  );
}

// B — byte identity
check(
  'B1: the committed contract is byte-identical to a fresh generation',
  committedText === serializeDocsBorderline(),
);
check('B2: generation is deterministic', serializeDocsBorderline() === serializeDocsBorderline());

// C — coverage
{
  const grouped = committed.discover.subSurfaces.flatMap((g) => g.entries);
  const all = entries.map((e) => e.id);
  check(
    'C1: the groups partition the family exactly',
    eq([...grouped].sort(), [...all].sort()) && grouped.length === all.length,
  );
}
{
  const manifest = readApp('selfcheck.manifest');
  check(
    'C2: this suite is registered in app/selfcheck.manifest',
    manifest.split('\n').some((l) => l.trim() === 'node scripts/kcDocsBorderline.selfcheck.mjs'),
  );
  const system = JSON.parse(readApp('scripts/selfcheckSystem.manifest.json'));
  check(
    'C2: the regenerated step-2 contract carries this suite',
    JSON.stringify(system).includes('kcDocsBorderline.selfcheck'),
  );
  check(
    'C3: the committed record index regenerates byte-identical (this slice perturbs it not at all)',
    readApp('scripts/kcRecordIndex.manifest.json') === serializeRecordIndex(),
  );
  check(
    'C3: the committed record contract regenerates byte-identical',
    readApp('scripts/kcRecordContracts.manifest.json') === serializeRecordContracts(),
  );
  check(
    'C3: the committed project-formats contract regenerates byte-identical',
    readApp('scripts/kcProjectFormats.manifest.json') === serializeProjectFormats(),
  );
  check(
    'C3: the committed tauri-loot contract regenerates byte-identical',
    readApp('scripts/kcTauriLoot.manifest.json') === serializeTauriLoot(),
  );
  check(
    'C3: the committed kernel-hosted contract regenerates byte-identical',
    readApp('scripts/kcKernelHosted.manifest.json') === serializeKernelHosted(),
  );
  check(
    'C3: the committed tooling-belt contract regenerates byte-identical',
    readApp('scripts/kcToolingBelt.manifest.json') === serializeToolingBelt(),
  );
  check(
    'C3: the committed panels-hooks contract regenerates byte-identical',
    readApp('scripts/kcPanelsHooks.manifest.json') === serializePanelsHooks(),
  );
}

// D — documentation facts re-derived
{
  const bad = [];
  for (const [id, file, cpFile] of DOC_SET) {
    const e = byId[id];
    if (!e) {
      bad.push(`${id}: missing`);
      continue;
    }
    const f2 = docFacts2(file);
    if (e.file !== file) bad.push(`${id}: file`);
    if (e.title !== f2.title) bad.push(`${id}: title`);
    if (e.opening !== f2.opening) bad.push(`${id}: opening`);
    if (e.lineCount !== f2.lineCount) bad.push(`${id}: lineCount`);
    const cp2 = counterpart2(cpFile);
    const v2 = f2.proseVersion ?? (cp2 && cp2.versionConst !== null ? String(cp2.versionConst) : null);
    if (e.version !== v2) bad.push(`${id}: version`);
    if (!eq(e.executableCounterpart, cp2)) bad.push(`${id}: counterpart`);
    const suites2 = cp2
      ? cp2.selfcheck
        ? [cp2.selfcheck]
        : [...REGISTERED2]
            .filter(
              (f) =>
                f !== 'app/scripts/kcDocsBorderline.selfcheck.mjs' &&
                exists2(f) &&
                read(f).includes(cp2.file.split('/').pop()),
            )
            .sort()
      : [];
    if (!eq(e.verify.selfchecks, suites2)) bad.push(`${id}: verify suites`);
  }
  check(
    'D1: every normative doc restates faithfully — title, opening, version, counterpart',
    bad.length === 0,
    bad.join('; '),
  );
}
{
  const bad = [];
  const lib = byId['design-spec-library'];
  const files2 = walk2('docs/design', ['.md']).filter((f) => f.split('/').length === 3);
  const docs2 = files2.map((file) => ({ file, title: docFacts2(file).title }));
  if (!eq(lib.docs, docs2)) bad.push('library census');
  if (lib.docCount !== docs2.length) bad.push('library count');
  const sub2 = walk2('docs/design', ['.md', '.json', '.mjs', '.js']).filter((f) => f.split('/').length > 3);
  if (!eq(lib.subdirectoryFiles, sub2)) bad.push('library subdirectory census');
  check('D2: the design spec library census re-derives', bad.length === 0, bad.join('; '));
}

// E — borderline facts re-derived
{
  const bad = [];
  const midi = byId['midi-surface'];
  const names = readdirSync(join(REPO, 'app/src/midi')).sort();
  const modules2 = names
    .filter((n) => n.endsWith('.mjs') && !n.endsWith('.selfcheck.mjs'))
    .map((name) => {
      const file = `app/src/midi/${name}`;
      const src = read(file);
      return {
        file,
        role: header2(src),
        exports: [...src.matchAll(/export\s+(?:async\s+)?(?:function|const|let)\s+([A-Za-z0-9_$]+)/g)].map((m) => m[1]),
      };
    });
  if (!eq(midi.modules, modules2)) bad.push('midi modules');
  const self2 = names
    .filter((n) => n.endsWith('.selfcheck.mjs'))
    .map((name) => {
      const file = `app/src/midi/${name}`;
      return { file, registered: REGISTERED2.has(file) };
    });
  if (!eq(midi.verify.selfchecks, self2)) bad.push('midi selfchecks');
  const ids2 = [...read('app/src/midi/targets.mjs').matchAll(/\bid:\s*'([^']+)'/g)].map((m) => m[1]);
  if (!eq(midi.targets.ids, ids2)) bad.push('midi target ids');
  check('E1: the MIDI census re-derives — modules, exports, targets, suites', bad.length === 0, bad.join('; '));
  check(
    'E1: the MIDI entry carries its out-of-scope hardware-session statement',
    typeof midi.identification.sessionScope === 'string' && midi.identification.sessionScope.includes('out of scope'),
  );
}
{
  const bad = [];
  const dlc = byId['dlc-pack-01'];
  const pack = JSON.parse(read('dlc/pack-01-the-cuts/presets.json'));
  if (dlc.pack.name !== (pack.pack ?? null)) bad.push('pack name');
  if (dlc.pack.sourceIssue !== (pack.sourceIssue ?? null)) bad.push('pack sourceIssue');
  if (dlc.pack.schema !== (pack.schema ?? null)) bad.push('pack schema');
  const presets2 = (pack.presets || []).map((p) => ({ id: p.id, name: p.name, group: p.group }));
  if (!eq(dlc.pack.presets, presets2)) bad.push('pack presets');
  if (dlc.pack.presetCount !== presets2.length) bad.push('pack preset count');
  if (dlc.readme.title !== docFacts2('dlc/pack-01-the-cuts/README.md').title) bad.push('pack readme title');
  const seekers = [...walk2('app/src', ['.js', '.jsx', '.mjs']), ...walk2('studio', ['.mjs', '.py'])];
  const refs2 = seekers.filter((f) => {
    const t = read(f);
    return t.includes('pack-01-the-cuts') || t.includes('dlc/');
  });
  if (!eq(dlc.referencedBy, refs2)) bad.push('pack referencedBy');
  check('E2: the DLC pack census re-derives — manifest fields, presets, references', bad.length === 0, bad.join('; '));
}
{
  const bad = [];
  const gov = byId['governor-instrument-face'];
  if (gov.log.title !== docFacts2('docs/GOVERNOR_LOG.md').title) bad.push('governor log title');
  if (!exists2(gov.record.file)) bad.push('governor record file');
  const dt = read('app/src/panels/devTabs.mjs');
  for (const key of ['governorTune', 'governorXray']) {
    const comp = key === 'governorTune' ? 'GovernorTunePanel' : 'GovernorXrayPanel';
    if (gov.panels[key].exists !== exists2(gov.panels[key].file)) bad.push(`${key} exists`);
    if (gov.panels[key].inDevTabs !== dt.includes(comp)) bad.push(`${key} inDevTabs`);
  }
  check('E3: the governor cross-reference re-derives — log, record, panels', bad.length === 0, bad.join('; '));
  check(
    'E3: the governor entry carries its described-elsewhere statement',
    typeof gov.status === 'string' && gov.status.includes('described elsewhere'),
  );
}

// F — the contract minimum
{
  const act = committed.act.find((a) => a.name === 'regenerate-docs-borderline');
  check(
    'F1: the surface Act is the regeneration command, typed, with failure modes',
    !!act &&
      act.command === 'node scripts/writeKcDocsBorderline.mjs' &&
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
    eq(committed.verify.selfchecks, ['scripts/kcDocsBorderline.selfcheck.mjs']),
  );
  const bad = [];
  for (const k of ['id', 'group', 'identification', 'verify']) {
    for (const e of entries) if (!(k in e)) bad.push(`${e.id}: missing ${k}`);
  }
  for (const [id, ,] of DOC_SET) {
    for (const k of ['file', 'title', 'governs', 'executableCounterpart'])
      if (!(k in (byId[id] || {}))) bad.push(`${id}: missing ${k}`);
  }
  for (const k of ['definingDirectory', 'docs', 'docCount'])
    if (!(k in (byId['design-spec-library'] || {}))) bad.push(`design-spec-library: missing ${k}`);
  for (const k of ['definingDirectory', 'modules', 'targets'])
    if (!(k in (byId['midi-surface'] || {}))) bad.push(`midi-surface: missing ${k}`);
  for (const k of ['definingDirectory', 'pack', 'readme', 'referencedBy'])
    if (!(k in (byId['dlc-pack-01'] || {}))) bad.push(`dlc-pack-01: missing ${k}`);
  for (const k of ['status', 'log', 'record', 'panels', 'costTiers'])
    if (!(k in (byId['governor-instrument-face'] || {}))) bad.push(`governor-instrument-face: missing ${k}`);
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

const docCount = DOC_SET.length;
const lib = byId['design-spec-library'];
const midi = byId['midi-surface'];
const dlc = byId['dlc-pack-01'];
console.log(
  failures === 0
    ? `\nkcDocsBorderline selfcheck OK — ${entries.length} entries (${docCount} normative docs, ${lib ? lib.docCount : '?'} design specs, ${midi ? midi.moduleCount : '?'} MIDI modules, ${dlc ? dlc.pack.presetCount : '?'} DLC presets, governor cross-referenced), byte-pinned to a fresh generation.`
    : `\nkcDocsBorderline selfcheck FAILED — ${failures} check(s).`,
);
process.exit(failures === 0 ? 0 : 1);
