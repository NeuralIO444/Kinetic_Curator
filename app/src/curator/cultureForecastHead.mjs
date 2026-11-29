// curator/cultureForecastHead.mjs — #2571: the CULTURE dish-forecast head's app side.
//
// Rails only, gate CLOSED (the issue's shape): the artifact loader at the taste-file trust
// boundary, the earn-in gate, and the three forecast scorers. NO live consumer is wired in
// this slice — nothing in the app calls these scorers, so with no trained artifact on disk
// (today) every consumer-visible output is exactly what it was before this file existed, and
// the selfcheck proves the gate-closed path byte-identical.
//
// The artifact is its own file (kind 'kc-culture-forecast'), distilled offline by
// studio/train_culture_forecast_head.py — the cost head's precedent (hooks/costHead.mjs owns
// 'xgboost-cost' the same way), NOT a taste.json section: the taste file judges recipes and
// turns; this head judges a dish state, and its labels are realized dish outcomes, not Matt's
// calls. The tree law is tasteHead's, restated for a regression walk: the same artifact
// bounds (≤512 trees, depth ≤6, ≤20000 nodes — studio/curator.py's XGB_MAX_*), the same node
// shapes, the same rebuild-on-validate discipline; the objective is 'reg:squarederror' and
// the walk is the raw margin (baseScore + Σ leaves), because the outputs are quantities —
// (a) die-off pressure next horizon (a share), (b) dead-ground share next horizon,
// (c) the dish's frame cost in ms at its forecast population (the T4 cost head's
// feedforward shape). The share outputs clamp to [0, 1] at the scorer, the cost to ≥ 0.
//
// Earn-in (A2, the one law): an output's head may act live only at ≥200 labeled rows AND
// held-out Spearman ≥ 0.3 against realized outcomes, trained on the live-true set only.
// The gate here is per output, as the K-deal gate is per stratum. The draft's calibration
// criterion rides the deadGround entry: `calibrationBand` — the stated band (a share,
// ±) the trainer's report must show the held-out predictions inside on the stress corpus;
// the app records it, a future wiring slice enforces it. No model is fabricated to fill
// the slot: below the bar, the scorer bundle is null and the dish's actors see nothing new.
import {
  CULTURE_FORECAST_FEATURES_VERSION,
  CULTURE_FORECAST_OUTPUTS,
  dishForecastFeatureNames,
  dishForecastFeatures,
} from './cultureForecastFeatures.mjs';

export const CULTURE_FORECAST_KIND = 'kc-culture-forecast';
export const CULTURE_FORECAST_VERSION = 1;
/** The tree-ensemble head kind (studio/curator.py XGB_HEAD_KIND, the family every head shares). */
export const FORECAST_HEAD_KIND = 'xgboost-trees';
export const FORECAST_OBJECTIVE = 'reg:squarederror';
/** Artifact bounds — curator.py's XGB_MAX_TREES / XGB_MAX_DEPTH / XGB_MAX_NODES, restated. */
export const FORECAST_MAX_TREES = 512;
export const FORECAST_MAX_DEPTH = 6;
export const FORECAST_MAX_NODES = 20000;
/** Earn-in: at least this many labeled rows (the one earn-in law's count). */
export const FORECAST_MIN_LABELED_ROWS = 200;
/** Earn-in: held-out Spearman at or above this bar (A2's 0.3, HEAD_MIN_FIDELITY's value). */
export const FORECAST_MIN_HELD_OUT = 0.3;
/** The calibration criterion's stated band: predicted dead-ground share within ±this of the
 * realized share on the stress corpus (recorded by the trainer's report; see header). */
export const DEAD_GROUND_CALIBRATION_BAND = 0.05;

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
// tasteHead's clampedScore, restated: a Spearman a hair outside [-1, 1] by float error
// clamps to the bound; grossly out-of-range is corruption and still refuses.
const SCORE_EPSILON = 1e-9;
const clampedScore = (v) => (Math.abs(v) <= 1 ? v : Math.abs(v) <= 1 + SCORE_EPSILON ? Math.sign(v) : v);

/** One node: a leaf { leaf } or a split { f, op, v, y, n, gain } — tasteHead's law verbatim,
 * rebuilt clean. Depth counts split levels from the root; the cap bounds the recursion. */
function validateForecastNode(node, features, depth, counter) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return { error: 'bad tree node' };
  counter.nodes += 1;
  if (counter.nodes > FORECAST_MAX_NODES) return { error: 'tree head too large' };
  if (depth > FORECAST_MAX_DEPTH) return { error: 'tree head too deep' };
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
  const y = validateForecastNode(node.y, features, depth + 1, counter);
  if (y.error) return y;
  const n = validateForecastNode(node.n, features, depth + 1, counter);
  if (n.error) return n;
  return { node: { f, op, v, y: y.node, n: n.node, gain } };
}

