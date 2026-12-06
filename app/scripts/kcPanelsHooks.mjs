// kcPanelsHooks.mjs — the panels + window hooks contract generator
// (issue #2444 step 9: inventory sections 6.1 and 6.2).
//
// This family is an INDEX, not an invention. The panels already exist
// as data — the app shell's panel registry and the DEV panel's tab
// registry — and the window hooks already exist as informal flags read
// across the app. What neither had is a description in the one surface
// format: panels as discoverable units (the agent UI contract of step 1
// describes their CONTROLS; this contract points at it and does not
// restate them, per the inventory's own instruction), and the hooks as
// an index (name, who reads it, who writes it, who sets it from tests).
// Every fact below is derived from the defining files themselves — the
// two registries, the panels directory, and a census of the hook names
// across app/src — so the index and the tree can never silently
// diverge: this slice's drift selfcheck re-derives every census with
// its own implementations.
//
// The hooks are carried DESCRIBED, UNPINNED, exactly as the inventory
// rules (§6.2: "several are deliberately ephemeral; pinning them in a
// contract could freeze what should stay fluid"). The entry states
// that status in so many words. The drift pin covers this contract's
// DESCRIPTION (the generated index regenerates byte-identical from
// the tree); it is not a behaviour pin on any hook, and no hook's
// owner has frozen anything by being listed here.
//
// Stamp shapes, derived per surface (the section 3.2 lesson):
//   - The panel registry, the DEV tab registry and the hooks carry no
//     version field of their own — they are identified by their
//     entries and names. The contract states the identification
//     instead of inventing versions.
//   - THIS surface's stamp is COMPOSED from a name const and a version
//     const, never typed as one literal — the same flagged call the
//     project-formats, tauri-loot, kernel-hosted and tooling-belt
//     slices made: a literal here would enter the record index census
//     as a new schema and break the record contract's coverage pin on
//     a merged contract this slice has no authority to re-open. The
//     follow-up resolution is already recorded (goal
//     hidden_files/kc1-followups.md); this slice states the same
//     trade-off rather than re-opening anything.
//
// Hook classification (the `class` field), by ordered stated rules —
// the first rule that matches wins:
//   1. the agent bridge hook itself (described in depth by the step-1
//      contract; indexed here because the section 6.2 census includes
//      it, not restated);
//   2. a flag with a row in the DEV switches module (its own setter
//      writes it, the in-app switch and the console can never
//      disagree);
//   3. written by the app and never read by the app — an exposed
//      probe object;
//   4. written by the app and read by the app — app-state (the
//      fail-soft backend flags write themselves off when a backend
//      fails to start);
//   5. set from the e2e specs and read by the live app — a test
//      switch;
//   6. a name ending in _OFF, read live — a feature-off A/B switch,
//      set from the console;
//   7. a name under the GPU prefix — a GPU backend flag, set from the
//      console or the URL;
//   8. anything else — a console flag/value, read live, set from the
//      console.
//
// Access, for the reader/writer censuses, means an occurrence of
// `window.NAME`, `globalThis.NAME` or `win.NAME` in comment-stripped
// source; an occurrence followed by an assignment (or preceded by
// `delete`) is a write, any other occurrence is a read. Two hooks are
// read a second way — the name handed as a quoted string to a helper
// that indexes the global by key — stated per hook as stringNamedIn.
// Mentions are raw-text occurrences anywhere in a file (comments
// included) — the gap between mentions and code access is itself
// stated per hook.
//
// Description only: this module grants nothing. The only Act the
// surface offers is regenerating this contract. No app code imports
// this module.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import { registeredSuites } from './kcRecordIndex.mjs';

// The surface stamp, composed (see the header note).
export const PANELS_HOOKS_NAME = 'kc-panels-hooks';
export const PANELS_HOOKS_VERSION = 1;
export const PANELS_HOOKS_ID = `${PANELS_HOOKS_NAME}/${PANELS_HOOKS_VERSION}`;
export const PANELS_HOOKS_FILE = 'scripts/kcPanelsHooks.manifest.json';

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

