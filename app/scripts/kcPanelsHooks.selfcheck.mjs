// kcPanelsHooks.selfcheck.mjs — the drift selfcheck for the panels +
// window hooks contract (issue #2444 step 9).
//
// Every check RE-DERIVES its facts from the defining files — the two
// registries, the panels directory, the DEV switches module and a
// census of the hook names across app/src — with this suite's own
// implementations; nothing here trusts the generator's derivations,
// only its output. The suite types no schema literal of any entered
// family (the panels and hooks carry none, and this surface's own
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
//      five on-base precedent artifacts (the index, the record
//      contract, the project-formats contract, the tauri-loot
//      contract, the kernel-hosted contract) regenerate byte-identical
//      — this slice perturbs none of them. (The step-8 tooling-belt
//      contract is not on this base — it is in flight on its own
//      branch — so it is not pinned here.)
//   D. every panel fact re-derived: the registry entries and their
//      component files, the runtime gate, the consumers and provers;
//      the DEV tabs, their host and request channel; the component
//      census (roles by registry membership, importers, the
//      subdirectory partition, the totals).
//   E. every hook fact re-derived: the name census, per-hook mentions,
//      readers, writers, string-named files, test setters and DEV
//      switch rows — and the class of every hook under the stated
//      ordered rules, re-implemented here.
//   F. the contract minimum (surface + entries).
//   G. description only — no grant-shaped key anywhere. The window
//      hooks entry must also carry its described-unpinned statement:
//      the pin covers this description, never a hook's behaviour.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import { SCHEMA_RE, registeredSuites, serializeRecordIndex } from './kcRecordIndex.mjs';
import { serializeRecordContracts } from './kcRecordContracts.mjs';
import { serializeProjectFormats } from './kcProjectFormats.mjs';
import { serializeTauriLoot } from './kcTauriLoot.mjs';
import { serializeKernelHosted } from './kcKernelHosted.mjs';
import { buildPanelsHooks, serializePanelsHooks, PANELS_HOOKS_ID, PANELS_HOOKS_FILE } from './kcPanelsHooks.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const REPO = join(APP, '..');
const read = (rel) => readFileSync(join(REPO, rel), 'utf8');
const readApp = (rel) => readFileSync(join(APP, rel), 'utf8');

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

