// kcToolingBelt.selfcheck.mjs — the drift selfcheck for the offline
// tooling belt contract (issue #2444 step 8).
//
// Every check RE-DERIVES its facts from the belt's defining files
// with this suite's own implementations — nothing here trusts the
// generator's derivations, only its output. The suite types no
// schema literal of any entered family (the belt's surfaces carry
// none, and this surface's own stamp is composed): the record index
// reads registered suites' sources when it derives a schema's
// proving suites, and a literal typed here would move that
// derivation.
//
//   A. the surface states the ONE format (imported, never re-typed),
//      its composed id, description-only — the generator imports
//      exactly its stated set, types no joined surface literal, and
//      no scanned source of this slice matches the record index's
//      schema pattern.
//   B. the committed contract is byte-identical to a fresh
//      generation, and generation is deterministic.
//   C. coverage: every census is its directory or its defining file
//      re-derived (studio subcommands, QA commands/modules/
//      scenarios, e2e specs, both script directories); the groups
//      partition the family; this suite is registered, and all five
//      precedent artifacts regenerate byte-identical.
//   D. studio facts re-derived: the manifest version const, the
//      manifest/edition/error field sets, the failure classes, the
//      verify reader's rules, the renderer's consumers, the print
//      wrapper's target.
//   E. QA facts re-derived: the lanes state, the module census, the
//      scenario descriptions, the report output's gitignore state.
//   F. e2e facts re-derived: the config facts and every spec's
//      declared titles, totals included.
//   G. script facts re-derived: per-file kind, header line, npm
//      invocations and verify, for both script directories; the
//      legacy set's status stated on every fossil.
//   H. the contract minimum (surface + entries).
//   I. description only — no grant-shaped key anywhere.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import { SCHEMA_RE, registeredSuites, serializeRecordIndex } from './kcRecordIndex.mjs';
import { serializeRecordContracts } from './kcRecordContracts.mjs';
import { serializeProjectFormats } from './kcProjectFormats.mjs';
import { serializeTauriLoot } from './kcTauriLoot.mjs';
import { serializeKernelHosted } from './kcKernelHosted.mjs';
import { buildToolingBelt, serializeToolingBelt, TOOLING_BELT_ID, TOOLING_BELT_FILE } from './kcToolingBelt.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const REPO = join(APP, '..');
const read = (rel) => readFileSync(join(REPO, rel), 'utf8');
const readApp = (rel) => readFileSync(join(APP, rel), 'utf8');
const readJson = (rel) => JSON.parse(read(rel));
const isFile2 = (rel) => {
  try {
    return statSync(join(REPO, rel)).isFile();
  } catch {
    return false;
  }
};
const list2 = (rel) => readdirSync(join(REPO, rel)).sort();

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

// --- this suite's own derivations ----------------------------------------

function header2(text) {
  const lines = text.split('\n').slice(0, 60);
  const clean = (s) =>
    s
      .replace(/^\s*(?:\/\/+|\/\*\*?|\*\/|\*|#+|""")\s?/, '')
      .replace(/\s+$/, '')
      .trim();
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('#!')) continue;
    if (
      line.startsWith('//') ||
      line.startsWith('/*') ||
      line.startsWith('*') ||
      line.startsWith('#') ||
      line.startsWith('"""')
    ) {
      const c = clean(line);
      if (!c) continue;
      if (/^[\s─—\-=*_~.]+$/.test(c)) continue;
      return c;
    }
    if (!line) continue;
    return null;
  }
  return null;
}