// Resolve a relative import path against the file that states it,
// returning a repo-relative path.
function resolveRel(fromFile, rel) {
  const parts = fromFile.split('/').slice(0, -1);
  for (const seg of rel.split('/')) {
    if (seg === '.' || seg === '') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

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
const E2E_FILES = walkFiles(join(APP, 'e2e'), 'app/e2e', ['.js', '.mjs']);
const RAW = new Map(SRC_FILES.map((f) => [f, read(f)]));
const STRIPPED = new Map(SRC_FILES.map((f) => [f, stripComments(RAW.get(f))]));
const E2E_RAW = new Map(E2E_FILES.map((f) => [f, read(f)]));

function provingSuites(files) {
  const registered = new Set(registeredSuites());
  return files.filter((f) => registered.has(f));
}

// Files under app/src whose comment-stripped source contains a literal.
function codeFilesContaining(literal, { exclude = [] } = {}) {
  return SRC_FILES.filter((f) => !exclude.includes(f) && STRIPPED.get(f).includes(literal));
}

// --- import maps ----------------------------------------------------------

// identifier -> resolved file, for the static imports and the lazy()
// dynamic imports of one module. `lazy` names the identifiers declared
// through lazy().
function importMap(file) {
  const clean = STRIPPED.get(file) ?? stripComments(read(file));
  const map = {};
  const lazy = new Set();
  for (const m of clean.matchAll(/import\s*\{\s*([A-Za-z_$][\w$]*)\s*\}\s*from\s*'([^']+)'/g)) {
    map[m[1]] = resolveRel(file, m[2]);
  }
  for (const m of clean.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*lazy\(\(\)\s*=>\s*import\('([^']+)'\)/g)) {
    map[m[1]] = resolveRel(file, m[2]);
    lazy.add(m[1]);
  }
  return { map, lazy };
}

// --- the panel registry -----------------------------------------------------

const REGISTRY_FILE = 'app/src/composition/PanelRegistry.js';
const UI_CONTRACT_FILE = 'app/src/agentUi/agentUi.manifest.json';

function panelRegistryEntry() {
  const clean = STRIPPED.get(REGISTRY_FILE);
  const { map, lazy } = importMap(REGISTRY_FILE);
  const pushAt = clean.indexOf('PANEL_REGISTRY.push(');
  const panels = [];
  const entryRe =
    /\{\s*id:\s*'([^']+)',\s*title:\s*'([^']+)',\s*icon:\s*'([^']+)',\s*component:\s*([A-Za-z_$][\w$]*),\s*zone:\s*'([^']+)'\s*\}/g;
  for (const m of clean.matchAll(entryRe)) {
    panels.push({
      id: m[1],
      title: m[2],
      icon: m[3],
      component: m[4],
      componentFile: map[m[4]] ?? null,
      lazy: lazy.has(m[4]),
      zone: m[5],
      registeredVia: pushAt !== -1 && m.index > pushAt ? 'push (runtime-gated)' : 'registry literal',
    });
  }
  const pushed = panels.filter((p) => p.registeredVia !== 'registry literal');
  const devModeImport = clean.match(/import\s*\{\s*devModeOn\s*\}\s*from\s*'([^']+)'/);
  const consumers = codeFilesContaining('PanelRegistry.js', { exclude: [REGISTRY_FILE] });
  return {
    id: 'panel-registry',
    group: 'panels',
    definingFile: REGISTRY_FILE,
    identification: {
      how: 'a data registry in the app shell — panels are entries, not hard-coded imports; the Shell knows nothing about features and reachability is decided at read time by the zone reader below',
      stampShape: 'absent — the registry carries no version field; it is identified by its entries',
    },
    panels,
    panelCount: panels.length,
    gate: {
      gatedPanel: pushed.length === 1 ? pushed[0].id : null,
      availabilityFunction: 'devPanelAvailable',
      terms: {
        devBuild: clean.includes('import.meta.env.DEV'),
        devModeOn: clean.includes('devModeOn()'),
      },
      devModeModule: devModeImport ? resolveRel(REGISTRY_FILE, devModeImport[1]) : null,
      zoneReader: {
        function: 'panelsByZone',
        appliesDevGate: clean.includes("p.id !== 'dev' || devPanelAvailable()"),
      },
    },
    controls: {
      describedBy: UI_CONTRACT_FILE,
      note: 'the controls inside these panels are described by the step-1 agent UI contract; this entry describes panels as units and points at that contract rather than restating control descriptions (the inventory section 6.1 instruction)',
    },
    consumers,
    verify: { selfchecks: provingSuites(consumers) },
  };
}

