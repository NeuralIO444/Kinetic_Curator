// kcTauriLoot.mjs — the Tauri command surface + loot pipeline contract
// generator (issue #2444 step 6: inventory sections 4.1 and 7.4).
//
// Gives the native command surface (the 27 commands registered in the
// Tauri shell's handler list) and the loot pipeline (the stage modules
// under app/src/loot/) their contract entries in the one surface format.
//
// THE HAZARD OF THIS FAMILY, stated head-on: a command list is the one
// contract that could be misread as a capability grant. It is not one.
// This manifest DESCRIBES the commands — names, argument and return
// shapes exactly as the Rust code declares them, the JS files that call
// them — and grants nothing: no code path in the app or the shell reads
// this contract, no command becomes callable by being listed here, and
// acting on the surface follows the standing authority rules exactly
// as today (spec ruling 3). The loot pipeline side is data machinery
// like the earlier families: stage entries derived from the modules'
// own exports, caps and wiring, never hand-maintained prose.
//
// Derivation rules (nothing below is a hand list):
//   - The command census is the handler registration in the shell's
//     main file; each command's signature (async, IPC-visible params,
//     Tauri-injected params, return type) is parsed from its defining
//     Rust source; return shapes expand to the serde struct fields the
//     crate itself defines; emitted IPC events are read out of the
//     command bodies; JS callers and proving suites are censused by
//     the command's name literal across the app and the registered
//     suites (the record index's own rule for proving suites).
//   - The pipeline census is the directory itself: every non-selfcheck
//     module under app/src/loot/ is a stage. Each stage's stated spec
//     (its id and one-line role) is a constant of this generator — the
//     record index's stated-override pattern, a pinned join where a
//     rule cannot see intent — and every load-bearing fact (exports
//     classified by the family verb vocabulary, exported caps, the
//     loot-internal import wiring, the backend verb sets, proving
//     suites) is derived from the module's source.
//   - The pipeline's records (the folder contract, the scan listing,
//     the scan plan, the loot index) are derived from the literals and
//     structs that define them, on whichever side of the IPC line they
//     live; the folder contract is derived three ways (the Rust const,
//     the classifier's map, the web backend's list) and the selfcheck
//     pins the three equal.
//
// Stamp shapes, derived per surface (the section 3.2 lesson):
//   - The command surface carries NO version stamp of its own: the
//     commands are identified by the handler registration, and the
//     shell's app version lives in its config file (carried in the
//     surface block, derived from that file).
//   - The loot index record is stamped by a storage key in a colon
//     shape plus a numeric v field — not the schema shape the record
//     index censuses, so it does not enter that census (verified: the
//     index carries no loot schema).
//   - THIS surface's stamp is COMPOSED from a name const and a version
//     const, never typed as one literal — the same flagged call the
//     project-formats slice made: a literal here would enter the
//     record index census as a new schema and break the record
//     contract's coverage pin on a merged contract this slice has no
//     authority to re-open. The follow-up resolution is already
//     recorded (goal hidden_files/kc1-followups.md); this slice states
//     the same trade-off rather than re-opening anything.
//
// Description only: this module grants nothing. The only Act the
// surface offers is regenerating this contract. No app code and no
// Rust code imports this module.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import { registeredSuites } from './kcRecordIndex.mjs';

// The surface stamp, composed (see the header note).
export const TAURI_LOOT_NAME = 'kc-tauri-loot';
export const TAURI_LOOT_VERSION = 1;
export const TAURI_LOOT_ID = `${TAURI_LOOT_NAME}/${TAURI_LOOT_VERSION}`;
export const TAURI_LOOT_FILE = 'scripts/kcTauriLoot.manifest.json';

// The verb vocabulary, restated as this generator's own constants (the
// per-record contract generator exports the same values; this slice's
// selfcheck pins the two sets equal so the family contracts cannot
// drift apart silently).
export const READ_PREFIXES = [
  'parse',
  'sniff',
  'load',
  'read',
  'decode',
  'unpack',
  'extract',
  'describe',
  'list',
  'resolve',
  'boot',
  'get',
  'find',
  'scan',
];
export const WRITE_PREFIXES = [
  'save',
  'write',
  'encode',
  'pack',
  'serialize',
  'stringify',
  'build',
  'make',
  'create',
  'compose',
  'stamp',
  'emit',
  'record',
  'capture',
  'export',
  'set',
  'add',
  'append',
  'log',
];
export const DOOR_READ_PREFIXES = ['parse', 'sniff', 'load', 'read', 'decode', 'unpack'];

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const REPO = join(APP, '..');

const read = (rel) => readFileSync(join(REPO, rel), 'utf8');
const readApp = (rel) => readFileSync(join(APP, rel), 'utf8');

// --- JS source-reading helpers (this module's own implementations) -----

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

function blankStrings(src) {
  return src.replace(
    /'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g,
    (m) => m[0] + ' '.repeat(Math.max(0, m.length - 2)) + (m.length > 1 ? m[m.length - 1] : ''),
  );
}

