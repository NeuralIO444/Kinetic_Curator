// tasteHead — #762: the app side of Taste v1. Pure (no store, no DOM).
//
// studio/curator.py trains a probe over SigLIP embeddings (the real taste) and
// distils it into a small linear HEAD over the named recipe features (#759).
// The browser can't embed, and CURATE scores recipes it never renders, so the
// head is what runs here: score = bias + Σ weights[term] + Σ num[k]·x[k].
//
// XGBoost T1: the probe has a second student — a tree-ensemble head
// (head.kind 'xgboost-trees', distilled by curator.py --xgb). Same file, same
// trust boundary, same scorer contracts; validateTaste dispatches on the
// kind and scoreLayout walks the trees into a keep-probability. The linear
// head is unchanged: a file with no kind (or kind 'linear') validates and
// scores exactly as it always has.
//
// The term rule MUST match studio/curator.py `feature_terms` — both sides assert
// app/src/curator/tasteTerms.fixture.json.
import { recipeFeatures, FEATURES_VERSION } from './recipeFeatures.js';
import { contentKindOfNumeric, sceneInputs, keptScene } from './contentFeatures.mjs';
import { MATH_EFFECT_DEFS } from '../fx/mathFilters.js';
import { FX_EFFECT_DEFS } from '../fx/fxFilters.js';
import { validateChapterMemory } from './chapterMemory.mjs';
import { decisionFeatureNames, DECISION_FEATURES_VERSION, PERSONA_DECISION_KINDS } from './decisionFeatures.mjs';
import { validateRelationsSection } from '../personas/chemistry.mjs';
import { queenTimingFeatureNames, QUEEN_TIMING_FEATURES_VERSION } from './queenTimingFeatures.mjs';
import { voiceFeatureNames, VOICE_FEATURES_VERSION } from './voiceFeatures.mjs';
import {
  KDEAL_FEATURES_VERSION,
  KDEAL_STRATA,
  creatureFeatureNames,
  constructFeatureNames,
  creatureFeatures,
  constructFeatures,
} from './kDealFeatures.mjs';
import { POEMFIT_FEATURES_VERSION, poemFitFeatureNames, poemFitFeatures } from './poemFitFeatures.mjs';
import {
  PERSONA_ADJUST_FEATURES_VERSION,
  PERSONA_ADJUST_IDS,
  loisAdjustFeatureNames,
  davisAdjustFeatureNames,
  personaAdjustFeatures,
  personaAdjustCanScore,
} from './personaAdjustFeatures.mjs';

export const TASTE_KIND = 'kc-taste';
export const TASTE_VERSION = 1;
/** Below this the head can't reproduce the taste; live curation stays on the persona scorer. */
export const HEAD_MIN_FIDELITY = 0.3;
const MAX_TERMS = 4000;
const TERM_SKIP = new Set(['v', 'cast', 'castSize', 'num']);

/** XGBoost T1 — the tree-ensemble head kind and its artifact bounds (spec §3:
 * a taste file is an artifact, not a program bundle). */
export const XGB_HEAD_KIND = 'xgboost-trees';
const XGB_OBJECTIVE = 'binary:logistic';
const MAX_TREES = 512;
const MAX_TREE_DEPTH = 6;
const MAX_TREE_NODES = 20000;
/** Keys a tree never splits on: the term-rule skips, plus the array-valued
 * castCategories (an equality node tests one scalar, not a set). */
const TREE_FEATURE_SKIP = new Set([...TERM_SKIP, 'castCategories']);

/**
 * The feature names a tree head may declare, in binding order: the scalar
 * recipe keys the scoring path produces (recipeFeatures({ layoutParams }) —
 * palette/cast are constant across a CURATE press), then `num.<key>` for
 * each numeric. The trainer binds its columns to exactly this universe;
 * anything outside it is a file the app cannot score honestly.
 */
export function treeFeatureNames() {
  const sample = recipeFeatures();
  const cats = Object.keys(sample).filter((k) => !TREE_FEATURE_SKIP.has(k) && k !== 'num');
  return [...cats, ...Object.keys(sample.num).map((k) => `num.${k}`)];
}

/** The ONE term rule (mirrors curator.py feature_terms). */
export function featureTerms(features) {
  const out = [];
  for (const [k, v] of Object.entries(features || {})) {
    if (TERM_SKIP.has(k) || v === null || v === undefined) continue;
    for (const x of Array.isArray(v) ? v : [v]) {
      if (x === null || x === undefined) continue;
      out.push(`${k}=${x === true ? 'true' : x === false ? 'false' : String(x)}`);
    }
  }
  return out;
}

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

// #2437 — a Spearman score's float error can land a hair outside [-1, 1] (observed:
// 1.0000000000000002 from a perfectly separating head). On read, a finite score within
// float error of the bound clamps to the bound instead of rejecting, so an over-range
// stamp can never neutralize a whole section (Matt's ruling, 2026-11-21: clamp at both
// ends — the trainer never stamps outside [0, 1], the app clamps on read as backstop).
// Grossly out-of-range values are corruption, not float error, and still reject.
const SCORE_EPSILON = 1e-9;
const clampedScore = (v) => (Math.abs(v) <= 1 ? v : Math.abs(v) <= 1 + SCORE_EPSILON ? Math.sign(v) : v);

/**
 * Validate a taste.json (a trust boundary: it comes from a file). Returns
 * { ok: true, taste } with ONLY what the app needs (the probe's 1152 weights
 * are dropped — the browser never uses them), or { ok: false, error }.
 */
export function validateTaste(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'not a taste file' };
  if (raw.kind !== TASTE_KIND) return { ok: false, error: 'not a taste file (kind)' };
  if (raw.version !== TASTE_VERSION)
    return { ok: false, error: `taste v${raw.version} — this app reads v${TASTE_VERSION}` };
  if (raw.featuresVersion !== FEATURES_VERSION) {
    return {
      ok: false,
      error: `taste was trained on features v${raw.featuresVersion}, app has v${FEATURES_VERSION} — retrain on a fresh pool`,
    };
  }
  const h = raw.head;
  if (!h || typeof h !== 'object') return { ok: false, error: 'taste has no head — train with --features' };
  const numKeys = Object.keys(recipeFeatures().num);
  let head;
  if (h.kind === XGB_HEAD_KIND) {
    const treeHead = validateTreeHead(h);
    if (!treeHead.ok) return treeHead;
    head = treeHead.head;
  } else if (h.kind != null && h.kind !== 'linear') {
    return { ok: false, error: `unknown taste head kind: ${String(h.kind)}` };
  } else {
    const terms = h.terms && typeof h.terms === 'object' ? h.terms : null;
    if (!terms || Object.keys(terms).length > MAX_TERMS)
      return { ok: false, error: 'taste head terms missing or too large' };
    const num = h.num && typeof h.num === 'object' ? h.num : {};
    for (const [k, w] of Object.entries(terms))
      if (typeof k !== 'string' || !finite(w)) return { ok: false, error: `bad head weight: ${k}` };
    for (const [k, w] of Object.entries(num))
      if (!numKeys.includes(k) || !finite(w)) return { ok: false, error: `bad head numeric: ${k}` };
    if (!finite(h.bias) || !finite(h.fidelity) || h.fidelity < -1 || h.fidelity > 1)
      return { ok: false, error: 'bad head bias/fidelity' };
    head = { terms: { ...terms }, num: { ...num }, bias: h.bias, fidelity: h.fidelity, fitOn: Number(h.fitOn) || 0 };
  }
  const labels = raw.labels && typeof raw.labels === 'object' ? raw.labels : {};
  const taste = {
    kind: TASTE_KIND,
    version: TASTE_VERSION,
    featuresVersion: FEATURES_VERSION,
    model: String(raw.model || ''),
    dims: Number(raw.dims) || 0,
    trainedAt: String(raw.trainedAt || ''),
    labels: { likes: Number(labels.likes) || 0, passes: Number(labels.passes) || 0 },
    head,
  };
  // #954 — optional second head. Absent until the boldness probe has trained.
  // Probe weights stay on disk in taste.json; the browser only keeps the head.
  if (raw.lois != null) {
    const loisHead = validateHead(raw.lois.head, numKeys);
    if (!loisHead.ok) return { ok: false, error: `boldness head: ${loisHead.error}` };
    const ll = raw.lois.labels && typeof raw.lois.labels === 'object' ? raw.lois.labels : {};
    taste.lois = {
      labels: { favorites: Number(ll.favorites) || 0, keeps: Number(ll.keeps) || 0 },
      head: loisHead.head,
    };
  }
  // #1140 — optional third head (inclination). Absent until trained, and an
  // unreadable section neutralizes her without touching the other heads: a
  // bad lois section still refuses (everything stands on it); a bad queen
  // section only means she stays neutral. Never a refusal — her absence must
  // never break the heads that exist.
  if (raw.queen != null) {
    const queenHead = validateHead(raw.queen.head, numKeys);
    if (queenHead.ok) {
      const ql = raw.queen.labels && typeof raw.queen.labels === 'object' ? raw.queen.labels : {};
      const labels = {};
      for (const [k, v] of Object.entries(ql)) {
        if (Object.keys(labels).length >= 32) break;
        if (typeof k === 'string' && finite(v)) labels[k] = v;
      }
      taste.queen = { labels, head: queenHead.head };
    }
  }
  // #1858 — optional chapters extension (BOOK S5): the per-chapter keep/pass
  // histograms the trainer distils from the ledgers. Same law as the queen
  // section above: an unreadable one neutralizes the chapter lean without
  // touching the heads — a garbled memory must never break the taste that
  // exists. Absent (every pre-S5 file) stays absent, and the walk runs on
  // novelty alone exactly as it did.
  if (raw.chapters != null) {
    const cm = validateChapterMemory(raw.chapters);
    if (cm) taste.chapters = cm;
  }
  // Persona Adapters A1 (#2394) — the optional personas section: one tree head per persona per
  // decision kind, trained on Matt's labeled turns (A0/A2). Same law as the queen and chapters
  // sections above, NOT the lois law: personas are additive learning layered over a working
  // instrument, so an unreadable section neutralizes — the personas stay on rules and the taste
  // that exists is untouched. (Curation stands on the lois head; nothing stands on a persona head
  // that has not earned in.) Absent (every pre-A1 file) stays absent, and a taste with no personas
  // section validates to exactly the object it always did.
  if (raw.personas != null) {
    const personas = validatePersonasSection(raw.personas);
    if (personas) taste.personas = personas;
  }
  // Persona Adapters A5 (#2398) — the optional relations section: the learned chemistry offsets
  // ({ "answerer->caller": offset }) the nightly recomputes from the labeled trades. Same law as
  // the personas section: additive learning over a working instrument, so an unreadable section
  // neutralizes and the taste stands. Absent (every pre-A5 file) stays absent.
  if (raw.relations != null) {
    const relations = validateRelationsSection(raw.relations);
    if (relations) taste.relations = relations;
  }
  // Persona Adapters A6 (#2399) — the optional queenTiming section: her timing-inclination head,
  // a single entry in its own section (she holds no personas entry, by law). Same neutralization
  // law as the sections above. Absent (every pre-A6 file) stays absent.
  if (raw.queenTiming != null) {
    const queenTiming = validateQueenTimingSection(raw.queenTiming);
    if (queenTiming) taste.queenTiming = queenTiming;
  }
  // Persona Adapters A7 (#2400) — the optional voice section: one line-chooser head per horn,
  // in its own section (the horns hold personas entries for their DECISIONS; their voice is a
  // separate artifact under separate rulings). Same neutralization law as the sections above.
  // Absent (every pre-A7 file) stays absent.
  if (raw.voice != null) {
    const voice = validateVoiceSection(raw.voice);
    if (voice) taste.voice = voice;
  }
  // #2551 — the optional kdeal section: one ordering head per stage-K deal stratum (creature,
  // construct), trained offline on Matt's keep/cut calls on dealt candidates. Same neutralization
  // law as the personas and voice sections: additive learning over a working instrument, so an
  // unreadable section neutralizes — the deal runs unordered, exactly as it did before the
  // section existed. Absent (every pre-#2551 file, and every file until a head is trained) stays
  // absent, and a taste with no kdeal section validates to exactly the object it always did.
  if (raw.kdeal != null) {
    const kdeal = validateKDealSection(raw.kdeal);
    if (kdeal) taste.kdeal = kdeal;
  }
  // #2570 — the optional poemfit section: the poem-fit head for the standing poem's critical
  // pass (#2151), a single entry in its own section. Same neutralization law as the kdeal
  // section above: additive learning over a working instrument, so an unreadable section
  // neutralizes — the register heuristic stays in charge, exactly as it is today. Absent
  // (every pre-#2570 file, and every file until a head earns in) stays absent.
  if (raw.poemfit != null) {
    const poemfit = validatePoemFitSection(raw.poemfit);
    if (poemfit) taste.poemfit = poemfit;
  }
  // #2362 slice 2 — the optional adjust section: one stage-adjustment head per director
  // (LOIS, DAVIS), each bound to its own feature universe (ruling 5's domain law). Same
  // neutralization law as the kdeal and poemfit sections: additive learning over a working
  // instrument, so an unreadable section neutralizes — both personas work their adjustments
  // in rules order, exactly as they do today. Absent (every pre-#2362-slice-2 file, and
  // every file until a head is trained) stays absent, and a taste with no adjust section
  // validates to exactly the object it always did.
  if (raw.adjust != null) {
    const adjust = validateAdjustSection(raw.adjust);
    if (adjust) taste.adjust = adjust;
  }
  return { ok: true, taste };
}

