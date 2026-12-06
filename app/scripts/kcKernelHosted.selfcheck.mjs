// kcKernelHosted.selfcheck.mjs — the drift selfcheck for the
// kernel/WASM manifests + hosted build contract (issue #2444 step 7).
//
// Every check RE-DERIVES its facts from the source manifests, the
// crates' own metadata, the build scripts and the deploy/build config
// with this suite's own implementations — nothing here trusts the
// generator's derivations, only its output. The suite types no schema
// literal of any entered family (the kernel families carry none, and
// this surface's own stamp is composed): the record index reads
// registered suites' sources when it derives a schema's proving suites,
// and a literal typed here would move that derivation.
//
//   A. the surface states the ONE format (imported, never re-typed),
//      its composed id, description-only — the generator imports exactly
//      its stated set, types no joined surface literal anywhere, and no
//      scanned source of this slice matches the record index's schema
//      pattern.
//   B. the committed contract is byte-identical to a fresh generation,
//      and generation is deterministic.
//   C. coverage: the crate census re-derived three ways (the workspace
//      member list, the source manifest's crate keys, the contract's
//      crates) agrees; the golden census is the directory; the fixture
//      census is the version manifest; the groups partition the family;
//      this suite is registered, and all three precedent artifacts (the
//      index, the record contract, the project-formats contract)
//      regenerate byte-identical — this slice perturbs none of them.
//      (The step-6 tauri-loot contract is not on this base — it is in
//      flight on its own branch — so it is not pinned here.)
//   D. every kernel fact re-derived: the kernel version stated three
//      ways (the version const, the version manifest's field, every
//      golden's field) agrees; the fixtures verbatim; the wasm manifest
//      verbatim per crate; the artifact hashes AND the crate source
//      hashes recomputed from the bytes on disk (this suite's own
//      implementation of the build script's stated hash spec); the
//      toolchain pin equals every crate's recorded rustc version; the
//      workspace profile and package metadata; the loader and consumer
//      censuses; the build script's modes and the shim's delegation.
//   E. every hosted fact re-derived: the deploy config verbatim; the
//      build config's base default and build-hash fallbacks; the app
//      package version; the footer's composition; the bridge's
//      installation path; the Pages workflow's base.
//   F. the contract minimum (surface + entries).
//   G. description only — no grant-shaped key anywhere.

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import { SCHEMA_RE, registeredSuites, serializeRecordIndex } from './kcRecordIndex.mjs';
import { serializeRecordContracts } from './kcRecordContracts.mjs';
import { serializeProjectFormats } from './kcProjectFormats.mjs';
import { buildKernelHosted, serializeKernelHosted, KERNEL_HOSTED_ID, KERNEL_HOSTED_FILE } from './kcKernelHosted.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const REPO = join(APP, '..');
const read = (rel) => readFileSync(join(REPO, rel), 'utf8');
const readApp = (rel) => readFileSync(join(APP, rel), 'utf8');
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

function constVal(text, name) {
  const m = strip(text).match(
    new RegExp(`(?:export\\s+)?const\\s+${name}\\s*=\\s*('(?:[^'\\\\]|\\\\.)*'|"(?:[^"\\\\]|\\\\.)*"|[0-9]+)`),
  );
  if (!m) return null;
  return /^[0-9]+$/.test(m[1]) ? Number(m[1]) : m[1].slice(1, -1);
}

// This suite's own minimal TOML reader (same stated shapes as the
// generator's, independently written).
function toml(text) {
  const out = { '': {} };
  let cur = '';
  for (const raw of text.split('\n')) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const sec = line.match(/^\[([^\]]+)\]$/);
    if (sec) {
      cur = sec[1].trim();
      out[cur] = out[cur] || {};
      continue;
    }
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*=\s*(.+)$/);
    if (!kv) continue;
    const v = kv[2].trim();
    out[cur][kv[1]] = v.startsWith('[')
      ? [...v.matchAll(/"([^"]*)"/g)].map((m) => m[1])
      : v.startsWith('"')
        ? v.slice(1, v.lastIndexOf('"'))
        : v === 'true'
          ? true
          : v === 'false'
            ? false
            : /^-?[0-9]+$/.test(v)
              ? Number(v)
              : v;
  }
  return out;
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
const SRC2 = walkSrc();

