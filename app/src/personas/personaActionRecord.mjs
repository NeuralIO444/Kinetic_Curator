// personas/personaActionRecord.mjs — #2362 slice 1 (the spec's ruling 3): the attributed action record.
//
// THE GAP THIS CLOSES. The per-persona heads (the parent issue (2362) stays open) train on the directors'
// own moves — and a 2026-11-29 live check found the moves were recorded NOWHERE durable: the take carried
// the deal's inputs and a few persona-adjacent sections (the davis shift log, the mind conduct log), but no
// single record of WHICH persona changed WHICH stage parameter from WHAT to WHAT. This module is that
// record. It is the precondition slice: records only — no head reads it yet, nothing scores from it, and
// no persona's behaviour changes because it exists.
//
// THE LAW (the treatments section's precedent): the record is ACCOUNTABILITY, never authority. Playback
// never consults it; the resolver never reads it; a take in which no persona adjustment executed carries
// NO section at all (the recorder finishes undefined), so such a take is byte-identical to one recorded
// before this module existed.
//
// WHAT COUNTS AS AN ADJUSTMENT. A persona changing a value that already stands (or a default that would
// stand): LOIS's cut re-dealing a judged hand (the layout parameters move key by key), LOIS's review
// ladder repairing a standing landing (the review transform, a re-deal, a cut), DAVIS's birth shifts
// (a moth's traits off their defaults), DAVIS's conducting landing on a standing route or mark parameter.
// A fresh deal or pick CREATES the standing value — generation, not adjustment — and already rides the
// take's input log verbatim, so it is not double-recorded here.
//
// THE SHAPE. Rows are [frame, persona, parameter, before, after, context?], frames non-decreasing, values scalars
// only (finite number, bounded string, boolean, null) — the same compact-row discipline as the band and
// mind records. before/after are the values standing immediately around the act: for a parameter that
// appears, before is null; for one that is removed (a cut poem, a removed route), after is null.
//
// THE TAP. The executing sites call notePersonaAction; with no tap installed (no take recording) the
// note is a no-op and costs the act nothing. The take's section factory installs the tap; a throwing or
// malformed note is dropped, never fatal to the act it describes (the recorders' standing discipline).

import { LOIS_ADJUST_CONTEXT_NUMERICS, DAVIS_ADJUST_CONTEXT_NUMERICS } from '../curator/personaAdjustFeatures.mjs';

// v2 (#2362 slice 3): a row MAY carry a sixth element — the stage CONTEXT the persona judged under, the numerics the
// per-persona heads' rows expect (personaAdjustFeatures.mjs). v1 rows (five elements) stay lawful: the context is optional
// everywhere, and a row with no honest reading simply has none (absence is one consistent fact on both sides).
export const PERSONA_ACTION_RECORD_VERSION = 2;
export const PERSONA_ACTION_MAX = 20000;
export const PERSONA_ACTION_PERSONAS = ['lois', 'davis'];

const PARAM_MAX = 96;
const STRING_MAX = 64;

let tap = null;
let contextProvider = null;

/** Install (or clear, with null) the stage-context provider: persona → { key: number } read at the moment an adjustment lands. */
export function setPersonaContextProvider(fn) {
  contextProvider = typeof fn === 'function' ? fn : null;
}

// DOMAIN LAW (ruling 5) at the record: a persona's context carries ONLY its own universe's keys, finite, rounded like the
// values. Anything else is dropped; an empty result is no context.
const contextKeys = (persona) =>
  persona === 'lois' ? LOIS_ADJUST_CONTEXT_NUMERICS : persona === 'davis' ? DAVIS_ADJUST_CONTEXT_NUMERICS : [];
function recordContext(persona, ctx) {
  if (!ctx || typeof ctx !== 'object' || Array.isArray(ctx)) return undefined;
  const out = {};
  for (const k of contextKeys(persona))
    if (typeof ctx[k] === 'number' && Number.isFinite(ctx[k])) out[k] = Math.round(ctx[k] * 1e6) / 1e6;
  return Object.keys(out).length ? out : undefined;
}
function isRecordContext(persona, ctx) {
  if (!ctx || typeof ctx !== 'object' || Array.isArray(ctx)) return false;
  const keys = Object.keys(ctx);
  if (!keys.length) return false;
  const allowed = contextKeys(persona);
  return keys.every((k) => allowed.includes(k) && typeof ctx[k] === 'number' && Number.isFinite(ctx[k]));
}