// ─── Persona Adapters A1 (#2394): the personas section ─────────────────────
//
// Artifact shape (spec §3, as keyed by ruling Q3 — per persona PER TURN KIND, A0's label kinds):
//   personas: { <personaId>: { <kind>: { version, kind, head, labeledTurns, heldOut, trainedAt } } }
// `version` is the head's own version (stamped into the takes it steers, ruling Q4; A2's rollback
// reads it). `heldOut` is the head's held-out score from its training run — the earn-in gate reads
// it against HEAD_MIN_FIDELITY, and `labeledTurns` against EARN_IN_MIN_LABELED_TURNS.

/** The personas a head may belong to, in cast order — every band seat except the rhythm section:
 * she gets NO personas entry in A1 (ruling on #2394; her timing-inclination head is A6's phase).
 * The selfcheck pins this list against band.mjs's BAND_SEATS. */
export const PERSONA_HEAD_IDS = Object.freeze(['governor', 'davis', 'lois', 'carson', 'greiman', 'ashworth']);

/** Which personas may hold a head of each decision kind — the band's structure, restated for the
 * artifact: a solo head only for a seat that solos, a trade head only for a seat that answers, a
 * cut head only for the bandleader (LOIS's cut is a trade answer, labeled 'trade' by A0 — it is
 * not a standalone cut). A file claiming a structurally impossible head is malformed, and the
 * selfcheck pins this table against band.mjs so the two can never drift apart. */
export const PERSONA_HEAD_STRUCTURE = Object.freeze({
  solo: Object.freeze(['davis', 'carson', 'greiman', 'ashworth']),
  trade: Object.freeze(['davis', 'lois', 'carson', 'greiman', 'ashworth']),
  cut: Object.freeze(['governor']),
});

/** Earn-in (spec §0/A4): a persona head steers only with at least this many of Matt's labeled
 * turns behind it (and held-out at or above HEAD_MIN_FIDELITY). Tunable; shipped at the ruled 200. */
export const EARN_IN_MIN_LABELED_TURNS = 200;

/**
 * Validate a taste.json `personas` section. Returns the cleaned section — entries rebuilt from
 * known fields only, heads validated against the DECISION-feature universe — or null when the
 * section is unreadable (the caller then neutralizes it: validateTaste keeps the file, drops the
 * section). All-or-nothing: a half-valid section never steers half the band.
 */
export function validatePersonasSection(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const names = decisionFeatureNames();
  const out = {};
  for (const [id, byKind] of Object.entries(raw)) {
    if (!PERSONA_HEAD_IDS.includes(id)) return null; // an unknown seat — or the rhythm section (A6's phase)
    if (!byKind || typeof byKind !== 'object' || Array.isArray(byKind)) return null;
    const kinds = Object.keys(byKind);
    if (!kinds.length) return null;
    const cleanKinds = {};
    for (const kind of kinds) {
      if (!PERSONA_DECISION_KINDS.includes(kind)) return null;
      if (!PERSONA_HEAD_STRUCTURE[kind].includes(id)) return null;
      const e = byKind[kind];
      if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
      if (!Number.isInteger(e.version) || e.version < 1) return null;
      if (e.kind !== kind) return null; // the entry's kind is its key (ruling Q3: one vocabulary)
      if (!Number.isInteger(e.labeledTurns) || e.labeledTurns < 0) return null;
      if (!finite(e.heldOut)) return null;
      const heldOut = clampedScore(e.heldOut);
      if (heldOut < -1 || heldOut > 1) return null;
      // The universe version is REQUIRED (QA F3 on #2394): an unstamped entry is not silently
      // re-stamped as current — if a future bump changes a feature's meaning without renaming
      // it, the name check below cannot catch a stale head, so absent is malformed, full stop.
      if (e.featuresVersion !== DECISION_FEATURES_VERSION) return null;
      const v = validateTreeHeadFor(e.head, names);
      if (!v.ok) return null;
      cleanKinds[kind] = {
        version: e.version,
        kind,
        head: v.head,
        labeledTurns: e.labeledTurns,
        heldOut,
        trainedAt: String(e.trainedAt || ''),
        featuresVersion: DECISION_FEATURES_VERSION,
      };
    }
    out[id] = cleanKinds;
  }
  return Object.keys(out).length ? out : null;
}

/** A6 (#2399) earn-in, counted in TAKES: her head steers only at ≥200 labeled takes AND
 * held-out ≥ HEAD_MIN_FIDELITY (0.3) — one earn-in law for every head (ruling on #2399). */
export const QUEEN_TIMING_MIN_TAKES = 200;

/**
 * Validate a taste `queenTiming` section (A6): a single timing-inclination entry — { version,
 * kind: 'timing', head, labeledTakes, heldOut, trainedAt, featuresVersion } — with the head
 * bound to HER feature universe (queenTimingFeatures.mjs) under the same node law and artifact
 * bounds as a persona head. Returns the cleaned entry, or null when anything is off.
 */
export function validateQueenTimingSection(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!Number.isInteger(raw.version) || raw.version < 1) return null;
  if (raw.kind !== 'timing') return null;
  if (!Number.isInteger(raw.labeledTakes) || raw.labeledTakes < 0) return null;
  if (!finite(raw.heldOut)) return null;
  const heldOut = clampedScore(raw.heldOut);
  if (heldOut < -1 || heldOut > 1) return null;
  if (raw.featuresVersion !== QUEEN_TIMING_FEATURES_VERSION) return null;
  const v = validateTreeHeadFor(raw.head, queenTimingFeatureNames());
  if (!v.ok) return null;
  return {
    version: raw.version,
    kind: 'timing',
    head: v.head,
    labeledTakes: raw.labeledTakes,
    heldOut,
    trainedAt: String(raw.trainedAt || ''),
    featuresVersion: QUEEN_TIMING_FEATURES_VERSION,
  };
}

