// scripts/kcRecordContracts.mjs — #2444 migration step 5, SECOND slice (§3.3 + §10 step 5 of
// the contract surface inventory): one contract entry per kc-* record, stated in the ONE
// contract format — the format the persona manifest module defines, whose constant this
// module imports rather than re-typing (one format, defined once; the migration converges
// surfaces onto it, it does not fork per-surface dialects).
//
//   INDEX FIRST, PER-RECORD ENTRIES SECOND (the inventory's §10 step 5, verbatim order):
//       the first slice of step 5 built the generated index (scripts/kcRecordIndex.mjs):
//       every schema in the instrument mapped to its defining module, its validator or
//       sanitizer where one exists, and its registered selfchecks where any name it. THIS
//       slice generates one full contract entry per indexed record FROM that index plus
//       each record's own code. The project and recipe formats (inventory §3.2) are step
//       5's LAST slice and are NOT built here: the recipe format family is carried in
//       discover.deferred, named with its reason, so this contract's coverage of the
//       index stays exact rather than silently partial. The recipe-era URL records the
//       inventory's §3.3 groups with this family ARE entered here, like every other
//       indexed record. No record, validator, door or behaviour changes: every module
//       named below is read, never written, by this generator.
//
//   GENERATED, NEVER HAND-MAINTAINED (the inventory's §3.3 migration note — the risk in
//       this step is tedium drift): no per-record prose exists in this module. Every fact
//       in an entry is derived by a stated rule from the index or from the record's own
//       code, and the drift selfcheck re-derives each one independently. The rules:
//
//       DOOR — the index's validator entry, carried verbatim (the defining module's own
//         exported door-vocabulary names, plus any cross-module door the index pins).
//         Absent where the index states none.
//       FIELDS — the record's field names, extracted from the defining module (the §1.3
//         extraction pattern: the validators already hold the schema information):
//           · catalogue fields — when the object literal that carries the schema stamp
//             in the defining module declares a `fields` array, those names;
//           · stamped-literal keys — otherwise that object literal's own top-level keys;
//           · door reads — the properties the defining module's door functions read off
//             their record argument (direct reads, destructures, one level of nesting
//             through a local bound to a first-level read, reads off a local bound to
//             a JSON.parse call — the door's parsed payload — and, up to two hops on,
//             the reads of same-module functions a door calls with the argument).
//             Reads are code positions only: string and template contents are blanked
//             before reading, a read the code immediately invokes is a call not a
//             field, and built-in member names (an array's length, a map's size) are
//             not reported as fields;
//           · data files — the top-level keys of a JSON file that IS a record of the
//             schema: its own top-level stamp field names the schema (the defining
//             module itself when it is data, or a data file the index lists among
//             the schema's appearances). A file that merely contains the schema
//             inside nested data — a test fixture's expected values, an example —
//             is a container about records, not a record: its container keys are
//             not the record's fields.
//         The entry names each source it drew from; where no source yields a field,
//         the entry states the absence instead of inventing a shape.
//       PATHS (Query / Act) — the defining module's exported names, classified by a
//         stated verb vocabulary (READ_PREFIXES / WRITE_PREFIXES below): read-shaped
//         exports are the record's Query paths, write-shaped exports its Act paths —
//         description only, each with the parameter names its own signature declares.
//         A door export whose name is also read-shaped (the parse / sniff / load class)
//         is listed as a Query path too, flagged as the door: for file formats the door
//         IS the read path. Exports matching neither vocabulary are listed under
//         otherExports, so the entry's census of the module is complete and nothing is
//         silently dropped. A record whose module exports no path of a class states
//         the absence.
//       ERA — written / load-only / declared-only, derived from the code, never assumed
//         (the era hazard the inventory's §3.2 names): a schema is WRITTEN when some
//         scanned file carries it in a stamp position — a const assignment of the
//         literal, an object field carrying it, a prefix const (a string that begins
//         with the schema and continues with a separator, the URL-prefix shape), or
//         composition (a module holding both a const equal to the schema's name part
//         and a VERSION-named const equal to its version — the shape the take format,
//         the taste file and the look format all use). It is LOAD-ONLY when nothing
//         stamps it but code still recognises the literal at a door (an equality
//         comparison or a case label). Otherwise it is DECLARED-ONLY: the schema
//         survives as data or declaration, with no stamp and no comparison in code.
//         Stamp and comparison positions are read in comment-stripped source, so a
//         schema that survives only in prose (a refused future version named in a
//         header comment, a shape shown in an example) is never misread as written.
//         The files checked are the defining module first (a composing module never
//         carries its own literal, so the appearance list alone would miss it) and
//         then every file the index lists for the schema.
//       GROUP — the inventory's §3.3 grouping (persona/voice/look, stage records,
//         measurement records), extended by two groups for the families §3.3 does not
//         name (the migration's own contract surfaces; the tooling and log stamps).
//         The family → group map is a stated constant of this module, pinned by the
//         drift selfcheck: every indexed family is in exactly one group, or is the
//         one deferred family.
//
//   #2444 ruling 3: DESCRIPTION ONLY. The contract states what each record's surface
//       can do and grants nothing — its one Act entry of its own is the regeneration
//       command itself; the per-record Act paths are descriptions of verbs the code
//       already exposes, not wiring. This module is imported by nothing in the live
//       instrument (tooling + its selfcheck only).

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SURFACE_CONTRACT_FORMAT } from '../src/personas/personaManifest.mjs';
import { buildRecordIndex } from './kcRecordIndex.mjs';