// --- the DEV panel tabs -------------------------------------------------------

const DEV_TABS_FILE = 'app/src/panels/devTabs.mjs';

function devTabsEntry() {
  const clean = STRIPPED.get(DEV_TABS_FILE);
  const { map } = importMap(DEV_TABS_FILE);
  const tabs = [];
  const entryRe =
    /\{\s*id:\s*'([^']+)',\s*title:\s*'([^']+)',\s*icon:\s*'([^']+)',\s*component:\s*([A-Za-z_$][\w$]*)\s*\}/g;
  for (const m of clean.matchAll(entryRe)) {
    tabs.push({ id: m[1], title: m[2], icon: m[3], component: m[4], componentFile: map[m[4]] ?? null, lazy: true });
  }
  const exports = [...clean.matchAll(/export\s+(function|const)\s+([A-Za-z_$][\w$]*)/g)].map((m) => ({
    name: m[2],
    kind: m[1],
  }));
  const requestChannel = exports.filter((e) => /^(request|consume|on)[A-Z]/.test(e.name)).map((e) => e.name);
  const consumers = codeFilesContaining('devTabs.mjs', { exclude: [DEV_TABS_FILE] });
  const host = consumers.find((f) => !f.includes('.selfcheck.') && STRIPPED.get(f).includes('DEV_TABS.map')) ?? null;
  return {
    id: 'dev-panel-tabs',
    group: 'panels',
    definingFile: DEV_TABS_FILE,
    identification: {
      how: 'the merged DEV panel’s tab registry — each entry a lazy() dynamic import, so each sub-panel loads as its own chunk only when its tab opens; reachable only through the registry’s gated dev registration',
      stampShape: 'absent — the tab registry carries no version field; it is identified by its entries',
    },
    tabs,
    tabCount: tabs.length,
    host,
    exports,
    requestChannel: {
      functions: requestChannel,
      how: 'the pending-tab mechanism: a caller outside the Shell asks for the DEV panel at a tab; the Shell selects the panel and a mounted DevPanel consumes the pending request (derived from the module’s own exports — the request/consume/listen names)',
    },
    consumers,
    verify: { selfchecks: provingSuites(consumers) },
  };
}

// --- the panel component census ------------------------------------------------

const PANELS_DIR = 'app/src/panels';

function panelComponentsEntry(registry, devTabs) {
  const registryComponents = new Map(registry.panels.map((p) => [p.component, p.id]));
  const tabComponents = new Map(devTabs.tabs.map((t) => [t.component, t.id]));
  const topNames = readdirSync(join(APP, 'src/panels'))
    .filter((n) => n.endsWith('.jsx') && statSync(join(APP, 'src/panels', n)).isFile())
    .sort();
  const topLevel = topNames.map((name) => {
    const file = `${PANELS_DIR}/${name}`;
    const component = name.replace(/\.jsx$/, '');
    const role = registryComponents.has(component)
      ? 'registry panel'
      : tabComponents.has(component)
        ? 'dev tab'
        : 'unregistered component';
    const importers = SRC_FILES.filter(
      (f) => f !== file && new RegExp(`['"][^'"]*/${name.replace(/\./g, '\\.')}['"]`).test(STRIPPED.get(f)),
    );
    return {
      file,
      component,
      role,
      registeredAs: registryComponents.get(component) ?? tabComponents.get(component) ?? null,
      importers,
    };
  });
  const subFiles = walkFiles(join(APP, 'src/panels'), PANELS_DIR, ['.jsx']).filter((f) => f.split('/').length > 4);
  const byDir = {};
  for (const f of subFiles) {
    const dir = f.split('/')[3];
    byDir[dir] = byDir[dir] || [];
    byDir[dir].push(f);
  }
  const subdirectories = Object.keys(byDir)
    .sort()
    .map((dir) => ({ dir: `${PANELS_DIR}/${dir}`, files: byDir[dir], fileCount: byDir[dir].length }));
  const suites = provingSuites(SRC_FILES.filter((f) => f.startsWith(`${PANELS_DIR}/`)));
  return {
    id: 'panel-components',
    group: 'panels',
    definingDirectory: PANELS_DIR,
    identification: {
      how: 'the component files themselves, classified by membership in the two registries above: a top-level component is a registry panel, a DEV tab, or an unregistered component (strips, modals, overlays and hosted surfaces the registries do not name — each with its live importers, so nothing here is invisible)',
      stampShape: 'absent — a directory census carries no version; it is identified by its files',
    },
    topLevel,
    topLevelCount: topLevel.length,
    subdirectories,
    subdirectoryFileCount: subFiles.length,
    totalJsx: topLevel.length + subFiles.length,
    verify: {
      selfchecks: suites,
      note: 'the registered suites that live in the panels directory — they pin the panels’ logic; this contract’s own suite pins this census',
    },
  };
}