/** Has her timing head earned in? ≥200 labeled takes AND held-out ≥ 0.3 (ruling on #2399). */
export function queenTimingEarnedIn(entry) {
  return (
    !!entry &&
    Number.isInteger(entry.labeledTakes) &&
    entry.labeledTakes >= QUEEN_TIMING_MIN_TAKES &&
    finite(entry.heldOut) &&
    entry.heldOut >= HEAD_MIN_FIDELITY
  );
}

/**
 * Her inclination for one leaned turn, from the loaded taste: the earned-in head's
 * keep-probability over the turn's timing features (queenTimingFeatures.mjs), in [0, 1] —
 * 1 is today's sway size, smaller relaxes toward nothing. Null when the taste carries no
 * earned-in head, so the caller leaves the lean exactly as computed (no head = today).
 */
export function queenTimingInclination(taste, features) {
  const entry = taste && taste.queenTiming;
  if (!queenTimingEarnedIn(entry)) return null;
  const p = scoreTreeHeadWith(entry.head, features);
  return Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : null;
}

// ─── Persona Adapters A7 (#2400): the voice section ─────────────────────────
//
// Artifact shape:  voice: { <horn>: { version, kind: 'voice', head, labeledTurns, heldOut,
// trainedAt, featuresVersion } } — one chooser head per horn, keyed by the horn's seat id.
// `labeledTurns` is counted in labeled line-MOMENTS (ruling on #2400: the chooser trains on
// labeled line-moments, per persona). The horns are the only seats that speak lines
// (hornLines.mjs); no other seat may hold a voice entry, and a voice head never joins the
// personas section or the decision universe.

/** The seats that may hold a voice head — the three horns, in cast order. */
export const VOICE_HORN_IDS = Object.freeze(['carson', 'greiman', 'ashworth']);

/**
 * Validate a taste.json `voice` section. Returns the cleaned section — entries rebuilt from
 * known fields only, heads validated against the VOICE-feature universe — or null when the
 * section is unreadable (the caller then neutralizes it: validateTaste keeps the file, drops
 * the section). All-or-nothing, as for the personas section.
 */
export function validateVoiceSection(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const names = voiceFeatureNames();
  const out = {};
  for (const [id, e] of Object.entries(raw)) {
    if (!VOICE_HORN_IDS.includes(id)) return null; // only a horn speaks — any other seat is malformed
    if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
    if (!Number.isInteger(e.version) || e.version < 1) return null;
    if (e.kind !== 'voice') return null; // the entry's kind is its section's (one vocabulary)
    if (!Number.isInteger(e.labeledTurns) || e.labeledTurns < 0) return null;
    if (!finite(e.heldOut)) return null;
    const heldOut = clampedScore(e.heldOut);
    if (heldOut < -1 || heldOut > 1) return null;
    // The universe version is REQUIRED, as for persona entries: an unstamped entry is not
    // silently re-stamped as current.
    if (e.featuresVersion !== VOICE_FEATURES_VERSION) return null;
    const v = validateTreeHeadFor(e.head, names);
    if (!v.ok) return null;
    out[id] = {
      version: e.version,
      kind: 'voice',
      head: v.head,
      labeledTurns: e.labeledTurns,
      heldOut,
      trainedAt: String(e.trainedAt || ''),
      featuresVersion: VOICE_FEATURES_VERSION,
    };
  }
  return Object.keys(out).length ? out : null;
}

/** Has this horn's voice head earned in? The one earn-in law (ruling on #2400): ≥200 labeled
 * line-moments AND held-out ≥ HEAD_MIN_FIDELITY — personaHeadEarnedIn over the voice entry. */
export function voiceHeadEarnedIn(entry) {
  return personaHeadEarnedIn(entry);
}

/**
 * The voice steering bundle for the room: { <horn>: { version, head } } holding ONLY the
 * horns whose chooser has earned in — or null when the taste carries no voice section or no
 * chooser has earned in, so line selection runs exactly as it did before A7 (ruling 1).
 */
export function voiceHeads(taste) {
  const section = taste && taste.voice;
  if (!section || typeof section !== 'object') return null;
  const out = {};
  for (const id of VOICE_HORN_IDS) {
    const e = section[id];
    if (voiceHeadEarnedIn(e)) out[id] = { version: e.version, head: e.head };
  }
  return Object.keys(out).length ? out : null;
}

// ─── #2551: the kdeal section — T2 ordering for the stage K deal's strata ────
//
// Artifact shape:  kdeal: { <stratum>: { version, kind, head, labeledRows, heldOut, trainedAt,
// featuresVersion } } — one entry per stratum ('creature' | 'construct'), keyed by the stratum
// it orders. `version` is the head's own version (stamped into the deals it orders, as the
// persona heads' versions are stamped into the takes they steer). `heldOut` is the head's
// held-out Spearman against Matt's label weights from its training run (the A2 earn-in score);
// `labeledRows` counts the keep/cut rows it trained on.

/** Earn-in, counted in labeled keep/cut rows: a K-deal head orders only with at least this
 * many of Matt's labeled deal candidates behind it — the one earn-in law's count, restated for
 * this section's rows (EARN_IN_MIN_LABELED_TURNS is the personas section's name for it). */
export const KDEAL_MIN_LABELED_ROWS = 200;

/**
 * Validate a taste.json `kdeal` section. Returns the cleaned section — entries rebuilt from
 * known fields only, heads validated against their stratum's OWN feature universe
 * (kDealFeatures.mjs) — or null when the section is unreadable (the caller then neutralizes
 * it: validateTaste keeps the file, drops the section). All-or-nothing, as for the personas
 * section: a half-valid section never orders half the deal.
 */
export function validateKDealSection(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const universes = { creature: creatureFeatureNames(), construct: constructFeatureNames() };
  const out = {};
  for (const [stratum, e] of Object.entries(raw)) {
    if (!KDEAL_STRATA.includes(stratum)) return null; // the deal has exactly two strata
    if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
    if (!Number.isInteger(e.version) || e.version < 1) return null;
    if (e.kind !== stratum) return null; // the entry's kind is its key (one vocabulary)
    if (!Number.isInteger(e.labeledRows) || e.labeledRows < 0) return null;
    if (!finite(e.heldOut)) return null;
    const heldOut = clampedScore(e.heldOut);
    if (heldOut < -1 || heldOut > 1) return null;
    // The universe version is REQUIRED, as for persona entries: an unstamped entry is not
    // silently re-stamped as current.
    if (e.featuresVersion !== KDEAL_FEATURES_VERSION) return null;
    const v = validateTreeHeadFor(e.head, universes[stratum]);
    if (!v.ok) return null;
    out[stratum] = {
      version: e.version,
      kind: stratum,
      head: v.head,
      labeledRows: e.labeledRows,
      heldOut,
      trainedAt: String(e.trainedAt || ''),
      featuresVersion: KDEAL_FEATURES_VERSION,
    };
  }
  return Object.keys(out).length ? out : null;
}

/** Has this stratum's K-deal head earned in? The one earn-in law (A2): ≥200 labeled rows AND
 * held-out Spearman ≥ HEAD_MIN_FIDELITY (0.3). No experimental switch applies — a below-gate
 * head never orders, so the deal it would have ordered stays exactly today's unordered deal. */
export function kDealHeadEarnedIn(entry) {
  return (
    !!entry &&
    Number.isInteger(entry.labeledRows) &&
    entry.labeledRows >= KDEAL_MIN_LABELED_ROWS &&
    finite(entry.heldOut) &&
    entry.heldOut >= HEAD_MIN_FIDELITY
  );
}

/**
 * The diceScorer-shaped ordering scorer for one stratum of the stage K deal
 * (state/stageKineticDeal.mjs's orderScorers), or null when the taste carries no earned-in
 * head for that stratum — the caller then deals that stratum unordered, exactly as today.
 * score(record) is the head's keep-probability over the record's own descriptors
 * (kDealFeatures.mjs). `meta` carries the T2 stamp trio's provenance — { tasteVersion,
 * headKind } — so the deal can stamp the records it orders as the crown log stamps crowns.
 */
export function makeKDealScorer(taste, stratum) {
  const entry = taste && taste.kdeal && taste.kdeal[stratum];
  if (!kDealHeadEarnedIn(entry)) return null;
  const extract = stratum === 'creature' ? creatureFeatures : stratum === 'construct' ? constructFeatures : null;
  if (!extract) return null;
  return {
    id: `xgb-kdeal-${stratum}-v${entry.version}`,
    meta: { tasteVersion: taste.version, headKind: entry.head.kind },
    score(record) {
      const p = scoreTreeHeadWith(entry.head, extract(record));
      return Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : 0.5;
    },
  };
}

/**
 * The ordering bundle for one stage K deal: { creature, construct } with an earned-in scorer
 * or null per stratum — or null whole when neither stratum has earned in, so the deal runs
 * exactly as it did before #2551 (resolveStageDeal's default path, byte-identical).
 */
export function makeKDealScorers(taste) {
  if (!taste || !taste.kdeal) return null;
  const creature = makeKDealScorer(taste, 'creature');
  const construct = makeKDealScorer(taste, 'construct');
  return creature || construct ? { creature, construct } : null;
}

