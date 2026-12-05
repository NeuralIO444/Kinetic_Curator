// kcTauriLoot.selfcheck.mjs — the drift selfcheck for the Tauri
// command surface + loot pipeline contract (issue #2444 step 6).
//
// Every check RE-DERIVES its facts from the Rust sources, the pipeline
// modules, the app tree and the committed precedent contracts with
// this suite's own implementations — nothing here trusts the
// generator's derivations, only its output. The suite types no schema
// literal of the surface it pins: the record index reads scanned
// files when it builds its census, and this surface's stamp is
// composed, never typed (the generator's flagged call, pinned in C5).
//
//   A. the surface states the ONE format (imported, never re-typed),
//      its composed id, description-only — and the generator imports
//      exactly its stated set; the verb vocabulary equals the record
//      contract's.
//   B. the committed contract is byte-identical to a fresh generation,
//      and generation is deterministic.
//   C. coverage: the handler census re-derived from the shell's main
//      file; every command defined in the crate is registered and
//      every registered command is defined; the stage census is the
//      loot directory itself; the groups partition the family; this
//      suite is registered, and all three precedent artifacts (the
//      index, the record contract, the project formats) regenerate
//      byte-identical — this slice perturbs none of them; the
//      composed stamp stands outside the record index census.
//   D. every command entry re-derived from its defining Rust source:
//      async, params, injected params, return type and shape, emitted
//      events, JS callers, proving suites.
//   E. every stage entry and pipeline record re-derived from its
//      module: exports classified independently, caps, the internal
//      wiring, the backend verb sets, the folder contract's three
//      statements, the listing's two faces, the plan keys, the index
//      record's envelope, items, log, key and version.
//   F. the contract minimum (surface + entries).
//   G. description only — no grant-shaped key anywhere.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import { registeredSuites, scanRecordSchemas, serializeRecordIndex } from './kcRecordIndex.mjs';
import {
  READ_PREFIXES as RECORD_READ_PREFIXES,
  WRITE_PREFIXES as RECORD_WRITE_PREFIXES,
  DOOR_READ_PREFIXES as RECORD_DOOR_PREFIXES,
  serializeRecordContracts,
} from './kcRecordContracts.mjs';
import { serializeProjectFormats } from './kcProjectFormats.mjs';
import {
  buildTauriLoot,
  serializeTauriLoot,
  TAURI_LOOT_ID,
  TAURI_LOOT_FILE,
  PIPELINE_STAGE_SPECS,
  READ_PREFIXES,
  WRITE_PREFIXES,
  DOOR_READ_PREFIXES,
  evalNumericExpr,
} from './kcTauriLoot.mjs';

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

// --- this suite's own JS source-reading helpers -------------------------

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

function blank(text) {
  return text.replace(
    /'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g,
    (m) => m[0] + ' '.repeat(Math.max(0, m.length - 2)) + (m.length > 1 ? m[m.length - 1] : ''),
  );
}

function braceEnd(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function delimEnd(src, open, o, c) {
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === o) depth += 1;
    else if (src[i] === c) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function topParts(text) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '{' || ch === '[' || ch === '(') depth += 1;
    else if (ch === '}' || ch === ']' || ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

const ID = '[A-Za-z_$][A-Za-z0-9_$]*';

function exportsOf2(text) {
  const clean = blank(strip(text));
  const names = new Set();
  for (const m of clean.matchAll(new RegExp(`export\\s+(?:async\\s+)?function\\s+(${ID})`, 'g'))) names.add(m[1]);
  for (const m of clean.matchAll(new RegExp(`export\\s+const\\s+(${ID})`, 'g'))) names.add(m[1]);
  for (const m of clean.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(',')) {
      const name = part
        .trim()
        .split(/\s+as\s+/)
        .pop()
        .trim();
      if (name) names.add(name);
    }
  }
  return [...names].sort();
}

function paramsOf2(text, fn) {
  const clean = blank(strip(text));
  const m = clean.match(
    new RegExp(
      `(?:export\\s+)?(?:async\\s+)?function\\s+${fn}\\s*\\(|(?:export\\s+)?const\\s+${fn}\\s*=\\s*(?:async\\s*)?\\(`,
    ),
  );
  if (!m) return [];
  const open = m.index + m[0].length - 1;
  const close = delimEnd(clean, open, '(', ')');
  if (close < 0) return [];
  return topParts(clean.slice(open + 1, close))
    .map((s) => s.trim())
    .filter(Boolean);
}

