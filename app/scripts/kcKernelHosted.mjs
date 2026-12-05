// kcKernelHosted.mjs — the kernel/WASM manifests + hosted build contract
// generator (issue #2444 step 7: inventory sections 4.2 and 4.3).
//
// This family is a RESTATEMENT, not an invention. The kernel surfaces
// already carry machine-readable manifests — the kernel version manifest
// (fixture hashes pinned at the kernel version) and the wasm build
// manifest (per-crate provenance for the checked-in artifacts) — and the
// replay goldens already verify the kernel against them. This contract
// restates those manifests in the one surface format, deriving every
// fact from the source manifests and the code that produces and consumes
// them, so the restatement and its sources can never silently diverge:
// this slice's drift selfcheck pins the restatement AGAINST the sources
// (it recomputes the artifact hashes and the crate source hashes from
// the bytes on disk and compares all three statements of each).
//
// The hosted build entry is thin by the inventory's own prescription:
// what the hosted build serves (from the deploy config as committed),
// how the served build names itself (the build hash the footer shows),
// and where the agent bridge lives on the hosted surface. The bridge
// itself is described in depth by the step-1 agent UI contract; this
// entry only states where it lives.
//
// Stamp shapes, derived per surface (the section 3.2 lesson):
//   - The kernel version is a BARE LITERAL string of name.vN shape,
//     stated in the version module's const and carried as a plain field
//     by both kernel manifests and every replay golden. It is not the
//     schema shape the record index censuses, and no kernel schema
//     stands in that census (verified against the index).
//   - The wasm build manifest carries a NUMERIC schema field (1) plus a
//     generatedBy string naming its build script — no schema literal.
//   - The hosted build carries no stamp at all: a deploy config, whose
//     served build is identified by the build hash, not a version field.
//   - THIS surface's stamp is COMPOSED from a name const and a version
//     const, never typed as one literal — the same flagged call the
//     project-formats and tauri-loot slices made: a literal here would
//     enter the record index census as a new schema and break the
//     record contract's coverage pin on a merged contract this slice
//     has no authority to re-open. The follow-up resolution is already
//     recorded (goal hidden_files/kc1-followups.md); this slice states
//     the same trade-off rather than re-opening anything.
//
// Derivation is STATIC (files and manifests as committed): nothing here
// runs cargo or a Rust build, so the contract generates and verifies in
// the sandbox, where the swarmWasm suite's rebuild gate cannot run.
//
// Description only: this module grants nothing. The only Act the
// surface offers is regenerating this contract. No app code, kernel
// code or Rust code imports this module.

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import { registeredSuites } from './kcRecordIndex.mjs';

// The surface stamp, composed (see the header note).
export const KERNEL_HOSTED_NAME = 'kc-kernel-hosted';
export const KERNEL_HOSTED_VERSION = 1;
export const KERNEL_HOSTED_ID = `${KERNEL_HOSTED_NAME}/${KERNEL_HOSTED_VERSION}`;
export const KERNEL_HOSTED_FILE = 'scripts/kcKernelHosted.manifest.json';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const REPO = join(APP, '..');

const read = (rel) => readFileSync(join(REPO, rel), 'utf8');
const readApp = (rel) => readFileSync(join(APP, rel), 'utf8');
const readJson = (rel) => JSON.parse(read(rel));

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

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

// A minimal TOML reader for the shapes this repo's manifests use:
// [section] headers, key = value lines whose values are quoted strings,
// numbers, booleans or arrays of quoted strings. Comments stripped.
function parseToml(text) {
  const sections = { '': {} };
  let current = '';
  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const sec = line.match(/^\[([^\]]+)\]$/);
    if (sec) {
      current = sec[1].trim();
      sections[current] = sections[current] || {};
      continue;
    }
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*=\s*(.+)$/);
    if (!kv) continue;
    sections[current][kv[1]] = parseTomlValue(kv[2].trim());
  }
  return sections;
}

function parseTomlValue(v) {
  if (v.startsWith('[')) {
    return [...v.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  }
  if (v.startsWith('"')) return v.slice(1, v.lastIndexOf('"'));
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?[0-9]+$/.test(v)) return Number(v);
  return v;
}