// ─── #2570: the poemfit section — poem/stage fit for the revision pass ────
//
// Artifact shape:  poemfit: { version, kind: 'poemfit', head, bands: { low, high },
// labeledRows, heldOut, trainedAt, featuresVersion } — a single entry (the queenTiming
// section's shape, not the personas map): there is one standing-poem judgment, read by two
// doctrine seats, and the score they share is one head's. `version` is the head's own
// version. `heldOut` is the head's held-out Spearman against Matt's label weights from its
// training run (the A2 earn-in score); `labeledRows` counts the ruling rows it trained on.
// `bands` are the two ruled thresholds FIXED AT TRAINING TIME (draft #3's defaulted
// recommendation — fixed bands keep the request rule auditable): a fit score below the low
// band reads empty, above the high band reads crowded, between them no request. The head
// only ever SCORES: the request remains the personas' act (#2151 law), authorship never
// moves, and this slice does not rewire the live request path — fieldRevision.mjs's register
// heuristic stays in charge until a head earns in AND a later slice wires the scorer in.

/** Earn-in, counted in labeled ruling rows: the poem-fit head scores live only with at least
 * this many of Matt's labeled poem/stage pairings behind it — the one earn-in law's count,
 * restated for this section's rows (KDEAL_MIN_LABELED_ROWS is the kdeal section's name for it). */
export const POEMFIT_MIN_LABELED_ROWS = 200;

/**
 * Validate a taste.json `poemfit` section. Returns the cleaned entry — rebuilt from known
 * fields only, the head validated against the POEM-FIT feature universe
 * (poemFitFeatures.mjs), the bands validated as a ruled pair (finite, inside [0, 1],
 * low strictly below high) — or null when the section is unreadable (the caller then
 * neutralizes it: validateTaste keeps the file, drops the section).
 */
export function validatePoemFitSection(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!Number.isInteger(raw.version) || raw.version < 1) return null;
  if (raw.kind !== 'poemfit') return null; // the entry's kind is its section's (one vocabulary)
  if (!Number.isInteger(raw.labeledRows) || raw.labeledRows < 0) return null;
  if (!finite(raw.heldOut)) return null;
  const heldOut = clampedScore(raw.heldOut);
  if (heldOut < -1 || heldOut > 1) return null;
  // The universe version is REQUIRED, as for persona entries: an unstamped entry is not
  // silently re-stamped as current.
  if (raw.featuresVersion !== POEMFIT_FEATURES_VERSION) return null;
  const bands = raw.bands && typeof raw.bands === 'object' && !Array.isArray(raw.bands) ? raw.bands : null;
  if (!bands || !finite(bands.low) || !finite(bands.high)) return null;
  if (bands.low < 0 || bands.high > 1 || bands.low >= bands.high) return null;
  const v = validateTreeHeadFor(raw.head, poemFitFeatureNames());
  if (!v.ok) return null;
  return {
    version: raw.version,
    kind: 'poemfit',
    head: v.head,
    bands: { low: bands.low, high: bands.high },
    labeledRows: raw.labeledRows,
    heldOut,
    trainedAt: String(raw.trainedAt || ''),
    featuresVersion: POEMFIT_FEATURES_VERSION,
  };
}

/** Has the poem-fit head earned in? The one earn-in law (A2): ≥200 labeled rows AND held-out
 * Spearman ≥ HEAD_MIN_FIDELITY (0.3). No experimental switch applies — a below-gate head
 * never scores, so the revision pass stays exactly today's heuristic pass. */
export function poemFitHeadEarnedIn(entry) {
  return (
    !!entry &&
    Number.isInteger(entry.labeledRows) &&
    entry.labeledRows >= POEMFIT_MIN_LABELED_ROWS &&
    finite(entry.heldOut) &&
    entry.heldOut >= HEAD_MIN_FIDELITY
  );
}

/**
 * The band read of one fit score under the entry's training-time bands: below the low band
 * the pairing reads 'empty', above the high band it reads 'crowded', between them (the band
 * edges included) it reads null — no request. Pure; the bands are the artifact's, never
 * re-derived at score time.
 */
export function poemFitBandRead(score, bands) {
  if (!finite(score) || !bands || !finite(bands.low) || !finite(bands.high)) return null;
  if (score < bands.low) return 'empty';
  if (score > bands.high) return 'crowded';
  return null;
}

/**
 * The poem-fit scorer for the standing poem's critical pass, or null when the taste carries
 * no earned-in head — the caller then runs the register heuristic exactly as today.
 * score(pairing) is the head's fit score in [0, 1] over the pairing's own features
 * (poemFitFeatures.mjs); read(pairing) is { score, read } with the band law applied.
 * `meta` carries the stamp provenance, as the K-deal scorers carry theirs.
 */
export function makePoemFitScorer(taste) {
  const entry = taste && taste.poemfit;
  if (!poemFitHeadEarnedIn(entry)) return null;
  return {
    id: `xgb-poemfit-v${entry.version}`,
    meta: { tasteVersion: taste.version, headKind: entry.head.kind },
    score(pairing) {
      const p = scoreTreeHeadWith(entry.head, poemFitFeatures(pairing));
      return Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : 0.5;
    },
    read(pairing) {
      const score = this.score(pairing);
      return { score, read: poemFitBandRead(score, entry.bands) };
    },
  };
}

/**
 * The advisory request the head would make for one pairing — { score, read, doctrine } with
 * the doctrine seat the read names (CARSON for the cover/empty pole, ASHWORTH for the
 * interior/crowded pole, fieldRevision.mjs's seats) — or null when there is nothing to
 * request: no earned-in head, or a score between the bands. This is the ONLY door a future
 * wiring may call; #2570 ships it uncalled by the live path, so with the gate closed (today:
 * no trained head) the revision pass behaves byte-identically to current main. The head
 * produces a score; the REQUEST is still the personas' act, and the head can never edit,
 * swap, or re-deal a poem.
 */
export function poemFitRequest(taste, pairing) {
  const scorer = makePoemFitScorer(taste);
  if (!scorer) return null;
  const { score, read } = scorer.read(pairing);
  if (!read) return null;
  return { score, read, doctrine: read === 'empty' ? 'carson' : 'ashworth' };
}

// ─── #2362 slice 2: the adjust section — per-persona stage-adjustment heads ──
//
// Artifact shape:  adjust: { <persona>: { version, kind, head, labeledRows, heldOut,
// trainedAt, featuresVersion } } — one entry per director ('lois' | 'davis'), keyed by the
// persona whose candidate stage adjustments it ranks (spec #2362, Matt's five rulings,
// 2026-11-29). This is NOT the A1 `personas` section: those heads steer the band's
// decisions (solo / trade / cut) over the DECISION universe; these rank the directors'
// stage adjustments (slice 1's attributed action record is their label stream's source)
// over the ADJUSTMENT universes (personaAdjustFeatures.mjs) — LOIS's discrete domain
// (density, composition, type crowding), DAVIS's continuous domain (motion, decay,
// shimmer), disjoint by ruling 5. `version` is the head's own version. `heldOut` is the
// head's held-out Spearman against Matt's label weights from its training run (the A2
// earn-in score); `labeledRows` counts the kept/overridden ruling rows it trained on
// (ruling 2: labels are Matt's rulings on the personas' actual moves).
//
// THE GATE IS CLOSED. Zero labeled rows exist (the ruling join — kept vs overridden —
// has no extractor yet; slice 1 built the record it will join against), no artifact is
// shipped or fabricated, and nothing in the live app calls the ranker below: with the
// gate closed — no section, or an entry below the earn-in bar — the only door returns
// the candidates in rules order, so both personas' adjustment behavior stays exactly
// today's. The rails are the whole slice: artifact format, loading (validateTaste's
// dispatch above), the gate-state read, and the binding-order ranker a future wiring
// calls when a head has earned in.

/** Earn-in, counted in labeled ruling rows: a persona's adjustment head ranks only with
 * at least this many of Matt's kept/overridden rows behind it — the one earn-in law's
 * count, read from its doctrine source (EARN_IN_MIN_LABELED_TURNS is the personas
 * section's name for the same 200), never re-typed here. Per head, separately (ruling 1):
 * one director may earn in while the other stays shut. */
export const ADJUST_MIN_LABELED_ROWS = EARN_IN_MIN_LABELED_TURNS;

/**
 * Validate a taste.json `adjust` section. Returns the cleaned section — entries rebuilt
 * from known fields only, each head validated against ITS OWN persona's universe
 * (personaAdjustFeatures.mjs): domain law is enforced at this boundary, so a LOIS head
 * declaring a DAVIS feature (or the reverse) refuses the section — or null when the
 * section is unreadable (the caller then neutralizes it: validateTaste keeps the file,
 * drops the section). All-or-nothing, as for the personas and kdeal sections: a
 * half-valid section never ranks half a persona's adjustments.
 */
export function validateAdjustSection(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const universes = { lois: loisAdjustFeatureNames(), davis: davisAdjustFeatureNames() };
  const out = {};
  for (const [id, e] of Object.entries(raw)) {
    if (!PERSONA_ADJUST_IDS.includes(id)) return null; // only the two directors hold an adjustment head
    if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
    if (!Number.isInteger(e.version) || e.version < 1) return null;
    if (e.kind !== id) return null; // the entry's kind is its key (one vocabulary)
    if (!Number.isInteger(e.labeledRows) || e.labeledRows < 0) return null;
    if (!finite(e.heldOut)) return null;
    const heldOut = clampedScore(e.heldOut);
    if (heldOut < -1 || heldOut > 1) return null;
    // The universe version is REQUIRED, as for persona entries: an unstamped entry is not
    // silently re-stamped as current.
    if (e.featuresVersion !== PERSONA_ADJUST_FEATURES_VERSION) return null;
    const v = validateTreeHeadFor(e.head, universes[id]);
    if (!v.ok) return null;
    out[id] = {
      version: e.version,
      kind: id,
      head: v.head,
      labeledRows: e.labeledRows,
      heldOut,
      trainedAt: String(e.trainedAt || ''),
      featuresVersion: PERSONA_ADJUST_FEATURES_VERSION,
    };
  }
  return Object.keys(out).length ? out : null;
}

