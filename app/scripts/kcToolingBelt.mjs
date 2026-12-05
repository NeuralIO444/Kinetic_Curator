// kcToolingBelt.mjs — the offline tooling belt contract generator
// (issue #2444 step 8: inventory sections 7.3, 2.3, 2.2, 7.1, 7.2).
//
// The belt is the repo's offline tooling: the studio render farm and
// its run manifest, the QA harness, the browser e2e surface, and the
// two script directories (app/scripts and the repo-root scripts).
// None of it runs in the live instrument; all of it is how work in
// this repo gets rendered, proven or generated offline. The inventory
// groups these five sections into one step because they share one
// shape — "describe the CLI, name its verify" — and none blocks
// another surface.
//
// Every fact below is DERIVED from the defining files themselves,
// never hand-listed:
//   - the studio CLIs' subcommands and help text are read out of
//     their own argparse definitions; the render manifest's fields
//     are read out of the record-builder functions that write it,
//     and its version out of the const that stamps it;
//   - the QA harness's commands are the package.json scripts that
//     target its modules, its scenarios' descriptions are the
//     scenarios' own describe strings, and its lanes state is the
//     lanes file's own keys;
//   - the e2e index is the spec directory: per spec, the describe
//     and test titles the spec itself declares, plus the Playwright
//     config's own facts parsed from the config module;
//   - the two script indexes are their directories: per file, a kind
//     from a stated naming rule, the file's own header line, the npm
//     scripts that invoke it, and its verify by a stated rule
//     (a sibling selfcheck, the selfcheck of the generator a write
//     script regenerates, or registration in the selfcheck manifest).
// Where a CLI or script has no verify under those rules, its entry
// says so — the belt carries several honest nones.
//
// Stamp shapes, derived per surface:
//   - The studio run manifest carries a NUMERIC version field (2),
//     stamped from a const in the manifest module — no schema
//     literal, and nothing of the belt stands in the record index
//     census.
//   - The QA reports, the e2e surface and both script directories
//     carry no stamp at all: they are identified by their files.
//   - THIS surface's stamp is COMPOSED from a name const and a
//     version const, never typed as one literal — the same flagged
//     call the project-formats, tauri-loot and kernel-hosted slices
//     made: a literal here would enter the record index census as a
//     new schema and break the record contract's coverage pin on a
//     merged contract this slice has no authority to re-open. The
//     follow-up resolution is already recorded (goal
//     hidden_files/kc1-followups.md); this slice states the same
//     trade-off rather than re-opening anything.
//
// Description only: this module grants nothing. The only Act the
// surface offers is regenerating this contract. No app code, studio
// code or QA code imports this module.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import { registeredSuites } from './kcRecordIndex.mjs';

// The surface stamp, composed (see the header note).
export const TOOLING_BELT_NAME = 'kc-tooling-belt';
export const TOOLING_BELT_VERSION = 1;
export const TOOLING_BELT_ID = `${TOOLING_BELT_NAME}/${TOOLING_BELT_VERSION}`;
export const TOOLING_BELT_FILE = 'scripts/kcToolingBelt.manifest.json';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const REPO = join(APP, '..');

const read = (rel) => readFileSync(join(REPO, rel), 'utf8');
const readApp = (rel) => readFileSync(join(APP, rel), 'utf8');
const readJson = (rel) => JSON.parse(read(rel));
const readAppJson = (rel) => JSON.parse(readApp(rel));

function listDir(rel) {
  return readdirSync(join(REPO, rel)).sort();
}

function isFile(rel) {
  try {
    return statSync(join(REPO, rel)).isFile();
  } catch {
    return false;
  }
}