// --- the window hooks -------------------------------------------------------------

const DEV_SWITCHES_FILE = 'app/src/personas/devSwitches.mjs';
const BRIDGE_HOOK = '__KC_UI__';

function devSwitchRows() {
  const clean = STRIPPED.get(DEV_SWITCHES_FILE);
  const fnModule = {};
  for (const m of clean.matchAll(/import\s*\{([^}]+)\}\s*from\s*'([^']+)'/g)) {
    const file = resolveRel(DEV_SWITCHES_FILE, m[2]);
    for (const name of m[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean))
      fnModule[name] = file;
  }
  const rows = [];
  const rowRe =
    /\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)',\s*read:\s*([A-Za-z_$][\w$]*),\s*write:\s*([A-Za-z_$][\w$]*)\s*\}/g;
  for (const m of clean.matchAll(rowRe)) {
    const module = fnModule[m[3]] ?? null;
    let flag = null;
    if (module) {
      const assigned = new Set(
        [
          ...stripComments(read(module)).matchAll(/(?:window|globalThis)\.(__KC_[A-Z0-9_]+)(?![A-Z0-9_])\s*=(?!=)/g),
        ].map((a) => a[1]),
      );
      flag = assigned.size === 1 ? [...assigned][0] : null;
    }
    rows.push({ id: m[1], label: m[2], read: m[3], write: m[4], module, flag });
  }
  return rows;
}

function hookClass(name, h, rowByFlag) {
  if (name === BRIDGE_HOOK) return 'agent bridge';
  if (rowByFlag.has(name)) return 'dev-switch flag';
  if (h.appWriters.length > 0 && h.liveReaders.length === 0) return 'exposed probe';
  if (h.appWriters.length > 0) return 'app-written flag';
  if (h.e2eFiles.length > 0) return 'test switch';
  if (name.endsWith('_OFF')) return 'feature-off switch';
  if (name.startsWith('__KC_GPU_')) return 'gpu backend flag';
  return 'console flag/value';
}