/** Has this persona's adjustment head earned in? The one earn-in law (A2), per head
 * separately (ruling 1): ≥200 labeled ruling rows AND held-out Spearman ≥
 * HEAD_MIN_FIDELITY (0.3). No experimental switch applies — a below-gate head never
 * ranks, so the persona works its adjustments in rules order, exactly as today. */
export function adjustHeadEarnedIn(entry) {
  return (
    !!entry &&
    Number.isInteger(entry.labeledRows) &&
    entry.labeledRows >= ADJUST_MIN_LABELED_ROWS &&
    finite(entry.heldOut) &&
    entry.heldOut >= HEAD_MIN_FIDELITY
  );
}

/**
 * The gate state of both adjustment heads, as the rails report it: per persona, whether
 * an entry is loaded, its stamps, and whether it has earned in. With no section (today)
 * both read loaded: false, earnedIn: false — the state every consumer of the ranker
 * below already behaves under.
 */
export function personaAdjustGateState(taste) {
  const out = {};
  for (const id of PERSONA_ADJUST_IDS) {
    const e = taste && taste.adjust && taste.adjust[id];
    out[id] = e
      ? {
          loaded: true,
          version: e.version,
          labeledRows: e.labeledRows,
          heldOut: e.heldOut,
          earnedIn: adjustHeadEarnedIn(e),
        }
      : { loaded: false, version: null, labeledRows: 0, heldOut: null, earnedIn: false };
  }
  return out;
}

/**
 * The scorer for one persona's adjustment head, or null when the taste carries no
 * earned-in head for that persona — the caller then works the adjustments in rules
 * order, exactly as today. score(candidate) is the head's keep-probability over the
 * candidate's own features (personaAdjustFeatures.mjs), in [0, 1] — or null when the
 * candidate is outside the persona's domain (personaAdjustCanScore): ruling 5 leaves
 * those to the rules, and the ranker below needs the distinction a bare number cannot
 * carry. `meta` carries the stamp provenance — { tasteVersion, headKind } in the T2
 * idiom.
 */
export function makePersonaAdjustScorer(taste, persona) {
  const entry = taste && taste.adjust && taste.adjust[persona];
  if (!adjustHeadEarnedIn(entry)) return null;
  return {
    id: `xgb-adjust-${persona}-v${entry.version}`,
    meta: { tasteVersion: taste.version, headKind: entry.head.kind },
    score(candidate) {
      if (!personaAdjustCanScore(persona, candidate)) return null;
      const p = scoreTreeHeadWith(entry.head, personaAdjustFeatures(persona, candidate));
      return Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : null;
    },
  };
}

/**
 * THE BINDING ORDER (ruling 4) — the one door a persona's adjustment walk calls: the
 * candidates in the order they are to be worked. Below the earn-in bar the head does
 * not exist: the candidates come back in rules order, untouched — the persona works
 * them exactly as it does today. At or above the bar, the scorable candidates are
 * worked in the head's ranked order (score descending); ties keep the rules order
 * (the sort is stable and the rules break ties), and anything the head cannot score
 * (outside its domain, ruling 5) is covered by the rules — worked after the ranked
 * candidates, in its own rules order. The head ranks its own persona's adjustments
 * only: it never gates, vetoes or drops a candidate — every candidate handed in is
 * handed back, and Matt's hand still overrides (the caller's law, untouched here).
 * Pure: the input array is never mutated, and the returned array is new.
 */
export function rankPersonaAdjustments(taste, persona, candidates) {
  const list = Array.isArray(candidates) ? [...candidates] : [];
  const scorer = makePersonaAdjustScorer(taste, persona);
  if (!scorer) return list;
  const scored = [];
  const covered = [];
  list.forEach((candidate, i) => {
    const s = scorer.score(candidate);
    if (s === null) covered.push(candidate);
    else scored.push({ candidate, s, i });
  });
  scored.sort((a, b) => b.s - a.s || a.i - b.i);
  return [...scored.map((x) => x.candidate), ...covered];
}

// ─── #2362 slice 2: the labeled-row contract (the trainer's file shape) ─────
//
// One row = one executed persona adjustment (slice 1's record shape) joined to Matt's
// ruling on it (ruling 2): kept (label 1) or overridden (label 0). The row is the
// trainer's input — features encoded through personaAdjustFeatures.mjs, so a row can
// never drift from the vector the live walk computes.
//
// THE JOIN (landed as slice 4, studio/personaAdjustRows.mjs): a take's recorded moves are
// joined to Matt's hand under the conservative label rules he ruled on 2026-12-07 — a lock
// on the moved parameter or the take's ledger pass is `overridden`, a ledger keep is
// `kept`, silence is no row; only LOIS layout-family moves join, so DAVIS moves yield no
// rows under the ruling as it stands. The builder below still takes the ruling as ASSERTED
// by its caller and refuses to invent one: no asserted ruling, or a take not asserted
// live-true (A2 trains on the live-true set only), no row. The trainer
// (studio/train_persona_adjust_head.py) refuses honestly at zero rows and writes nothing;
// the join → trainer → readback chain is pinned end to end by
// studio/personaAdjustChain.selfcheck.mjs. No real take has fed the join yet: zero labeled
// rows exist, and both heads stand shut.

/** The labeled-row kind and version (the trainer's file contract). */
export const PERSONA_ADJUST_ROW_KIND = 'kc-persona-adjust-row';
export const PERSONA_ADJUST_ROW_VERSION = 1;

/** Matt's two rulings on a persona's move, and the label each trains as. */
export const PERSONA_ADJUST_RULINGS = Object.freeze({ kept: 1, overridden: 0 });

/**
 * Build one labeled row from an executed adjustment and Matt's asserted ruling on it.
 * Returns the cleaned row, or null when the ruling is not asserted ('kept' |
 * 'overridden'), the take is not asserted live-true, or the adjustment carries no
 * parameter — a row is never fabricated.
 */
export function personaAdjustRowFromAction({
  persona,
  parameter,
  before,
  after,
  context,
  ruling,
  liveTrue = false,
  source = 'live-take',
  takeSeed = null,
} = {}) {
  if (!PERSONA_ADJUST_IDS.includes(persona)) return null;
  if (!Object.prototype.hasOwnProperty.call(PERSONA_ADJUST_RULINGS, ruling)) return null;
  if (liveTrue !== true) return null;
  return validatePersonaAdjustRow({
    kind: PERSONA_ADJUST_ROW_KIND,
    version: PERSONA_ADJUST_ROW_VERSION,
    persona,
    featuresVersion: PERSONA_ADJUST_FEATURES_VERSION,
    features: personaAdjustFeatures(persona, { parameter, before, after, context }),
    ruling,
    label: PERSONA_ADJUST_RULINGS[ruling],
    source,
    liveTrue: true,
    takeSeed,
  });
}

/**
 * Validate + clean one labeled row. Returns the row rebuilt from known fields only, or
 * null: the persona must be a director, the ruling must be one of the two, the label
 * must be the ruling's own, the row must be live-true (A2), and its features must speak
 * only the persona's declared universe (a foreign feature would teach the trainer a
 * world the live walk cannot see — domain law on the row side too).
 */
export function validatePersonaAdjustRow(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.kind !== PERSONA_ADJUST_ROW_KIND || raw.version !== PERSONA_ADJUST_ROW_VERSION) return null;
  if (!PERSONA_ADJUST_IDS.includes(raw.persona)) return null;
  if (raw.featuresVersion !== PERSONA_ADJUST_FEATURES_VERSION) return null;
  if (raw.liveTrue !== true) return null;
  if (!Object.prototype.hasOwnProperty.call(PERSONA_ADJUST_RULINGS, raw.ruling)) return null;
  if (raw.label !== PERSONA_ADJUST_RULINGS[raw.ruling]) return null;
  const f = raw.features;
  if (!f || typeof f !== 'object' || Array.isArray(f)) return null;
  const names = new Set(raw.persona === 'lois' ? loisAdjustFeatureNames() : davisAdjustFeatureNames());
  const features = { num: {} };
  for (const [k, v] of Object.entries(f)) {
    if (k === 'num') continue;
    if (!names.has(k) || typeof v !== 'string') return null;
    features[k] = v;
  }
  const num = f.num && typeof f.num === 'object' && !Array.isArray(f.num) ? f.num : null;
  if (!num) return null;
  for (const [k, v] of Object.entries(num)) {
    if (!names.has(`num.${k}`) || !finite(v)) return null;
    features.num[k] = v;
  }
  return {
    kind: PERSONA_ADJUST_ROW_KIND,
    version: PERSONA_ADJUST_ROW_VERSION,
    persona: raw.persona,
    featuresVersion: PERSONA_ADJUST_FEATURES_VERSION,
    features,
    ruling: raw.ruling,
    label: raw.label,
    source: typeof raw.source === 'string' && raw.source ? raw.source : 'live-take',
    liveTrue: true,
    // The take the adjustment played in, when the caller knows it (the A2 split unit:
    // the trainer's held-out split is by take, so rulings from one take are never
    // counted as independent evidence). Absent stays null, never invented.
    takeSeed: Number.isInteger(raw.takeSeed) && raw.takeSeed >= 0 ? raw.takeSeed >>> 0 : null,
  };
}

/** Append a candidate row to a collection, keeping only rows that validate. Returns the
 * collection (the same array) — invalid candidates are dropped, never repaired. */
export function collectPersonaAdjustRow(collection, candidate) {
  const row = validatePersonaAdjustRow(candidate);
  if (row && Array.isArray(collection)) collection.push(row);
  return collection;
}

/** Has this personas entry earned in? ≥200 labeled turns AND held-out ≥ HEAD_MIN_FIDELITY (0.3).
 * No experimental switch applies here (acceptance on #2394: a below-gate head never steers). */