/** This surface's id in the contract. */
export const RECORD_CONTRACTS_SURFACE_ID = 'kc-record-contracts';
/** The surface's own version, introduced by this contract module (the precedents' pattern). */
export const RECORD_CONTRACTS_SCHEMA = 'kc-record-contracts/1';
/** The committed contract file, relative to app/ (written by scripts/writeKcRecordContracts.mjs). */
export const RECORD_CONTRACTS_FILE = 'scripts/kcRecordContracts.manifest.json';

/**
 * The family → group map (see the header note). Family names only — never schema
 * strings. Ordered: groups in the inventory's §3.3 order first, then the two groups
 * for the families §3.3 does not name.
 */
export const RECORD_GROUPS = [
  {
    id: 'persona-voice-look',
    families: [
      'kc-band',
      'kc-head-consumption',
      'kc-look',
      'kc-persona',
      'kc-persona-surface',
      'kc-persona-tuning',
      'kc-queen-view',
      'kc-r',
      'kc-voice',
    ],
  },
  {
    id: 'stage-records',
    families: [
      'kc-assembled',
      'kc-audio-envelope',
      'kc-beat',
      'kc-behave',
      'kc-construct',
      'kc-creature',
      'kc-feat',
      'kc-gait',
      'kc-pack',
      'kc-rebuild',
      'kc-trail',
      'kc-wire',
      'kc-wire-feeds',
      'kc-wire-item',
    ],
  },
  {
    id: 'measurement-records',
    families: [
      'kc-cost-measurement',
      'kc-cost-model',
      'kc-declared-cost-tiers',
      'kc-golden-embeddings',
      'kc-sweep-failure',
      'kc-taste',
      'kc-test-render-manifest',
    ],
  },
  {
    id: 'instrument-contracts',
    families: [
      'kc-agent-ui',
      'kc-choreo',
      'kc-head-family',
      'kc-performance',
      'kc-record-contracts',
      'kc-record-index',
      'kc-selfcheck-system',
      'kc-surface-contract',
    ],
  },
  {
    id: 'tooling-and-logs',
    families: [
      'kc-agent-stress',
      'kc-agent-stress-baseline',
      'kc-governor-event-log',
      'kc-native-error-log',
      'kc-perf-capture',
    ],
  },
];

/** The one family whose entries are NOT built in this slice (see the header note). */
export const DEFERRED_FAMILIES = ['kc-recipe'];
const DEFERRED_REASON =
  "the project and recipe formats are step 5's last slice (inventory §3.2): their entries are generated from the format validators and doors there, not in this slice — named here so this contract's coverage of the index stays exact";

/** Read-shaped export-name prefixes: the record's Query paths (see the header rules). */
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
/** Write-shaped export-name prefixes: the record's Act paths (see the header rules). */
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
/** Door exports whose names are also read-shaped: listed as Query paths, flagged as the door. */
export const DOOR_READ_PREFIXES = ['parse', 'sniff', 'load', 'read', 'decode', 'unpack'];

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..');
const REPO = join(APP, '..');
const textCache = new Map();
const readRepo = (rel) => {
  if (!textCache.has(rel)) textCache.set(rel, readFileSync(join(REPO, rel), 'utf8'));
  return textCache.get(rel);
};
const strippedCache = new Map();
const strippedRepo = (rel) => {
  if (!strippedCache.has(rel)) strippedCache.set(rel, stripComments(readRepo(rel)));
  return strippedCache.get(rel);
};

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ── comment stripping (string-aware; positions keep their length) ─────────────────────────────

/**
 * Blank out // and block comments without touching string or template contents, so a
 * schema literal that survives only in prose is never read as a code position. Comment
 * characters become spaces (newlines kept), so offsets and line structure survive.
 */
export function stripComments(text) {
  let out = '';
  let i = 0;
  let state = 'code';
  while (i < text.length) {
    const c = text[i];
    const n = text[i + 1] ?? '';
    if (state === 'code') {
      if (c === '/' && n === '/') {
        state = 'line';
        out += '  ';
        i += 2;
      } else if (c === '/' && n === '*') {
        state = 'block';
        out += '  ';
        i += 2;
      } else if (c === "'") {
        state = 'sq';
        out += c;
        i += 1;
      } else if (c === '"') {
        state = 'dq';
        out += c;
        i += 1;
      } else if (c === '`') {
        state = 'tpl';
        out += c;
        i += 1;
      } else {
        out += c;
        i += 1;
      }
    } else if (state === 'line') {
      if (c === '\n') {
        state = 'code';
        out += c;
      } else out += ' ';
      i += 1;
    } else if (state === 'block') {
      if (c === '*' && n === '/') {
        state = 'code';
        out += '  ';
        i += 2;
      } else {
        out += c === '\n' ? '\n' : ' ';
        i += 1;
      }
    } else {
      // sq / dq / tpl: copy through, honouring escapes and the closing quote
      const close = state === 'sq' ? "'" : state === 'dq' ? '"' : '`';
      if (c === '\\') {
        out += c + n;
        i += 2;
      } else if (c === close) {
        state = 'code';
        out += c;
        i += 1;
      } else {
        out += c;
        i += 1;
      }
    }
  }
  return out;
}

// ── source reading helpers ────────────────────────────────────────────────────────────────────