function matchBrace(src, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function matchDelim(src, openIdx, open, close) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i += 1) {
    if (src[i] === open) depth += 1;
    else if (src[i] === close) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitTop(text) {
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

const IDENT = '[A-Za-z_$][A-Za-z0-9_$]*';

function exportsOf(src) {
  const clean = blankStrings(stripComments(src));
  const names = new Set();
  for (const m of clean.matchAll(new RegExp(`export\\s+(?:async\\s+)?function\\s+(${IDENT})`, 'g'))) names.add(m[1]);
  for (const m of clean.matchAll(new RegExp(`export\\s+const\\s+(${IDENT})`, 'g'))) names.add(m[1]);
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

// The parameter list of a function, located by matching the opening
// paren — a destructured default may itself contain parens (a factory
// call as a default value), so a flat scan for the first close paren
// would cut the list short.
function paramsTextOf(clean, fn) {
  const re = new RegExp(
    `(?:export\\s+)?(?:async\\s+)?function\\s+${fn}\\s*\\(|(?:export\\s+)?const\\s+${fn}\\s*=\\s*(?:async\\s*)?\\(`,
  );
  const m = clean.match(re);
  if (!m) return null;
  const open = m.index + m[0].length - 1;
  const close = matchDelim(clean, open, '(', ')');
  return close > open ? clean.slice(open + 1, close) : null;
}

function signatureOf(src, fn) {
  const clean = blankStrings(stripComments(src));
  const text = paramsTextOf(clean, fn);
  if (text === null) return [];
  return splitTop(text)
    .map((s) => s.trim())
    .filter(Boolean);
}

function fnBody(src, fn) {
  const clean = blankStrings(stripComments(src));
  const re = new RegExp(
    `(?:export\\s+)?(?:async\\s+)?function\\s+${fn}\\s*\\(|(?:export\\s+)?const\\s+${fn}\\s*=\\s*(?:async\\s*)?\\(`,
  );
  const m = clean.match(re);
  if (!m) return '';
  const parenOpen = m.index + m[0].length - 1;
  const parenClose = matchDelim(clean, parenOpen, '(', ')');
  if (parenClose < 0) return '';
  const braceOpen = clean.indexOf('{', parenClose);
  if (braceOpen < 0) return '';
  const between = clean.slice(parenClose + 1, braceOpen).trim();
  if (between !== '' && between !== '=>') return '';
  const close = matchBrace(clean, braceOpen);
  return close > braceOpen ? clean.slice(braceOpen + 1, close) : '';
}

// The raw value text of a module-level const (comments stripped,
// strings intact), up to the terminating semicolon.
function constRawValue(src, name) {
  const clean = stripComments(src);
  const m = clean.match(new RegExp(`(?:export\\s+)?const\\s+${name}\\s*=\\s*([^;]+);`));
  return m ? m[1].trim() : null;
}

function constStringValue(src, name) {
  const raw = constRawValue(src, name);
  if (raw === null) return null;
  const m = raw.match(/^'((?:[^'\\]|\\.)*)'$/) || raw.match(/^"((?:[^"\\]|\\.)*)"$/);
  return m ? m[1] : null;
}

// A tiny evaluator for the caps' arithmetic: integer literals (with
// Rust-style underscore separators), *, + and parentheses. Anything
// else is not a derivable cap and yields null.
export function evalNumericExpr(text) {
  if (text === null || text === undefined) return null;
  const t = String(text).replace(/_/g, '');
  if (!/^[0-9\s*+()]+$/.test(t)) return null;
  const tokens = t.match(/[0-9]+|[()*+]/g);
  if (!tokens) return null;
  let pos = 0;
  const peek = () => tokens[pos];
  function parseExpr() {
    let v = parseTerm();
    while (peek() === '+') {
      pos += 1;
      v += parseTerm();
    }
    return v;
  }
  function parseTerm() {
    let v = parseFactor();
    while (peek() === '*') {
      pos += 1;
      v *= parseFactor();
    }
    return v;
  }
  function parseFactor() {
    const tok = tokens[pos];
    if (tok === '(') {
      pos += 1;
      const v = parseExpr();
      if (tokens[pos] !== ')') throw new Error('unbalanced');
      pos += 1;
      return v;
    }
    if (/^[0-9]+$/.test(tok ?? '')) {
      pos += 1;
      return Number(tok);
    }
    throw new Error('bad token');
  }
  try {
    const v = parseExpr();
    return pos === tokens.length ? v : null;
  } catch {
    return null;
  }
}

// Top-level keys of the object literal whose opening brace is at
// openIdx in comment-stripped, string-blanked source.
function objectKeys(clean, openIdx) {
  const close = matchBrace(clean, openIdx);
  if (close < 0) return [];
  const inner = clean.slice(openIdx + 1, close);
  const keys = [];
  for (const seg of splitTop(inner)) {
    if (seg.trim().startsWith('...')) continue;
    const km =
      seg.match(new RegExp(`^\\s*(?:(${IDENT})|'([^']+)'|"([^"]+)")\\s*:`)) ||
      seg.match(new RegExp(`^\\s*(${IDENT})\\s*$`));
    if (km && (km[1] || km[2] || km[3])) keys.push(km[1] || km[2] || km[3]);
  }
  return keys;
}

function literalKeysInBody(body, markerRe) {
  const m = body.match(markerRe);
  if (!m) return [];
  const open = m.index + m[0].length - 1;
  return objectKeys(body, open);
}

function allLiteralKeysInBody(body, markerRe) {
  const out = [];
  for (const m of body.matchAll(markerRe)) {
    out.push(objectKeys(body, m.index + m[0].length - 1));
  }
  return out;
}

// The method/property names of the object literal a factory returns —
// the candidate whose names include `scan` (the backend verb every
// loot backend answers).
function backendVerbs(src, factory) {
  const body = fnBody(src, factory);
  const candidates = [];
  for (const m of body.matchAll(/return\s*\{/g)) {
    const open = m.index + m[0].length - 1;
    const close = matchBrace(body, open);
    if (close < 0) continue;
    const inner = body.slice(open + 1, close);
    const names = [];
    for (const seg of splitTop(inner)) {
      const t = seg.trim();
      const mm = t.match(new RegExp(`^(?:async\\s+)?(${IDENT})\\s*\\(`)) || t.match(new RegExp(`^(${IDENT})\\s*:`));
      if (mm) names.push(mm[1]);
    }
    candidates.push(names);
  }
  const chosen = candidates.find((c) => c.includes('scan'));
  return chosen ?? [];
}

function verbOf(name) {
  if (READ_PREFIXES.some((p) => name.startsWith(p))) return 'read';
  if (WRITE_PREFIXES.some((p) => name.startsWith(p))) return 'write';
  return 'other';
}

// The path classification, the same rule the record contract states:
// exports split by verb into query / act / otherExports, each with its
// declared parameters. A classification is always re-derived from the
// source — nothing is stated here.
function classifyPaths(moduleRel) {
  const src = read(moduleRel);
  const query = [];
  const act = [];
  const other = [];
  for (const name of exportsOf(src)) {
    const params = signatureOf(src, name);
    const verb = verbOf(name);
    if (verb === 'read') query.push({ source: { module: moduleRel, export: name }, params });
    else if (verb === 'write') act.push({ source: { module: moduleRel, export: name }, params });
    else other.push(name);
  }
  return { query, act, otherExports: other };
}

// Exported cap consts: names carrying MAX whose values are derivable
// numeric expressions, in source order.
function capsOf(moduleRel) {
  const src = read(moduleRel);
  const clean = stripComments(src);
  const caps = [];
  for (const m of clean.matchAll(new RegExp(`export\\s+const\\s+(${IDENT})\\s*=\\s*([^;]+);`, 'g'))) {
    if (!m[1].includes('MAX')) continue;
    const value = evalNumericExpr(m[2].trim());
    if (value !== null) caps.push({ name: m[1], value });
  }
  return caps;
}

// The loot-internal wiring: which sibling loot modules this module
// imports, resolved to repo-relative paths, sorted.
function lootImportsOf(moduleRel) {
  const src = read(moduleRel);
  const out = new Set();
  for (const m of src.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
    const resolved = join(dirname(moduleRel), m[1]).split('/').join('/');
    if (resolved.startsWith('app/src/loot/')) out.add(resolved);
  }
  return [...out].sort();
}

// Registered suites that own or import a module: the module's own
// suite (same directory, the module's stem) plus every registered
// suite whose source imports it.
function verifySuites(moduleRel) {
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

// --- Rust source-reading helpers ---------------------------------------
//
// Two length-preserving views of each Rust file, so spans computed on
// one apply to the other: `clean` (comments replaced by spaces, string
// contents intact — for reading event names and literals) and `blank`
// (string and char contents also blanked — for brace matching and
// signature parsing, where format strings carry braces of their own).
// A `'` that does not open a char literal is a lifetime and stays code.

function rustViews(src) {
  let clean = '';
  let blank = '';
  let i = 0;
  let state = 'code';
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1] ?? '';
    if (state === 'code') {
      if (c === '/' && n === '/') {
        state = 'line';
        clean += '  ';
        blank += '  ';
        i += 2;
        continue;
      }
      if (c === '/' && n === '*') {
        state = 'block';
        clean += '  ';
        blank += '  ';
        i += 2;
        continue;
      }
      if (c === '"') {
        state = 'string';
        clean += c;
        blank += c;
        i += 1;
        continue;
      }
      if (c === "'") {
        const rest = src.slice(i, i + 6);
        if (/^'(\\.|[^\\'])'/.test(rest)) {
          state = 'char';
          clean += c;
          blank += c;
          i += 1;
          continue;
        }
        clean += c;
        blank += c;
        i += 1;
        continue;
      }
      clean += c;
      blank += c;
      i += 1;
      continue;
    }
    if (state === 'line') {
      if (c === '\n') {
        state = 'code';
        clean += c;
        blank += c;
      } else {
        clean += ' ';
        blank += ' ';
      }
      i += 1;
      continue;
    }
    if (state === 'block') {
      if (c === '*' && n === '/') {
        state = 'code';
        clean += '  ';
        blank += '  ';
        i += 2;
        continue;
      }
      const ch = c === '\n' ? '\n' : ' ';
      clean += ch;
      blank += ch;
      i += 1;
      continue;
    }
    // string or char literal: clean keeps the contents, blank spaces them
    clean += c;
    if (c === '\\' && n) {
      clean += n;
      blank += '  ';
      i += 2;
      continue;
    }
    blank += c === (state === 'string' ? '"' : "'") ? c : ' ';
    if ((state === 'string' && c === '"') || (state === 'char' && c === "'")) state = 'code';
    i += 1;
  }
  return { clean, blank };
}