export function personaHeadEarnedIn(entry) {
  return (
    !!entry &&
    Number.isInteger(entry.labeledTurns) &&
    entry.labeledTurns >= EARN_IN_MIN_LABELED_TURNS &&
    finite(entry.heldOut) &&
    entry.heldOut >= HEAD_MIN_FIDELITY
  );
}

/**
 * The steering bundle for the band: { <personaId>: { <kind>: { version, head } } } holding ONLY
 * the heads that have earned in — or null when the taste carries no personas section or no head
 * has earned in, so the band runs on rules exactly as it did before A1. This is the earn-in gate:
 * stepBand only ever sees heads that passed it.
 */
export function steeringHeads(taste) {
  const personas = taste && taste.personas;
  if (!personas) return null;
  const out = {};
  for (const [id, byKind] of Object.entries(personas)) {
    for (const [kind, entry] of Object.entries(byKind)) {
      if (!personaHeadEarnedIn(entry)) continue;
      (out[id] ||= {})[kind] = { version: entry.version, head: entry.head };
    }
  }
  return Object.keys(out).length ? out : null;
}

function validateHead(h, numKeys) {
  if (!h || typeof h !== 'object') return { ok: false, error: 'has no head — train with --features' };
  const terms = h.terms && typeof h.terms === 'object' ? h.terms : null;
  if (!terms || Object.keys(terms).length > MAX_TERMS) return { ok: false, error: 'head terms missing or too large' };
  const num = h.num && typeof h.num === 'object' ? h.num : {};
  for (const [k, w] of Object.entries(terms))
    if (typeof k !== 'string' || !finite(w)) return { ok: false, error: `bad head weight: ${k}` };
  for (const [k, w] of Object.entries(num))
    if (!numKeys.includes(k) || !finite(w)) return { ok: false, error: `bad head numeric: ${k}` };
  if (!finite(h.bias) || !finite(h.fidelity) || h.fidelity < -1 || h.fidelity > 1)
    return { ok: false, error: 'bad head bias/fidelity' };
  return {
    ok: true,
    head: { terms: { ...terms }, num: { ...num }, bias: h.bias, fidelity: h.fidelity, fitOn: Number(h.fitOn) || 0 },
  };
}

/**
 * XGBoost T1 — validate a tree-ensemble head (spec §3). The teeth: the
 * featuresVersion gate already ran; here the declared features must bind to
 * the app's own feature universe (treeFeatureNames), the ensemble stays
 * inside the artifact bounds, and every number the walk will read is finite.
 * Validation rebuilds each node — the app keeps a clean copy, never the
 * file's own objects.
 *
 * A1 (#2394) parameterizes the universe: a persona head binds to the
 * DECISION-feature universe (decisionFeatures.mjs) instead of the recipe
 * one. The node law is identical — one validator, two universes — so
 * validateTreeHeadFor is the general form and validateTreeHead is the
 * recipe-bound original, byte-identical in what it accepts and rejects.
 */
export function validateTreeHeadFor(h, featureNames) {
  if (!h || typeof h !== 'object') return { ok: false, error: 'tree head missing' };
  if (h.objective !== XGB_OBJECTIVE) return { ok: false, error: `tree head objective must be ${XGB_OBJECTIVE}` };
  if (!finite(h.baseScore)) return { ok: false, error: 'bad tree head baseScore' };
  if (!finite(h.fidelity)) return { ok: false, error: 'bad tree head fidelity' };
  const fidelity = clampedScore(h.fidelity);
  if (fidelity < -1 || fidelity > 1) return { ok: false, error: 'bad tree head fidelity' };
  const allowed = new Set(featureNames);
  const features = h.features;
  if (!Array.isArray(features) || !features.length) return { ok: false, error: 'tree head features missing' };
  const seen = new Set();
  for (const name of features) {
    if (typeof name !== 'string' || !allowed.has(name))
      return { ok: false, error: `tree head feature unknown: ${String(name)}` };
    if (seen.has(name)) return { ok: false, error: `tree head feature duplicated: ${name}` };
    seen.add(name);
  }
  const trees = h.trees;
  if (!Array.isArray(trees) || !trees.length) return { ok: false, error: 'tree head trees missing' };
  if (trees.length > MAX_TREES) return { ok: false, error: 'tree head too large' };
  const counter = { nodes: 0 };
  const clean = [];
  for (const t of trees) {
    const v = validateTreeNode(t, features, 0, counter);
    if (v.error) return { ok: false, error: v.error };
    clean.push(v.node);
  }
  return {
    ok: true,
    head: {
      kind: XGB_HEAD_KIND,
      objective: XGB_OBJECTIVE,
      baseScore: h.baseScore,
      fidelity,
      fitOn: Number(h.fitOn) || 0,
      features: [...features],
      trees: clean,
    },
  };
}

/** The recipe-bound tree-head validation (the taste head's own universe). */
function validateTreeHead(h) {
  return validateTreeHeadFor(h, treeFeatureNames());
}

/** One node: a leaf { leaf } or a split { f, op, v, y, n, gain }. Depth is
 * counted in split levels from the root (root = 0); the depth cap is also
 * what bounds this recursion. Returns { node } (a clean copy) or { error }. */
function validateTreeNode(node, features, depth, counter) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return { error: 'bad tree node' };
  counter.nodes += 1;
  if (counter.nodes > MAX_TREE_NODES) return { error: 'tree head too large' };
  if (depth > MAX_TREE_DEPTH) return { error: 'tree head too deep' };
  if ('leaf' in node) {
    if (!finite(node.leaf)) return { error: 'bad tree leaf' };
    return { node: { leaf: node.leaf } };
  }
  const { f, op, v, gain } = node;
  if (!Number.isInteger(f) || f < 0 || f >= features.length) return { error: 'bad tree split feature index' };
  if (features[f].startsWith('num.')) {
    if (op !== '<' || !finite(v)) return { error: 'bad tree split: numeric features split with < on a finite number' };
  } else if (op !== '=' || (typeof v !== 'string' && typeof v !== 'boolean')) {
    return { error: 'bad tree split: categorical features split with = on a string/boolean' };
  }
  if (!finite(gain)) return { error: 'bad tree split gain' };
  const y = validateTreeNode(node.y, features, depth + 1, counter);
  if (y.error) return y;
  const n = validateTreeNode(node.n, features, depth + 1, counter);
  if (n.error) return n;
  return { node: { f, op, v, y: y.node, n: n.node, gain } };
}

/**
 * May this head steer? At or above the bar: yes. Below it: only with the artist's experimental switch on
 * (curator/tasteGate.js), and never when it is not positively correlated with the taste at all.
 * Pure: the switch is passed in.
 */
export function headUsable(head, experimental = false) {
  const f = head && head.fidelity;
  if (!finite(f)) return false;
  return f >= HEAD_MIN_FIDELITY || (!!experimental && f > 0);
}

/** Head score for one CURATE candidate (layout params only — palette/cast are constant across a press).
 * A tree head scores a keep-probability in (0, 1); a linear head scores its raw margin, as always. */
// #2707/#2709 — `scene` is the standing scene (a layer stack, or { layers, enabledAssets, assetOptions, customAssets,
// beastLegs }): what the scene carries is the same for every candidate of a press, and TASTE weighs it.
export function scoreLayout(head, layoutParams, scene) {
  if (head && head.kind === XGB_HEAD_KIND) return scoreTreeHead(head, layoutParams, scene);
  const f = recipeFeatures({ layoutParams, ...sceneInputs(scene) });
  let s = head.bias;
  for (const t of featureTerms(f)) s += head.terms[t] || 0;
  for (const [k, w] of Object.entries(head.num || {})) s += w * (f.num[k] ?? 0);
  return s;
}

const sigmoid = (x) => 1 / (1 + Math.exp(-x));

/** A declared feature's value in a recipeFeatures object. Numerics read the
 * `num` block (absent = 0, the linear head's own convention); categoricals
 * read the top level, where an absent/null value simply fails every test. */
function treeFeatureValue(features, name) {
  if (name.startsWith('num.')) return (features.num || {})[name.slice(4)] ?? 0;
  return features[name];
}

/** THE equality rule for categorical splits (mirrored by curator.py's
 * _spec_eq): strict equality, with a boolean on either side compared by its
 * term-rule spelling ('true'/'false') so a trainer emitting either form
 * binds the same. */
const treeEq = (a, b) =>
  a === b || (typeof a === 'boolean' && String(a) === b) || (typeof b === 'boolean' && String(b) === a);

/** Walk one tree to its leaf margin, recording the path taken. Pure,
 * deterministic, no state. The path is the citation material (T3): every
 * split the walk actually turned on, with the direction it took. */
function walkTreePath(node, features, names) {
  const path = [];
  let cur = node;
  while (!('leaf' in cur)) {
    const val = treeFeatureValue(features, names[cur.f]);
    const go = cur.op === '<' ? typeof val === 'number' && Number.isFinite(val) && val < cur.v : treeEq(val, cur.v);
    path.push({ node: cur, went: go ? 'y' : 'n', value: val });
    cur = go ? cur.y : cur.n;
  }
  return { leaf: cur.leaf, path };
}

/** Walk one tree to its leaf margin. Pure, deterministic, no state. */
function walkTree(node, features, names) {
  return walkTreePath(node, features, names).leaf;
}

/** Tree-head score over a precomputed feature vector: sigmoid(baseScore + Σ leaf margins) — a
 * keep-probability. The general walk (A1, #2394): the recipe path computes recipeFeatures, a persona
 * head's walk computes decisionFeatures — the trees never know which universe they are walking. */