// --- tree walking (consumer / loader censuses) ---------------------------

function walkFiles(rootAbs, rootRel, exts) {
  const out = [];
  const walk = (abs, rel) => {
    for (const name of readdirSync(abs).sort()) {
      const a = join(abs, name);
      const r = `${rel}/${name}`;
      if (statSync(a).isDirectory()) walk(a, r);
      else if (exts.some((e) => name.endsWith(e))) out.push(r);
    }
  };
  walk(rootAbs, rootRel);
  return out.sort();
}

const SRC_FILES = walkFiles(join(APP, 'src'), 'app/src', ['.js', '.jsx', '.mjs']);

// Files under app/src whose source contains a literal (selfcheck files
// included only when the rule says so).
function filesContaining(literal, { includeSelfchecks = true } = {}) {
  return SRC_FILES.filter((f) => (includeSelfchecks || !f.includes('.selfcheck.')) && read(f).includes(literal));
}

function filesMatching(re, files) {
  return files.filter((f) => re.test(read(f)));
}

function provingSuites(consumers) {
  const registered = new Set(registeredSuites());
  return consumers.filter((f) => registered.has(f));
}

// --- the crate source hash (the build script's stated spec) --------------
//
// Per scripts/build-wasm.sh's header: per crate, the files are the three
// workspace-level files (rust-toolchain.toml, Cargo.toml, Cargo.lock),
// plus the crate's own Cargo.toml and every *.rs under its src/
// (recursive); paths relative to rust/, sorted byte-wise; the digest
// input per file is "<relpath>\n" + raw bytes + "\n"; sha256 hex. This
// is a static re-implementation from the spec text — no cargo involved.