// This suite's own implementation of the build script's stated
// source-hash spec (build-wasm.sh header): the three workspace files +
// the crate's manifest + every .rs under its src/, paths relative to
// rust/, sorted, "<rel>\n" + bytes + "\n" per file, sha256 hex.
function sourceHash2(crate) {
  const rustDir = join(REPO, 'rust');
  const files = ['rust-toolchain.toml', 'Cargo.toml', 'Cargo.lock', `${crate}/Cargo.toml`];
  const walkRs = (abs, rel) => {
    for (const name of readdirSync(abs).sort()) {
      const a = join(abs, name);
      const r = `${rel}/${name}`;
      if (statSync(a).isDirectory()) walkRs(a, r);
      else if (name.endsWith('.rs')) files.push(r);
    }
  };
  walkRs(join(rustDir, crate, 'src'), `${crate}/src`);
  files.sort();
  const h = createHash('sha256');
  for (const rel of files) {
    h.update(`${rel}\n`);
    h.update(readFileSync(join(rustDir, rel)));
    h.update('\n');
  }
  return h.digest('hex');
}

// --- the artifacts under test --------------------------------------------

const committedText = readApp(KERNEL_HOSTED_FILE);
const committed = JSON.parse(committedText);
const fresh = buildKernelHosted();
const entries = committed.discover.records;
const byId = Object.fromEntries(entries.map((e) => [e.id, e]));
const kvEntry = byId['kernel-version-manifest'];
const wasmEntry = byId['wasm-build-manifest'];
const goldensEntry = byId['replay-goldens'];
const hostedEntry = byId['hosted-web-build'];

// A — surface shape
check(
  'A1: the contract states the one surface format, imported never re-typed',
  committed.format === SURFACE_CONTRACT_FORMAT,
);
check(
  'A1: surface id is the composed generator id, version 1, description-only',
  committed.surface.id === KERNEL_HOSTED_ID &&
    committed.surface.version === 1 &&
    committed.surface.descriptionOnly === true,
);
{
  const genSrc = readApp('scripts/kcKernelHosted.mjs');
  const imports = [...genSrc.matchAll(/^import[\s\S]*?from\s+'([^']+)';/gm)].map((m) => m[1]).sort();
  check(
    'A2: the generator imports exactly its stated set',
    eq(
      imports,
      [
        './kcRecordIndex.mjs',
        '../src/personas/personaManifest.mjs',
        'node:crypto',
        'node:fs',
        'node:path',
        'node:url',
      ].sort(),
    ),
    imports.join(', '),
  );
  check(
    'A3: the generator types no joined surface literal (the stamp is composed)',
    !genSrc.includes(KERNEL_HOSTED_ID),
  );
  const selfSrc = readFileSync(fileURLToPath(import.meta.url), 'utf8');
  check(
    'A3: neither scanned source of this slice matches the record index’s schema pattern',
    !SCHEMA_RE.test(genSrc) && !SCHEMA_RE.test(selfSrc),
  );
}

// B — byte identity
check('B1: the committed contract is byte-identical to a fresh generation', committedText === serializeKernelHosted());
check('B2: generation is deterministic', serializeKernelHosted() === serializeKernelHosted());

// C — coverage
{
  const ws = toml(read('rust/Cargo.toml'));
  const members = [...(ws.workspace.members || [])].sort();
  const manifest = readJson('app/src/engine/kernel/wasm/MANIFEST.json');
  check(
    'C1: the crate census agrees three ways (workspace members, the source manifest, the contract)',
    eq(members, Object.keys(manifest.crates).sort()) &&
      eq(
        members,
        wasmEntry.crates.map((c) => c.crate),
      ),
    members.join(', '),
  );
  const goldenFiles = readdirSync(join(REPO, 'app/src/engine/kernel/replay/goldens'))
    .filter((n) => n.endsWith('.json'))
    .sort();
  check(
    'C1: the golden census is exactly the goldens directory',
    eq(
      goldenFiles,
      goldensEntry.goldens.map((g) => g.file),
    ),
    goldenFiles.join(', '),
  );
  const versionManifest = readJson('app/src/engine/kernel/version.manifest.json');
  check(
    'C1: the fixture census is exactly the version manifest’s fixtures',
    eq(
      Object.keys(versionManifest.fixtures).sort(),
      kvEntry.fixtures.map((f) => f.name),
    ),
  );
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
    manifest.split('\n').some((l) => l.trim() === 'node scripts/kcKernelHosted.selfcheck.mjs'),
  );
  const system = JSON.parse(readApp('scripts/selfcheckSystem.manifest.json'));
  check(
    'C3: the regenerated step-2 contract carries this suite',
    JSON.stringify(system).includes('kcKernelHosted.selfcheck'),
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
}