export function scoreTreeHeadWith(head, features) {
  let margin = head.baseScore;
  for (const t of head.trees) margin += walkTree(t, features, head.features);
  return sigmoid(margin);
}

/** Tree-head score: sigmoid(baseScore + Σ leaf margins) — a keep-probability. */
export function scoreTreeHead(head, layoutParams, scene) {
  return scoreTreeHeadWith(head, recipeFeatures({ layoutParams, ...sceneInputs(scene) }));
}

// ─── XGBoost T3 — Davis's citable reasons (spec §6/§7.5) ───────────────────
//
// The score is a number; the citation is the model's own words for it: the
// splits the candidate's walks actually turned on, strongest first, stated
// as facts OF THE LOOK (never of the person — §7.1). The wording mirrors
// studio/curator.py's describe_term vocabulary (_WORDS / _BOOL_WORDS) so
// the app and the Studio describe the same split the same way; numeric
// splits cite the candidate's side of the split's own line.

const FEATURE_WORDS = {
  bodies: '{v} crowds',
  density: '{v} density',
  scale: '{v} marks',
  system: '{v} layouts',
  symmetry: '{v} symmetry',
  behave: '{v} motion',
  blend: '{v} blend',
  palette: 'the {v} palette',
  paletteShift: '{v} colour shift',
};
const BOOL_WORDS = {
  accum: ['trails on', 'trails off'],
  mirror: ['mirrored', 'unmirrored'],
  bleed: ['bleed on', 'bleed off'],
  overlap: ['overlap', 'no overlap'],
};
/** Numeric feature → the noun its citation names (mirrors curator.py _NUM_WORDS' keys). */
const NUM_NOUNS = {
  count: 'marks',
  particleCount: 'particles',
  scaleMid: 'scale',
  rotateSpread: 'rotation',
  alphaMid: 'opacity',
  density: 'density',
  jitter: 'jitter',
  zTiers: 'depth tiers',
  noiseFreq: 'noise',
  noiseSpeed: 'noise speed',
  displacement: 'displacement',
  swarmCohesion: 'swarm cohesion',
  gravityWells: 'gravity',
  damping: 'damping',
  wind: 'wind',
  flap: 'flap',
  breath: 'breath',
  lifeDrift: 'drift',
};

/** A categorical/boolean feature fact in the trainer's own words:
 * describeFeatureValue('density', 'high') → 'high density';
 * describeFeatureValue('accum', true) → 'trails on'. */
export function describeFeatureValue(name, value) {
  if (typeof value === 'boolean') {
    const words = BOOL_WORDS[name];
    if (words) return value ? words[0] : words[1];
    return `${name} ${value ? 'on' : 'off'}`;
  }
  const tpl = FEATURE_WORDS[name];
  if (tpl) return tpl.replace('{v}', String(value));
  return `${name} ${String(value)}`;
}

/** Python's %g, close enough for a citation: 0.5 → '0.5', 2 → '2'. */
const fmtG = (x) => String(Number(x.toPrecision(6)));

/** One split the candidate turned on, stated as a fact of the Look. For a
 * categorical split the fact is the candidate's OWN value (it went down the
 * no-branch because it is something else, and that something is the fact);
 * for a numeric split it is the candidate's side of the split's line. */
function splitFact(step, names) {
  const { node, went, value } = step;
  const name = names[node.f];
  if (node.op === '<') {
    const key = name.startsWith('num.') ? name.slice(4) : name;
    const content = contentKindOfNumeric(key); // #2707/#2709: a kind is on or off, not over a line
    if (content) return contentFact(content, went, node.v);
    return `${NUM_NOUNS[key] || key} ${went === 'y' ? 'under' : 'over'} ${fmtG(node.v)}`;
  }
  if (value === null || value === undefined) return `${name} unset`;
  return describeFeatureValue(name, value);
}

// #2709 — a content split in words: present or absent, and the beast's legs over or under a count.
const CREATURE_WORDS = Object.freeze({ moth: 'moths', dish: 'dish creatures', assembled: 'assembled creatures' });
function contentFact({ family, kind }, went, v) {
  const no = went === 'y' ? 'no ' : '';
  if (family === 'beast' && kind === 'legs') {
    const legs = Math.round(6 + 6 * v);
    return `${went === 'y' ? 'fewer' : 'more'} than ${legs} legs`;
  }
  if (family === 'fx') return `${no}${FX_EFFECT_DEFS[kind].label.toLowerCase()}`;
  if (family === 'pattern') return `${no}${kind.toLowerCase()} pattern`;
  if (family === 'creature') return `${no}${CREATURE_WORDS[kind]}`;
  if (family === 'beast') return `${no}strandbeest`;
  return `${no}${MATH_EFFECT_DEFS[kind].label.toLowerCase()}`;
}

/** How many facts a citation carries. Three is a clause; four is a report. */
export const CITATION_MAX_FACTS = 3;

/**
 * Explain a tree head's score for one candidate: the same walk scoreTreeHead
 * runs, kept. Returns null when the head is not a tree head, or when the
 * ensemble has no split to cite (pure-leaf trees — nothing to quote, and a
 * citation is never invented). Otherwise { score, clause, facts } where
 * facts are the taken paths' splits — one per feature, the highest-gain
 * occurrence — ranked by gain, capped at CITATION_MAX_FACTS, and clause is
 * them joined ' · ' in Davis's deadpan register. An ensemble has no single
 * "winning tree", so the citation aggregates across every tree's taken
 * path: the strongest reasons the whole ensemble had.
 */
export function explainTreeScore(head, layoutParams, scene) {
  if (!head || head.kind !== XGB_HEAD_KIND) return null;
  const f = recipeFeatures({ layoutParams, ...sceneInputs(scene) });
  let margin = head.baseScore;
  const best = new Map(); // feature name -> { feature, gain, fragment }
  for (const t of head.trees) {
    const { leaf, path } = walkTreePath(t, f, head.features);
    margin += leaf;
    for (const step of path) {
      const name = head.features[step.node.f];
      const prev = best.get(name);
      if (!prev || step.node.gain > prev.gain) {
        best.set(name, { feature: name, gain: step.node.gain, fragment: splitFact(step, head.features) });
      }
    }
  }
  if (!best.size) return null;
  const facts = [...best.values()].sort((a, b) => b.gain - a.gain).slice(0, CITATION_MAX_FACTS);
  return { score: sigmoid(margin), clause: facts.map((x) => x.fragment).join(' · '), facts };
}

// The last citation Davis's taste made — module state in the loisRank
// idiom (the verdict behind the last pick, read by the hint). Set by the
// MLX curator's pick; a linear head, and no pick yet, both read null:
// a citation exists only when trees actually judged.
let lastDavisCitation = null;

/** The deadpan clause behind the MLX curator's last tree-head pick, or null. */
export function getDavisCitation() {
  return lastDavisCitation;
}

// #1526 (hook amendment, 2026-10-15) — Davis reason PROSE: at the MegaMind tier the linked model writes
// the citation's line fresh in Davis's voice, grounded in the clause (megamindSurfaces validates the
// grounding before anything lands here). The slot is keyed to the clause it was written for: the hint
// shows the prose only while that exact clause stands, and the template clause is the silent fallback
// everywhere else — absent model, discarded line, or a newer pick whose prose has not been written.
let davisReasonProse = null; // { clause, line }

/** Record the model's in-voice line for one citation clause (null clears). */
export function setDavisReasonProse(clause, line) {
  davisReasonProse = typeof clause === 'string' && clause && typeof line === 'string' && line ? { clause, line } : null;
}

/** The prose line written for a clause, or null when none stands for it. */
export function getDavisReasonProse(clause) {
  return davisReasonProse && davisReasonProse.clause === clause ? davisReasonProse.line : null;
}

/**
 * The diceScorer-shaped factory for the tree head (diceScorer.js contract:
 * { id, score(candidate) }). Null when there is no usable tree head (the
 * makeMlxCurator convention), so callers fall back exactly as they do today.
 * T2 wired it into the dice as the within-strata order scorer; T3 adds the
 * optional explain(candidate) — Davis's citable reason for a score.
 */
/** Candidate → layoutParams, the reduction both score() and explain() read:
 * a candidate either carries layoutParams, IS layout params (the CURATE
 * path), or — a dice candidate — names its layout, and the head scores
 * recipes, so the name is read as the recipe's mode with palette/cast
 * constant across the press, the same reduction scoreLayout already makes. */
function candidateLayoutParams(candidate) {
  const c = candidate && typeof candidate === 'object' ? candidate : {};
  return c.layoutParams && typeof c.layoutParams === 'object'
    ? c.layoutParams
    : typeof c.layoutId === 'string'
      ? { mode: c.layoutId }
      : c;
}

export function makeXgbScorer(taste, { experimental = false } = {}) {
  const head = taste && taste.head;
  if (!head || head.kind !== XGB_HEAD_KIND || !headUsable(head, experimental)) return null;
  return {
    id: 'xgb-head-v1',
    score(candidate) {
      return scoreLayout(head, candidateLayoutParams(candidate));
    },
    /** T3: the citable reason for this candidate's score — the deadpan
     * clause from its own tree paths (explainTreeScore), or null when the
     * ensemble has no split to cite. Optional in the scorer contract:
     * dice.js stamps it when present, and only then. */
    explain(candidate) {
      const ex = explainTreeScore(head, candidateLayoutParams(candidate));
      return ex ? ex.clause : null;
    },
  };
}

/** Does this head tell effects apart at all? A file trained on a pool without them does not. */
function weighsEffects(head) {
  if (head.kind !== XGB_HEAD_KIND)
    return Object.entries(head.num || {}).some(([k, w]) => k.startsWith('fx_') && w !== 0);
  const reads = (node) =>
    !('leaf' in node) && (head.features[node.f].startsWith('num.fx_') || reads(node.y) || reads(node.n));
  return head.trees.some(reads);
}