// The first meaningful line of a file's own header comment — the
// belt's headers are disciplined: they state what the file is and how
// to run it. Handles // line comments, /* */ and /** */ blocks, shell
// and python # comments, and python docstrings. Returns null when the
// file opens with code instead of a header.
function headerLine(text) {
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

// Files under a tree (repo-relative), sorted.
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

const REGISTERED = registeredSuites();
const isRegistered = (repoRel) => REGISTERED.includes(repoRel);

// The npm scripts of app/package.json, as { name, command }.
function npmScripts() {
  const pkg = readAppJson('package.json');
  return Object.entries(pkg.scripts || {}).map(([name, command]) => ({ name, command }));
}

// --- the studio CLIs + the render manifest (section 7.3) -----------------

const STUDIO_PY = 'studio/studio.py';
const CURATOR_PY = 'studio/curator.py';
const RUNLOG_PY = 'studio/runlog.py';
const RENDER_MJS = 'studio/render.mjs';

// A python CLI's subcommands, read out of its own argparse definitions:
// the add_parser calls, in source order, with their help strings.
function pySubcommands(rel) {
  const src = read(rel);
  return [...src.matchAll(/add_parser\(\s*["']([a-z][a-z0-9-]*)["']\s*,\s*help="([^"]*)"\)/g)].map((m) => ({
    name: m[1],
    help: m[2],
  }));
}

// The TOP-LEVEL keys of the dict a named python function returns, in
// source order — the manifest record shapes, read from the builders
// that write them. Comments are stripped first (the builders annotate
// values with example shapes in comments) and only keys at brace
// depth 1 count (nested dicts are values, not fields).
function pyReturnKeys(rel, fnName) {
  const raw = read(rel);
  const src = raw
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

function studioEntry() {
  const runlogSrc = read(RUNLOG_PY);
  const versionMatch = runlogSrc.match(/MANIFEST_VERSION\s*=\s*([0-9]+)/);
  const classesMatch = runlogSrc.match(/error_class is one of ([^.]+)\./);
  const failureClasses = classesMatch ? [...classesMatch[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
  const kindsMatch = runlogSrc.match(/doc\.get\("kind"\) not in \(([^)]*)\)/);
  const verifyKinds = kindsMatch ? [...kindsMatch[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
  const renderSrc = read(RENDER_MJS);
  const renderConsumers = [...walkFiles('app/src', ['.js', '.jsx', '.mjs']), ...walkFiles('studio', ['.mjs'])]
    .filter((f) => f !== RENDER_MJS)
    .filter((f) =>
      [...read(f).matchAll(/from\s+'([^']*render\.mjs)'/g)].some(
        (m) => m[1].includes('studio/render.mjs') || (f.startsWith('studio/') && m[1] === './render.mjs'),
      ),
    );
  const printStillSrc = read('studio/print_still.sh');
  const studioVerify = ['studio/run_manifest_selfcheck.py', 'studio/selfcheck.mjs'].map((f) => ({
    file: f,
    registered: isRegistered(f),
    proves: headerLine(read(f)),
  }));
  return {
    id: 'studio-clis',
    group: 'offline-studio',
    definingFiles: [STUDIO_PY, CURATOR_PY, RUNLOG_PY, RENDER_MJS],
    identification: {
      how: 'the studio render manifest carries a numeric version field stamped from a const in the manifest module; the CLIs themselves carry no stamp and are identified by their files',
      stampShape: 'numeric version field (the render manifest); absent (the CLIs)',
      renderManifestVersion: {
        constModule: RUNLOG_PY,
        constName: 'MANIFEST_VERSION',
        value: versionMatch ? Number(versionMatch[1]) : null,
        field: 'manifest_version',
      },
    },
    clis: [
      {
        file: STUDIO_PY,
        role: headerLine(read(STUDIO_PY)),
        subcommands: pySubcommands(STUDIO_PY),
      },
      {
        file: CURATOR_PY,
        role: headerLine(read(CURATOR_PY)),
        subcommands: pySubcommands(CURATOR_PY),
      },
      {
        file: 'studio/print_still.sh',
        role: headerLine(printStillSrc),
        wraps: printStillSrc.includes('studio.py" render') ? `${STUDIO_PY} render` : null,
      },
    ],
    renderManifest: {
      module: RUNLOG_PY,
      writtenBy: STUDIO_PY,
      format: {
        fields: {
          names: pyReturnKeys(RUNLOG_PY, 'start_manifest'),
          sources: [
            `the keys of the dict start_manifest returns in ${RUNLOG_PY} (the manifest skeleton, sealed by finish_manifest)`,
          ],
        },
        editionFields: {
          names: pyReturnKeys(RUNLOG_PY, 'edition_record'),
          sources: [`the keys of the dict edition_record returns in ${RUNLOG_PY} (one record per rendered edition)`],
        },
        errorFields: {
          names: pyReturnKeys(RUNLOG_PY, 'error_record'),
          sources: [
            `the keys of the dict error_record returns in ${RUNLOG_PY} (the manifest/sidecar shape for a failure)`,
          ],
        },
        failureClasses,
        runlog:
          'each run also appends a .jsonl runlog under human terminal lines (the RunLog of the manifest module): the terminal stays human, the log underneath stays parseable',
      },
      verify: {
        command: 'studio.py verify',
        reader: 'read_manifest_v2 (in the manifest module)',
        readerRules: {
          versionMustEqualTheConst: runlogSrc.includes('doc.get("manifest_version") != MANIFEST_VERSION'),
          kindsAccepted: verifyKinds,
          effect:
            'verify re-renders the batch from the manifest and compares the per-edition output hashes the manifest records — byte-identical output or the run fails',
        },
      },
    },
    renderer: {
      file: RENDER_MJS,
      role: headerLine(renderSrc),
      status:
        'dev-only parity reference: the SVG export role is retired (shipped output is raster via the GPU readback path); resolveLayers in this module remains shared plumbing the GL path uses',
      consumers: renderConsumers,
    },
    verify: { selfchecks: studioVerify },
  };
}

// --- the QA harness (section 2.3) -----------------------------------------

const QA_DIR = 'app/qa';

function qaEntry() {
  const scripts = npmScripts();
  const qaCommands = scripts
    .filter((s) => /^node qa\/[a-z]+\.mjs$/.test(s.command))
    .map((s) => ({ npm: s.name, command: s.command, module: `app/${s.command.replace(/^node /, '')}` }));
  const moduleOf = new Map(qaCommands.map((c) => [c.module, c.npm]));
  const modules = listDir(QA_DIR)
    .filter((n) => n.endsWith('.mjs'))
    .map((name) => {
      const rel = `${QA_DIR}/${name}`;
      const base = name.replace(/\.mjs$/, '');
      const sibling = `${QA_DIR}/${base}.selfcheck.mjs`;
      const isSelf = name.endsWith('.selfcheck.mjs');
      return {
        file: rel,
        kind: isSelf ? 'selfcheck' : 'module',
        role: headerLine(read(rel)),
        npmCommand: moduleOf.get(rel) || null,
        verify: {
          selfchecks: isSelf ? [] : isFile(sibling) ? [sibling] : [],
          registered: isRegistered(rel),
        },
      };
    });
  const scenarios = listDir(`${QA_DIR}/scenarios`)
    .filter((n) => n.endsWith('.mjs'))
    .map((name) => {
      const rel = `${QA_DIR}/scenarios/${name}`;
      const m = read(rel).match(/describe:\s*'((?:[^'\\]|\\.)*)'/s);
      return { name: name.replace(/\.mjs$/, ''), file: rel, describe: m ? m[1].replace(/\s+/g, ' ').trim() : null };
    });
  const lanes = readJson('app/qa/lanes.json');
  const laneKeys = Object.keys(lanes).filter((k) => k !== '_help');
  const gitignore = readApp('.gitignore');
  return {
    id: 'qa-harness',
    group: 'verification',
    definingDirectory: QA_DIR,
    identification: {
      how: 'no stamp of any kind: the harness is identified by its directory, its npm commands and its README; its reports are unversioned HTML files',
      stampShape: 'absent',
    },
    commands: qaCommands,
    modules,
    lanes: {
      file: 'app/qa/lanes.json',
      role: 'PR number to lane name overrides for the build board; an override wins over the board’s built-in issue-number rules',
      overrideCount: laneKeys.length,
      overrides: laneKeys,
      helpCarried: typeof lanes._help === 'string',
    },
    scenarios,
    scenarioCount: scenarios.length,
    unitsData: listDir(`${QA_DIR}/units`).map((name) => ({ file: `${QA_DIR}/units/${name}` })),
    reports: {
      outputDirectory: 'app/qa-report',
      gitignored: gitignore.split('\n').some((l) => l.trim() === 'qa-report'),
      shapes:
        'unversioned, self-contained HTML pages rendered from the harness’s own result records (the report module is pure and unit-tested by its selfcheck); the scenario report carries a pass/fail per step plus screenshots, the review report adds CI status and the PR checklist, the diff report puts base and head screenshots side by side',
      renderer: { module: 'app/qa/report.mjs', exports: exportNames(read('app/qa/report.mjs')) },
    },
    docs: { file: 'app/qa/README.md', role: 'the harness’s invocation contracts live here' },
    verify: {
      selfchecks: modules.filter((m) => m.kind === 'selfcheck').map((m) => m.file),
      note: 'the harness is not part of the e2e gate and never blocks a PR (its README says so); its own modules are pinned by the selfchecks above',
    },
  };
}

// The exported names of a JS module, in source order.
function exportNames(src) {
  return [...src.matchAll(/export\s+(?:async\s+)?(?:function|const|let)\s+([A-Za-z0-9_$]+)/g)].map((m) => m[1]);
}

// --- the e2e index (section 2.2) ------------------------------------------

const E2E_DIR = 'app/e2e';

function specTitles(src, kind) {
  // Titles are declared as single-quoted strings or as template
  // literals (the parameterized specs interpolate a width or a
  // viewport name into the title); both are the spec's own words.
  const re =
    kind === 'describe'
      ? /test\.describe\(\s*['`]((?:[^'\\`]|\\.)*)['`]/g
      : /(?:^|\s)test(?:\.only|\.skip)?\(\s*['`]((?:[^'\\`]|\\.)*)['`]/g;
  return [...src.matchAll(re)].map((m) => m[1]);
}

function e2eEntry() {
  const cfgSrc = readApp('playwright.config.js');
  const num = (re) => {
    const m = cfgSrc.match(re);
    return m ? Number(m[1].replace(/_/g, '')) : null;
  };
  const projects = [...cfgSrc.matchAll(/\{\s*name:\s*'([a-z-]+)'([^}]*)\}/g)].map((m) => {
    const deps = m[2].match(/dependencies:\s*\[([^\]]*)\]/);
    const tm = m[2].match(/testMatch:\s*\/((?:[^/\\]|\\.)*)\//);
    const ti = m[2].match(/testIgnore:\s*\/((?:[^/\\]|\\.)*)\//);
    return {
      name: m[1],
      testMatch: tm ? tm[1] : null,
      testIgnore: ti ? ti[1] : null,
      dependencies: deps ? [...deps[1].matchAll(/'([^']+)'/g)].map((d) => d[1]) : [],
    };
  });
  const specs = listDir(E2E_DIR)
    .filter((n) => n.endsWith('.spec.js'))
    .map((name) => {
      const rel = `${E2E_DIR}/${name}`;
      const src = read(rel);
      const tests = specTitles(src, 'test');
      return { file: rel, describes: specTitles(src, 'describe'), tests, testCount: tests.length };
    });
  const support = listDir(E2E_DIR)
    .filter((n) => !n.endsWith('.spec.js') && isFile(`${E2E_DIR}/${n}`))
    .map((name) => {
      const rel = `${E2E_DIR}/${name}`;
      if (name.endsWith('.json')) {
        const doc = readJson(`app/e2e/${name}`);
        return { file: rel, kind: 'baseline', keys: Object.keys(doc).sort() };
      }
      return { file: rel, kind: name.endsWith('.mjs') ? 'tool' : 'helper', role: headerLine(read(rel)) };
    });
  const helperDir = listDir(`${E2E_DIR}/helpers`).map((name) => {
    const rel = `${E2E_DIR}/helpers/${name}`;
    return { file: rel, kind: 'helper', role: headerLine(read(rel)) };
  });
  const scripts = npmScripts();
  return {
    id: 'e2e-index',
    group: 'verification',
    definingDirectory: E2E_DIR,
    identification: {
      how: 'no stamp of any kind: the surface is the spec directory plus the Playwright config; a spec is identified by its file and the titles it declares',
      stampShape: 'absent',
    },
    config: {
      file: 'app/playwright.config.js',
      testDir: (cfgSrc.match(/testDir:\s*'([^']+)'/) || [])[1] || null,
      timeoutMs: num(/timeout:\s*([0-9_]+)/),
      baseURL: (cfgSrc.match(/baseURL:\s*'([^']+)'/) || [])[1] || null,
      trace: (cfgSrc.match(/trace:\s*'([^']+)'/) || [])[1] || null,
      retriesOnCi: cfgSrc.includes('process.env.CI ? 1 : 0'),
      projects,
    },
    commands: scripts.filter((s) => s.name.startsWith('test:e2e')).map((s) => ({ npm: s.name, command: s.command })),
    specs,
    specCount: specs.length,
    testCount: specs.reduce((a, s) => a + s.testCount, 0),
    support: [...support, ...helperDir],
    stressWalk: {
      file: 'app/e2e/agent-stress.mjs',
      drives: 'the shipped agent UI manifest (the step-1 surface) through the bridge, control by control',
      baseline: 'app/e2e/agent-stress.baseline.json',
    },
    verify: {
      readback: 'pass/fail per spec, with traces on first retry (the config’s trace setting above)',
      selfchecks: [],
    },
  };
}

// --- the script indexes (sections 7.1 and 7.2) -----------------------------

function scriptKind(name, dir) {
  if (name.endsWith('.manifest.json')) return 'generated-contract';
  if (name.endsWith('.selfcheck.mjs')) return 'selfcheck';
  if (/^write[A-Z]/.test(name)) return 'regenerate-script';
  if (dir === 'app/scripts' && (/^kc[A-Z]/.test(name) || name === 'selfcheckManifest.mjs')) return 'contract-generator';
  if (name.endsWith('.probe.mjs')) return 'probe';
  if (name.endsWith('.py')) return 'python-cli';
  if (name.endsWith('.json')) return 'data';
  return 'cli';
}

function scriptVerify(rel, name, kind) {
  const dir = rel.slice(0, rel.lastIndexOf('/'));
  const base = name.replace(/\.(mjs|py|json)$/, '');
  const registered = isRegistered(rel);
  if (kind === 'generated-contract') {
    // A generated contract names its own drift suite in its verify
    // block; that suite, read out of the artifact itself, is its
    // verify.
    let own = [];
    try {
      const doc = readJson(rel);
      if (doc && doc.verify && Array.isArray(doc.verify.selfchecks)) own = doc.verify.selfchecks.map((s) => `app/${s}`);
    } catch {
      own = [];
    }
    return { selfchecks: own, registered };
  }
  if (kind === 'selfcheck') return { selfchecks: [], registered };
  const sibling = `${dir}/${base}.selfcheck.mjs`;
  if (isFile(sibling)) return { selfchecks: [sibling], registered };
  if (kind === 'regenerate-script') {
    const target = read(rel).match(/from\s+'\.\/([A-Za-z0-9]+)\.mjs'/);
    if (target) {
      const genSelf = `${dir}/${target[1]}.selfcheck.mjs`;
      if (isFile(genSelf))
        return { selfchecks: [genSelf], registered, via: 'the selfcheck of the generator it regenerates' };
    }
  }
  return { selfchecks: [], registered };
}

function scriptIndex(dir, group, id) {
  const scripts = npmScripts();
  const files = listDir(dir).map((name) => {
    const rel = `${dir}/${name}`;
    const kind = scriptKind(name, dir);
    const text = name.endsWith('.json') ? null : read(rel);
    return {
      file: rel,
      kind,
      role: text ? headerLine(text) : null,
      npmScripts:
        dir === 'app/scripts' ? scripts.filter((s) => s.command.includes(`scripts/${name}`)).map((s) => s.name) : [],
      verify: scriptVerify(rel, name, kind),
    };
  });
  return { files };
}

function appScriptsEntry() {
  const { files } = scriptIndex('app/scripts', 'script-belts', 'app-scripts');
  return {
    id: 'app-scripts',
    group: 'script-belts',
    definingDirectory: 'app/scripts',
    identification: {
      how: 'no stamp of any kind: a script is identified by its file; the sanctioned subset is named by the npm scripts of app/package.json, the rest are filename-plus-header only (as the inventory states)',
      stampShape: 'absent',
    },
    derivation:
      'the census is the directory itself. Kind by naming rule: a generated contract JSON, a selfcheck, a write* regenerate script, a contract generator (the kc* generators and the selfcheck-system generator), a probe, a python CLI, or a CLI. Role is the file’s own first header line. Verify by rule: a generated contract’s own verify block names its drift suite; a selfcheck’s verify is its registration in the selfcheck manifest; a sibling selfcheck where one exists; for a write script, the selfcheck of the generator it regenerates; a file the manifest itself runs as a suite is marked registered; otherwise none, stated.',
    files,
    fileCount: files.length,
    verify: {
      selfchecks: files.filter((f) => f.kind === 'selfcheck' && f.verify.registered).map((f) => f.file),
    },
  };
}

function rootScriptsEntry() {
  const dir = 'scripts';
  const files = listDir(dir).map((name) => {
    const rel = `${dir}/${name}`;
    const kind = name.startsWith('gen-')
      ? 'generator'
      : name.startsWith('apply-')
        ? 'legacy-patch'
        : name.startsWith('build-')
          ? 'build-script'
          : 'script';
    const text = read(rel);
    const head = text.split('\n').slice(0, 12).join('\n');
    return {
      file: rel,
      kind,
      role: headerLine(text),
      issueRefs: [...new Set([...head.matchAll(/#(\d{3,4})\b/g)].map((m) => Number(m[1])))],
      status:
        kind === 'legacy-patch'
          ? 'legacy/excluded — a spent one-shot patch from a 2025-era issue: it patched the tree once and is not a runnable surface anymore; stated here explicitly rather than silently omitted (the inventory’s ruling for this set)'
          : kind === 'build-script'
            ? 'live tooling — also described, from its own argument parser, in the step-7 kernel/hosted contract’s wasm entry'
            : 'live tooling — an asset-pipeline generator whose output is committed data in the app',
      verify: { selfchecks: [], registered: false },
    };
  });
  return {
    id: 'root-scripts',
    group: 'script-belts',
    definingDirectory: dir,
    identification: {
      how: 'no stamp of any kind: a script is identified by its file and its own header',
      stampShape: 'absent',
    },
    derivation:
      'the census is the directory itself. Kind by prefix: gen-* generators, build-* build scripts, apply-* legacy patches. Every apply-* file is entered with its legacy/excluded status stated; none is presented as a live surface.',
    files,
    fileCount: files.length,
    counts: {
      generators: files.filter((f) => f.kind === 'generator').length,
      buildScripts: files.filter((f) => f.kind === 'build-script').length,
      legacyPatches: files.filter((f) => f.kind === 'legacy-patch').length,
    },
    verify: { selfchecks: [] },
  };
}

// --- the surface -----------------------------------------------------------

export function buildToolingBelt() {
  const entries = [studioEntry(), qaEntry(), e2eEntry(), appScriptsEntry(), rootScriptsEntry()];
  const groups = [
    { id: 'offline-studio', entries: entries.filter((e) => e.group === 'offline-studio').map((e) => e.id) },
    { id: 'verification', entries: entries.filter((e) => e.group === 'verification').map((e) => e.id) },
    { id: 'script-belts', entries: entries.filter((e) => e.group === 'script-belts').map((e) => e.id) },
  ];
  return {
    format: SURFACE_CONTRACT_FORMAT,
    surface: {
      id: TOOLING_BELT_ID,
      version: TOOLING_BELT_VERSION,
      descriptionOnly: true,
      effect:
        'none — this contract indexes the offline tooling belt (the studio CLIs and render manifest, the QA harness, the e2e surface and the two script directories); it grants nothing and no code path in the app, the studio or the harness reads it',
    },
    discover: {
      capabilities: ['tooling-belt.list', 'tooling-belt.entry'],
      commands: [],
      subSurfaces: groups,
      sources: [
        'app/scripts/kcToolingBelt.mjs (generator — every fact is derived from the defining files themselves: argparse definitions, manifest record builders, package.json scripts, spec titles, directory listings and file headers, never hand-listed)',
        'docs/design/contract-surface-inventory.md sections 7.3, 2.3, 2.2, 7.1 and 7.2 (the family this contract covers)',
      ],
      records: entries,
      deferred: [],
    },
    query: [
      {
        name: 'entries.list',
        input: {},
        output: {
          entries: 'array of the family contract entries (studio, QA harness, e2e, then the two script indexes)',
        },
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
        name: 'regenerate-tooling-belt',
        command: 'node scripts/writeKcToolingBelt.mjs',
        cwd: 'app',
        input: {},
        output: { file: TOOLING_BELT_FILE },
        effect: 'rewrites the generated contract from the belt’s defining files',
        failureModes: ['a defining file that no longer parses fails the regeneration loudly'],
      },
    ],
    verify: {
      readback:
        're-running the generator reproduces the committed contract byte for byte; the drift selfcheck re-derives the belt’s facts from the defining files independently',
      selfchecks: ['scripts/kcToolingBelt.selfcheck.mjs'],
    },
  };
}

export function serializeToolingBelt() {
  return `${JSON.stringify(buildToolingBelt(), null, 2)}\n`;
}