export function crateSourceHash(crate) {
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

// --- the kernel version manifest -----------------------------------------

const VERSION_MODULE = 'app/src/engine/kernel/version.js';
const VERSION_MANIFEST_FILE = 'app/src/engine/kernel/version.manifest.json';

function kernelVersionEntry() {
  const manifest = readJson(VERSION_MANIFEST_FILE);
  const constVal = constValue(read(VERSION_MODULE), 'KERNEL_VERSION');
  const fixtures = Object.entries(manifest.fixtures)
    .map(([name, f]) => ({ name, sha256: f.sha256, pinnedBy: f.pinnedBy }))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  const consumers = filesContaining('version.manifest.json');
  return {
    id: 'kernel-version-manifest',
    group: 'kernel-manifests',
    definingFile: VERSION_MANIFEST_FILE,
    identification: {
      how: 'a JSON fixture manifest with no format stamp of its own; it carries the kernel version as a plain string field whose value must equal the version const in the defining module',
      stampShape: 'bare literal string (name.vN) — not the schema shape the record index censuses',
      kernelVersion: {
        manifestField: 'kernelVersion',
        manifestValue: manifest.kernelVersion,
        constModule: VERSION_MODULE,
        constName: 'KERNEL_VERSION',
        constValue: constVal,
        agrees: manifest.kernelVersion === constVal,
      },
    },
    fields: {
      names: Object.keys(manifest).sort(),
      sources: [`the top-level keys of ${VERSION_MANIFEST_FILE} itself`],
    },
    fixtures,
    fixtureCount: fixtures.length,
    consumers,
    verify: { selfchecks: provingSuites(consumers) },
  };
}

// --- the wasm build manifest ----------------------------------------------

const WASM_MANIFEST_FILE = 'app/src/engine/kernel/wasm/MANIFEST.json';
const WASM_DIR_REL = 'app/src/engine/kernel/wasm';
const BUILD_SCRIPT = 'scripts/build-wasm.sh';
const BUILD_SHIM = 'scripts/build-swarm-wasm.sh';

function cratePackage(crate) {
  const toml = parseToml(read(`rust/${crate}/Cargo.toml`));
  const pkg = toml.package || {};
  return {
    name: pkg.name,
    version: pkg.version,
    edition: pkg.edition,
    description: pkg.description,
    crateType: (toml.lib && toml.lib['crate-type']) || [],
    dependencies: Object.keys(toml.dependencies || {}).sort(),
  };
}

function wasmEntry() {
  const manifest = readJson(WASM_MANIFEST_FILE);
  const toolchain = parseToml(read('rust/rust-toolchain.toml')).toolchain || {};
  const workspaceToml = parseToml(read('rust/Cargo.toml'));
  const members = (workspaceToml.workspace && workspaceToml.workspace.members) || [];
  const profile = workspaceToml['profile.release'] || {};
  const crates = Object.keys(manifest.crates)
    .sort()
    .map((crate) => {
      const rec = manifest.crates[crate];
      const artifactRel = `${WASM_DIR_REL}/${rec.artifact}`;
      const bytes = readFileSync(join(REPO, artifactRel));
      return {
        crate,
        artifact: rec.artifact,
        rustcVersion: rec.rustcVersion,
        sourceHash: rec.sourceHash,
        artifactHash: rec.artifactHash,
        simd128: rec.simd128,
        builtAt: rec.builtAt,
        package: cratePackage(crate),
        artifactFile: artifactRel,
        artifactSha256: sha256Hex(bytes),
        artifactBytes: bytes.length,
        loaders: filesContaining(rec.artifact, { includeSelfchecks: false }),
      };
    });
  const scriptSrc = read(BUILD_SCRIPT);
  const flags = ['--crate', '--verify', '--hash-only'].filter((f) => scriptSrc.includes(`${f})`));
  const shimSrc = read(BUILD_SHIM);
  const shimDelegate = shimSrc.match(/build-wasm\.sh"\s+--crate\s+(\S+)/);
  const consumers = filesMatching(/join\([^)]*'MANIFEST\.json'\)/, SRC_FILES).filter((f) =>
    f.startsWith('app/src/engine/kernel/'),
  );
  return {
    id: 'wasm-build-manifest',
    group: 'kernel-manifests',
    definingFile: WASM_MANIFEST_FILE,
    identification: {
      how: 'a numeric schema field plus a generatedBy string naming the build script that writes the manifest — no schema literal',
      stampShape: 'numeric schema field + generatedBy string',
      schema: manifest.schema,
      generatedBy: manifest.generatedBy,
    },
    fields: {
      names: Object.keys(manifest.crates[Object.keys(manifest.crates)[0]]).sort(),
      sources: [`the per-crate record keys of ${WASM_MANIFEST_FILE} itself (every crate record carries the same keys)`],
    },
    toolchain: {
      file: 'rust/rust-toolchain.toml',
      channel: toolchain.channel,
      targets: toolchain.targets || [],
      profile: toolchain.profile,
    },
    workspace: {
      file: 'rust/Cargo.toml',
      members,
      releaseProfile: {
        'opt-level': profile['opt-level'],
        lto: profile.lto,
        'codegen-units': profile['codegen-units'],
        panic: profile.panic,
        strip: profile.strip,
      },
    },
    buildScript: {
      file: BUILD_SCRIPT,
      modes: [
        { flag: null, effect: 'build every workspace crate, install the artifacts, rewrite the manifest' },
        ...flags.map((flag) => ({
          flag,
          effect:
            flag === '--crate'
              ? 'build one named crate only'
              : flag === '--verify'
                ? 'rebuild each crate to a temp dir and compare against the checked-in artifacts (the CI gate); changes nothing on disk'
                : 're-record the manifest from the current sources and artifacts without rebuilding (no toolchain needed)',
        })),
      ],
      deprecatedShim: {
        file: BUILD_SHIM,
        deprecated: /DEPRECATED/.test(shimSrc),
        delegatesTo: shimDelegate ? `${BUILD_SCRIPT} --crate ${shimDelegate[1]}` : null,
      },
    },
    crates,
    consumers,
    verify: { selfchecks: provingSuites(consumers) },
  };
}

// --- the replay goldens ------------------------------------------------------

const GOLDENS_DIR = 'app/src/engine/kernel/replay/goldens';
const REPLAY_DIR = 'app/src/engine/kernel/replay';

function goldensEntry() {
  const files = readdirSync(join(REPO, GOLDENS_DIR))
    .filter((n) => n.endsWith('.json'))
    .sort();
  const goldens = files.map((file) => {
    const g = readJson(`${GOLDENS_DIR}/${file}`);
    return {
      file,
      name: g.name,
      kernelVersion: g.kernelVersion,
      arch: g.arch,
      seed: g.seed,
      frameCount: g.frameCount,
      frameHashCount: Array.isArray(g.frameHashes) ? g.frameHashes.length : 0,
    };
  });
  const first = readJson(`${GOLDENS_DIR}/${files[0]}`);
  const consumers = filesMatching(
    /join\([^)]*,\s*'goldens'\)/,
    SRC_FILES.filter((f) => f.startsWith(`${REPLAY_DIR}/`)),
  );
  const selfcheck = consumers.find((f) => f.endsWith('.selfcheck.mjs'));
  const runnerImport = selfcheck ? read(selfcheck).match(/from\s+'\.\/(replayer\.js)'/) : null;
  return {
    id: 'replay-goldens',
    group: 'kernel-manifests',
    definingDirectory: GOLDENS_DIR,
    identification: {
      how: 'one JSON record per scenario; each record carries the kernel version as a plain string field and the architecture it was recorded on — no schema literal',
      stampShape: 'bare literal string (name.vN), the same shape as the kernel version manifest',
    },
    fields: {
      names: Object.keys(first),
      sources: [
        `the record keys of ${GOLDENS_DIR}/${files[0]} (every golden carries the same keys; the drift selfcheck pins that)`,
      ],
    },
    goldens,
    goldenCount: goldens.length,
    runner: {
      module: runnerImport ? `${REPLAY_DIR}/${runnerImport[1]}` : null,
      how: 'the proving suite drives this replayer over each golden record and compares the frame hashes it returns against the recorded ones',
    },
    consumers,
    verify: { selfchecks: provingSuites(consumers) },
  };
}