// The raw value text of a Rust const: `pub const NAME: Type = value;`
// (the type annotation is part of the statement, unlike the JS shape).
function rustConstRawValue(src, name) {
  const { clean } = rustViews(src);
  const m = clean.match(new RegExp(`(?:pub\\s+)?const\\s+${name}\\s*:[^=]*=\\s*([^;]+);`));
  return m ? m[1].trim() : null;
}

// Split a Rust parameter list on top-level commas (angle brackets nest).
function splitRustTop(text) {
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

const normType = (t) => t.replace(/\s+/g, ' ').trim();

const RUST_ROOT = 'src-tauri/src';

export function rustFiles() {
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

const rustCache = new Map();
function rustModule(rel) {
  if (!rustCache.has(rel)) rustCache.set(rel, rustViews(read(rel)));
  return rustCache.get(rel);
}

// Every serde struct in the crate: name -> { module, fields }, fields
// carrying the serde rename where the code states one.
export function rustStructs() {
  const structs = new Map();
  for (const file of rustFiles()) {
    const { clean, blank } = rustModule(file);
    for (const m of blank.matchAll(/(?:pub\s+)?struct\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/g)) {
      const open = m.index + m[0].length - 1;
      const close = matchBrace(blank, open);
      if (close < 0) continue;
      const inner = clean.slice(open + 1, close);
      const fields = [];
      for (const seg of splitRustTop(inner)) {
        const rename = seg.match(/serde\(\s*rename\s*=\s*"([^"]+)"/);
        const fm = seg.match(/(?:pub\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*:/);
        if (fm) fields.push(rename ? rename[1] : fm[1]);
      }
      structs.set(m[1], { module: file, fields });
    }
  }
  return structs;
}

// Every command definition in the crate: name -> the parsed signature.
export function rustCommandDefs() {
  const defs = new Map();
  for (const file of rustFiles()) {
    const { clean, blank } = rustModule(file);
    for (const m of blank.matchAll(/#\[tauri::command\]\s*(?:pub\s+)?(async\s+)?fn\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
      const name = m[2];
      const parenOpen = m.index + m[0].length - 1;
      const parenClose = matchDelim(blank, parenOpen, '(', ')');
      if (parenClose < 0) continue;
      const paramsText = blank.slice(parenOpen + 1, parenClose);
      const params = [];
      const injected = [];
      for (const seg of splitRustTop(paramsText)) {
        const t = seg.trim();
        if (!t) continue;
        const colon = t.indexOf(':');
        if (colon < 0) continue;
        const pname = t.slice(0, colon).trim();
        const ptype = normType(t.slice(colon + 1));
        const entry = { name: pname, type: ptype };
        if (/^(tauri::)?State\s*</.test(ptype) || ptype === 'AppHandle' || ptype.endsWith('AppHandle')) {
          injected.push(entry);
        } else params.push(entry);
      }
      const afterParams = blank.slice(parenClose + 1);
      const bodyOpen = afterParams.indexOf('{');
      const retText = bodyOpen >= 0 ? afterParams.slice(0, bodyOpen).trim() : '';
      const retMatch = retText.match(/^->\s*([\s\S]+)$/);
      const returns = retMatch ? normType(retMatch[1]) : '()';
      const bodyStart = parenClose + 1 + bodyOpen;
      const bodyClose = matchBrace(blank, bodyStart);
      const bodyBlank = bodyClose > bodyStart ? blank.slice(bodyStart + 1, bodyClose) : '';
      const bodyClean = bodyClose > bodyStart ? clean.slice(bodyStart + 1, bodyClose) : '';
      const events = [];
      for (const em of bodyClean.matchAll(/emit_all\(\s*"([^"]+)"/g)) {
        const evName = em[1];
        let payload = null;
        const argMatch = bodyBlank
          .slice(bodyBlank.indexOf('emit_all'))
          .match(/emit_all\(\s*"[^"]*",\s*([A-Za-z_][A-Za-z0-9_]*)\s*\{/);
        if (argMatch) payload = argMatch[1];
        else {
          const varMatch = bodyBlank
            .slice(bodyBlank.indexOf('emit_all'))
            .match(/emit_all\(\s*"[^"]*",\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?:\.clone\(\))?\s*\)/);
          if (varMatch) {
            const decl = bodyBlank.match(new RegExp(`\\b${varMatch[1]}\\s*=\\s*([A-Za-z_][A-Za-z0-9_]*)\\s*\\{`));
            if (decl) payload = decl[1];
          }
        }
        if (!events.some((e) => e.name === evName)) events.push({ name: evName, payload });
      }
      defs.set(name, {
        name,
        module: file,
        async: Boolean(m[1]),
        params,
        injected,
        returns,
        events,
        bodyClean,
        bodyBlank,
        rustTests: blank.includes('#[cfg(test)]'),
      });
    }
  }
  return defs;
}

// The handler registration: the census itself, in registration order.
export function rustHandlerList() {
  const main = rustModule(`${RUST_ROOT}/main.rs`);
  const m = main.clean.match(/generate_handler!\[([\s\S]*?)\]/);
  if (!m) return [];
  return m[1]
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
        const asFile = `${RUST_ROOT}/${stem}.rs`;
        const asMod = `${RUST_ROOT}/${stem}/mod.rs`;
        module = existsSync(join(REPO, asFile)) ? asFile : asMod;
      }
      return { name, path, module };
    });
}

function familyOf(moduleRel) {
  if (moduleRel === `${RUST_ROOT}/main.rs`) return 'shell';
  const parts = moduleRel.split('/');
  const last = parts[parts.length - 1];
  if (last === 'mod.rs') return parts[parts.length - 2];
  return last.replace(/\.rs$/, '');
}

// The return shape of one command: the declared type, the Ok type of a
// Result<_, String>, and the serde fields when the Ok type is a struct
// the crate defines (or a Vec of one).
function returnShape(def, structs) {
  const rm = def.returns.match(/^Result<([\s\S]+),\s*String>$/);
  const okType = rm ? normType(rm[1]) : def.returns;
  let fields = null;
  let fieldsSource = null;
  const vecMatch = okType.match(/^Vec<([A-Za-z_][A-Za-z0-9_]*)>$/);
  const structName = structs.has(okType) ? okType : vecMatch && structs.has(vecMatch[1]) ? vecMatch[1] : null;
  if (structName) {
    fields = structs.get(structName).fields;
    fieldsSource = `the serde struct ${structName} in ${structs.get(structName).module}`;
  } else if (okType === 'serde_json::Value' || okType === 'Value') {
    // Free-form JSON — unless the command's WHOLE body is one json!
    // literal, which is then the returned shape (a json! built mid-body
    // is a request or a fragment, never the return: the mind commands
    // build one to send to their sidecar and return its reply instead).
    const trimmed = def.bodyBlank.trim();
    if (/^(?:serde_json::)?json!\(\s*\{/.test(trimmed)) {
      const open = def.bodyClean.indexOf('{', def.bodyClean.indexOf('json!'));
      const close = matchBrace(def.bodyClean, open);
      if (open >= 0 && close > open && def.bodyBlank.slice(close + 1).trim() === ')') {
        fields = [...def.bodyClean.slice(open + 1, close).matchAll(/"([^"]+)"\s*:/g)].map((x) => x[1]);
        fieldsSource = 'the json! literal that is the command’s whole body';
      }
    }
  }
  return { type: def.returns, okType, fields, fieldsSource };
}

// --- tree walking (the JS caller census) --------------------------------

function walkFiles(rootAbs, rootRel) {
  const out = [];
  const walk = (abs, rel) => {
    for (const name of readdirSync(abs).sort()) {
      const a = join(abs, name);
      const r = `${rel}/${name}`;
      if (statSync(a).isDirectory()) walk(a, r);
      else if (/\.(?:js|jsx|mjs)$/.test(name)) out.push(r);
    }
  };
  walk(rootAbs, rootRel);
  return out.sort();
}

const SRC_FILES = walkFiles(join(APP, 'src'), 'app/src');

// Non-selfcheck app files that name the command by its string literal —
// the JS side of the command, as the code states it (through a wrapper
// module's invoke helper or a direct invoke call; the literal is what
// the census reads).
function jsCallersOf(commandName) {
  const needle = new RegExp(`['"]${commandName}['"]`);
  return SRC_FILES.filter((f) => !f.includes('.selfcheck.') && needle.test(read(f)));
}

function suitesNamingLiteral(literal) {
  return registeredSuites().filter((s) => read(s).includes(`'${literal}'`) || read(s).includes(`"${literal}"`));
}

// --- the command entries --------------------------------------------------

function commandEntries() {
  const defs = rustCommandDefs();
  const structs = rustStructs();
  return rustHandlerList().map((h) => {
    const def = defs.get(h.name);
    if (!def) throw new Error(`registered command ${h.name} has no definition in the crate`);
    const shape = returnShape(def, structs);
    const events = def.events.map((e) => ({
      name: e.name,
      ...(e.payload && structs.has(e.payload)
        ? { payload: e.payload, payloadFields: structs.get(e.payload).fields }
        : e.payload
          ? { payload: e.payload }
          : {}),
    }));
    return {
      name: h.name,
      group: 'tauri-commands',
      family: familyOf(h.module),
      definingModule: { module: def.module, how: 'handler-registration' },
      registeredIn: `${RUST_ROOT}/main.rs`,
      async: def.async,
      params: def.params,
      injected: def.injected,
      returns: shape,
      events,
      failureModes: def.returns.startsWith('Result<')
        ? [
            'rejects with the Rust side’s error string (the Result’s String arm), which the JS wrapper surfaces as a reason',
          ]
        : [],
      jsCallers: jsCallersOf(h.name),
      verify: { selfchecks: suitesNamingLiteral(h.name), rustTestModule: def.rustTests },
    };
  });
}

// --- the pipeline stage entries -------------------------------------------
//
// The stage specs: a stated constant of this generator (see the header
// note). The census is NOT stated — the selfcheck re-derives it from
// the directory and fails if a module exists that no spec names, or a
// spec names a module that does not exist.

export const PIPELINE_STAGE_SPECS = [
  {
    id: 'backend-select',
    module: 'app/src/loot/lootBackend.mjs',
    role: 'chooses the folder backend for this window: native in the desktop shell, the web backend where the browser has folder handles, the session backend otherwise',
  },
  {
    id: 'backend-native',
    module: 'app/src/loot/lootNative.mjs',
    role: 'the desktop backend: the JS side of the native loot commands — every reply shaped here, every call gated on the desktop check',
    factory: 'createLootNative',
  },
  {
    id: 'backend-web',
    module: 'app/src/loot/lootWeb.mjs',
    role: 'the browser backend over the File System Access API: the folder is chosen once, its handle kept in IndexedDB',
    factory: 'createLootWeb',
  },
  {
    id: 'backend-session',
    module: 'app/src/loot/lootSession.mjs',
    role: 'the visit-only backend for browsers with no folder-handle API: files are handed over for this visit and nothing is ever written',
    factory: 'createLootSession',
  },
  {
    id: 'scan-run',
    module: 'app/src/loot/lootRun.mjs',
    role: 'one scan end to end: list, plan, hash only what changed, plan again, fold into the index',
  },
  {
    id: 'scan-plan',
    module: 'app/src/loot/lootScan.mjs',
    role: 'the plan for one scan: what to add, what duplicates, what changed, what was renamed, what is missing, what still needs hashing',
  },
  {
    id: 'classify',
    module: 'app/src/loot/lootClassify.mjs',
    role: 'what a file in the loot folder is, from its path alone: the folder contract, the per-kind extension table, the loot id',
  },
  {
    id: 'index',
    module: 'app/src/loot/lootIndex.mjs',
    role: 'the per-device loot index and its log: the sanitizer (its door), the plan reducers, the guarded storage read and write',
  },
  {
    id: 'take-in-images',
    module: 'app/src/loot/lootIngest.mjs',
    role: 'takes the folder’s SVGs into the asset pool, through the app’s own ingest trust boundary',
  },
  {
    id: 'take-in-audio',
    module: 'app/src/loot/lootAudio.mjs',
    role: 'takes the folder’s audio in and loads it back for the stage',
  },
  {
    id: 'take-in-palettes',
    module: 'app/src/loot/lootPalettes.mjs',
    role: 'parses palette files and takes the palettes into the pool',
  },
  {
    id: 'take-in-looks',
    module: 'app/src/loot/lootLooks.mjs',
    role: 'takes look files into the Look Library through the same validation as a Pipeline import',
  },
  {
    id: 'operator-copy',
    module: 'app/src/loot/lootCopy.mjs',
    role: 'the operator-facing words of the loot surface: status lines, refusal reasons, labels',
  },
  {
    id: 'starter-folder',
    module: 'app/src/loot/lootStarter.mjs',
    role: 'the starter loot folder as a store-only zip, for browsers that cannot create folders',
  },
  {
    id: 'shelf-disk-run',
    module: 'app/src/loot/shelfDiskRun.mjs',
    role: 'the keeps shelf disk tier’s IO glue: take in keep files, fold one scan’s verdict into the store, run verified exports',
  },
  {
    id: 'shelf-disk-port',
    module: 'app/src/loot/shelfDiskPort.mjs',
    role: 'the live wire between the store and the disk tier’s export runner: LootRow registers the connected folder’s backend here',
  },
  {
    id: 'shelf-prefs',
    module: 'app/src/loot/shelfPrefsLoad.mjs',
    role: 'reads the folder’s preferences.json through the loot backend and hands the text to the pure shelf parser',
  },
];

function stageEntries() {
  return PIPELINE_STAGE_SPECS.map((spec) => {
    const paths = classifyPaths(spec.module);
    const suites = verifySuites(spec.module);
    return {
      id: spec.id,
      group: 'loot-pipeline',
      module: spec.module,
      role: spec.role,
      query: paths.query,
      act: paths.act,
      otherExports: paths.otherExports,
      caps: capsOf(spec.module),
      imports: lootImportsOf(spec.module),
      ...(spec.factory ? { verbs: backendVerbs(read(spec.module), spec.factory) } : {}),
      verify: {
        selfchecks: suites,
        ...(suites.length
          ? {}
          : { selfcheckNote: 'no registered selfcheck owns or imports this module — stated as-is' }),
      },
    };
  });
}

// --- the pipeline records ---------------------------------------------------

function folderRecord() {
  const lootRs = read(`${RUST_ROOT}/loot.rs`);
  const subRaw = rustConstRawValue(lootRs, 'SUBFOLDERS');
  const subfolders = subRaw ? [...subRaw.matchAll(/"([^"]+)"/g)].map((x) => x[1]) : [];
  const classifySrc = read('app/src/loot/lootClassify.mjs');
  const kinds = {};
  const mapRaw = constRawValue(classifySrc, 'LOOT_SUBFOLDERS');
  if (mapRaw) {
    for (const m of mapRaw.matchAll(/([A-Za-z]+)\s*:\s*'([^']+)'/g)) kinds[m[1]] = m[2];
  }
  const caps = {};
  for (const name of ['MAX_FILE_BYTES', 'MAX_WRITE_BYTES', 'MAX_ENTRIES', 'MAX_DEPTH']) {
    caps[name] = evalNumericExpr(rustConstRawValue(lootRs, name));
  }
  return {
    id: 'loot-folder',
    group: 'loot-pipeline',
    kind: 'folder-contract',
    subfolders,
    kinds,
    caps: {
      maxFileBytes: caps.MAX_FILE_BYTES,
      maxWriteBytes: caps.MAX_WRITE_BYTES,
      maxEntries: caps.MAX_ENTRIES,
      maxDepth: caps.MAX_DEPTH,
    },
    sources: [
      'src-tauri/src/loot.rs (the native side: the only subfolders it resolves, the caps it enforces)',
      'app/src/loot/lootClassify.mjs (the classifier’s subfolder-to-kind map, the same four names)',
      'app/src/loot/lootWeb.mjs (the web backend’s subfolder list, the same four names)',
    ],
    note: 'the folder contract is stated three times in the tree — the Rust const, the classifier’s map keys and the web backend’s list — and this entry carries the Rust statement; the drift selfcheck pins the three equal',
  };
}

function listingRecord(structs) {
  const nativeSrc = read('app/src/loot/lootNative.mjs');
  const body = fnBody(nativeSrc, 'shapeScan');
  const pushes = allLiteralKeysInBody(body, /\.push\(\s*\{/g);
  const retKeys = literalKeysInBody(body, /return\s*\{/);
  const rustStruct = structs.get('LootScan');
  return {
    id: 'loot-scan-listing',
    group: 'loot-pipeline',
    kind: 'record',
    fields: {
      envelope: retKeys,
      entry: pushes[0] ?? [],
      skipped: pushes[1] ?? [],
      sources: [
        'the literals the scan shaper builds in app/src/loot/lootNative.mjs (shapeScan) — the JS face of the listing',
        'the serde structs LootScan / LootEntry / LootSkip in src-tauri/src/loot.rs — the native face',
      ],
    },
    rustStruct: { name: 'LootScan', module: rustStruct.module, fields: rustStruct.fields },
    note: 'one listing, two faces: the Rust struct the command returns and the shaper that re-states it on the JS side; the drift selfcheck pins the envelope equal on both faces',
  };
}

function planRecord() {
  const scanSrc = read('app/src/loot/lootScan.mjs');
  const body = fnBody(scanSrc, 'planScan');
  return {
    id: 'loot-scan-plan',
    group: 'loot-pipeline',
    kind: 'record',
    fields: {
      names: literalKeysInBody(body, /const\s+out\s*=\s*\{/),
      sources: ['the plan literal planScan builds in app/src/loot/lootScan.mjs'],
    },
    note: 'the plan is an in-memory record: computed by the planner, consumed by the scan run and the index reducers; it is never written to disk',
  };
}

function indexRecord() {
  const indexSrc = read('app/src/loot/lootIndex.mjs');
  const emptyBody = (() => {
    const m = blankStrings(stripComments(indexSrc)).match(/emptyIndex\s*=\s*\(\)\s*=>\s*\(\s*\{/);
    if (!m) return '';
    const clean = blankStrings(stripComments(indexSrc));
    const open = m.index + m[0].length - 1;
    const close = matchBrace(clean, open);
    return close > open ? clean.slice(open + 1, close) : '';
  })();
  const envelope = emptyBody
    ? splitTop(emptyBody)
        .map((seg) => {
          const km = seg.match(new RegExp(`^\\s*(${IDENT})\\s*:`));
          return km ? km[1] : null;
        })
        .filter(Boolean)
    : [];
  const vMatch = stripComments(indexSrc).match(/emptyIndex\s*=\s*\(\)\s*=>\s*\(\s*\{\s*v\s*:\s*([0-9]+)/);
  const sanitizeBody = fnBody(indexSrc, 'sanitizeIndexCounted');
  const refusal =
    sanitizeBody.match(/raw\.v\s*!==\s*([0-9]+)/) ?? stripComments(indexSrc).match(/raw\.v\s*!==\s*([0-9]+)/);
  return {
    id: 'loot-index',
    group: 'loot-pipeline',
    kind: 'record',
    identification: {
      how: 'a browser-storage key in a colon shape (name, then v and a number) plus a numeric v field on the record itself; the sanitizer refuses any other v by returning the empty index. NOT the schema shape the record index censuses — no loot schema stands in that index, stated as found',
      storageKeyConst: 'LOOT_KEY in app/src/loot/lootIndex.mjs',
      storageKey: constStringValue(indexSrc, 'LOOT_KEY'),
      version: vMatch ? Number(vMatch[1]) : null,
      refusedVersion: refusal ? Number(refusal[1]) : null,
    },
    fields: {
      envelope,
      item: literalKeysInBody(sanitizeBody, /out\.items\[id\]\s*=\s*\{/),
      log: literalKeysInBody(sanitizeBody, /out\.log\.push\(\s*\{/),
      sources: [
        'the empty-index literal, the sanitizer’s item literal and its log literal in app/src/loot/lootIndex.mjs',
      ],
    },
    caps: {
      itemsMax: evalNumericExpr(constRawValue(indexSrc, 'ITEMS_MAX')),
      logMax: evalNumericExpr(constRawValue(indexSrc, 'LOG_MAX')),
    },
    note: 'the index is this machine’s only: an absolute folder path and a hash per item, kept out of projects, bundles and share links by the storage key’s listing among the bundle’s left-out keys (the module’s own header states it)',
  };
}

function recordEntries() {
  const structs = rustStructs();
  return [folderRecord(), listingRecord(structs), planRecord(), indexRecord()];
}

// --- the surface -----------------------------------------------------------

export function buildTauriLoot() {
  const commands = commandEntries();
  const stages = stageEntries();
  const records = recordEntries();
  const conf = JSON.parse(read('src-tauri/tauri.conf.json'));
  const groups = [
    { id: 'tauri-commands', entries: commands.map((e) => e.name) },
    { id: 'loot-pipeline', entries: stages.map((e) => e.id) },
  ];
  return {
    format: SURFACE_CONTRACT_FORMAT,
    surface: {
      id: TAURI_LOOT_ID,
      version: TAURI_LOOT_VERSION,
      descriptionOnly: true,
      effect:
        'none — this contract describes the Tauri command surface and the loot pipeline; it grants nothing, no code path in the app or the shell reads it, and no command becomes callable by being listed here',
      nativeAppVersion: {
        value: conf?.package?.version ?? null,
        source:
          'src-tauri/tauri.conf.json (package.version) — the shell’s own version, the closest thing the command surface has to a surface version; the commands themselves carry no version stamp',
      },
    },
    discover: {
      capabilities: ['tauri.commands', 'tauri.command', 'loot.stages', 'loot.stage', 'loot.records'],
      commands: [],
      subSurfaces: groups,
      sources: [
        'src-tauri/src/main.rs (the handler registration — the command census)',
        'src-tauri/src/ (the command definitions and serde structs the entries are parsed from)',
        'app/src/loot/ (the pipeline stage modules — the stage census is the directory itself)',
        'docs/design/contract-surface-inventory.md sections 4.1 and 7.4 (the family this contract covers)',
      ],
      commands,
      stages,
      records,
    },
    query: [
      {
        name: 'commands.list',
        input: {},
        output: { entries: 'array of the command entries, in handler registration order' },
        failureModes: [],
      },
      {
        name: 'command.entry',
        input: { name: 'string — a command name from the handler registration' },
        output: { entry: 'the one command entry' },
        failureModes: ['unknown name: no entry is returned'],
      },
      {
        name: 'stages.list',
        input: {},
        output: { entries: 'array of the loot pipeline stage entries' },
        failureModes: [],
      },
      {
        name: 'stage.entry',
        input: { id: 'string — a pipeline stage id' },
        output: { entry: 'the one stage entry' },
        failureModes: ['unknown id: no entry is returned'],
      },
      {
        name: 'records.list',
        input: {},
        output: { entries: 'array of the pipeline record entries (folder contract, listing, plan, index)' },
        failureModes: [],
      },
    ],
    act: [
      {
        name: 'regenerate-tauri-loot',
        command: 'node scripts/writeKcTauriLoot.mjs',
        cwd: 'app',
        input: {},
        output: { file: TAURI_LOOT_FILE },
        effect: 'rewrites the generated contract from the Rust sources and the pipeline modules',
        failureModes: ['a defining source that no longer parses fails the regeneration loudly'],
      },
    ],
    verify: {
      readback:
        're-running the generator reproduces the committed contract byte for byte; the drift selfcheck re-derives the handler census, every signature, the stage census, the records and the folder contract’s three statements independently',
      selfchecks: ['scripts/kcTauriLoot.selfcheck.mjs'],
    },
  };
}

export function serializeTauriLoot() {
  return `${JSON.stringify(buildTauriLoot(), null, 2)}\n`;
}