/** The index of the '}' matching the '{' at openIdx in comment-stripped text (string-aware). */
function matchBrace(text, openIdx) {
  let depth = 0;
  let state = 'code';
  for (let i = openIdx; i < text.length; i++) {
    const c = text[i];
    if (state === 'code') {
      if (c === "'") state = 'sq';
      else if (c === '"') state = 'dq';
      else if (c === '`') state = 'tpl';
      else if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) return i;
      }
    } else {
      const close = state === 'sq' ? "'" : state === 'dq' ? '"' : '`';
      if (c === '\\') i++;
      else if (c === close) state = 'code';
    }
  }
  return -1;
}

/** Split a comma list at depth 0 (string- and bracket-aware), for parameter and key lists. */
function splitTopLevel(text) {
  const parts = [];
  let depth = 0;
  let state = 'code';
  let cur = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (state === 'code') {
      if (c === "'") state = 'sq';
      else if (c === '"') state = 'dq';
      else if (c === '`') state = 'tpl';
      else if (c === '{' || c === '[' || c === '(') depth++;
      else if (c === '}' || c === ']' || c === ')') depth--;
      else if (c === ',' && depth === 0) {
        parts.push(cur);
        cur = '';
        continue;
      }
      cur += c;
    } else {
      const close = state === 'sq' ? "'" : state === 'dq' ? '"' : '`';
      if (c === '\\') {
        cur += c + (text[i + 1] ?? '');
        i++;
      } else {
        if (c === close) state = 'code';
        cur += c;
      }
    }
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

/** A module's exported names in source order: [{ name, index }], deduped by name. */
export function moduleExports(text) {
  const src = stripComments(text);
  const found = [];
  const patterns = [
    /export\s+(?:async\s+)?function\s*\*?\s*([A-Za-z_$][A-Za-z0-9_$]*)/g,
    /export\s+(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g,
    /export\s+class\s+([A-Za-z_$][A-Za-z0-9_$]*)/g,
  ];
  for (const re of patterns) for (const m of src.matchAll(re)) found.push({ name: m[1], index: m.index });
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(',')) {
      const name = part
        .trim()
        .split(/\s+as\s+/)
        .pop()
        .trim();
      if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) found.push({ name, index: m.index });
    }
  }
  found.sort((a, b) => a.index - b.index);
  const seen = new Set();
  return found.filter((e) => (seen.has(e.name) ? false : (seen.add(e.name), true)));
}

/**
 * One function's declared parameter names and body text, from a module's
 * comment-stripped source (exported or internal — the fields extraction follows a
 * door's calls one hop into the same module). params is null when no signature is
 * found (a re-export); body is null when the function has no brace body (an
 * expression-bodied arrow, a const).
 */
export function exportSignature(text, name) {
  const src = stripComments(text);
  const lit = escapeRe(name);
  const fn = new RegExp(`(?:export\\s+)?(?:async\\s+)?function\\s*\\*?\\s*${lit}\\s*\\(`).exec(src);
  const arrow = new RegExp(
    `(?:export\\s+)?(?:const|let|var)\\s+${lit}\\s*=\\s*(?:async\\s+)?(?:function\\s*)?\\(`,
  ).exec(src);
  const bareArrow = new RegExp(
    `(?:export\\s+)?(?:const|let|var)\\s+${lit}\\s*=\\s*(?:async\\s+)?([A-Za-z_$][A-Za-z0-9_$]*)\\s*=>`,
  ).exec(src);
  let paramsText = null;
  let afterParams = -1;
  if (fn || arrow) {
    const m = fn ?? arrow;
    const open = src.indexOf('(', m.index);
    let depth = 0;
    let close = -1;
    for (let i = open; i < src.length; i++) {
      if (src[i] === '(') depth++;
      else if (src[i] === ')') {
        depth--;
        if (depth === 0) {
          close = i;
          break;
        }
      }
    }
    if (close < 0) return { params: null, paramKeys: [], body: null };
    paramsText = src.slice(open + 1, close);
    afterParams = close + 1;
  } else if (bareArrow) {
    paramsText = bareArrow[1];
    afterParams = bareArrow.index + bareArrow[0].length;
  } else return { params: null, paramKeys: [], body: null };
  const rawParams = splitTopLevel(paramsText)
    .map((p) => p.trim())
    .filter(Boolean);
  const params = rawParams.map((p) => {
    if (p.startsWith('{')) return '{…}';
    if (p.startsWith('[')) return '[…]';
    const id = p
      .replace(/^\.\.\./, '')
      .split('=')[0]
      .trim();
    return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(id) ? id : p;
  });
  // the keys of a destructured first parameter, when the first parameter is one
  let paramKeys = [];
  if (rawParams.length && rawParams[0].startsWith('{')) {
    const inner = rawParams[0].slice(1, rawParams[0].lastIndexOf('}'));
    paramKeys = splitTopLevel(inner)
      .map((part) => part.trim().split('=')[0].split(':')[0].trim())
      .filter((k) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k));
  }
  let body = null;
  const braceAt = src.indexOf('{', afterParams);
  if (braceAt >= 0) {
    // a body brace only when nothing but an arrow or whitespace intervenes
    const between = src.slice(afterParams, braceAt);
    if (/^\s*(=>\s*)?$/.test(between) || /^\s*$/.test(between)) {
      const end = matchBrace(src, braceAt);
      if (end > braceAt) body = src.slice(braceAt + 1, end);
    }
  }
  return { params, paramKeys, body };
}

// ── fields extraction ─────────────────────────────────────────────────────────────────────────

/**
 * The object literals carrying the schema stamp in a module's stripped source:
 * a stamp field holding the literal itself, or holding a module const that is
 * assigned the literal (the shape builders use — the record object is written
 * against the schema const, not the string). Returns each stamped object's inner
 * text (the innermost object enclosing each stamp position).
 */