/** Validate one output's tree head against the dish-forecast universe. */
export function validateForecastTreeHead(h) {
  if (!h || typeof h !== 'object') return { ok: false, error: 'tree head missing' };
  if (h.kind !== FORECAST_HEAD_KIND) return { ok: false, error: `tree head kind must be ${FORECAST_HEAD_KIND}` };
  if (h.objective !== FORECAST_OBJECTIVE)
    return { ok: false, error: `tree head objective must be ${FORECAST_OBJECTIVE}` };
  if (!finite(h.baseScore)) return { ok: false, error: 'bad tree head baseScore' };
  if (!finite(h.fidelity)) return { ok: false, error: 'bad tree head fidelity' };
  const fidelity = clampedScore(h.fidelity);
  if (fidelity < -1 || fidelity > 1) return { ok: false, error: 'bad tree head fidelity' };
  const allowed = new Set(dishForecastFeatureNames());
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
  if (trees.length > FORECAST_MAX_TREES) return { ok: false, error: 'tree head too large' };
  const counter = { nodes: 0 };
  const clean = [];
  for (const t of trees) {
    const v = validateForecastNode(t, features, 0, counter);
    if (v.error) return { ok: false, error: v.error };
    clean.push(v.node);
  }
  return {
    ok: true,
    head: {
      kind: FORECAST_HEAD_KIND,
      objective: FORECAST_OBJECTIVE,
      baseScore: h.baseScore,
      fidelity,
      fitOn: Number(h.fitOn) || 0,
      features: [...features],
      trees: clean,
    },
  };
}

/**
 * Validate one output entry: { version, kind, head, labeledRows, heldOut, trainedAt,
 * featuresVersion } (+ calibrationBand on the deadGround entry). Returns the cleaned
 * entry or null — the artifact validator neutralizes whole on any null (the kdeal law:
 * a half-valid artifact never forecasts half a dish).
 */
export function validateForecastEntry(output, raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!Number.isInteger(raw.version) || raw.version < 1) return null;
  if (raw.kind !== output) return null; // the entry's kind is its key (one vocabulary)
  if (!Number.isInteger(raw.labeledRows) || raw.labeledRows < 0) return null;
  if (!finite(raw.heldOut)) return null;
  const heldOut = clampedScore(raw.heldOut);
  if (heldOut < -1 || heldOut > 1) return null;
  if (raw.featuresVersion !== CULTURE_FORECAST_FEATURES_VERSION) return null;
  const v = validateForecastTreeHead(raw.head);
  if (!v.ok) return null;
  const entry = {
    version: raw.version,
    kind: output,
    head: v.head,
    labeledRows: raw.labeledRows,
    heldOut,
    trainedAt: String(raw.trainedAt || ''),
    featuresVersion: CULTURE_FORECAST_FEATURES_VERSION,
  };
  if (output === 'deadGround') {
    if (!finite(raw.calibrationBand) || raw.calibrationBand <= 0 || raw.calibrationBand > 0.5) return null;
    entry.calibrationBand = raw.calibrationBand;
  }
  return entry;
}

/**
 * Validate a culture-forecast artifact file (a trust boundary: it comes from a file).
 * Returns { ok: true, forecast } with ONLY what the app needs, rebuilt from known fields,
 * or { ok: false, error }. A partial artifact (some outputs trained, some not yet) is
 * well-formed — each output earns in on its own rows — but any MALFORMED entry refuses
 * the whole file: the loader never hands a consumer a half-trusted artifact.
 */
export function validateCultureForecast(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'not a culture-forecast file' };
  if (raw.kind !== CULTURE_FORECAST_KIND) return { ok: false, error: 'not a culture-forecast file (kind)' };
  if (raw.version !== CULTURE_FORECAST_VERSION)
    return { ok: false, error: `culture-forecast v${raw.version} — this app reads v${CULTURE_FORECAST_VERSION}` };
  if (raw.featuresVersion !== CULTURE_FORECAST_FEATURES_VERSION)
    return {
      ok: false,
      error: `forecast was trained on features v${raw.featuresVersion}, app has v${CULTURE_FORECAST_FEATURES_VERSION} — retrain`,
    };
  const outs = raw.outputs;
  if (!outs || typeof outs !== 'object' || Array.isArray(outs)) return { ok: false, error: 'forecast has no outputs' };
  const keys = Object.keys(outs);
  if (!keys.length) return { ok: false, error: 'forecast has no outputs' };
  const outputs = {};
  for (const key of keys) {
    if (!CULTURE_FORECAST_OUTPUTS.includes(key)) return { ok: false, error: `unknown forecast output: ${key}` };
    const entry = validateForecastEntry(key, outs[key]);
    if (!entry) return { ok: false, error: `forecast output unreadable: ${key}` };
    outputs[key] = entry;
  }
  return {
    ok: true,
    forecast: {
      kind: CULTURE_FORECAST_KIND,
      version: CULTURE_FORECAST_VERSION,
      featuresVersion: CULTURE_FORECAST_FEATURES_VERSION,
      trainedAt: String(raw.trainedAt || ''),
      outputs,
    },
  };
}