/** The `mlx` curator engine, or null when there's no usable taste (→ persona / null fallback). */
export function makeMlxCurator(taste, { experimental = false } = {}) {
  if (!taste || !taste.head || !headUsable(taste.head, experimental)) return null;
  const { head } = taste;
  return {
    name: 'mlx',
    experimental: !(head.fidelity >= HEAD_MIN_FIDELITY), // steering below the bar: every readout must say so
    status: () => 'active',
    // #2707 — CURATE's effect swap (state/effectSwap.mjs) compares two stacks by the odds of a keep.
    weighsEffects: weighsEffects(head),
    score(layoutParams, scene) {
      const s = scoreLayout(head, layoutParams, scene);
      return head.kind === XGB_HEAD_KIND ? Math.log(s / (1 - s)) : s; // a tree head answers with a probability
    },
    // #2707/#2709 — `scene` is the standing scene (stack and pool): the same content rides every candidate of a press.
    // A bare `layers` stack still reads (#2707's call shape).
    pick(candidates, _draw, { scene, layers } = {}) {
      const standing = scene ?? layers;
      let best = -1,
        bestScore = -Infinity;
      candidates.forEach((c, i) => {
        const s = scoreLayout(head, c, standing);
        if (s > bestScore) {
          bestScore = s;
          best = i;
        }
      });
      // T3: a tree head's pick carries its citation (the winner's own tree
      // paths, as a clause) for the hint to quote. A linear head cites
      // nothing — the recorded citation clears, exactly today's silence.
      const ex = best >= 0 ? explainTreeScore(head, candidates[best], standing) : null;
      lastDavisCitation = ex ? ex.clause : null;
      return best;
    },
  };
}

/** One status line for the Pipeline: counts + fidelity (curator.py inspect has the words). */
export function tasteSummary(taste, { experimental = false } = {}) {
  if (!taste) return 'no taste loaded — the persona curator is choosing';
  const { likes, passes } = taste.labels;
  const f = taste.head.fidelity;
  const live =
    f >= HEAD_MIN_FIDELITY
      ? 'curating live'
      : headUsable(taste.head, experimental)
        ? `EXPERIMENTAL: steering below the ${HEAD_MIN_FIDELITY.toFixed(1)} bar`
        : 'fidelity too low — persona curator stays on';
  return `taste · ${likes} keeps / ${passes} passes · fidelity ${f.toFixed(2)} · ${live}`;
}

/**
 * Boldness score for one candidate, or null when the Lois head isn't usable.
 * Does not pick — taste still chooses keepers. CRIT (#948) reads this once
 * fidelity clears the same 0.3 bar.
 */
export function scoreBoldness(taste, layoutParams, { experimental = false } = {}) {
  const head = taste && taste.lois && taste.lois.head;
  if (!head || !headUsable(head, experimental)) return null;
  return scoreLayout(head, layoutParams);
}

/** Pipeline line for the boldness probe. Absent lois is an honest "not trained". */
export function loisSummary(taste, { experimental = false } = {}) {
  if (!taste || !taste.lois) return 'COVER · not trained — favorites vs keeps still waiting on labels';
  const { favorites, keeps } = taste.lois.labels;
  const f = taste.lois.head.fidelity;
  const live =
    f >= HEAD_MIN_FIDELITY
      ? 'boldness live'
      : headUsable(taste.lois.head, experimental)
        ? 'EXPERIMENTAL: boldness below the bar'
        : 'fidelity too low — CRIT stays parked';
  return `COVER · ${favorites} favorites / ${keeps} kept-not-favorited · fidelity ${f.toFixed(2)} · ${live}`;
}

/** #925 — the retrain nudge: a hint, never a warning. Taste goes softly
 * stale as Matt keeps more work; after ~50 new keeps since the last train,
 * Pipeline shows one dismissible line. Zero behavior change to curation. */
export const RETRAIN_NUDGE_THRESHOLD = 50;
export const RETRAIN_NUDGE_KEY = 'kc:retrain-nudge:v1';

/** Keep count recorded when the nudge was last dismissed (0 = never). */
function readNudgeDismissed() {
  try {
    const n = Number(JSON.parse(localStorage.getItem(RETRAIN_NUDGE_KEY) ?? '0'));
    return Number.isFinite(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

/**
 * The retrain nudge line, or null when it should stay quiet.
 * The baseline is the higher of the head's trained like-count and the
 * dismissed keep-count: a dismissal holds until ~50 MORE keeps, and
 * importing a fresher taste re-baselines automatically (clearRetrainNudge).
 */
export function retrainNudge(taste, keeps) {
  if (!taste) return null;
  const cur = Array.isArray(keeps) ? keeps.length : 0;
  const baseline = Math.max(Number(taste.labels?.likes) || 0, readNudgeDismissed());
  const fresh = cur - baseline;
  if (fresh < RETRAIN_NUDGE_THRESHOLD) return null;
  return `retrain hint · ${fresh} keeps since this head was trained — a fresh train would sharpen it`;
}

/** Dismiss the nudge until ~50 more keeps. */
export function dismissRetrainNudge(keepCount) {
  try {
    localStorage.setItem(RETRAIN_NUDGE_KEY, JSON.stringify(Math.max(0, Number(keepCount) || 0)));
  } catch {
    // private window: the nudge just comes back next visit. Honest, not fatal.
  }
}

/** A fresh import re-baselines the nudge — a dismissal must not outlive it. */
export function clearRetrainNudge() {
  try {
    localStorage.removeItem(RETRAIN_NUDGE_KEY);
  } catch {
    // deliberately silent
  }
}

// ── XGBoost T2: taste agreement readout (spec §6) ────────────────────
// Scores the taste ledger's keeps and passes with the active tree head
// and reports whether the model's taste agrees with the performer's
// recorded verdicts. READOUT ONLY — nothing here steers curation, the
// dice, or training; it is the census's standing answer to "does the
// head still see what Matt saw?"
//
// Housed in tasteHead.js since #2081: the function is pure head-scoring
// (its only dependencies are this module's own scoreLayout / headUsable /
// XGB_HEAD_KIND), and its former home — censusReport.mjs — statically
// imports the Node-only @resvg bake stack, which dragged that chain into
// the DEV panel's module graph and broke the panel in tauri dev (Vite's
// dep optimizer cannot pre-bundle a native .node binding).
// censusReport.mjs re-exports it for its existing Node-side consumers.
//
// Scoring follows the live reduction exactly: each ledger row carries
// its recipe, and the head scores the row's layoutParams through
// scoreLayout (the palette rides in the recipe, but the
// head's features read layoutParams only — so, like the live
// instrument, this readout does not score the palette). Rows without
// layoutParams cannot be scored; they are counted as unscored, never
// silently dropped.
//
// Separation statistic: AUC by the rank-sum (Mann–Whitney) method —
// the probability that a randomly chosen keep out-scores a randomly
// chosen pass, ties counting half. Deterministic, no sampling, and
// hand-computable from the two score lists. Means and AUC are rounded
// to 4 decimals so the readout is a stable artifact.
export function tasteAgreement({ keeps = [], passes = [] } = {}, taste) {
  if (!taste) return { present: false, reason: 'no taste loaded' };
  const head = taste.head;
  if (!head || head.kind !== XGB_HEAD_KIND) {
    return { present: false, reason: 'taste has no tree head (linear head)' };
  }
  if (!headUsable(head)) {
    return { present: false, reason: 'tree head below the fidelity bar' };
  }
  const scoreSide = (rows) => {
    const scores = [];
    let unscored = 0;
    for (const row of rows || []) {
      const lp = row?.recipe?.layoutParams;
      if (!lp || typeof lp !== 'object') {
        unscored += 1;
        continue;
      }
      // #2709 — the row's own scene: all its tracks (older rows: effects only) and its pool facts
      const r = row.recipe;
      scores.push(scoreLayout(head, lp, keptScene({ ...r, layers: r.trackLayers ?? r.fxLayers })));
    }
    return { scores, unscored };
  };
  const k = scoreSide(keeps);
  const p = scoreSide(passes);
  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const r4 = (v) => (v === null ? null : +v.toFixed(4));
  return {
    present: true,
    headKind: head.kind,
    tasteVersion: taste.version,
    fidelity: head.fidelity,
    keeps: { n: k.scores.length, mean: r4(mean(k.scores)) },
    passes: { n: p.scores.length, mean: r4(mean(p.scores)) },
    unscored: k.unscored + p.unscored,
    auc: r4(rankAuc(k.scores, p.scores)),
  };
}

// Mann–Whitney AUC: rank the pooled scores (ties share the average
// rank), then AUC = (Σ keep ranks − nK(nK+1)/2) / (nK · nP).
// Null when either side is empty — no separation to speak of.
function rankAuc(keepScores, passScores) {
  if (!keepScores.length || !passScores.length) return null;
  const pooled = [...keepScores.map((s) => ({ s, keep: true })), ...passScores.map((s) => ({ s, keep: false }))].sort(
    (a, b) => a.s - b.s,
  );
  let rankSumKeeps = 0;
  for (let i = 0; i < pooled.length;) {
    let j = i;
    while (j < pooled.length && pooled[j].s === pooled[i].s) j += 1;
    const avgRank = (i + 1 + j) / 2; // the average of ranks i+1 … j
    for (let t = i; t < j; t += 1) if (pooled[t].keep) rankSumKeeps += avgRank;
    i = j;
  }
  const nk = keepScores.length;
  return (rankSumKeeps - (nk * (nk + 1)) / 2) / (nk * passScores.length);
}