function resolve2(fromFile, rel) {
  const parts = fromFile.split('/').slice(0, -1);
  for (const seg of rel.split('/')) {
    if (seg === '.' || seg === '') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

function walk2(rootAbs, rootRel, exts) {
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

const SRC2 = walk2(join(APP, 'src'), 'app/src', ['.js', '.jsx', '.mjs']);
const E2E2 = walk2(join(APP, 'e2e'), 'app/e2e', ['.js', '.mjs']);
const RAW2 = new Map(SRC2.map((f) => [f, read(f)]));
const CLEAN2 = new Map(SRC2.map((f) => [f, strip(RAW2.get(f))]));
const E2E_RAW2 = new Map(E2E2.map((f) => [f, read(f)]));

function importMap2(file) {
  const clean = CLEAN2.get(file);
  const map = {};
  const lazy = new Set();
  for (const m of clean.matchAll(/import\s*\{\s*([A-Za-z_$][\w$]*)\s*\}\s*from\s*'([^']+)'/g)) {
    map[m[1]] = resolve2(file, m[2]);
  }
  for (const m of clean.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*lazy\(\(\)\s*=>\s*import\('([^']+)'\)/g)) {
    map[m[1]] = resolve2(file, m[2]);
    lazy.add(m[1]);
  }
  return { map, lazy };
}

function provers2(files) {
  const registered = new Set(registeredSuites());
  return files.filter((f) => registered.has(f));
}

// --- the artifacts under test --------------------------------------------

const committedText = readApp(PANELS_HOOKS_FILE);
const committed = JSON.parse(committedText);
const fresh = buildPanelsHooks();
const entries = committed.discover.records;
const byId = Object.fromEntries(entries.map((e) => [e.id, e]));
const registryEntry = byId['panel-registry'];
const devTabsEntry = byId['dev-panel-tabs'];
const componentsEntry = byId['panel-components'];
const hooksEntry = byId['window-hooks'];

// A — surface shape
check(
  'A1: the contract states the one surface format, imported never re-typed',
  committed.format === SURFACE_CONTRACT_FORMAT,
);
check(
  'A1: surface id is the composed generator id, version 1, description-only',
  committed.surface.id === PANELS_HOOKS_ID &&
    committed.surface.version === 1 &&
    committed.surface.descriptionOnly === true,
);
{
  const genSrc = readApp('scripts/kcPanelsHooks.mjs');
  const imports = [...genSrc.matchAll(/^import[\s\S]*?from\s+'([^']+)';/gm)].map((m) => m[1]).sort();
  check(
    'A2: the generator imports exactly its stated set',
    eq(
      imports,
      ['./kcRecordIndex.mjs', '../src/personas/personaManifest.mjs', 'node:fs', 'node:path', 'node:url'].sort(),
    ),
    imports.join(', '),
  );
  check('A3: the generator types no joined surface literal (the stamp is composed)', !genSrc.includes(PANELS_HOOKS_ID));
  const selfSrc = readFileSync(fileURLToPath(import.meta.url), 'utf8');
  check(
    'A3: neither scanned source of this slice matches the record index’s schema pattern',
    !SCHEMA_RE.test(genSrc) && !SCHEMA_RE.test(selfSrc),
  );
}

// B — byte identity
check('B1: the committed contract is byte-identical to a fresh generation', committedText === serializePanelsHooks());
check('B2: generation is deterministic', serializePanelsHooks() === serializePanelsHooks());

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
    manifest.split('\n').some((l) => l.trim() === 'node scripts/kcPanelsHooks.selfcheck.mjs'),
  );
  const system = JSON.parse(readApp('scripts/selfcheckSystem.manifest.json'));
  check(
    'C2: the regenerated step-2 contract carries this suite',
    JSON.stringify(system).includes('kcPanelsHooks.selfcheck'),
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

// D — panel facts re-derived
{
  const bad = [];
  const REG = 'app/src/composition/PanelRegistry.js';
  const clean = CLEAN2.get(REG);
  const { map, lazy } = importMap2(REG);
  const pushAt = clean.indexOf('PANEL_REGISTRY.push(');
  const panels2 = [];
  for (const m of clean.matchAll(
    /\{\s*id:\s*'([^']+)',\s*title:\s*'([^']+)',\s*icon:\s*'([^']+)',\s*component:\s*([A-Za-z_$][\w$]*),\s*zone:\s*'([^']+)'\s*\}/g,
  )) {
    panels2.push({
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
  if (!eq(registryEntry.panels, panels2)) bad.push('registry entries');
  if (registryEntry.panelCount !== panels2.length) bad.push('panel count');
  const pushed2 = panels2.filter((p) => p.registeredVia !== 'registry literal');
  if (registryEntry.gate.gatedPanel !== (pushed2.length === 1 ? pushed2[0].id : null)) bad.push('gated panel');
  if (registryEntry.gate.terms.devBuild !== clean.includes('import.meta.env.DEV')) bad.push('gate devBuild term');
  if (registryEntry.gate.terms.devModeOn !== clean.includes('devModeOn()')) bad.push('gate devMode term');
  const dm = clean.match(/import\s*\{\s*devModeOn\s*\}\s*from\s*'([^']+)'/);
  if (registryEntry.gate.devModeModule !== (dm ? resolve2(REG, dm[1]) : null)) bad.push('devMode module');
  if (registryEntry.gate.zoneReader.appliesDevGate !== clean.includes("p.id !== 'dev' || devPanelAvailable()"))
    bad.push('zone reader gate');
  const consumers2 = SRC2.filter((f) => f !== REG && CLEAN2.get(f).includes('PanelRegistry.js'));
  if (!eq(registryEntry.consumers, consumers2)) bad.push('registry consumers');
  if (!eq(registryEntry.verify.selfchecks, provers2(consumers2))) bad.push('registry provers');
  check('D1: the panel registry restates faithfully — entries, gate, consumers', bad.length === 0, bad.join('; '));
}
{
  const bad = [];
  const TABS = 'app/src/panels/devTabs.mjs';
  const clean = CLEAN2.get(TABS);
  const { map } = importMap2(TABS);
  const tabs2 = [];
  for (const m of clean.matchAll(
    /\{\s*id:\s*'([^']+)',\s*title:\s*'([^']+)',\s*icon:\s*'([^']+)',\s*component:\s*([A-Za-z_$][\w$]*)\s*\}/g,
  )) {
    tabs2.push({ id: m[1], title: m[2], icon: m[3], component: m[4], componentFile: map[m[4]] ?? null, lazy: true });
  }
  if (!eq(devTabsEntry.tabs, tabs2)) bad.push('tab entries');
  if (devTabsEntry.tabCount !== tabs2.length) bad.push('tab count');
  const exports2 = [...clean.matchAll(/export\s+(function|const)\s+([A-Za-z_$][\w$]*)/g)].map((m) => ({
    name: m[2],
    kind: m[1],
  }));
  if (!eq(devTabsEntry.exports, exports2)) bad.push('module exports');
  const channel2 = exports2.filter((e) => /^(request|consume|on)[A-Z]/.test(e.name)).map((e) => e.name);
  if (!eq(devTabsEntry.requestChannel.functions, channel2)) bad.push('request channel');
  const consumers2 = SRC2.filter((f) => f !== TABS && CLEAN2.get(f).includes('devTabs.mjs'));
  if (!eq(devTabsEntry.consumers, consumers2)) bad.push('tab consumers');
  const host2 = consumers2.find((f) => !f.includes('.selfcheck.') && CLEAN2.get(f).includes('DEV_TABS.map')) ?? null;
  if (devTabsEntry.host !== host2) bad.push('tab host');
  if (!eq(devTabsEntry.verify.selfchecks, provers2(consumers2))) bad.push('tab provers');
  check(
    'D2: the DEV tabs restate faithfully — tabs, host, request channel, consumers',
    bad.length === 0,
    bad.join('; '),
  );
}
{
  const bad = [];
  const regComponents = new Map(registryEntry.panels.map((p) => [p.component, p.id]));
  const tabComponents = new Map(devTabsEntry.tabs.map((t) => [t.component, t.id]));
  const topNames = readdirSync(join(APP, 'src/panels'))
    .filter((n) => n.endsWith('.jsx') && statSync(join(APP, 'src/panels', n)).isFile())
    .sort();
  const top2 = topNames.map((name) => {
    const file = `app/src/panels/${name}`;
    const component = name.replace(/\.jsx$/, '');
    const role = regComponents.has(component)
      ? 'registry panel'
      : tabComponents.has(component)
        ? 'dev tab'
        : 'unregistered component';
    const importers = SRC2.filter(
      (f) => f !== file && new RegExp(`['"][^'"]*/${name.replace(/\./g, '\\.')}['"]`).test(CLEAN2.get(f)),
    );
    return {
      file,
      component,
      role,
      registeredAs: regComponents.get(component) ?? tabComponents.get(component) ?? null,
      importers,
    };
  });
  if (!eq(componentsEntry.topLevel, top2)) bad.push('top-level census');
  const sub2 = walk2(join(APP, 'src/panels'), 'app/src/panels', ['.jsx']).filter((f) => f.split('/').length > 4);
  const byDir = {};
  for (const f of sub2) {
    const dir = f.split('/')[3];
    byDir[dir] = byDir[dir] || [];
    byDir[dir].push(f);
  }
  const subs2 = Object.keys(byDir)
    .sort()
    .map((dir) => ({ dir: `app/src/panels/${dir}`, files: byDir[dir], fileCount: byDir[dir].length }));
  if (!eq(componentsEntry.subdirectories, subs2)) bad.push('subdirectory census');
  if (componentsEntry.totalJsx !== top2.length + sub2.length) bad.push('total jsx');
  check(
    'D3: the component census re-derives — roles, importers, subdirectory partition',
    bad.length === 0,
    bad.join('; '),
  );
}

// E — hook facts re-derived
{
  const bad = [];
  const DS = 'app/src/personas/devSwitches.mjs';
  const dsClean = CLEAN2.get(DS);
  const fnModule = {};
  for (const m of dsClean.matchAll(/import\s*\{([^}]+)\}\s*from\s*'([^']+)'/g)) {
    const file = resolve2(DS, m[2]);
    for (const name of m[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean))
      fnModule[name] = file;
  }
  const rows2 = [];
  for (const m of dsClean.matchAll(
    /\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)',\s*read:\s*([A-Za-z_$][\w$]*),\s*write:\s*([A-Za-z_$][\w$]*)\s*\}/g,
  )) {
    const module = fnModule[m[3]] ?? null;
    let flag = null;
    if (module) {
      const assigned = new Set(
        [...strip(read(module)).matchAll(/(?:window|globalThis)\.(__KC_[A-Z0-9_]+)(?![A-Z0-9_])\s*=(?!=)/g)].map(
          (a) => a[1],
        ),
      );
      flag = assigned.size === 1 ? [...assigned][0] : null;
    }
    rows2.push({ id: m[1], label: m[2], read: m[3], write: m[4], module, flag });
  }
  if (!eq(hooksEntry.devSwitches.rows, rows2)) bad.push('dev-switch rows');
  const rowByFlag = new Map(rows2.filter((r) => r.flag).map((r) => [r.flag, r.id]));
  const class2 = (name, h) => {
    if (name === '__KC_UI__') return 'agent bridge';
    if (rowByFlag.has(name)) return 'dev-switch flag';
    if (h.appWriters.length > 0 && h.liveReaders.length === 0) return 'exposed probe';
    if (h.appWriters.length > 0) return 'app-written flag';
    if (h.e2eFiles.length > 0) return 'test switch';
    if (name.endsWith('_OFF')) return 'feature-off switch';
    if (name.startsWith('__KC_GPU_')) return 'gpu backend flag';
    return 'console flag/value';
  };
  const names2 = new Set();
  for (const f of SRC2) for (const m of RAW2.get(f).matchAll(/__KC_[A-Z0-9_]+/g)) names2.add(m[0]);
  const hooks2 = [...names2].sort().map((name) => {
    const mention = new RegExp(`${name}(?![A-Z0-9_])`);
    const access = new RegExp(`(?:window|globalThis|win)\\.${name}(?![A-Z0-9_])`, 'g');
    const files = SRC2.filter((f) => mention.test(RAW2.get(f)));
    const liveReaders = [];
    const appWriters = [];
    const stringNamedIn = [];
    for (const f of SRC2) {
      if (f.includes('.selfcheck.')) continue;
      const clean = CLEAN2.get(f);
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
      e2eFiles: E2E2.filter((f) => mention.test(E2E_RAW2.get(f))),
      devSwitchRow: rowByFlag.get(name) ?? null,
    };
    return { ...h, class: class2(name, h) };
  });
  if (!eq(hooksEntry.hooks, hooks2)) {
    const diff = hooks2.filter((h, i) => !eq(h, hooksEntry.hooks[i])).map((h) => h.name);
    bad.push(`hook census (${diff.join(', ') || 'order/count'})`);
  }
  if (hooksEntry.hookCount !== hooks2.length) bad.push('hook count');
  const provers = provers2([...new Set(hooks2.flatMap((h) => h.selfcheckFiles))].sort());
  if (!eq(hooksEntry.verify.selfchecks, provers)) bad.push('hook provers');
  check('E1: the hook census re-derives — names, access, setters, rows, classes', bad.length === 0, bad.join('; '));
  check(
    'E2: the hooks entry carries its described-unpinned statement',
    typeof hooksEntry.identification.pinning === 'string' &&
      hooksEntry.identification.pinning.includes('described, unpinned'),
  );
}

