// curator/restageHead.mjs — #2569: the restage-prediction head's app-side rails.
//
// XGBoost expansion draft #2, following the rails that shipped for the K-deal ordering
// head (#2551, PR #2560): a bounded tree artifact (kind 'xgboost-trees', ≤512 trees,
// depth ≤6, ≤20000 nodes — tasteHead.js's validator), validated at the taste-file trust
// boundary, walked by the shared scorer (scoreTreeHeadWith), and admitted live only past
// the A2 earn-in gate. This module is a SIBLING of the T4 Governor cost head
// (hooks/costHead.mjs): T4 predicts one recipe's frame cost; this head predicts, at
// scene/deal time, which rung of the never-pause ladder a dealt scene will settle on.
//
// THE GATE IS CLOSED. No trained artifact exists (no studio/restage-head-model.json is
// shipped, and none is fabricated to fill the slot), the ladder itself is #2536's lane
// and is not built here, and NOTHING in the live app imports this module's scorer. With
// the gate closed — no artifact, or an artifact below the earn-in bar — the only
// consumer-visible answer is null (no advice), so scene/deal output stays byte-identical
// to current main. The head is feedforward/advisory only, exactly like T4: when it one
// day earns in, live measurement and the reactive ladder still always win; it can never
// raise a budget or hold a scene at a heavier rung than measurement dictates, and it
// predicts rungs — it never restages, and it never touches the Look.
//
// The ladder's rungs, as ruled in #2536 (all five questions, 2026-11-25):
//   0 full               — no restage needed; the scene stands as dealt
//   1 governor-tier      — Q1: the Governor sheds first (quality tiers)
//   2 governor-resolution — Q1: the Governor sheds resolution
//   3 node-thin          — Q1: node counts thin
//   4 directors-restage  — Q1/Q2: LOIS/DAVIS restage last — thin and simplify only,
//                          the Look never changes except by the performer's hand
//   5 floor-skeleton     — Q4: the floor — the current scene thinned to its skeleton,
//                          same scene, same Look
// Recovery (Q3) climbs back rung by rung and indication (Q5, the quiet badge) are the
// ladder's own concerns, not this head's: the head only classifies the settled rung.
//
// Output form (the draft's defaulted recommendation): rung CLASSIFICATION — the ladder
// consumes rungs, not milliseconds. The tree ensemble scores an ordinal position in
// [0, 1] over the rung ladder (the trainer fits rungIndex / (rungs − 1) as its target);
// the predicted rung is the nearest rung to that position.

import { validateTreeHeadFor, scoreTreeHeadWith, HEAD_MIN_FIDELITY } from './tasteHead.js';
import { RESTAGE_FEATURES_VERSION, restageFeatureNames, sceneFeatures } from './restageFeatures.mjs';

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
// Mirrors tasteHead.js's clampedScore: only float dust past ±1 clamps; a real
// out-of-band stamp passes through so the range check below refuses it.
const clampedScore = (v) => (Math.abs(v) <= 1 ? v : Math.abs(v) <= 1 + 1e-9 ? Math.sign(v) : v);

/** The artifact kind for a restage head file (a standalone artifact, parallel to
 * studio/cost-head-model.json's 'xgboost-cost'; its `head` is the 'xgboost-trees' family). */
export const RESTAGE_HEAD_KIND = 'kc-restage-head';
/** The artifact's own version. */
export const RESTAGE_HEAD_VERSION = 1;

/** The never-pause ladder's rungs, in ruled order (#2536) — the classification's classes. */
export const RESTAGE_RUNGS = Object.freeze([
  'full',
  'governor-tier',
  'governor-resolution',
  'node-thin',
  'directors-restage',
  'floor-skeleton',
]);

/** A rung's index on the ladder, or −1 for any other name. */
export function restageRungIndex(rung) {
  return RESTAGE_RUNGS.indexOf(rung);
}

/** Earn-in, counted in labeled rows: the one earn-in law's 200 (A2). */
export const RESTAGE_MIN_LABELED_ROWS = 200;
/** Earn-in, scored: held-out Spearman against settled rungs at or above the A2 bar (0.3). */
export const RESTAGE_MIN_HELD_OUT = HEAD_MIN_FIDELITY;

/**
 * Validate a restage-head artifact (the file studio/train_restage_head.py emits).
 * Returns { ok, artifact } with the artifact rebuilt from known fields only — the head
 * validated against the restage universe (restageFeatures.mjs) inside the shared artifact
 * bounds — or { ok: false, error }. An unreadable artifact is refused whole: no partial
 * head ever predicts.
 */