// D — kernel facts re-derived
{
  const bad = [];
  const constKv = constVal(read('app/src/engine/kernel/version.js'), 'KERNEL_VERSION');
  const versionManifest = readJson('app/src/engine/kernel/version.manifest.json');
  if (kvEntry.identification.kernelVersion.constValue !== constKv) bad.push('version const');
  if (kvEntry.identification.kernelVersion.manifestValue !== versionManifest.kernelVersion)
    bad.push('version manifest field');
  if (versionManifest.kernelVersion !== constKv) bad.push('const and manifest disagree in the sources themselves');
  for (const g of goldensEntry.goldens) {
    const rec = readJson(`app/src/engine/kernel/replay/goldens/${g.file}`);
    if (rec.kernelVersion !== constKv) bad.push(`${g.file}: golden kernelVersion != the version const`);
    if (g.name !== rec.name || g.arch !== rec.arch || g.seed !== rec.seed) bad.push(`${g.file}: census fields`);
    if (g.frameCount !== rec.frameCount || g.frameHashCount !== rec.frameHashes.length)
      bad.push(`${g.file}: frame counts`);
    if (g.kernelVersion !== rec.kernelVersion) bad.push(`${g.file}: census kernelVersion`);
  }
  const keySets = ['audio-driven.json', 'field-heavy.json', 'placement-heavy.json'].map((f) =>
    Object.keys(readJson(`app/src/engine/kernel/replay/goldens/${f}`)).join(','),
  );
  if (!eq(goldensEntry.fields.names, Object.keys(readJson('app/src/engine/kernel/replay/goldens/audio-driven.json'))))
    bad.push('golden field names');
  if (new Set(keySets).size !== 1) bad.push('the goldens do not all carry the same keys');
  for (const f of kvEntry.fixtures) {
    const src = versionManifest.fixtures[f.name];
    if (!src || src.sha256 !== f.sha256 || src.pinnedBy !== f.pinnedBy) bad.push(`fixture ${f.name}`);
  }
  if (!eq(kvEntry.fields.names, Object.keys(versionManifest).sort())) bad.push('version manifest field names');
  const kvConsumers = SRC2.filter((f) => read(f).includes('version.manifest.json'));
  if (!eq(kvEntry.consumers, kvConsumers)) bad.push('version manifest consumers');
  if (
    !eq(
      kvEntry.verify.selfchecks,
      kvConsumers.filter((f) => registeredSuites().includes(f)),
    )
  )
    bad.push('version manifest provers');
  const goldenConsumers = SRC2.filter(
    (f) => f.startsWith('app/src/engine/kernel/replay/') && /join\([^)]*,\s*'goldens'\)/.test(read(f)),
  );
  if (!eq(goldensEntry.consumers, goldenConsumers)) bad.push('golden consumers');
  check(
    'D1: the kernel version agrees three ways; fixtures, goldens and consumers re-derive',
    bad.length === 0,
    bad.join('; '),
  );
}
{
  const bad = [];
  const manifest = readJson('app/src/engine/kernel/wasm/MANIFEST.json');
  if (wasmEntry.identification.schema !== manifest.schema) bad.push('schema field');
  if (wasmEntry.identification.generatedBy !== manifest.generatedBy) bad.push('generatedBy');
  const toolchain = toml(read('rust/rust-toolchain.toml')).toolchain;
  if (wasmEntry.toolchain.channel !== toolchain.channel) bad.push('toolchain channel');
  if (!eq(wasmEntry.toolchain.targets, toolchain.targets)) bad.push('toolchain targets');
  const ws = toml(read('rust/Cargo.toml'));
  if (!eq(wasmEntry.workspace.members, ws.workspace.members)) bad.push('workspace members (order)');
  const prof = ws['profile.release'];
  const rp = wasmEntry.workspace.releaseProfile;
  if (
    rp['opt-level'] !== prof['opt-level'] ||
    rp.lto !== prof.lto ||
    rp['codegen-units'] !== prof['codegen-units'] ||
    rp.panic !== prof.panic ||
    rp.strip !== prof.strip
  )
    bad.push('release profile');
  for (const c of wasmEntry.crates) {
    const rec = manifest.crates[c.crate];
    if (!rec) {
      bad.push(`${c.crate}: not in the source manifest`);
      continue;
    }
    for (const k of ['artifact', 'rustcVersion', 'sourceHash', 'artifactHash', 'simd128', 'builtAt']) {
      if (c[k] !== rec[k]) bad.push(`${c.crate}: ${k} restated wrong`);
    }
    if (rec.rustcVersion !== toolchain.channel) bad.push(`${c.crate}: rustcVersion != the toolchain pin`);
    const bytes = readFileSync(join(REPO, c.artifactFile));
    const diskHash = createHash('sha256').update(bytes).digest('hex');
    if (diskHash !== rec.artifactHash) bad.push(`${c.crate}: the checked-in artifact does not hash to the manifest`);
    if (c.artifactSha256 !== diskHash || c.artifactBytes !== bytes.length)
      bad.push(`${c.crate}: contract artifact facts`);
    if (sourceHash2(c.crate) !== rec.sourceHash) bad.push(`${c.crate}: source hash recomputed != the manifest`);
    const pkg = toml(read(`rust/${c.crate}/Cargo.toml`));
    if (
      c.package.name !== pkg.package.name ||
      c.package.version !== pkg.package.version ||
      c.package.edition !== pkg.package.edition
    )
      bad.push(`${c.crate}: package metadata`);
    if (!eq(c.package.dependencies, Object.keys(pkg.dependencies || {}).sort())) bad.push(`${c.crate}: dependencies`);
    if (!eq(c.package.crateType, pkg.lib['crate-type'])) bad.push(`${c.crate}: crate-type`);
    const loaders = SRC2.filter((f) => !f.includes('.selfcheck.') && read(f).includes(rec.artifact));
    if (!eq(c.loaders, loaders)) bad.push(`${c.crate}: loaders`);
  }
  const scriptSrc = read('scripts/build-wasm.sh');
  const flags = ['--crate', '--verify', '--hash-only'].filter((f) => scriptSrc.includes(`${f})`));
  if (!eq(wasmEntry.buildScript.modes.map((m) => m.flag).filter(Boolean), flags)) bad.push('build script modes');
  const shim = read('scripts/build-swarm-wasm.sh');
  const delegate = shim.match(/build-wasm\.sh"\s+--crate\s+(\S+)/);
  if (wasmEntry.buildScript.deprecatedShim.delegatesTo !== `scripts/build-wasm.sh --crate ${delegate[1]}`)
    bad.push('shim delegation');
  if (wasmEntry.buildScript.deprecatedShim.deprecated !== /DEPRECATED/.test(shim)) bad.push('shim deprecated flag');
  const consumers = SRC2.filter(
    (f) => f.startsWith('app/src/engine/kernel/') && /join\([^)]*'MANIFEST\.json'\)/.test(read(f)),
  );
  if (!eq(wasmEntry.consumers, consumers)) bad.push('wasm manifest consumers');
  if (
    !eq(
      wasmEntry.verify.selfchecks,
      consumers.filter((f) => registeredSuites().includes(f)),
    )
  )
    bad.push('wasm manifest provers');
  check(
    'D2: the wasm restatement is faithful — hashes recomputed from disk, toolchain, packages, loaders, modes',
    bad.length === 0,
    bad.join('; '),
  );
}