// F — the contract minimum
{
  const act = committed.act.find((a) => a.name === 'regenerate-panels-hooks');
  check(
    'F1: the surface Act is the regeneration command, typed, with failure modes',
    !!act &&
      act.command === 'node scripts/writeKcPanelsHooks.mjs' &&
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
    eq(committed.verify.selfchecks, ['scripts/kcPanelsHooks.selfcheck.mjs']),
  );
  const bad = [];
  for (const k of ['id', 'group', 'identification', 'verify']) {
    for (const e of entries) if (!(k in e)) bad.push(`${e.id}: missing ${k}`);
  }
  for (const k of ['definingFile', 'panels', 'gate', 'controls', 'consumers'])
    if (!(k in registryEntry)) bad.push(`panel-registry: missing ${k}`);
  for (const k of ['definingFile', 'tabs', 'host', 'exports', 'requestChannel', 'consumers'])
    if (!(k in devTabsEntry)) bad.push(`dev-panel-tabs: missing ${k}`);
  for (const k of ['definingDirectory', 'topLevel', 'subdirectories', 'totalJsx'])
    if (!(k in componentsEntry)) bad.push(`panel-components: missing ${k}`);
  for (const k of ['definingScope', 'hooks', 'devSwitches'])
    if (!(k in hooksEntry)) bad.push(`window-hooks: missing ${k}`);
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
    ? `\nkcPanelsHooks selfcheck OK — ${entries.length} entries (${registryEntry.panelCount} registry panels, ${devTabsEntry.tabCount} DEV tabs, ${componentsEntry.totalJsx} panel components, ${hooksEntry.hookCount} window hooks), byte-pinned to a fresh generation.`
    : `\nkcPanelsHooks selfcheck FAILED — ${failures} check(s).`,
);
process.exit(failures === 0 ? 0 : 1);