/** Has this output's head earned in? ≥200 labeled rows AND held-out Spearman ≥ 0.3 (A2). */
export function cultureForecastEarnedIn(entry) {
  return (
    !!entry &&
    Number.isInteger(entry.labeledRows) &&
    entry.labeledRows >= FORECAST_MIN_LABELED_ROWS &&
    finite(entry.heldOut) &&
    entry.heldOut >= FORECAST_MIN_HELD_OUT
  );
}

// ─── the regression walk ────────────────────────────────────────────────────

const treeEq = (a, b) =>
  a === b || (typeof a === 'boolean' && String(a) === b) || (typeof b === 'boolean' && String(b) === a);

function featureValue(features, name) {
  if (name.startsWith('num.')) return (features.num || {})[name.slice(4)] ?? 0;
  return features[name];
}

function walkTree(node, features, names) {
  let cur = node;
  while (!('leaf' in cur)) {
    const val = featureValue(features, names[cur.f]);
    const go = cur.op === '<' ? typeof val === 'number' && Number.isFinite(val) && val < cur.v : treeEq(val, cur.v);
    cur = go ? cur.y : cur.n;
  }
  return cur.leaf;
}

/** One head's raw forecast over a precomputed feature vector: baseScore + Σ leaf margins. */
export function scoreForecastHead(head, features) {
  let margin = head.baseScore;
  for (const t of head.trees) margin += walkTree(t, features, head.features);
  return margin;
}

const clampShare = (x) => Math.max(0, Math.min(1, x));

/**
 * The scorer for one output, or null when the artifact carries no earned-in head for it —
 * the caller then has no forecast for that output, exactly as today. score(snapshot) reads
 * the snapshot through the feature extractor: dieOff / deadGround return a share in
 * [0, 1]; dishCost returns a frame cost in ms, ≥ 0. Deterministic; no state.
 */
export function makeCultureForecastScorer(forecast, output) {
  const entry = forecast && forecast.outputs && forecast.outputs[output];
  if (!cultureForecastEarnedIn(entry)) return null;
  const extract = dishForecastFeatures;
  return {
    id: `xgb-culture-forecast-${output}-v${entry.version}`,
    meta: { artifactVersion: forecast.version, headKind: entry.head.kind },
    score(snapshot) {
      const raw = scoreForecastHead(entry.head, extract(snapshot));
      if (!Number.isFinite(raw)) return output === 'dishCost' ? 0 : 0.5;
      return output === 'dishCost' ? Math.max(0, raw) : clampShare(raw);
    },
  };
}

/**
 * The forecast bundle for one dish state: { dieOff, deadGround, dishCost } with an
 * earned-in scorer or null per output — or null whole when no output has earned in, so a
 * future consumer's gate-closed path is the single null it already handles today (no
 * forecast). This is the ONLY consumer-shaped surface, and nothing consumes it yet.
 */
export function makeCultureForecastScorers(forecast) {
  if (!forecast || !forecast.outputs) return null;
  const dieOff = makeCultureForecastScorer(forecast, 'dieOff');
  const deadGround = makeCultureForecastScorer(forecast, 'deadGround');
  const dishCost = makeCultureForecastScorer(forecast, 'dishCost');
  return dieOff || deadGround || dishCost ? { dieOff, deadGround, dishCost } : null;
}

/**
 * The forecast for one snapshot, or null when the gate is closed for every output (no
 * artifact, or none earned in) — null IS today's consumer-visible output, byte-identical
 * by construction: there is no other value a consumer could have seen before this slice.
 * A partially earned-in bundle reports only its earned outputs; the rest stay null.
 */
export function forecastDish(forecast, snapshot) {
  const scorers = makeCultureForecastScorers(forecast);
  if (!scorers) return null;
  return {
    dieOff: scorers.dieOff ? scorers.dieOff.score(snapshot) : null,
    deadGround: scorers.deadGround ? scorers.deadGround.score(snapshot) : null,
    dishCost: scorers.dishCost ? scorers.dishCost.score(snapshot) : null,
  };
}