function stampedObjects(text, schema) {
  const src = stripComments(text);
  const lit = escapeRe(schema);
  const constNames = [
    ...src.matchAll(
      new RegExp(`(?:export\\s+const|const|let|var)\\s+([A-Za-z_$][A-Za-z0-9_$]*)\\s*=\\s*['"]${lit}['"]`, 'g'),
    ),
  ].map((m) => m[1]);
  const stampAt = [];
  for (const m of src.matchAll(new RegExp(`['"]?(?:id|schema|format|kind|version)['"]?\\s*:\\s*(['"])${lit}\\1`, 'g')))
    stampAt.push(m.index);
  if (constNames.length)
    for (const m of src.matchAll(
      new RegExp(
        `['"]?(?:id|schema|format|kind|version)['"]?\\s*:\\s*(?:${constNames.map(escapeRe).join('|')})\\b`,
        'g',
      ),
    ))
      stampAt.push(m.index);
  const innermostObjectAt = (pos) => {
    let state = 'code';
    const stack = [];
    for (let i = 0; i < pos; i++) {
      const c = src[i];
      if (state === 'code') {
        if (c === "'") state = 'sq';
        else if (c === '"') state = 'dq';
        else if (c === '`') state = 'tpl';
        else if (c === '{') stack.push(i);
        else if (c === '}') stack.pop();
      } else {
        const close = state === 'sq' ? "'" : state === 'dq' ? '"' : '`';
        if (c === '\\') i++;
        else if (c === close) state = 'code';
      }
    }
    if (!stack.length) return null;
    const open = stack[stack.length - 1];
    const end = matchBrace(src, open);
    return end < 0 ? null : src.slice(open + 1, end);
  };
  const seen = new Set();
  const objects = [];
  for (const pos of stampAt.sort((a, b) => a - b)) {
    const inner = innermostObjectAt(pos);
    if (inner !== null && !seen.has(inner)) {
      seen.add(inner);
      objects.push(inner);
    }
  }
  return objects;
}

/** Top-level keys of an object literal's inner text. */
function objectKeys(inner) {
  return splitTopLevel(inner)
    .map((seg) => {
      const m = /^\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z_$][A-Za-z0-9_$]*))\s*:/.exec(seg);
      if (m) return m[1] ?? m[2] ?? m[3];
      const shorthand = /^\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*$/.exec(seg);
      return shorthand ? shorthand[1] : null;
    })
    .filter(Boolean);
}

/**
 * Blank the contents of string and template literals in a body (delimiters kept).
 * The fields extraction reads code positions only: a property name that appears
 * inside a message string or a template is prose, not a read.
 */
function blankStrings(text) {
  let out = '';
  let state = 'code';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (state === 'code') {
      if (c === "'") state = 'sq';
      else if (c === '"') state = 'dq';
      else if (c === '`') state = 'tpl';
      out += c;
    } else {
      const close = state === 'sq' ? "'" : state === 'dq' ? '"' : '`';
      if (c === '\\') {
        out += '  ';
        i++;
      } else if (c === close) {
        state = 'code';
        out += c;
      } else out += c === '\n' ? '\n' : ' ';
    }
  }
  return out;
}

/** Built-in member names a property read cannot be distinguished from data for. */
const BUILTIN_MEMBERS = new Set(['length', 'size', 'prototype', 'constructor']);

/**
 * The reads one function body makes off its record argument: { fields, hops }.
 * fields — property names read off the argument itself, off an alias of it, off a
 * local bound to a first-level read of it (recorded as field.sub), and off a local
 * bound to a JSON.parse call in the same body (the door's parsed payload), plus the
 * keys of a destructured argument. A read the code immediately invokes (x.method())
 * is a call, not a field, and built-in member names (an array's length, a map's
 * size) are not reported as fields. hops — local name → field prefix ('' or
 * 'field.') for locals that carry the argument's value onward: aliases, first-level
 * reads, parsed payloads, and locals bound to a call that took the argument or a
 * bound local. The fields extraction follows a door's calls through these, two
 * hops deep.
 */