function pySubs2(rel) {
  return [...read(rel).matchAll(/add_parser\(\s*["']([a-z][a-z0-9-]*)["']\s*,\s*help="([^"]*)"\)/g)].map((m) => ({
    name: m[1],
    help: m[2],
  }));
}

function pyKeys2(rel, fnName) {
  const src = read(rel)
    .split('\n')
    .map((line) => {
      const h = line.indexOf('#');
      return h >= 0 ? line.slice(0, h) : line;
    })
    .join('\n');
  const start = src.indexOf(`def ${fnName}`);
  if (start < 0) return [];
  const rest = src.slice(start);
  const end = rest.indexOf('\ndef ', 5);
  const body = end > 0 ? rest.slice(0, end) : rest;
  const ret = body.indexOf('return {');
  if (ret < 0) return [];
  const keys = [];
  let depth = 0;
  let i = ret + 'return '.length;
  for (; i < body.length; i += 1) {
    const c = body[i];
    if (c === '{') depth += 1;
    else if (c === '}') {
      depth -= 1;
      if (depth === 0) break;
    } else if (c === '"' && depth === 1) {
      const m = body.slice(i).match(/^"([a-z_]+)":/);
      if (m) {
        if (!keys.includes(m[1])) keys.push(m[1]);
        i += m[0].length - 1;
      }
    }
  }
  return keys;
}

function titles2(src, kind) {
  const re =
    kind === 'describe'
      ? /test\.describe\(\s*['`]((?:[^'\\`]|\\.)*)['`]/g
      : /(?:^|\s)test(?:\.only|\.skip)?\(\s*['`]((?:[^'\\`]|\\.)*)['`]/g;
  return [...src.matchAll(re)].map((m) => m[1]);
}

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

const REG2 = registeredSuites();
const pkgScripts2 = Object.entries(JSON.parse(readApp('package.json')).scripts || {});

// --- the artifacts under test ----------------------------------------------

const committedText = readApp(TOOLING_BELT_FILE);
const committed = JSON.parse(committedText);
const fresh = buildToolingBelt();
const entries = committed.discover.records;
const byId = Object.fromEntries(entries.map((e) => [e.id, e]));
const studio = byId['studio-clis'];
const qa = byId['qa-harness'];
const e2e = byId['e2e-index'];
const appScripts = byId['app-scripts'];
const rootScripts = byId['root-scripts'];

// A — surface shape
check(
  'A1: the contract states the one surface format, imported never re-typed',
  committed.format === SURFACE_CONTRACT_FORMAT,
);
check(
  'A1: surface id is the composed generator id, version 1, description-only',
  committed.surface.id === TOOLING_BELT_ID &&
    committed.surface.version === 1 &&
    committed.surface.descriptionOnly === true,
);
{
  const genSrc = readApp('scripts/kcToolingBelt.mjs');
  const imports = [...genSrc.matchAll(/^import[\s\S]*?from\s+'([^']+)';/gm)].map((m) => m[1]).sort();
  check(
    'A2: the generator imports exactly its stated set',
    eq(
      imports,
      ['./kcRecordIndex.mjs', '../src/personas/personaManifest.mjs', 'node:fs', 'node:path', 'node:url'].sort(),
    ),
    imports.join(', '),
  );
  check('A3: the generator types no joined surface literal (the stamp is composed)', !genSrc.includes(TOOLING_BELT_ID));
  const selfSrc = readFileSync(fileURLToPath(import.meta.url), 'utf8');
  check(
    'A3: neither scanned source of this slice matches the record index’s schema pattern',
    !SCHEMA_RE.test(genSrc) && !SCHEMA_RE.test(selfSrc),
  );
}

// B — byte identity
check('B1: the committed contract is byte-identical to a fresh generation', committedText === serializeToolingBelt());
check('B2: generation is deterministic', serializeToolingBelt() === serializeToolingBelt());

// C — coverage
{
  const bad = [];
  if (!eq(pySubs2('studio/studio.py'), studio.clis[0].subcommands)) bad.push('studio.py subcommands');
  if (!eq(pySubs2('studio/curator.py'), studio.clis[1].subcommands)) bad.push('curator.py subcommands');
  const qaCmds = pkgScripts2
    .filter(([, c]) => /^node qa\/[a-z]+\.mjs$/.test(c))
    .map(([n, c]) => ({ npm: n, command: c, module: `app/${c.replace(/^node /, '')}` }));
  if (!eq(qaCmds, qa.commands)) bad.push('qa commands');
  if (
    !eq(
      list2('app/qa').filter((n) => n.endsWith('.mjs')),
      qa.modules.map((m) => m.file.replace('app/qa/', '')),
    )
  )
    bad.push('qa modules');
  if (
    !eq(
      list2('app/qa/scenarios').filter((n) => n.endsWith('.mjs')),
      qa.scenarios.map((s) => `${s.name}.mjs`),
    )
  )
    bad.push('qa scenarios');
  if (
    !eq(
      list2('app/e2e').filter((n) => n.endsWith('.spec.js')),
      e2e.specs.map((s) => s.file.replace('app/e2e/', '')),
    )
  )
    bad.push('e2e specs');
  if (
    !eq(
      list2('app/scripts'),
      appScripts.files.map((f) => f.file.replace('app/scripts/', '')),
    )
  )
    bad.push('app/scripts census');
  if (
    !eq(
      list2('scripts'),
      rootScripts.files.map((f) => f.file.replace('scripts/', '')),
    )
  )
    bad.push('root scripts census');
  check('C1: every census is its directory or defining file, re-derived', bad.length === 0, bad.join('; '));
}
{
  const grouped = committed.discover.subSurfaces.flatMap((g) => g.entries);
  const all = entries.map((e) => e.id);
  check(
    'C2: the groups partition the family exactly',
    eq([...grouped].sort(), [...all].sort()) && grouped.length === all.length,
  );
}
{
  const manifest = readApp('selfcheck.manifest');
  check(
    'C3: this suite is registered in app/selfcheck.manifest',
    manifest.split('\n').some((l) => l.trim() === 'node scripts/kcToolingBelt.selfcheck.mjs'),
  );
  const system = JSON.parse(readApp('scripts/selfcheckSystem.manifest.json'));
  check(
    'C3: the regenerated step-2 contract carries this suite',
    JSON.stringify(system).includes('kcToolingBelt.selfcheck'),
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
}

// D — studio facts
{
  const bad = [];
  const runlog = read('studio/runlog.py');
  const v = runlog.match(/MANIFEST_VERSION\s*=\s*([0-9]+)/);
  if (studio.identification.renderManifestVersion.value !== Number(v[1])) bad.push('manifest version const');
  if (!eq(studio.renderManifest.format.fields.names, pyKeys2('studio/runlog.py', 'start_manifest')))
    bad.push('manifest fields');
  if (!eq(studio.renderManifest.format.editionFields.names, pyKeys2('studio/runlog.py', 'edition_record')))
    bad.push('edition fields');
  if (!eq(studio.renderManifest.format.errorFields.names, pyKeys2('studio/runlog.py', 'error_record')))
    bad.push('error fields');
  const classes = [...runlog.match(/error_class is one of ([^.]+)\./)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  if (!eq(studio.renderManifest.format.failureClasses, classes)) bad.push('failure classes');
  const kinds = [...runlog.match(/doc\.get\("kind"\) not in \(([^)]*)\)/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  if (!eq(studio.renderManifest.verify.readerRules.kindsAccepted, kinds)) bad.push('verify kinds');
  if (
    studio.renderManifest.verify.readerRules.versionMustEqualTheConst !==
    runlog.includes('doc.get("manifest_version") != MANIFEST_VERSION')
  )
    bad.push('verify version rule');
  const consumers = [...walk2('app/src', ['.js', '.jsx', '.mjs']), ...walk2('studio', ['.mjs'])]
    .filter((f) => f !== 'studio/render.mjs')
    .filter((f) =>
      [...read(f).matchAll(/from\s+'([^']*render\.mjs)'/g)].some(
        (m) => m[1].includes('studio/render.mjs') || (f.startsWith('studio/') && m[1] === './render.mjs'),
      ),
    );
  if (!eq(studio.renderer.consumers, consumers)) bad.push('renderer consumers');
  if (studio.clis[0].role !== header2(read('studio/studio.py'))) bad.push('studio.py role');
  if (studio.clis[1].role !== header2(read('studio/curator.py'))) bad.push('curator.py role');
  const ps = studio.clis.find((c) => c.file === 'studio/print_still.sh');
  if (!ps || (ps.wraps !== null && ps.wraps !== 'studio/studio.py render')) bad.push('print_still wraps');
  if (read('studio/print_still.sh').includes('studio.py" render') !== (ps && ps.wraps === 'studio/studio.py render'))
    bad.push('print_still wraps derivation');
  check(
    'D1: the studio facts re-derive — manifest v2 fields, classes, verify rules, renderer consumers',
    bad.length === 0,
    bad.join('; '),
  );
}

// E — QA facts
{
  const bad = [];
  const lanes = readJson('app/qa/lanes.json');
  const keys = Object.keys(lanes).filter((k) => k !== '_help');
  if (qa.lanes.overrideCount !== keys.length || !eq(qa.lanes.overrides, keys)) bad.push('lanes state');
  if (qa.lanes.helpCarried !== (typeof lanes._help === 'string')) bad.push('lanes help');
  for (const s of qa.scenarios) {
    const m = read(s.file).match(/describe:\s*'((?:[^'\\]|\\.)*)'/s);
    const want = m ? m[1].replace(/\s+/g, ' ').trim() : null;
    if (s.describe !== want) bad.push(`scenario ${s.name} describe`);
  }
  for (const m of qa.modules) {
    if (m.role !== header2(read(m.file))) bad.push(`module ${m.file} role`);
    if (m.kind !== (m.file.endsWith('.selfcheck.mjs') ? 'selfcheck' : 'module')) bad.push(`module ${m.file} kind`);
  }
  if (
    qa.reports.gitignored !==
    readApp('.gitignore')
      .split('\n')
      .some((l) => l.trim() === 'qa-report')
  )
    bad.push('qa-report gitignore');
  if (
    !eq(
      qa.verify.selfchecks,
      qa.modules.filter((m) => m.kind === 'selfcheck').map((m) => m.file),
    )
  )
    bad.push('qa verify list');
  check(
    'E1: the QA facts re-derive — lanes, modules, scenario descriptions, report state',
    bad.length === 0,
    bad.join('; '),
  );
}

// F — e2e facts
{
  const bad = [];
  const cfg = readApp('playwright.config.js');
  if (e2e.config.testDir !== (cfg.match(/testDir:\s*'([^']+)'/) || [])[1]) bad.push('testDir');
  if (e2e.config.timeoutMs !== Number((cfg.match(/timeout:\s*([0-9_]+)/) || [])[1]?.replace(/_/g, '')))
    bad.push('timeout');
  if (e2e.config.baseURL !== (cfg.match(/baseURL:\s*'([^']+)'/) || [])[1]) bad.push('baseURL');
  let total = 0;
  for (const s of e2e.specs) {
    const src = read(s.file);
    if (!eq(s.describes, titles2(src, 'describe'))) bad.push(`${s.file} describes`);
    if (!eq(s.tests, titles2(src, 'test'))) bad.push(`${s.file} tests`);
    total += s.testCount;
  }
  if (e2e.testCount !== total || e2e.specCount !== e2e.specs.length) bad.push('totals');
  const projects = [...cfg.matchAll(/\{\s*name:\s*'([a-z-]+)'([^}]*)\}/g)].map((m) => m[1]);
  if (
    !eq(
      e2e.config.projects.map((p) => p.name),
      projects,
    )
  )
    bad.push('projects');
  check('F1: the e2e facts re-derive — config and every spec’s declared titles', bad.length === 0, bad.join('; '));
}

// G — script facts
{
  const bad = [];
  const kind2 = (name, dir) => {
    if (name.endsWith('.manifest.json')) return 'generated-contract';
    if (name.endsWith('.selfcheck.mjs')) return 'selfcheck';
    if (/^write[A-Z]/.test(name)) return 'regenerate-script';
    if (dir === 'app/scripts' && (/^kc[A-Z]/.test(name) || name === 'selfcheckManifest.mjs'))
      return 'contract-generator';
    if (name.endsWith('.probe.mjs')) return 'probe';
    if (name.endsWith('.py')) return 'python-cli';
    if (name.endsWith('.json')) return 'data';
    return 'cli';
  };
  const verify2 = (rel, name, kind) => {
    const dir = rel.slice(0, rel.lastIndexOf('/'));
    const base = name.replace(/\.(mjs|py|json)$/, '');
    const registered = REG2.includes(rel);
    if (kind === 'generated-contract') {
      let own = [];
      try {
        const doc = readJson(rel);
        if (doc && doc.verify && Array.isArray(doc.verify.selfchecks))
          own = doc.verify.selfchecks.map((s) => `app/${s}`);
      } catch {
        own = [];
      }
      return { selfchecks: own, registered };
    }
    if (kind === 'selfcheck') return { selfchecks: [], registered };
    const sibling = `${dir}/${base}.selfcheck.mjs`;
    if (isFile2(sibling)) return { selfchecks: [sibling], registered };
    if (kind === 'regenerate-script') {
      const target = read(rel).match(/from\s+'\.\/([A-Za-z0-9]+)\.mjs'/);
      if (target) {
        const genSelf = `${dir}/${target[1]}.selfcheck.mjs`;
        if (isFile2(genSelf))
          return { selfchecks: [genSelf], registered, via: 'the selfcheck of the generator it regenerates' };
      }
    }
    return { selfchecks: [], registered };
  };
  for (const f of appScripts.files) {
    const name = f.file.replace('app/scripts/', '');
    if (f.kind !== kind2(name, 'app/scripts')) bad.push(`${f.file} kind`);
    const wantRole = name.endsWith('.json') ? null : header2(read(f.file));
    if (f.role !== wantRole) bad.push(`${f.file} role`);
    const wantNpm = pkgScripts2.filter(([, c]) => c.includes(`scripts/${name}`)).map(([n]) => n);
    if (!eq(f.npmScripts, wantNpm)) bad.push(`${f.file} npm scripts`);
    if (!eq(f.verify, verify2(f.file, name, f.kind))) bad.push(`${f.file} verify`);
  }
  for (const f of rootScripts.files) {
    const name = f.file.replace('scripts/', '');
    const wantKind = name.startsWith('gen-')
      ? 'generator'
      : name.startsWith('apply-')
        ? 'legacy-patch'
        : name.startsWith('build-')
          ? 'build-script'
          : 'script';
    if (f.kind !== wantKind) bad.push(`${f.file} kind`);
    if (f.role !== header2(read(f.file))) bad.push(`${f.file} role`);
    if (wantKind === 'legacy-patch' && !/^legacy\/excluded/.test(f.status))
      bad.push(`${f.file} legacy status not stated`);
  }
  if (
    rootScripts.counts.generators !== rootScripts.files.filter((f) => f.kind === 'generator').length ||
    rootScripts.counts.buildScripts !== rootScripts.files.filter((f) => f.kind === 'build-script').length ||
    rootScripts.counts.legacyPatches !== rootScripts.files.filter((f) => f.kind === 'legacy-patch').length
  )
    bad.push('root counts');
  check('G1: the script facts re-derive — kind, header, npm, verify, legacy status', bad.length === 0, bad.join('; '));
}

// H — the contract minimum
{
  const act = committed.act.find((a) => a.name === 'regenerate-tooling-belt');
  check(
    'H1: the surface Act is the regeneration command, typed, with failure modes',
    !!act &&
      act.command === 'node scripts/writeKcToolingBelt.mjs' &&
      act.input !== undefined &&
      act.output !== undefined &&
      Array.isArray(act.failureModes),
  );
  check(
    'H1: every surface Query is typed (input, output, failure modes)',
    committed.query.every((q) => q.input !== undefined && q.output !== undefined && Array.isArray(q.failureModes)),
  );
  check(
    'H1: Verify names this suite as the readback',
    eq(committed.verify.selfchecks, ['scripts/kcToolingBelt.selfcheck.mjs']),
  );
  const bad = [];
  for (const k of ['id', 'group', 'identification', 'verify']) {
    for (const e of entries) if (!(k in e)) bad.push(`${e.id}: missing ${k}`);
  }
  for (const k of ['definingFiles', 'clis', 'renderManifest', 'renderer'])
    if (!(k in studio)) bad.push(`studio: missing ${k}`);
  for (const k of ['definingDirectory', 'commands', 'modules', 'lanes', 'scenarios', 'reports'])
    if (!(k in qa)) bad.push(`qa: missing ${k}`);
  for (const k of ['definingDirectory', 'config', 'specs', 'support', 'stressWalk'])
    if (!(k in e2e)) bad.push(`e2e: missing ${k}`);
  for (const k of ['definingDirectory', 'derivation', 'files', 'fileCount'])
    if (!(k in appScripts)) bad.push(`app-scripts: missing ${k}`);
  for (const k of ['definingDirectory', 'derivation', 'files', 'fileCount', 'counts'])
    if (!(k in rootScripts)) bad.push(`root-scripts: missing ${k}`);
  check('H2: every entry carries the contract minimum', bad.length === 0, bad.join('; '));
}

// I — description only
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
    'I1: description only — no grant-shaped key anywhere in the contract',
    badKeys.length === 0,
    badKeys.join(', '),
  );
}

console.log(
  failures === 0
    ? `\nkcToolingBelt selfcheck OK — ${entries.length} entries (studio CLIs + render manifest, QA harness, ${e2e.specCount} e2e specs, ${appScripts.fileCount} app scripts, ${rootScripts.fileCount} root scripts), byte-pinned to a fresh generation.`
    : `\nkcToolingBelt selfcheck FAILED — ${failures} check(s).`,
);
process.exit(failures === 0 ? 0 : 1);