function bodyOf2(text, fn) {
  const clean = blank(strip(text));
  const m = clean.match(
    new RegExp(
      `(?:export\\s+)?(?:async\\s+)?function\\s+${fn}\\s*\\(|(?:export\\s+)?const\\s+${fn}\\s*=\\s*(?:async\\s*)?\\(`,
    ),
  );
  if (!m) return '';
  const parenOpen = m.index + m[0].length - 1;
  const parenClose = delimEnd(clean, parenOpen, '(', ')');
  if (parenClose < 0) return '';
  const braceOpen = clean.indexOf('{', parenClose);
  if (braceOpen < 0) return '';
  const between = clean.slice(parenClose + 1, braceOpen).trim();
  if (between !== '' && between !== '=>') return '';
  const close = braceEnd(clean, braceOpen);
  return close > braceOpen ? clean.slice(braceOpen + 1, close) : '';
}

function keysAt2(clean, open) {
  const close = braceEnd(clean, open);
  if (close < 0) return [];
  const keys = [];
  for (const seg of topParts(clean.slice(open + 1, close))) {
    if (seg.trim().startsWith('...')) continue;
    const km =
      seg.match(new RegExp(`^\\s*(?:(${ID})|'([^']+)'|"([^"]+)")\\s*:`)) || seg.match(new RegExp(`^\\s*(${ID})\\s*$`));
    if (km && (km[1] || km[2] || km[3])) keys.push(km[1] || km[2] || km[3]);
  }
  return keys;
}

function literalKeys2(body, marker) {
  const m = body.match(marker);
  if (!m) return [];
  return keysAt2(body, m.index + m[0].length - 1);
}

function constRaw2(text, name) {
  const m = strip(text).match(new RegExp(`(?:export\\s+)?const\\s+${name}\\s*=\\s*([^;]+);`));
  return m ? m[1].trim() : null;
}

// --- this suite's own Rust reading --------------------------------------
//
// A second, separately written pair of views (comment-eating,
// length-preserving) and parsers, so a generator parsing bug has to be
// made twice, in two shapes, to pass silently.

function rustViews2(src) {
  const clean = src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));
  let blanked = '';
  let i = 0;
  while (i < clean.length) {
    const c = clean[i];
    if (c === '"') {
      blanked += '"';
      i += 1;
      while (i < clean.length && clean[i] !== '"') {
        if (clean[i] === '\\') {
          blanked += '  ';
          i += 2;
        } else {
          blanked += clean[i] === '\n' ? '\n' : ' ';
          i += 1;
        }
      }
      if (i < clean.length) {
        blanked += '"';
        i += 1;
      }
      continue;
    }
    if (c === "'") {
      const rest = clean.slice(i, i + 6);
      if (/^'(\\.|[^\\'])'/.test(rest)) {
        blanked += rest.replace(/./g, (ch, off) => (off === 0 || off === rest.length - 1 ? ch : ' '));
        i += rest.indexOf("'", 1) + 1;
        continue;
      }
      blanked += c;
      i += 1;
      continue;
    }
    blanked += c;
    i += 1;
  }
  return { clean, blank: blanked };
}