function bodyReads(rawBody, params, paramKeys) {
  const body = blankStrings(rawBody);
  const fields = new Set();
  const hops = new Map();
  if (!params || !params.length) return { fields, hops };
  const first = params[0];
  if (first === '{…}') {
    for (const k of paramKeys ?? []) fields.add(k);
    return { fields, hops };
  }
  const p = escapeRe(first);
  const readsOff = (name, prefix) => {
    for (const m of body.matchAll(new RegExp(`\\b${escapeRe(name)}\\.([A-Za-z_$][A-Za-z0-9_$]*)`, 'g'))) {
      if (body[m.index + m[0].length] === '(') continue; // a method call, not a field read
      if (BUILTIN_MEMBERS.has(m[1])) continue;
      fields.add(prefix + m[1]);
    }
  };
  readsOff(first, '');
  for (const m of body.matchAll(new RegExp(`(?:const|let|var)\\s*\\{([^}]*)\\}\\s*=\\s*${p}\\b`, 'g')))
    for (const part of m[1].split(',')) {
      const key = part.trim().split(':')[0].trim();
      if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) fields.add(key);
    }
  for (const m of body.matchAll(
    new RegExp(`(?:const|let|var)\\s+([A-Za-z_$][A-Za-z0-9_$]*)\\s*=\\s*${p}(?=\\s*[;,])`, 'g'),
  )) {
    hops.set(m[1], '');
    readsOff(m[1], '');
  }
  for (const m of body.matchAll(
    new RegExp(`(?:const|let|var)\\s+([A-Za-z_$][A-Za-z0-9_$]*)\\s*=\\s*${p}\\.([A-Za-z_$][A-Za-z0-9_$]*)`, 'g'),
  )) {
    if (body[m.index + m[0].length] === '(') {
      // x = <arg>.method(...) — a transformed whole, not a sub-object of the record
      hops.set(m[1], '');
      continue;
    }
    hops.set(m[1], `${m[2]}.`);
    readsOff(m[1], `${m[2]}.`);
  }
  for (const m of body.matchAll(
    /(?:const|let|var)?\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*(?<![=<>!])=(?![=>])\s*JSON\.parse\(/g,
  )) {
    hops.set(m[1], '');
    readsOff(m[1], '');
  }
  // loop and callback variables of the argument (or of a bound local): a door
  // that checks a collection reads its records through these
  const loopBind = (name, prefix) => {
    hops.set(name, prefix);
    readsOff(name, prefix);
  };
  for (const m of body.matchAll(
    new RegExp(
      `for\\s*\\(\\s*(?:const|let|var)\\s+([A-Za-z_$][A-Za-z0-9_$]*)\\s+of\\s+${p}(?:\\.([A-Za-z_$][A-Za-z0-9_$]*))?`,
      'g',
    ),
  ))
    loopBind(m[1], m[2] ? `${m[2]}.` : '');
  for (const m of body.matchAll(
    new RegExp(
      `\\b${p}(?:\\.([A-Za-z_$][A-Za-z0-9_$]*))?\\.(?:map|forEach|filter|find|some|every)\\(\\s*\\(?\\s*([A-Za-z_$][A-Za-z0-9_$]*)`,
      'g',
    ),
  ))
    loopBind(m[2], m[1] ? `${m[1]}.` : '');
  for (const local of [...hops.keys()])
    for (const m of body.matchAll(
      new RegExp(
        `for\\s*\\(\\s*(?:const|let|var)\\s+([A-Za-z_$][A-Za-z0-9_$]*)\\s+of\\s+${escapeRe(local)}(?:\\.([A-Za-z_$][A-Za-z0-9_$]*))?`,
        'g',
      ),
    ))
      loopBind(m[1], hops.get(local) + (m[2] ? `${m[2]}.` : ''));
  // derived locals: x = f(<the argument or a bound local>, ...) — the value is
  // carried onward (a hop may pass it), but its own reads are not the record's
  for (const m of body.matchAll(
    new RegExp(
      `(?:const|let|var)\\s+([A-Za-z_$][A-Za-z0-9_$]*)\\s*=\\s*(?:await\\s+)?[A-Za-z_$][A-Za-z0-9_$]*\\(`,
      'g',
    ),
  )) {
    const rest = body.slice(m.index + m[0].length);
    const closeAt = rest.indexOf(')');
    if (closeAt < 0) continue;
    const args = rest.slice(0, closeAt);
    if ([first, ...hops.keys()].some((n) => new RegExp(`\\b${escapeRe(n)}\\b`).test(args))) hops.set(m[1], '');
  }
  return { fields, hops };
}

/** A JSON data file's field names: top-level keys, or the first element's keys for an array. */
function jsonFields(text) {
  try {
    const data = JSON.parse(text);
    if (data && typeof data === 'object' && !Array.isArray(data)) return Object.keys(data);
    if (Array.isArray(data)) {
      const firstObj = data.find((x) => x && typeof x === 'object' && !Array.isArray(x));
      if (firstObj) return Object.keys(firstObj);
    }
  } catch {
    /* not parseable data — no fields from this source */
  }
  return [];
}

/**
 * Whether a JSON file is itself a record of the schema: its own stamp — a
 * top-level stamp field (schema / format / kind / id / version, the stamp
 * vocabulary) naming the schema. A top-level array of records is judged by its
 * first record element, the same element jsonFields reads. A file that carries
 * the schema only inside nested data is not itself a record of it.
 */
function isRecordFile(text, schema) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return false;
  }
  const stampOf = (o) =>
    o && typeof o === 'object' && !Array.isArray(o) ? (o.schema ?? o.format ?? o.kind ?? o.id ?? o.version) : undefined;
  if (Array.isArray(data)) {
    const firstObj = data.find((x) => x && typeof x === 'object' && !Array.isArray(x));
    return firstObj !== undefined && stampOf(firstObj) === schema;
  }
  return stampOf(data) === schema;
}