/** Install (or clear, with null) the single action tap — the take's recorder, in practice. */
export function setPersonaActionTap(fn) {
  tap = typeof fn === 'function' ? fn : null;
}

// Record-time value discipline: coerce what a row may carry, or reject the row. Numbers are rounded to
// 6 places (the shift log's discipline) so float noise never enters the record; strings are truncated
// to the bound; anything else (objects, arrays, undefined, NaN) is not a parameter value and drops.
function recordValue(v) {
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : undefined;
  if (typeof v === 'string') return v.slice(0, STRING_MAX);
  return undefined;
}

// Check-time value discipline: strict — a stored row must already be inside the bounds.
function isRecordValue(v) {
  if (v === null || typeof v === 'boolean') return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'string') return v.length <= STRING_MAX;
  return false;
}

// One action → one row, or null when the action is not a recordable adjustment: unknown persona, no
// parameter name, a non-scalar side, or before === after after cleaning (no change is no adjustment).
function rowOf(action, frame) {
  if (!action || typeof action !== 'object') return null;
  const { persona, parameter } = action;
  if (!PERSONA_ACTION_PERSONAS.includes(persona)) return null;
  if (typeof parameter !== 'string' || parameter.length === 0) return null;
  const before = recordValue(action.before);
  const after = recordValue(action.after);
  if (before === undefined || after === undefined) return null;
  if (before === after) return null;
  const row = [frame, persona, parameter.slice(0, PARAM_MAX), before, after];
  const context = recordContext(persona, action.context);
  if (context) row.push(context);
  return row;
}

/**
 * Note one executed persona adjustment. Called by the executing sites themselves, at the moment the
 * adjustment lands — never reconstructed later. No tap installed: a no-op. Never throws.
 */
export function notePersonaAction(action) {
  if (!tap) return;
  if (!rowOf(action, 0)) return; // not a recordable adjustment: the tap never sees it
  try {
    // the context is read at the moment the act lands; an action that already carries one keeps it
    const context = action.context === undefined && contextProvider ? contextProvider(action.persona) : action.context;
    tap(context === undefined ? action : { ...action, context });
  } catch {
    /* the record never breaks the act it describes */
  }
}

/**
 * The take-side recorder. update(action) is what the tap feeds; finish() returns the section
 * ({ version, actions }) or undefined when nothing was noted — the section is then ABSENT from the
 * take file, keeping an adjustment-free take byte-identical (performanceCapture drops undefined).
 */
export function createPersonaActionRecorder({ getFrame = () => 0 } = {}) {
  const rows = [];
  return {
    update(action) {
      if (rows.length >= PERSONA_ACTION_MAX) return;
      const row = rowOf(action, getFrame() | 0);
      if (row) rows.push(row);
    },
    finish() {
      if (!rows.length) return undefined;
      return {
        version: PERSONA_ACTION_RECORD_VERSION,
        actions: rows.map((r) => (r.length === 6 ? [...r.slice(0, 5), { ...r[5] }] : r.slice())),
      };
    },
    get size() {
      return rows.length;
    },
  };
}

/**
 * Fail-closed shape check, in the sibling records' form: returns the section when it is well formed,
 * null for anything else (absent included — an old take, or one no persona adjustment touched, is
 * lawful). Playback never consults this section; the check exists so tooling and the future label
 * join can trust what they read.
 */
export function checkPersonaActionRecord(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  if ((r.version !== 1 && r.version !== PERSONA_ACTION_RECORD_VERSION) || !Array.isArray(r.actions)) return null;
  if (r.actions.length > PERSONA_ACTION_MAX) return null;
  let last = 0;
  for (const row of r.actions) {
    if (!Array.isArray(row) || row.length < 5 || row.length > (r.version === 1 ? 5 : 6)) return null;
    const [frame, persona, parameter, before, after, context] = row;
    if (!Number.isInteger(frame) || frame < last) return null;
    if (!PERSONA_ACTION_PERSONAS.includes(persona)) return null;
    if (typeof parameter !== 'string' || parameter.length === 0 || parameter.length > PARAM_MAX) return null;
    if (!isRecordValue(before) || !isRecordValue(after)) return null;
    if (row.length === 6 && !isRecordContext(persona, context)) return null;
    last = frame;
  }
  return r;
}