export function validateRestageArtifact(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'not a restage head artifact' };
  if (raw.kind !== RESTAGE_HEAD_KIND) return { ok: false, error: 'not a restage head artifact (kind)' };
  if (!Number.isInteger(raw.version) || raw.version < 1) return { ok: false, error: 'bad artifact version' };
  if (raw.featuresVersion !== RESTAGE_FEATURES_VERSION)
    return { ok: false, error: 'stale featuresVersion — the head binds a universe the app no longer speaks' };
  if (!Number.isInteger(raw.labeledRows) || raw.labeledRows < 0) return { ok: false, error: 'bad labeledRows stamp' };
  if (!finite(raw.heldOut)) return { ok: false, error: 'bad heldOut stamp' };
  const heldOut = clampedScore(raw.heldOut);
  if (heldOut < -1 || heldOut > 1) return { ok: false, error: 'bad heldOut stamp' };
  if (
    !Array.isArray(raw.rungs) ||
    raw.rungs.length !== RESTAGE_RUNGS.length ||
    raw.rungs.some((r, i) => r !== RESTAGE_RUNGS[i])
  )
    return { ok: false, error: 'the artifact’s rungs are not the ruled ladder' };
  const v = validateTreeHeadFor(raw.head, restageFeatureNames());
  if (!v.ok) return { ok: false, error: v.error };
  return {
    ok: true,
    artifact: {
      kind: RESTAGE_HEAD_KIND,
      version: raw.version,
      head: v.head,
      labeledRows: raw.labeledRows,
      heldOut,
      trainedAt: String(raw.trainedAt || ''),
      featuresVersion: RESTAGE_FEATURES_VERSION,
      rungs: [...RESTAGE_RUNGS],
    },
  };
}

/** Has this restage head earned in? The one earn-in law (A2): ≥200 labeled rows AND
 * held-out Spearman ≥ 0.3. No experimental switch applies — a below-gate head never
 * predicts, so the scene it would have advised stays exactly today's scene. */
export function restageHeadEarnedIn(artifact) {
  return (
    !!artifact &&
    Number.isInteger(artifact.labeledRows) &&
    artifact.labeledRows >= RESTAGE_MIN_LABELED_ROWS &&
    finite(artifact.heldOut) &&
    artifact.heldOut >= RESTAGE_MIN_HELD_OUT
  );
}

/** An ordinal position in [0, 1] over the ladder → the nearest rung (the classification). */
export function rungForScore(score) {
  if (!finite(score)) return null;
  const idx = Math.max(0, Math.min(RESTAGE_RUNGS.length - 1, Math.round(score * (RESTAGE_RUNGS.length - 1))));
  return { rung: RESTAGE_RUNGS[idx], rungIndex: idx };
}

/**
 * The diceScorer-shaped advisory scorer for the restage head, or null when the artifact
 * has not earned in — the caller then takes no advice, exactly as today. score(scene) is
 * the head's ordinal position in [0, 1] over the scene's own composition
 * (restageFeatures.mjs); predict(scene) is the rung classification { rung, rungIndex,
 * score }. `meta` carries the stamp provenance — { tasteVersion, headKind } in the T2
 * idiom (here: the artifact's own version and the tree kind).
 */
export function makeRestageScorer(artifact) {
  if (!restageHeadEarnedIn(artifact)) return null;
  return {
    id: `xgb-restage-v${artifact.version}`,
    meta: { tasteVersion: artifact.version, headKind: artifact.head.kind },
    score(scene) {
      const p = scoreTreeHeadWith(artifact.head, sceneFeatures(scene));
      return Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : 0;
    },
    predict(scene) {
      const p = scoreTreeHeadWith(artifact.head, sceneFeatures(scene));
      const r = rungForScore(p);
      return r ? { ...r, score: p } : null;
    },
  };
}

/**
 * The one advisory entry point a future consumer (#2536's ladder) would call: the rung
 * classification for a dealt scene, or null when the gate is closed — no artifact, an
 * unreadable artifact, or a head below the earn-in bar. Null is today's behavior: the
 * ladder discovers its rung reactively, exactly as it does on current main.
 */
export function adviseRestage(rawArtifact, scene) {
  const v = validateRestageArtifact(rawArtifact);
  if (!v.ok) return null;
  const scorer = makeRestageScorer(v.artifact);
  return scorer ? scorer.predict(scene) : null;
}