/** One record's fields, from the stated sources (see the header rules). */
function recordFields(idxEntry) {
  const names = new Set();
  const sources = [];
  const module = idxEntry.definingModule.module;
  const addSource = (kind, from, list) => {
    if (!list.length) return;
    for (const n of list) names.add(n);
    sources.push({ kind, module: from });
  };
  if (module.endsWith('.json')) {
    addSource('data-file', module, jsonFields(readRepo(module)));
  } else {
    const text = readRepo(module);
    const objects = stampedObjects(text, idxEntry.schema);
    if (objects.length) {
      const withFields = objects.map((obj) => /fields\s*:\s*\[([\s\S]*?)\]/.exec(obj)).find((m) => m !== null);
      if (withFields) {
        const list = [...withFields[1].matchAll(/'([^']+)'|"([^"]+)"/g)].map((m) => m[1] ?? m[2]);
        addSource('catalogue-fields', module, list);
      } else {
        const keys = new Set();
        for (const obj of objects) for (const k of objectKeys(obj)) keys.add(k);
        addSource('stamped-literal', module, [...keys]);
      }
    }
    // a name catalogue: a module-level string-array const named *_NAMES or
    // *_FIELDS is the record's field list where the record itself is positional
    // (the feature vector: its fields are the catalogue's names, in order)
    if (!sources.some((s) => s.kind === 'catalogue-fields')) {
      const cat = new RegExp(
        `(?:export\\s+)?(?:const|let|var)\\s+[A-Za-z0-9_$]*_(?:NAMES|FIELDS)\\s*=\\s*(?:Object\\.freeze\\s*\\(\\s*)?\\[([\\s\\S]*?)\\]`,
      ).exec(stripComments(text));
      if (cat) {
        const list = [...cat[1].matchAll(/'([^']+)'|"([^"]+)"/g)].map((m) => m[1] ?? m[2]);
        addSource('catalogue-fields', module, list);
      }
    }
    const doorNames = new Set();
    // walk a body, then follow its calls — the argument (or a local carrying it)
    // passed first into another function the same module defines — two hops deep
    const walkDoorModule = (doorModule, doorExports) => {
      const doorText = readRepo(doorModule);
      const moduleNames = new Set();
      const visited = new Set(doorExports);
      const walkBody = (rawBody, params, paramKeys, prefix, depth) => {
        const body = blankStrings(rawBody);
        const { fields, hops } = bodyReads(body, params, paramKeys);
        for (const f of fields) moduleNames.add(prefix + f);
        if (depth >= 2) return;
        for (const m of body.matchAll(
          /(^|[^\w$.])([A-Za-z_$][A-Za-z0-9_$]*)\(\s*([A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)?)?/g,
        )) {
          const callee = m[2];
          const argExpr = m[3];
          if (!callee || !argExpr || visited.has(callee)) continue;
          const [head, tail] = argExpr.split('.');
          let hopPrefix = null;
          if (params && head === params[0]) hopPrefix = tail ? `${tail}.` : '';
          else if (hops.has(head)) hopPrefix = hops.get(head) + (tail ? `${tail}.` : '');
          if (hopPrefix === null) continue;
          const calleeSig = exportSignature(doorText, callee);
          if (!calleeSig.body) continue;
          visited.add(callee);
          walkBody(calleeSig.body, calleeSig.params, calleeSig.paramKeys, prefix + hopPrefix, depth + 1);
        }
      };
      for (const name of doorExports) {
        const sig = exportSignature(doorText, name);
        if (sig.body) walkBody(sig.body, sig.params, sig.paramKeys, '', 0);
      }
      addSource('door', doorModule, [...moduleNames]);
      for (const f of moduleNames) doorNames.add(f);
    };
    if (idxEntry.validator?.module === module) walkDoorModule(module, idxEntry.validator.exports);
    // cross-module doors the index pins (the voice record's validating door lives
    // in the contract module, not in the module the index names as defining it)
    if (idxEntry.validator?.also)
      for (const extra of idxEntry.validator.also) walkDoorModule(extra.module, [extra.export]);
  }
  for (const file of idxEntry.appearsIn) {
    // a data file counts as a field source only when it IS a record of the
    // schema — its own top-level stamp names it. A file that merely contains
    // the schema inside nested data (a fixture's expected decodes, an example)
    // is a container about records, not a record, and a contract manifest
    // ABOUT a record is not the record's data either.
    if (
      file.endsWith('.json') &&
      !file.endsWith('.manifest.json') &&
      file !== module &&
      isRecordFile(readRepo(file), idxEntry.schema)
    )
      addSource('data-file', file, jsonFields(readRepo(file)));
  }
  if (!names.size) return null;
  return { names: [...names].sort(), sources };
}

// ── era derivation ────────────────────────────────────────────────────────────────────────────

/** Whether a file's comment-stripped source carries the schema in a stamp position. */
function stampsSchema(text, schema, name, version) {
  const src = stripComments(text);
  const lit = escapeRe(schema);
  if (new RegExp(`(?:export\\s+const|const|export\\s+let|let|var)\\s+[A-Za-z0-9_$]+\\s*=\\s*['"]${lit}['"]`).test(src))
    return true;
  if (new RegExp(`^[A-Z0-9_]+\\s*=\\s*"${lit}"`, 'm').test(src)) return true;
  if (new RegExp(`['"]?(?:id|schema|format|kind|version)['"]?\\s*:\\s*['"]${lit}['"]`).test(src)) return true;
  if (new RegExp(`(?:export\\s+const|const|export\\s+let|let|var)\\s+[A-Za-z0-9_$]+\\s*=\\s*['"]${lit}\\.`).test(src))
    return true;
  // composition: a const equal to the name part + a VERSION-named const equal to the version
  const nameConst = new RegExp(
    `(?:export\\s+const|const|export\\s+let|let|var)\\s+[A-Za-z0-9_$]+\\s*=\\s*['"]${escapeRe(name)}['"]`,
  );
  const versionConst = new RegExp(
    `(?:export\\s+const|const|export\\s+let|let|var)\\s+[A-Za-z0-9_$]*VERSION[A-Za-z0-9_$]*\\s*=\\s*${version}\\b`,
    'i',
  );
  return nameConst.test(src) && versionConst.test(src);
}

/** Whether a file's comment-stripped source recognises the schema literal at a door. */
function recognisesSchema(text, schema) {
  const src = stripComments(text);
  const lit = escapeRe(schema);
  return (
    new RegExp(`(?:===|!==|==|!=)\\s*['"]${lit}['"]`).test(src) ||
    new RegExp(`['"]${lit}['"]\\s*(?:===|!==|==|!=)`).test(src) ||
    new RegExp(`case\\s+['"]${lit}['"]`).test(src)
  );
}

const ERA_NOTES = {
  written:
    'code stamps this schema today: the files under producedBy carry it in a stamp position (a const assignment, an object field, a prefix const, or a name + version composition)',
  'load-only':
    'no code stamps this schema, but code still recognises the literal at a door (producedBy is empty; recognizedBy names where) — load-only, stated as derived, never assumed',
  'declared-only':
    'no code stamps this schema and no code compares for it: it survives as data or declaration — stated as derived, never assumed',
};

function recordEra(idxEntry) {
  const producedBy = [];
  const recognizedBy = [];
  // the defining module is checked first: a module that composes its schema from
  // name + version constants never carries the literal, so the index's appearance
  // list alone would miss its stamp
  const files = [
    idxEntry.definingModule.module,
    ...idxEntry.appearsIn.filter((f) => f !== idxEntry.definingModule.module),
  ];
  for (const file of files) {
    const text = readRepo(file);
    if (stampsSchema(text, idxEntry.schema, idxEntry.name, idxEntry.version)) producedBy.push(file);
    if (recognisesSchema(text, idxEntry.schema)) recognizedBy.push(file);
  }
  const state = producedBy.length ? 'written' : recognizedBy.length ? 'load-only' : 'declared-only';
  return { state, producedBy, recognizedBy, note: ERA_NOTES[state] };
}

// ── per-record entry ──────────────────────────────────────────────────────────────────────────

const startsWithAny = (name, prefixes) => prefixes.some((p) => name.startsWith(p));

function recordEntry(idxEntry, group) {
  const module = idxEntry.definingModule.module;
  const isData = module.endsWith('.json');
  const exportsList = isData ? [] : moduleExports(readRepo(module)).map((e) => e.name);
  const doorExports = idxEntry.validator ? idxEntry.validator.exports : [];
  const doorSet = new Set(doorExports);
  const query = [];
  const act = [];
  const otherExports = [];
  for (const name of exportsList) {
    const isDoor = doorSet.has(name);
    if (isDoor && startsWithAny(name, DOOR_READ_PREFIXES)) {
      const sig = exportSignature(readRepo(module), name);
      query.push({ source: { module, export: name }, params: sig.params, door: true });
    } else if (isDoor) {
      // the door itself is stated under door, not re-listed as a path
    } else if (startsWithAny(name, READ_PREFIXES)) {
      const sig = exportSignature(readRepo(module), name);
      query.push({ source: { module, export: name }, params: sig.params });
    } else if (startsWithAny(name, WRITE_PREFIXES)) {
      const sig = exportSignature(readRepo(module), name);
      act.push({ source: { module, export: name }, params: sig.params });
    } else otherExports.push(name);
  }
  const fields = recordFields(idxEntry);
  return {
    schema: idxEntry.schema,
    name: idxEntry.name,
    version: idxEntry.version,
    group,
    definingModule: idxEntry.definingModule,
    door: idxEntry.validator,
    ...(idxEntry.validator ? {} : { doorNote: idxEntry.validatorNote }),
    fields,
    ...(fields
      ? {}
      : {
          fieldsNote:
            "no field set is derivable from the defining module's door, a stamped literal, or a data file — stated as-is",
        }),
    query,
    ...(query.length
      ? {}
      : {
          queryNote: 'the defining module exports no read-shaped path under the stated vocabulary — stated as-is',
        }),
    act,
    ...(act.length
      ? {}
      : {
          actNote: 'the defining module exports no write-shaped path under the stated vocabulary — stated as-is',
        }),
    otherExports,
    era: recordEra(idxEntry),
    verify: { selfchecks: idxEntry.selfchecks },
    ...(idxEntry.selfchecks.length ? {} : { verifyNote: idxEntry.selfcheckNote }),
    appearsIn: idxEntry.appearsIn,
    dataFiles: idxEntry.appearsIn.filter((f) => f.endsWith('.json')),
  };
}

// ── generation ────────────────────────────────────────────────────────────────────────────────

/** The per-record contracts as data, generated from the index + the records' own code. Deterministic. */
export function buildRecordContracts() {
  const index = buildRecordIndex();
  const groupOf = {};
  for (const g of RECORD_GROUPS) for (const f of g.families) groupOf[f] = g.id;
  const records = [];
  const deferred = [];
  for (const idxEntry of index.discover.records) {
    if (DEFERRED_FAMILIES.includes(idxEntry.name)) {
      deferred.push({
        schema: idxEntry.schema,
        name: idxEntry.name,
        version: idxEntry.version,
        definingModule: idxEntry.definingModule,
        reason: DEFERRED_REASON,
      });
      continue;
    }
    const group = groupOf[idxEntry.name];
    if (!group) throw new Error(`no group for family ${idxEntry.name}: extend RECORD_GROUPS or DEFERRED_FAMILIES`);
    records.push(recordEntry(idxEntry, group));
  }
  const subSurfaces = RECORD_GROUPS.map((g) => ({
    id: g.id,
    families: g.families.filter((f) => records.some((r) => r.name === f)),
    records: records.filter((r) => r.group === g.id).map((r) => r.schema),
  })).filter((g) => g.records.length);
  return {
    format: SURFACE_CONTRACT_FORMAT,
    surface: {
      id: RECORD_CONTRACTS_SURFACE_ID,
      version: RECORD_CONTRACTS_SCHEMA,
      descriptionOnly: true,
      effect:
        'none — a manifest states what a surface can do and grants nothing; acting follows the standing authority rules (#2444 ruling 3)',
    },
    discover: {
      capabilities: ['records.list', 'record.entry', 'record.fields', 'record.paths'],
      commands: ['regenerate-records'],
      subSurfaces,
      sources: {
        index: {
          module: 'scripts/kcRecordIndex.mjs',
          contract: 'scripts/kcRecordIndex.manifest.json',
          note: "the step-5 index is this contract's input: each entry's schema, defining module, door and selfchecks are the index's, carried verbatim; this contract adds the fields, the load/save paths and the era, derived from each record's own code by the rules stated under derivation",
        },
        derivation: {
          door: "the index's validator entry, verbatim — the defining module's exported door-vocabulary names, plus any cross-module door the index pins",
          fields:
            "extracted from the defining module: a stamped literal's declared fields array, else the stamped literal's own keys, else the properties the door functions read off their record argument (nested reads, parsed payloads, and same-module calls followed two hops), else the top-level keys of a JSON file that is itself a record of the schema (its own top-level stamp names it — a file merely containing the schema inside nested data is a container about records, not a record); the entry names its sources, and states the absence where no source yields a field",
          paths:
            'the defining module’s exported names classified by the stated verb vocabulary (read-shaped → query, write-shaped → act, the rest → otherExports); a door export with a read-shaped name is a query path too, flagged as the door',
          era: 'written when a scanned file carries the schema in a stamp position (const assignment, object field, prefix const, or name + version composition), load-only when nothing stamps it but code still compares for the literal, declared-only otherwise — read in comment-stripped source, so prose-only survivals are never misread as written',
          group:
            "the inventory's §3.3 grouping, extended by two groups for the families §3.3 does not name; the map is a stated constant of the generator, pinned by the drift selfcheck",
        },
      },
      records,
      deferred,
    },
    query: [
      {
        id: 'records.list',
        source: 'this contract (discover.records), generated from the record index and each record’s own code',
        note: 'every entered record: its door, its fields where derivable, its load/save paths in code, its era, and its verifying suites — with absences stated in the entry itself rather than filled in',
        output: {
          type: 'array',
          description: 'one entry per entered record, sorted by schema string',
          items: { type: 'object' },
        },
      },
      {
        id: 'record.entry',
        source: 'this contract (discover.records), by schema string',
        note: 'one record’s full contract entry: the index mapping (schema → module → validator → selfcheck) plus the fields, paths and era this slice derives from the record’s own code',
        output: { type: 'object', description: 'the entry for the named schema' },
      },
      {
        id: 'record.fields',
        source: 'this contract (discover.records), by schema string',
        note: 'one record’s field names and the sources they were extracted from — the validator-and-door extraction the inventory’s §1.3 pattern names; null in the entry, with the absence stated, where no source yields a field set',
        output: {
          type: 'object',
          description: 'the entry’s fields object ({ names, sources }), or null with a fieldsNote',
        },
      },
      {
        id: 'record.paths',
        source: 'this contract (discover.records), by schema string',
        note: 'one record’s load/save paths in code: the query and act lists of its entry — exported names of the defining module, classified by the stated verb vocabulary, each with the parameter names its own signature declares',
        output: {
          type: 'object',
          description: 'the entry’s query and act lists ({ source, params } items)',
        },
      },
    ],
    act: [
      {
        id: 'regenerate-records',
        description:
          'regenerate these per-record contracts from the index and the records’ own code: re-derive every entry and rewrite the committed contract file. This is the contract’s only verb of its own, and it is a tooling verb — the per-record act lists are descriptions of verbs the records’ own modules already expose, not wiring added here',
        via: 'node scripts/writeKcRecordContracts.mjs (from app/)',
        command: 'node scripts/writeKcRecordContracts.mjs',
        input: { type: 'object', properties: {}, required: [] },
        output: {
          type: 'object',
          description: 'the process result: an exit code and the streamed output',
          properties: {
            exitCode: { type: 'integer', description: '0 = the contract file was rewritten from a fresh derivation' },
            stdout: { type: 'string', description: 'the writer’s own line, naming the file and its size' },
            stderr: { type: 'string' },
          },
          required: ['exitCode'],
        },
        failureModes: [
          'an indexed family with no group and no deferral, a defining module that disappears, or a data file that cannot be read throws and nothing is written — generation fails loudly, never with partial contracts',
        ],
      },
    ],
    verify: [
      {
        id: 'drift',
        source: { module: 'scripts/kcRecordContracts.selfcheck.mjs' },
        note: 'the drift pin (#2444 ruling 4): the committed contract is byte-identical to a fresh generation, and every derived fact (exports, classification, fields, era, groups) is re-derived independently in the suite — a record change, a moved door or a new family without regeneration fails the build here',
      },
      {
        id: 'index-pin',
        source: { module: 'scripts/kcRecordIndex.selfcheck.mjs' },
        note: "the input's own pin: the index this contract is generated from is itself byte-identical to a fresh scan, so the entries rest on a verified census, not a stale one",
      },
      {
        id: 'per-record-selfchecks',
        source: 'the registered suites named in each entry’s verify.selfchecks',
        note: 'each record’s own proof, where one exists: the entry names the suites; the suites themselves are the readback, run through app/selfcheck.manifest like every other suite',
      },
    ],
  };
}

/** The canonical bytes of the contract file: regeneration is byte-identical or it is drift. */
export const serializeRecordContracts = () => `${JSON.stringify(buildRecordContracts(), null, 2)}\n`;