// E — hosted facts re-derived
{
  const bad = [];
  const vercel = readJson('vercel.json');
  if (
    !eq(hostedEntry.serves, {
      buildCommand: vercel.buildCommand,
      outputDirectory: vercel.outputDirectory,
      framework: vercel.framework,
      rewrites: vercel.rewrites,
    })
  )
    bad.push('serves != the deploy config');
  const viteSrc = read('app/vite.config.js');
  const baseDefault = viteSrc.match(/process\.env\.VITE_BASE \?\? '([^']+)'/);
  if (hostedEntry.build.defaultBase !== (baseDefault && baseDefault[1])) bad.push('default base');
  const deriv = hostedEntry.buildHash.sourceDerivation;
  if (deriv.envOverride !== viteSrc.includes('process.env.VITE_BUILD_ID')) bad.push('env override derivation');
  if (deriv.gitFallback !== viteSrc.includes('git rev-parse --short HEAD')) bad.push('git fallback derivation');
  if (deriv.devFallback !== viteSrc.includes("return 'dev'")) bad.push('dev fallback derivation');
  if (hostedEntry.buildHash.appVersion.value !== readJson('app/package.json').version) bad.push('app version');
  const appSrc = read('app/src/App.jsx');
  const shown = hostedEntry.buildHash.shownIn;
  if (shown.showsBuildHash !== appSrc.includes('VITE_BUILD_ID')) bad.push('footer build hash');
  if (shown.showsKernelVersion !== appSrc.includes('KERNEL_VERSION')) bad.push('footer kernel version');
  if (shown.showsAppVersion !== appSrc.includes('APP_VERSION')) bad.push('footer app version');
  const mainSrc = read('app/src/main.jsx');
  const bridgeSrc = read('app/src/agentUi/uiBridge.mjs');
  const inst = hostedEntry.bridge.installationDerivation;
  if (inst.mainImportsBridge !== mainSrc.includes('agentUi/uiBridge.mjs')) bad.push('main imports bridge');
  if (inst.bridgeAssignsHook !== bridgeSrc.includes('window.__KC_UI__ =')) bad.push('bridge assigns the hook');
  if (inst.installerCalledAtModuleScope !== /\ninstallAgentUi\(\);/.test(bridgeSrc))
    bad.push('installer called at module scope');
  const pagesBase = read('.github/workflows/deploy-pages.yml').match(/VITE_BASE:\s*(\S+)/);
  if (hostedEntry.build.alsoServedBy.viteBase !== (pagesBase && pagesBase[1])) bad.push('Pages workflow base');
  check(
    'E1: every hosted fact re-derives from the deploy config, the build config and the app entry',
    bad.length === 0,
    bad.join('; '),
  );
}