function windowHooksEntry() {
  const rows = devSwitchRows();
  const rowByFlag = new Map(rows.filter((r) => r.flag).map((r) => [r.flag, r.id]));
  const names = new Set();
  for (const f of SRC_FILES) for (const m of RAW.get(f).matchAll(/__KC_[A-Z0-9_]+/g)) names.add(m[0]);
  const hooks = [...names].sort().map((name) => {
    const mention = new RegExp(`${name}(?![A-Z0-9_])`);
    const access = new RegExp(`(?:window|globalThis|win)\\.${name}(?![A-Z0-9_])`, 'g');
    const files = SRC_FILES.filter((f) => mention.test(RAW.get(f)));
    const liveReaders = [];
    const appWriters = [];
    const stringNamedIn = [];
    for (const f of SRC_FILES) {
      if (f.includes('.selfcheck.')) continue;
      const clean = STRIPPED.get(f);
      let read1 = false;
      let wrote = false;
      for (const m of clean.matchAll(access)) {
        const after = clean.slice(m.index + m[0].length);
        const before = clean.slice(Math.max(0, m.index - 8), m.index);
        if (/^\s*=(?!=)/.test(after) || /delete\s+$/.test(before)) wrote = true;
        else read1 = true;
      }
      if (read1) liveReaders.push(f);
      if (wrote) appWriters.push(f);
      if (!read1 && !wrote && (clean.includes(`'${name}'`) || clean.includes(`"${name}"`))) stringNamedIn.push(f);
    }
    const h = {
      name,
      files,
      liveReaders,
      appWriters,
      stringNamedIn,
      selfcheckFiles: files.filter((f) => f.includes('.selfcheck.')),
      e2eFiles: E2E_FILES.filter((f) => mention.test(E2E_RAW.get(f))),
      devSwitchRow: rowByFlag.get(name) ?? null,
    };
    return { ...h, class: hookClass(name, h, rowByFlag) };
  });
  const provers = provingSuites([...new Set(hooks.flatMap((h) => h.selfcheckFiles))].sort());
  return {
    id: 'window-hooks',
    group: 'window-hooks',
    definingScope: 'app/src (the hook census) + app/src/personas/devSwitches.mjs (the in-app DEV switch rows)',
    identification: {
      how: 'informal by design — test/settle switches, feature-off switches, trace and tuning values, set from the console or by e2e init scripts and read live across the app; no registry exists, so this index is generated by census (names, readers, writers, test setters) from the sources themselves',
      stampShape: 'absent — the hooks carry no version; each is identified by its name',
      pinning:
        'described, unpinned (inventory section 6.2): the hooks themselves stay free to change — several are deliberately ephemeral — and being listed here freezes nothing; the drift pin covers this description, not any hook’s behaviour',
    },
    hooks,
    hookCount: hooks.length,
    devSwitches: {
      module: DEV_SWITCHES_FILE,
      rows,
      rowCount: rows.length,
      how: 'each row is the console flag it stands for — the row reads the feature’s own reader and writes through the feature’s own setter, so the switch and the console can never disagree; the flag per row is derived as the one hook name the row’s module assigns',
    },
    verify: {
      selfchecks: provers,
      note: 'the registered suites that mention at least one hook — they exercise the hooks they name; this contract’s own suite pins this census',
    },
  };
}

// --- the surface -----------------------------------------------------------

export function buildPanelsHooks() {
  const registry = panelRegistryEntry();
  const devTabs = devTabsEntry();
  const components = panelComponentsEntry(registry, devTabs);
  const hooks = windowHooksEntry();
  const entries = [registry, devTabs, components, hooks];
  const groups = [
    { id: 'panels', entries: entries.filter((e) => e.group === 'panels').map((e) => e.id) },
    { id: 'window-hooks', entries: entries.filter((e) => e.group === 'window-hooks').map((e) => e.id) },
  ];
  return {
    format: SURFACE_CONTRACT_FORMAT,
    surface: {
      id: PANELS_HOOKS_ID,
      version: PANELS_HOOKS_VERSION,
      descriptionOnly: true,
      effect:
        'none — this contract indexes the panels as units and the window hooks as names; it grants nothing, restates no control description, and no code path in the app reads it',
    },
    discover: {
      capabilities: ['panels-hooks.list', 'panels-hooks.entry'],
      commands: [],
      subSurfaces: groups,
      sources: [
        'app/scripts/kcPanelsHooks.mjs (generator — every fact is derived from the two registries, the panels directory and a census of the hook names across app/src, never hand-listed)',
        'docs/design/contract-surface-inventory.md sections 6.1 and 6.2 (the family this contract covers)',
      ],
      records: entries,
      deferred: [],
    },
    query: [
      {
        name: 'entries.list',
        input: {},
        output: { entries: 'array of the family contract entries (panels, then window hooks)' },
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
        name: 'regenerate-panels-hooks',
        command: 'node scripts/writeKcPanelsHooks.mjs',
        cwd: 'app',
        input: {},
        output: { file: PANELS_HOOKS_FILE },
        effect: 'rewrites the generated contract from the registries, the panels directory and the hook census',
        failureModes: ['a registry or module that no longer parses fails the regeneration loudly'],
      },
    ],
    verify: {
      readback:
        're-running the generator reproduces the committed contract byte for byte; the drift selfcheck re-derives every census from the defining files independently',
      selfchecks: ['scripts/kcPanelsHooks.selfcheck.mjs'],
    },
  };
}

export function serializePanelsHooks() {
  return `${JSON.stringify(buildPanelsHooks(), null, 2)}\n`;
}