// ─── labeled rows: the collection path ─────────────────────────────────────
//
// One row = one dealt scene's composition at deal time vs the rung the ladder actually
// settled on, in the trainable shape studio/train_restage_head.py consumes:
//   { kind, version, featuresVersion, features, settledRung, rungIndex, source, liveTrue }
// `features` is the scene's vector (restageFeatures.mjs) — the trainer encodes its rows
// through the same shape, so a row collected here is a row the trainer can read.
//
// HONEST GAP (2026-11-29): the settled-rung label does not exist in telemetry yet,
// because the ladder that settles is #2536's, unbuilt. Takes today carry a stress record
// (curator/stressRecord.js, on the performance as `stress`) and the Governor's shed state,
// neither of which IS a settled rung. So the collection path below takes the settled rung
// from the telemetry handed to it — a future ladder stamps `settledRung` (or `rung`) on
// its session/take telemetry as it settles — and REFUSES to invent one when it is absent:
// no settled rung in the telemetry, no row. Rows accrue in trainable shape from the day
// the ladder lands; the 2026-11-24 stress corpus seeds the FEATURE side only, never a
// fabricated label. Likewise `liveTrue` must be asserted by the caller: A2 trains on the
// live-true set only, and a row that cannot say it came from a live take is not a row.

/** The labeled-row kind and version (the trainer's file contract). */
export const RESTAGE_ROW_KIND = 'kc-restage-row';
export const RESTAGE_ROW_VERSION = 1;

/**
 * Build one labeled row from a dealt scene and the telemetry of the take/session it
 * played in. Returns the cleaned row, or null when the telemetry carries no settled rung
 * or the take is not asserted live-true — a row is never fabricated.
 * `telemetry` may carry the rung as `settledRung` or `rung`, and may carry
 * `timeToStableMs` (the no-harm check's raw material: with a future live head,
 * time-to-stable-frame must not regress on the stress corpus — recorded here as a
 * criterion the wiring must prove, never as a number this rails slice invents).
 */
export function restageRowFromTelemetry({ scene, telemetry, source = 'live-take', liveTrue = false } = {}) {
  const t = telemetry && typeof telemetry === 'object' ? telemetry : {};
  const rung = typeof t.settledRung === 'string' ? t.settledRung : typeof t.rung === 'string' ? t.rung : null;
  if (!rung) return null;
  return validateRestageRow({
    kind: RESTAGE_ROW_KIND,
    version: RESTAGE_ROW_VERSION,
    featuresVersion: RESTAGE_FEATURES_VERSION,
    features: sceneFeatures(scene),
    settledRung: rung,
    source,
    liveTrue,
    ...(finite(t.timeToStableMs) ? { timeToStableMs: t.timeToStableMs } : {}),
  });
}

/**
 * Validate + clean one labeled row. Returns the row rebuilt from known fields only, or
 * null: the label must be a ruled rung, the row must be live-true (A2), and its features
 * must speak only the declared universe (a foreign feature would teach the trainer a
 * world the live walk cannot see).
 */
export function validateRestageRow(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.kind !== RESTAGE_ROW_KIND || raw.version !== RESTAGE_ROW_VERSION) return null;
  if (raw.featuresVersion !== RESTAGE_FEATURES_VERSION) return null;
  if (raw.liveTrue !== true) return null;
  const rungIndex = restageRungIndex(raw.settledRung);
  if (rungIndex < 0) return null;
  const f = raw.features;
  if (!f || typeof f !== 'object' || Array.isArray(f)) return null;
  const names = new Set(restageFeatureNames());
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
    kind: RESTAGE_ROW_KIND,
    version: RESTAGE_ROW_VERSION,
    featuresVersion: RESTAGE_FEATURES_VERSION,
    features,
    settledRung: raw.settledRung,
    rungIndex,
    source: typeof raw.source === 'string' && raw.source ? raw.source : 'live-take',
    liveTrue: true,
    ...(finite(raw.timeToStableMs) ? { timeToStableMs: raw.timeToStableMs } : {}),
  };
}

/** Append a candidate row to a collection, keeping only rows that validate. Returns the
 * collection (the same array) — invalid candidates are dropped, never repaired. */
export function collectRestageRow(collection, candidate) {
  const row = validateRestageRow(candidate);
  if (row && Array.isArray(collection)) collection.push(row);
  return collection;
}