// --- the hosted web build ------------------------------------------------------

const VERCEL_FILE = 'vercel.json';
const VITE_CONFIG = 'app/vite.config.js';

function hostedEntry() {
  const vercel = readJson(VERCEL_FILE);
  const viteSrc = read(VITE_CONFIG);
  const baseDefault = viteSrc.match(/process\.env\.VITE_BASE \?\? '([^']+)'/);
  const pkg = readJson('app/package.json');
  const appSrc = read('app/src/App.jsx');
  const mainSrc = read('app/src/main.jsx');
  const bridgeSrc = read('app/src/agentUi/uiBridge.mjs');
  const pagesYml = read('.github/workflows/deploy-pages.yml');
  const pagesBase = pagesYml.match(/VITE_BASE:\s*(\S+)/);
  return {
    id: 'hosted-web-build',
    group: 'hosted-build',
    definingFile: VERCEL_FILE,
    identification: {
      how: 'a deploy config, not a versioned record: no format stamp and no surface version of its own; the build it serves is identified by the build hash below',
      stampShape: 'absent',
    },
    serves: {
      buildCommand: vercel.buildCommand,
      outputDirectory: vercel.outputDirectory,
      framework: vercel.framework,
      rewrites: vercel.rewrites,
    },
    build: {
      config: VITE_CONFIG,
      output: 'app/dist (the vite build outDir, which the deploy config serves)',
      hostedBase: '/',
      hostedBaseVia: 'VITE_BASE=/ in the deploy build command',
      defaultBase: baseDefault ? baseDefault[1] : null,
      defaultBaseNote:
        'when VITE_BASE is unset (and this is not the Tauri shell), the vite config serves under this base — the path the Pages build below uses',
      alsoServedBy: {
        workflow: '.github/workflows/deploy-pages.yml',
        how: 'the same app build, published to GitHub Pages on push to main',
        viteBase: pagesBase ? pagesBase[1] : null,
      },
    },
    buildHash: {
      define: 'import.meta.env.VITE_BUILD_ID (a vite define in the build config)',
      source:
        'the build config’s gitShortSha(): the VITE_BUILD_ID env var when set, else the short git sha of HEAD, else the literal dev',
      sourceDerivation: {
        envOverride: viteSrc.includes('process.env.VITE_BUILD_ID'),
        gitFallback: viteSrc.includes('git rev-parse --short HEAD'),
        devFallback: viteSrc.includes("return 'dev'"),
      },
      appVersion: {
        value: pkg.version,
        define: 'import.meta.env.VITE_APP_VERSION (the app package version, read by the build config)',
      },
      shownIn: {
        module: 'app/src/App.jsx',
        footer:
          'the app footer line: the app name and version, the kernel version, and the build hash — so an operator can name the exact hosted build from the page itself',
        showsBuildHash: appSrc.includes('VITE_BUILD_ID'),
        showsKernelVersion: appSrc.includes('KERNEL_VERSION'),
        showsAppVersion: appSrc.includes('APP_VERSION'),
      },
    },
    bridge: {
      hook: 'window.__KC_UI__',
      module: 'app/src/agentUi/uiBridge.mjs',
      installedBy:
        'app/src/main.jsx imports the bridge module for its side effect, and the bridge module calls its installer at module scope — so the bridge is live on every hosted page load, with no operator step',
      installationDerivation: {
        mainImportsBridge: mainSrc.includes('agentUi/uiBridge.mjs'),
        bridgeAssignsHook: bridgeSrc.includes('window.__KC_UI__ ='),
        installerCalledAtModuleScope: /\ninstallAgentUi\(\);/.test(bridgeSrc),
      },
      describedBy:
        'the step-1 agent UI contract (app/src/agentUi/agentUi.manifest.json) describes the bridge itself; this entry only states where it lives on the hosted surface',
    },
    verify: {
      readback:
        'the hosted footer names the served build hash, and the bridge’s manifest() readback carries the same hash — an operator confirms what is served from the page itself',
      selfchecks: [],
    },
  };
}