function splitRustTop2(text) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '<' || ch === '{' || ch === '[' || ch === '(') depth += 1;
    else if (ch === '>' || ch === '}' || ch === ']' || ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

const RUST_ROOT = 'src-tauri/src';

function rustFiles2() {
  const out = [];
  const walk = (abs, rel) => {
    for (const name of readdirSync(abs).sort()) {
      const a = join(abs, name);
      const r = `${rel}/${name}`;
      if (statSync(a).isDirectory()) walk(a, r);
      else if (name.endsWith('.rs')) out.push(r);
    }
  };
  walk(join(REPO, RUST_ROOT), RUST_ROOT);
  return out.sort();
}

const views2Cache = new Map();
function views2(rel) {
  if (!views2Cache.has(rel)) views2Cache.set(rel, rustViews2(read(rel)));
  return views2Cache.get(rel);
}

function structs2() {
  const map = new Map();
  for (const file of rustFiles2()) {
    const { clean, blank } = views2(file);
    for (const m of blank.matchAll(/(?:pub\s+)?struct\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/g)) {
      const open = m.index + m[0].length - 1;
      const close = braceEnd(blank, open);
      if (close < 0) continue;
      const fields = [];
      for (const seg of splitRustTop2(clean.slice(open + 1, close))) {
        const rename = seg.match(/serde\(\s*rename\s*=\s*"([^"]+)"/);
        const fm = seg.match(/(?:pub\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*:/);
        if (fm) fields.push(rename ? rename[1] : fm[1]);
      }
      map.set(m[1], { module: file, fields });
    }
  }
  return map;
}

function commandDef2(file, name) {
  const { clean, blank } = views2(file);
  const re = new RegExp(`#\\[tauri::command\\]\\s*(?:pub\\s+)?(async\\s+)?fn\\s+${name}\\s*\\(`);
  const m = blank.match(re);
  if (!m) return null;
  const parenOpen = m.index + m[0].length - 1;
  const parenClose = delimEnd(blank, parenOpen, '(', ')');
  const params = [];
  const injected = [];
  for (const seg of splitRustTop2(blank.slice(parenOpen + 1, parenClose))) {
    const t = seg.trim();
    if (!t) continue;
    const colon = t.indexOf(':');
    if (colon < 0) continue;
    const entry = {
      name: t.slice(0, colon).trim(),
      type: t
        .slice(colon + 1)
        .replace(/\s+/g, ' ')
        .trim(),
    };
    if (/^(tauri::)?State\s*</.test(entry.type) || entry.type === 'AppHandle' || entry.type.endsWith('AppHandle')) {
      injected.push(entry);
    } else params.push(entry);
  }
  const after = blank.slice(parenClose + 1);
  const bodyOpen = after.indexOf('{');
  const retText = bodyOpen >= 0 ? after.slice(0, bodyOpen).trim() : '';
  const returns = retText.startsWith('->') ? retText.slice(2).replace(/\s+/g, ' ').trim() : '()';
  const bodyStart = parenClose + 1 + bodyOpen;
  const bodyClose = braceEnd(blank, bodyStart);
  const bodyBlank = bodyClose > bodyStart ? blank.slice(bodyStart + 1, bodyClose) : '';
  const bodyClean = bodyClose > bodyStart ? clean.slice(bodyStart + 1, bodyClose) : '';
  const events = [];
  for (const em of bodyClean.matchAll(/emit_all\(\s*"([^"]+)"/g)) {
    const evName = em[1];
    let payload = null;
    const segBlank = bodyBlank.slice(bodyBlank.indexOf('emit_all'));
    const direct = segBlank.match(/emit_all\(\s*"[^"]*",\s*([A-Za-z_][A-Za-z0-9_]*)\s*\{/);
    if (direct) payload = direct[1];
    else {
      const varM = segBlank.match(/emit_all\(\s*"[^"]*",\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?:\.clone\(\))?\s*\)/);
      if (varM) {
        const decl = bodyBlank.match(new RegExp(`\\b${varM[1]}\\s*=\\s*([A-Za-z_][A-Za-z0-9_]*)\\s*\\{`));
        if (decl) payload = decl[1];
      }
    }
    if (!events.some((e) => e.name === evName)) events.push({ name: evName, payload });
  }
  return {
    async: Boolean(m[1]),
    params,
    injected,
    returns,
    events,
    bodyBlank,
    bodyClean,
    rustTests: blank.includes('#[cfg(test)]'),
  };
}

function returnShape2(def, structs) {
  const rm = def.returns.match(/^Result<([\s\S]+),\s*String>$/);
  const okType = rm ? rm[1].replace(/\s+/g, ' ').trim() : def.returns;
  let fields = null;
  let fieldsSource = null;
  const vecMatch = okType.match(/^Vec<([A-Za-z_][A-Za-z0-9_]*)>$/);
  const structName = structs.has(okType) ? okType : vecMatch && structs.has(vecMatch[1]) ? vecMatch[1] : null;
  if (structName) {
    fields = structs.get(structName).fields;
    fieldsSource = `the serde struct ${structName} in ${structs.get(structName).module}`;
  } else if (okType === 'serde_json::Value' || okType === 'Value') {
    const trimmed = def.bodyBlank.trim();
    if (/^(?:serde_json::)?json!\(\s*\{/.test(trimmed)) {
      const open = def.bodyClean.indexOf('{', def.bodyClean.indexOf('json!'));
      const close = braceEnd(def.bodyClean, open);
      if (open >= 0 && close > open && def.bodyBlank.slice(close + 1).trim() === ')') {
        fields = [...def.bodyClean.slice(open + 1, close).matchAll(/"([^"]+)"\s*:/g)].map((x) => x[1]);
        fieldsSource = 'the json! literal that is the command’s whole body';
      }
    }
  }
  return { type: def.returns, okType, fields, fieldsSource };
}

// --- the artifacts under test --------------------------------------------

const committedText = readApp(TAURI_LOOT_FILE);
const committed = JSON.parse(committedText);
const fresh = buildTauriLoot();
const commands = committed.discover.commands;
const stages = committed.discover.stages;
const records = committed.discover.records;

// A — surface shape
check(
  'A1: the contract states the one surface format, imported never re-typed',
  committed.format === SURFACE_CONTRACT_FORMAT,
);
check(
  'A1: surface id is the composed generator id, version 1, description-only',
  committed.surface.id === TAURI_LOOT_ID &&
    committed.surface.version === 1 &&
    committed.surface.descriptionOnly === true,
);
{
  const genSrc = readApp('scripts/kcTauriLoot.mjs');
  const imports = [...genSrc.matchAll(/^import[\s\S]*?from\s+'([^']+)';/gm)].map((m) => m[1]).sort();
  check(
    'A2: the generator imports exactly its stated set',
    eq(
      imports,
      ['./kcRecordIndex.mjs', '../src/personas/personaManifest.mjs', 'node:fs', 'node:path', 'node:url'].sort(),
    ),
    imports.join(', '),
  );
}
check(
  'A3: the verb vocabulary equals the record contract’s exported vocabulary',
  eq(READ_PREFIXES, RECORD_READ_PREFIXES) &&
    eq(WRITE_PREFIXES, RECORD_WRITE_PREFIXES) &&
    eq(DOOR_READ_PREFIXES, RECORD_DOOR_PREFIXES),
);

// B — byte identity
check('B1: the committed contract is byte-identical to a fresh generation', committedText === serializeTauriLoot());
check('B2: generation is deterministic', serializeTauriLoot() === serializeTauriLoot());

// C — coverage
{
  const main = views2(`${RUST_ROOT}/main.rs`);
  const hm = main.clean.match(/generate_handler!\[([\s\S]*?)\]/);
  const handler = hm
    ? hm[1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((path) => {
          const segments = path.split('::').map((s) => s.trim());
          const name = segments[segments.length - 1];
          let module;
          if (segments.length === 1) module = `${RUST_ROOT}/main.rs`;
          else {
            const stem = segments.slice(0, -1).join('/');
            module = existsSync(join(REPO, `${RUST_ROOT}/${stem}.rs`))
              ? `${RUST_ROOT}/${stem}.rs`
              : `${RUST_ROOT}/${stem}/mod.rs`;
          }
          return { name, module };
        })
    : [];
  check(
    'C1: the command entries are exactly the handler registration, in order',
    eq(
      commands.map((c) => ({ name: c.name, module: c.definingModule.module })),
      handler,
    ),
    commands.map((c) => c.name).join(', '),
  );
  const defined = new Set();
  for (const file of rustFiles2()) {
    const { blank } = views2(file);
    for (const m of blank.matchAll(/#\[tauri::command\]\s*(?:pub\s+)?(?:async\s+)?fn\s+([A-Za-z_][A-Za-z0-9_]*)/g)) {
      defined.add(m[1]);
    }
  }
  check(
    'C1: every command defined in the crate is registered, and every registered command is defined',
    eq([...defined].sort(), handler.map((h) => h.name).sort()),
    [...defined].sort().join(', '),
  );
}
{
  const dirFiles = readdirSync(join(APP, 'src/loot'))
    .filter((f) => f.endsWith('.mjs') && !f.includes('.selfcheck.'))
    .map((f) => `app/src/loot/${f}`)
    .sort();
  check(
    'C2: the stage census is exactly the loot directory’s non-selfcheck modules',
    eq(stages.map((s) => s.module).sort(), dirFiles),
    dirFiles.join(', '),
  );
  check(
    'C2: every stage spec names an existing module and every module has exactly one spec',
    eq(PIPELINE_STAGE_SPECS.map((s) => s.module).sort(), dirFiles) &&
      eq(
        stages.map((s) => s.id),
        PIPELINE_STAGE_SPECS.map((s) => s.id),
      ),
  );
}
{
  const grouped = committed.discover.subSurfaces.flatMap((g) => g.entries);
  const all = [...commands.map((c) => c.name), ...stages.map((s) => s.id)];
  check(
    'C3: the groups partition the family exactly',
    eq([...grouped].sort(), [...all].sort()) && grouped.length === all.length,
  );
}
{
  const manifest = readApp('selfcheck.manifest');
  check(
    'C4: this suite is registered in app/selfcheck.manifest',
    manifest.split('\n').some((l) => l.trim() === 'node scripts/kcTauriLoot.selfcheck.mjs'),
  );
  const system = JSON.parse(readApp('scripts/selfcheckSystem.manifest.json'));
  check(
    'C4: the regenerated step-2 contract carries this suite',
    JSON.stringify(system).includes('kcTauriLoot.selfcheck'),
  );
  check(
    'C4: the committed record index regenerates byte-identical (this slice perturbs it not at all)',
    readApp('scripts/kcRecordIndex.manifest.json') === serializeRecordIndex(),
  );
  check(
    'C4: the committed record contract regenerates byte-identical',
    readApp('scripts/kcRecordContracts.manifest.json') === serializeRecordContracts(),
  );
  check(
    'C4: the committed project formats contract regenerates byte-identical',
    readApp('scripts/kcProjectFormats.manifest.json') === serializeProjectFormats(),
  );
  const genSrc = readApp('scripts/kcTauriLoot.mjs');
  check(
    'C5: the surface stamp is composed — the generator never types the joined literal',
    !genSrc.includes(TAURI_LOOT_ID),
  );
  check(
    'C5: the composed stamp stands outside the record index census',
    ![...scanRecordSchemas().keys()].includes(TAURI_LOOT_ID),
  );
  check(
    'C5: the surface’s native app version re-derives from the shell config',
    committed.surface.nativeAppVersion.value === JSON.parse(read('src-tauri/tauri.conf.json'))?.package?.version &&
      committed.surface.nativeAppVersion.value !== null,
  );
}

// D — command entries re-derived
{
  const structs = structs2();
  const bad = [];
  const srcFiles = [];
  const walk = (abs, rel) => {
    for (const name of readdirSync(abs).sort()) {
      const a = join(abs, name);
      const r = `${rel}/${name}`;
      if (statSync(a).isDirectory()) walk(a, r);
      else if (/\.(?:js|jsx|mjs)$/.test(name)) srcFiles.push(r);
    }
  };
  walk(join(APP, 'src'), 'app/src');
  for (const c of commands) {
    const def = commandDef2(c.definingModule.module, c.name);
    if (!def) {
      bad.push(`${c.name}: no definition re-derived`);
      continue;
    }
    if (c.async !== def.async) bad.push(`${c.name}: async`);
    if (!eq(c.params, def.params)) bad.push(`${c.name}: params`);
    if (!eq(c.injected, def.injected)) bad.push(`${c.name}: injected`);
    if (!eq(c.returns, returnShape2(def, structs))) bad.push(`${c.name}: returns`);
    const events = def.events.map((e) => ({
      name: e.name,
      ...(e.payload && structs.has(e.payload)
        ? { payload: e.payload, payloadFields: structs.get(e.payload).fields }
        : e.payload
          ? { payload: e.payload }
          : {}),
    }));
    if (!eq(c.events, events)) bad.push(`${c.name}: events`);
    const callers = srcFiles.filter((f) => !f.includes('.selfcheck.') && new RegExp(`['"]${c.name}['"]`).test(read(f)));
    if (!eq(c.jsCallers, callers)) bad.push(`${c.name}: jsCallers`);
    const suites = registeredSuites().filter((s) => read(s).includes(`'${c.name}'`) || read(s).includes(`"${c.name}"`));
    if (!eq(c.verify.selfchecks, suites)) bad.push(`${c.name}: selfchecks`);
    if (c.verify.rustTestModule !== def.rustTests) bad.push(`${c.name}: rustTestModule`);
    const failureModes = def.returns.startsWith('Result<')
      ? [
          'rejects with the Rust side’s error string (the Result’s String arm), which the JS wrapper surfaces as a reason',
        ]
      : [];
    if (!eq(c.failureModes, failureModes)) bad.push(`${c.name}: failureModes`);
  }
  check('D1: every command entry re-derives from its defining Rust source', bad.length === 0, bad.join('; '));
}

// E — stage entries and records re-derived
function classify2(moduleRel) {
  const text = read(moduleRel);
  const query = [];
  const act = [];
  const other = [];
  for (const name of exportsOf2(text)) {
    const params = paramsOf2(text, name);
    if (READ_PREFIXES.some((p) => name.startsWith(p)))
      query.push({ source: { module: moduleRel, export: name }, params });
    else if (WRITE_PREFIXES.some((p) => name.startsWith(p)))
      act.push({ source: { module: moduleRel, export: name }, params });
    else other.push(name);
  }
  return { query, act, otherExports: other };
}

function capsOf2(moduleRel) {
  const text = strip(read(moduleRel));
  const caps = [];
  for (const m of text.matchAll(new RegExp(`export\\s+const\\s+(${ID})\\s*=\\s*([^;]+);`, 'g'))) {
    if (!m[1].includes('MAX')) continue;
    const value = evalNumericExpr(m[2].trim());
    if (value !== null) caps.push({ name: m[1], value });
  }
  return caps;
}

function importsOf2(moduleRel) {
  const out = new Set();
  for (const m of read(moduleRel).matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
    const resolved = join(dirname(moduleRel), m[1]).split('/').join('/');
    if (resolved.startsWith('app/src/loot/')) out.add(resolved);
  }
  return [...out].sort();
}

function suitesOf2(moduleRel) {
  const dir = dirname(moduleRel);
  const stem = moduleRel
    .split('/')
    .pop()
    .replace(/\.(?:js|mjs)$/, '');
  const set = new Set();
  for (const s of registeredSuites()) {
    const file = s.split('/').pop();
    if (dirname(s) === dir && (file === `${stem}.selfcheck.mjs` || file.startsWith(`${stem}.selfcheck.`))) {
      set.add(s);
      continue;
    }
    const src = read(s);
    for (const m of src.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
      const spec = m[1];
      if (!spec.startsWith('.')) continue;
      const parts = join(dirname(s), spec).split('/').join('/');
      if (parts === moduleRel || `${parts}.js` === moduleRel || `${parts}.mjs` === moduleRel) {
        set.add(s);
        break;
      }
    }
  }
  const order = registeredSuites();
  return [...set].sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

function verbsOf2(moduleRel, factory) {
  const body = bodyOf2(read(moduleRel), factory);
  const candidates = [];
  for (const m of body.matchAll(/return\s*\{/g)) {
    const open = m.index + m[0].length - 1;
    const close = braceEnd(body, open);
    if (close < 0) continue;
    const names = [];
    for (const seg of topParts(body.slice(open + 1, close))) {
      const t = seg.trim();
      const mm = t.match(new RegExp(`^(?:async\\s+)?(${ID})\\s*\\(`)) || t.match(new RegExp(`^(${ID})\\s*:`));
      if (mm) names.push(mm[1]);
    }
    candidates.push(names);
  }
  return candidates.find((c) => c.includes('scan')) ?? [];
}

{
  const bad = [];
  for (const spec of PIPELINE_STAGE_SPECS) {
    const e = stages.find((s) => s.id === spec.id);
    if (!e) {
      bad.push(`${spec.id}: entry missing`);
      continue;
    }
    const c = classify2(spec.module);
    if (!eq(e.query, c.query)) bad.push(`${spec.id}: query`);
    if (!eq(e.act, c.act)) bad.push(`${spec.id}: act`);
    if (!eq(e.otherExports, c.otherExports)) bad.push(`${spec.id}: otherExports`);
    if (!eq(e.caps, capsOf2(spec.module))) bad.push(`${spec.id}: caps`);
    if (!eq(e.imports, importsOf2(spec.module))) bad.push(`${spec.id}: imports`);
    if (!eq(e.verify.selfchecks, suitesOf2(spec.module))) bad.push(`${spec.id}: selfchecks`);
    if (spec.factory && !eq(e.verbs, verbsOf2(spec.module, spec.factory))) bad.push(`${spec.id}: verbs`);
    if (e.role !== spec.role || e.module !== spec.module) bad.push(`${spec.id}: spec join`);
  }
  check('E1: every stage entry re-derives from its module', bad.length === 0, bad.join('; '));
}

{
  const bad = [];
  const folder = records.find((r) => r.id === 'loot-folder');
  const lootRs = views2(`${RUST_ROOT}/loot.rs`).clean;
  const rustConst = (name) => {
    const m = lootRs.match(new RegExp(`(?:pub\\s+)?const\\s+${name}\\s*:[^=]*=\\s*([^;]+);`));
    return m ? m[1].trim() : null;
  };
  const rustSubs = [...(rustConst('SUBFOLDERS') ?? '').matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  if (!eq(folder.subfolders, rustSubs)) bad.push('folder: subfolders != the Rust const');
  const classifyText = read('app/src/loot/lootClassify.mjs');
  const mapKeys = [...(constRaw2(classifyText, 'LOOT_SUBFOLDERS') ?? '').matchAll(/([A-Za-z]+)\s*:/g)].map((x) => x[1]);
  if (!eq([...mapKeys].sort(), [...rustSubs].sort())) bad.push('folder: the classifier’s map keys differ');
  const webText = read('app/src/loot/lootWeb.mjs');
  const webSubs = [...(constRaw2(webText, 'SUBFOLDERS') ?? '').matchAll(/'([^']+)'/g)].map((x) => x[1]);
  if (!eq([...webSubs].sort(), [...rustSubs].sort())) bad.push('folder: the web backend’s list differs');
  const kinds = {};
  for (const m of (constRaw2(classifyText, 'LOOT_SUBFOLDERS') ?? '').matchAll(/([A-Za-z]+)\s*:\s*'([^']+)'/g)) {
    kinds[m[1]] = m[2];
  }
  if (!eq(folder.kinds, kinds)) bad.push('folder: kinds');
  const caps = {
    maxFileBytes: evalNumericExpr(rustConst('MAX_FILE_BYTES')),
    maxWriteBytes: evalNumericExpr(rustConst('MAX_WRITE_BYTES')),
    maxEntries: evalNumericExpr(rustConst('MAX_ENTRIES')),
    maxDepth: evalNumericExpr(rustConst('MAX_DEPTH')),
  };
  if (!eq(folder.caps, caps)) bad.push('folder: caps');

  const listing = records.find((r) => r.id === 'loot-scan-listing');
  const shapeBody = bodyOf2(read('app/src/loot/lootNative.mjs'), 'shapeScan');
  const pushes = [...shapeBody.matchAll(/\.push\(\s*\{/g)].map((m) => keysAt2(shapeBody, m.index + m[0].length - 1));
  if (!eq(listing.fields.envelope, literalKeys2(shapeBody, /return\s*\{/))) bad.push('listing: envelope');
  if (!eq(listing.fields.entry, pushes[0] ?? [])) bad.push('listing: entry');
  if (!eq(listing.fields.skipped, pushes[1] ?? [])) bad.push('listing: skipped');
  const structs = structs2();
  if (!eq(listing.rustStruct.fields, structs.get('LootScan').fields)) bad.push('listing: rust fields');
  if (!eq(listing.fields.envelope, listing.rustStruct.fields)) bad.push('listing: the two faces differ');
  if (!eq(listing.fields.entry, structs.get('LootEntry').fields)) bad.push('listing: entry != LootEntry');
  if (!eq(listing.fields.skipped, structs.get('LootSkip').fields)) bad.push('listing: skipped != LootSkip');

  const plan = records.find((r) => r.id === 'loot-scan-plan');
  const planBody = bodyOf2(read('app/src/loot/lootScan.mjs'), 'planScan');
  if (!eq(plan.fields.names, literalKeys2(planBody, /const\s+out\s*=\s*\{/))) bad.push('plan: keys');

  const index = records.find((r) => r.id === 'loot-index');
  const indexText = read('app/src/loot/lootIndex.mjs');
  const keyRaw = constRaw2(indexText, 'LOOT_KEY');
  const keyVal = keyRaw ? (keyRaw.match(/^'([^']*)'$/)?.[1] ?? null) : null;
  if (index.identification.storageKey !== keyVal) bad.push('index: storage key');
  const cleanIndex = blank(strip(indexText));
  const em = cleanIndex.match(/emptyIndex\s*=\s*\(\)\s*=>\s*\(\s*\{/);
  const envKeys = em ? keysAt2(cleanIndex, em.index + em[0].length - 1) : [];
  if (!eq(index.fields.envelope, envKeys)) bad.push('index: envelope');
  const vM = strip(indexText).match(/emptyIndex\s*=\s*\(\)\s*=>\s*\(\s*\{\s*v\s*:\s*([0-9]+)/);
  if (index.identification.version !== (vM ? Number(vM[1]) : null)) bad.push('index: version');
  const sanBody = bodyOf2(indexText, 'sanitizeIndexCounted');
  const refusal = strip(indexText).match(/raw\.v\s*!==\s*([0-9]+)/);
  if (index.identification.refusedVersion !== (refusal ? Number(refusal[1]) : null)) bad.push('index: refused version');
  if (!eq(index.fields.item, literalKeys2(sanBody, /out\.items\[id\]\s*=\s*\{/))) bad.push('index: item fields');
  if (!eq(index.fields.log, literalKeys2(sanBody, /out\.log\.push\(\s*\{/))) bad.push('index: log fields');
  const capsIdx = {
    itemsMax: evalNumericExpr(constRaw2(indexText, 'ITEMS_MAX')),
    logMax: evalNumericExpr(constRaw2(indexText, 'LOG_MAX')),
  };
  if (!eq(index.caps, capsIdx)) bad.push('index: caps');
  check(
    'E2: every pipeline record re-derives from its defining literals and structs',
    bad.length === 0,
    bad.join('; '),
  );
}

// F — the contract minimum
{
  const act = committed.act.find((a) => a.name === 'regenerate-tauri-loot');
  check(
    'F1: the surface Act is the regeneration command, typed, with failure modes',
    !!act &&
      act.command === 'node scripts/writeKcTauriLoot.mjs' &&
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
    eq(committed.verify.selfchecks, ['scripts/kcTauriLoot.selfcheck.mjs']),
  );
  const bad = [];
  for (const c of commands) {
    for (const k of [
      'name',
      'group',
      'family',
      'definingModule',
      'registeredIn',
      'async',
      'params',
      'injected',
      'returns',
      'events',
      'failureModes',
      'jsCallers',
      'verify',
    ]) {
      if (!(k in c)) bad.push(`${c.name}: missing ${k}`);
    }
  }
  for (const s of stages) {
    for (const k of ['id', 'group', 'module', 'role', 'query', 'act', 'otherExports', 'caps', 'imports', 'verify']) {
      if (!(k in s)) bad.push(`${s.id}: missing ${k}`);
    }
  }
  for (const r of records) {
    for (const k of ['id', 'group', 'kind']) {
      if (!(k in r)) bad.push(`${r.id}: missing ${k}`);
    }
  }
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
    ? `\nkcTauriLoot selfcheck OK — ${commands.length} commands + ${stages.length} pipeline stages + ${records.length} records, byte-pinned to a fresh generation.`
    : `\nkcTauriLoot selfcheck FAILED — ${failures} check(s).`,
);
process.exit(failures === 0 ? 0 : 1);