// F — the contract minimum
{
  const act = committed.act.find((a) => a.name === 'regenerate-kernel-hosted');
  check(
    'F1: the surface Act is the regeneration command, typed, with failure modes',
    !!act &&
      act.command === 'node scripts/writeKcKernelHosted.mjs' &&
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
    eq(committed.verify.selfchecks, ['scripts/kcKernelHosted.selfcheck.mjs']),
  );
  const bad = [];
  for (const k of ['id', 'group', 'identification', 'verify']) {
    for (const e of entries) if (!(k in e)) bad.push(`${e.id}: missing ${k}`);
  }
  for (const k of ['definingFile', 'fields', 'fixtures', 'consumers'])
    if (!(k in kvEntry)) bad.push(`kernel-version: missing ${k}`);
  for (const k of ['definingFile', 'fields', 'toolchain', 'workspace', 'buildScript', 'crates', 'consumers'])
    if (!(k in wasmEntry)) bad.push(`wasm: missing ${k}`);
  for (const k of ['definingDirectory', 'fields', 'goldens', 'runner', 'consumers'])
    if (!(k in goldensEntry)) bad.push(`goldens: missing ${k}`);
  for (const k of ['definingFile', 'serves', 'build', 'buildHash', 'bridge'])
    if (!(k in hostedEntry)) bad.push(`hosted: missing ${k}`);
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
    ? `\nkcKernelHosted selfcheck OK — ${entries.length} entries (${entries.filter((e) => e.group === 'kernel-manifests').length} kernel manifests + ${entries.filter((e) => e.group === 'hosted-build').length} hosted build), byte-pinned to a fresh generation.`
    : `\nkcKernelHosted selfcheck FAILED — ${failures} check(s).`,
);
process.exit(failures === 0 ? 0 : 1);