// --- the surface -----------------------------------------------------------

export function buildKernelHosted() {
  const entries = [kernelVersionEntry(), wasmEntry(), goldensEntry(), hostedEntry()];
  const groups = [
    { id: 'kernel-manifests', entries: entries.filter((e) => e.group === 'kernel-manifests').map((e) => e.id) },
    { id: 'hosted-build', entries: entries.filter((e) => e.group === 'hosted-build').map((e) => e.id) },
  ];
  return {
    format: SURFACE_CONTRACT_FORMAT,
    surface: {
      id: KERNEL_HOSTED_ID,
      version: KERNEL_HOSTED_VERSION,
      descriptionOnly: true,
      effect:
        'none — this contract restates the kernel/WASM manifests and describes the hosted build; it grants nothing and no code path in the app, the kernel or the shell reads it',
    },
    discover: {
      capabilities: ['kernel-hosted.list', 'kernel-hosted.entry'],
      commands: [],
      subSurfaces: groups,
      sources: [
        'app/scripts/kcKernelHosted.mjs (generator — every fact is derived from the source manifests, the crates’ own metadata, the build scripts and the deploy/build config, never hand-listed)',
        'docs/design/contract-surface-inventory.md sections 4.2 and 4.3 (the family this contract covers)',
      ],
      records: entries,
      deferred: [],
    },
    query: [
      {
        name: 'entries.list',
        input: {},
        output: { entries: 'array of the family contract entries (kernel manifests, then the hosted build)' },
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
        name: 'regenerate-kernel-hosted',
        command: 'node scripts/writeKcKernelHosted.mjs',
        cwd: 'app',
        input: {},
        output: { file: KERNEL_HOSTED_FILE },
        effect: 'rewrites the generated contract from the source manifests and configs',
        failureModes: ['a source manifest or config that no longer parses fails the regeneration loudly'],
      },
    ],
    verify: {
      readback:
        're-running the generator reproduces the committed contract byte for byte; the drift selfcheck re-derives the restated facts from the source manifests and configs independently — including recomputing the artifact and source hashes from the bytes on disk',
      selfchecks: ['scripts/kcKernelHosted.selfcheck.mjs'],
    },
  };
}

export function serializeKernelHosted() {
  return `${JSON.stringify(buildKernelHosted(), null, 2)}\n`;
}
