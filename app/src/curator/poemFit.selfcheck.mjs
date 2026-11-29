// node src/curator/poemFit.selfcheck.mjs
// #2570 — XGBoost poem-fit head for the standing poem's critical pass (expansion draft #3):
// a tree head over the voice feature discipline extended with stage context scores poem/stage
// fit in [0, 1]; two bands fixed at training time read the poles (below low = empty, above
// high = crowded, between = no request). Rails only, gate CLOSED: this slice does NOT rewire
// the live revision-request path — fieldRevision's register heuristic stays in charge until
// the head earns in (≥200 labeled rows AND held-out Spearman ≥ 0.3, the A2 law) and a later
// slice wires the scorer in.
//   1. the feature universe: declared names in binding order; the extractor emits only them
//   2. the extractor reads the pairing: poem length/density, stage population, dwell, type share, voice family
//   3. artifact validation: a well-formed poemfit section validates and cleans; an absent one changes nothing
//   4. validation bounds: every malformed shape neutralizes the section (the taste itself stands)
//   5. the earn-in gate at both edges: 199 rows or 0.29 stays shut; 200 rows at 0.30 opens
//   6. the scorer contract: fit scores in [0, 1], deterministic, meta carries the stamp provenance
//   7. band behavior: below low reads empty, above high reads crowded, between (edges included) requests nothing
//   8. gate-closed byte-identity: the live request path judges identically with no head, a
//      below-gate head, and an earned-in head — and its sources never consult the head
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { POEMFIT_FEATURES_VERSION, poemFitFeatureNames, poemFitFeatures } from './poemFitFeatures.mjs';
import {
  validateTaste,
  validatePoemFitSection,
  poemFitHeadEarnedIn,
  poemFitBandRead,
  makePoemFitScorer,
  poemFitRequest,
  POEMFIT_MIN_LABELED_ROWS,
} from './tasteHead.js';
import { FEATURES_VERSION } from './recipeFeatures.js';
import { judgeStandingPoem, classifyTempo } from './fieldRevision.mjs';
import { fieldFormForDeal } from '../poets/fieldForm.js';
import { mkRng } from '../engine/prng.js';

const here = dirname(fileURLToPath(import.meta.url));
let checks = 0;
const ok = (name) => {
  checks++;
  console.log(`  ok ${checks} — ${name}`);
};

// ── fixtures ────────────────────────────────────────────────────────────────
// A one-split head on the piece's density: sparse pieces score low (the empty pole),
// dense pieces score high (the crowded pole). sigmoid(±2) ≈ 0.119 / 0.881.
const densityHead = () => ({
  objective: 'binary:logistic',
  baseScore: 0,
  fidelity: 0.5,
  fitOn: 250,
  features: ['num.density'],
  trees: [{ f: 0, op: '<', v: 0.25, y: { leaf: -2 }, n: { leaf: 2 }, gain: 1 }],
});
const flatHead = () => ({
  objective: 'binary:logistic',
  baseScore: 0,
  fidelity: 0.5,
  fitOn: 250,
  features: ['num.density'],
  trees: [{ leaf: 0 }],
});
const entry = (head, over = {}) => ({
  version: 1,
  kind: 'poemfit',
  head,
  bands: { low: 0.35, high: 0.65 },
  labeledRows: 250,
  heldOut: 0.5,
  trainedAt: '2026-11-29',
  featuresVersion: POEMFIT_FEATURES_VERSION,
  ...over,
});
const tasteFile = (poemfit) => ({
  kind: 'kc-taste',
  version: 1,
  featuresVersion: FEATURES_VERSION,
  model: 'fixture',
  dims: 0,
  trainedAt: '',
  labels: { likes: 0, passes: 0 },
  head: { terms: {}, num: {}, bias: 0, fidelity: 0.5, fitOn: 0 },
  ...(poemfit ? { poemfit } : {}),
});
const sparsePairing = {
  form: { poetId: 'greenleaf', pieceId: 'g5', layout: 'grid', stamps: new Array(12) },
  stage: { population: 100, dwellMs: 30000, typeAreaShare: 0.2 },
};
const densePairing = { form: { poetId: 'greenleaf', pieceId: 'g1', layout: 'grid', stamps: new Array(40) } };

// ── 1. the universe ─────────────────────────────────────────────────────────
{
  const names = poemFitFeatureNames();
  assert.deepEqual(names.slice(0, 5), ['poet', 'register', 'layout', 'script', 'doctrine'], 'categoricals bind first');
  assert.ok(names.includes('num.density') && names.includes('num.typeAreaShare'), 'stage-context numerics declared');
  assert.equal(new Set(names).size, names.length, 'no duplicate names');
  const v = poemFitFeatures(sparsePairing);
  for (const k of Object.keys(v)) if (k !== 'num') assert.ok(names.includes(k), `categorical ${k} is declared`);
  for (const k of Object.keys(v.num)) assert.ok(names.includes(`num.${k}`), `numeric ${k} is declared`);
  ok('feature universe: binding order declared; the extractor emits only declared names');
}

// ── 2. the extractor reads the pairing ──────────────────────────────────────
{
  const v = poemFitFeatures(sparsePairing);
  assert.equal(v.poet, 'greenleaf', 'the voice family is the poem’s poet');
  assert.equal(v.register, 'cover', 'the register reads off the piece');
  assert.equal(v.layout, 'grid');
  assert.equal(v.num.lines, 1, 'HARVEST is one line');
  assert.equal(v.num.words, 1);
  assert.equal(v.num.density, 0.15, 'the piece’s own density');
  assert.equal(v.num.stamps, 12);
  assert.equal(v.num.stagePopulation, 100);
  assert.ok(Math.abs(v.num.populationRatio - 0.12) < 1e-9, 'poem length against stage population');
  assert.equal(v.num.dwellMs, 30000, 'dwell time rides the vector');
  assert.equal(v.num.typeAreaShare, 0.2, 'type area share rides the vector');
  const bare = poemFitFeatures({ form: { poetId: 'nobody', pieceId: 'x' } });
  assert.ok(!('register' in bare) && !('lines' in bare.num), 'an unknown piece: its facts stay honestly absent');
  ok('extractor: voice family, register, length/density, population ratio, dwell, type share; absence stays absence');
}

// ── 3. validation: well-formed stands, absent changes nothing ──────────────
{
  const r = validateTaste(tasteFile(entry(densityHead())));
  assert.ok(r.ok, 'a taste carrying a poemfit section validates');
  assert.ok(r.taste.poemfit, 'the entry survives');
  assert.equal(r.taste.poemfit.head.kind, 'xgboost-trees', 'the head cleans to the tree kind');
  assert.deepEqual(r.taste.poemfit.bands, { low: 0.35, high: 0.65 }, 'the training-time bands survive');
  assert.equal(r.taste.poemfit.labeledRows, 250);
  const bare = validateTaste(tasteFile(null));
  assert.ok(bare.ok && !('poemfit' in bare.taste), 'no section: the taste is exactly the object it always was');
  ok('validation: a well-formed poemfit section validates and cleans; an absent one adds nothing');
}

// ── 4. validation bounds: malformed neutralizes ─────────────────────────────
{
  const deepSplit = (d) =>
    d === 0 ? { leaf: 0 } : { f: 0, op: '<', v: 1, y: deepSplit(d - 1), n: { leaf: 0 }, gain: 1 };
  const manyTrees = { ...densityHead(), trees: Array.from({ length: 513 }, () => ({ leaf: 0 })) };
  const cases = {
    'kind is not its section': entry(densityHead(), { kind: 'voice' }),
    'a stale featuresVersion': entry(densityHead(), { featuresVersion: 99 }),
    'heldOut beyond the clamp band': entry(densityHead(), { heldOut: 2 }),
    'a non-integer labeledRows': entry(densityHead(), { labeledRows: 12.5 }),
    'a feature outside the universe': {
      ...entry(densityHead()),
      head: {
        objective: 'binary:logistic',
        baseScore: 0,
        fidelity: 0.5,
        fitOn: 1,
        features: ['num.boredom'],
        trees: [{ f: 0, op: '<', v: 1, y: { leaf: 1 }, n: { leaf: -1 }, gain: 1 }],
      },
    },
    'bands inverted': entry(densityHead(), { bands: { low: 0.65, high: 0.35 } }),
    'bands touching': entry(densityHead(), { bands: { low: 0.5, high: 0.5 } }),
    'a band outside [0, 1]': entry(densityHead(), { bands: { low: -0.1, high: 0.65 } }),
    'a tree deeper than the bound': entry({ ...densityHead(), trees: [deepSplit(9)] }),
    'more trees than the bound': entry(manyTrees),
  };
  for (const [name, poemfit] of Object.entries(cases)) {
    const r = validateTaste(tasteFile(poemfit));
    assert.ok(r.ok, `${name}: the taste itself still validates`);
    assert.ok(!('poemfit' in r.taste), `${name}: the section neutralizes whole`);
    assert.equal(validatePoemFitSection(poemfit), null, `${name}: the section validator refuses`);
  }
  ok(
    'validation bounds: kind, stale universe, bad stamps, foreign features, band law, depth, tree count — all neutralize',
  );
}

// ── 5. the earn-in gate at both edges ───────────────────────────────────────
{
  assert.equal(POEMFIT_MIN_LABELED_ROWS, 200, 'the count is the one earn-in law’s 200');
  const good = validatePoemFitSection(entry(densityHead()));
  assert.ok(poemFitHeadEarnedIn(good), '250 rows at 0.5 Spearman earns in');
  assert.ok(!poemFitHeadEarnedIn({ ...good, heldOut: 0.29 }), '0.29 Spearman: shut');
  assert.ok(poemFitHeadEarnedIn({ ...good, heldOut: 0.3 }), '0.30 Spearman exactly: open');
  assert.ok(!poemFitHeadEarnedIn({ ...good, labeledRows: 199 }), '199 rows: shut');
  assert.ok(poemFitHeadEarnedIn({ ...good, labeledRows: 200 }), '200 rows exactly: open');
  assert.ok(!poemFitHeadEarnedIn(null) && !poemFitHeadEarnedIn(undefined), 'no entry: shut');
  const shut = validateTaste(tasteFile(entry(densityHead(), { labeledRows: 199 }))).taste;
  assert.equal(makePoemFitScorer(shut), null, 'a below-gate taste yields no scorer');
  assert.equal(poemFitRequest(shut, sparsePairing), null, 'a below-gate taste requests nothing');
  assert.equal(makePoemFitScorer(validateTaste(tasteFile(null)).taste), null, 'no section: no scorer');
  ok('earn-in gate: ≥200 labeled rows AND held-out ≥ 0.3; one row or one hundredth short stays shut');
}

// ── 6. the scorer contract ──────────────────────────────────────────────────
{
  const taste = validateTaste(tasteFile(entry(densityHead()))).taste;
  const s = makePoemFitScorer(taste);
  assert.equal(s.id, 'xgb-poemfit-v1');
  assert.deepEqual(s.meta, { tasteVersion: 1, headKind: 'xgboost-trees' }, 'the stamp provenance rides the scorer');
  const pSparse = s.score(sparsePairing);
  const pDense = s.score(densePairing);
  assert.ok(
    pSparse < 0.35 && pDense > 0.65,
    `the fixture head separates the poles (${pSparse.toFixed(3)} vs ${pDense.toFixed(3)})`,
  );
  assert.ok(pSparse >= 0 && pDense <= 1, 'scores are fit scores in [0, 1]');
  assert.equal(s.score(sparsePairing), pSparse, 'the walk is deterministic');
  ok('scorer contract: { id, score, read, meta }; fit scores in [0, 1], deterministic, head-ordered');
}

// ── 7. band behavior ────────────────────────────────────────────────────────
{
  const bands = { low: 0.35, high: 0.65 };
  assert.equal(poemFitBandRead(0.1, bands), 'empty', 'below the low band reads empty');
  assert.equal(poemFitBandRead(0.9, bands), 'crowded', 'above the high band reads crowded');
  assert.equal(poemFitBandRead(0.5, bands), null, 'between the bands requests nothing');
  assert.equal(poemFitBandRead(0.35, bands), null, 'the low edge itself is between — no request');
  assert.equal(poemFitBandRead(0.65, bands), null, 'the high edge itself is between — no request');
  const taste = validateTaste(tasteFile(entry(densityHead()))).taste;
  const s = makePoemFitScorer(taste);
  assert.equal(s.read(sparsePairing).read, 'empty');
  assert.equal(s.read(densePairing).read, 'crowded');
  assert.deepEqual(poemFitRequest(taste, sparsePairing), {
    score: s.score(sparsePairing),
    read: 'empty',
    doctrine: 'carson',
  });
  assert.equal(poemFitRequest(taste, densePairing).doctrine, 'ashworth', 'the crowded pole names ASHWORTH’s seat');
  const flat = validateTaste(tasteFile(entry(flatHead()))).taste;
  assert.equal(makePoemFitScorer(flat).read(sparsePairing).read, null, 'a mid score between the bands reads nothing');
  assert.equal(poemFitRequest(flat, sparsePairing), null, 'between the bands: no request');
  ok('bands: below low = empty (CARSON), above high = crowded (ASHWORTH), between incl. edges = no request');
}

// ── 8. gate-closed byte-identity of the live request path ───────────────────
{
  const forms = [
    fieldFormForDeal({ poetId: 'gibson', pieceId: 'w5' }, mkRng(3)),
    fieldFormForDeal({ poetId: 'gibson', pieceId: 'w11' }, mkRng(3)),
    fieldFormForDeal({ poetId: 'gibson', pieceId: 'w8' }, mkRng(3)),
    fieldFormForDeal({ poetId: 'greenleaf', pieceId: 'g1' }, mkRng(3)),
  ];
  const snapshot = { away: false, rollsLastMinute: 0, lastTweak: null, undoBurstSize: 0, now: 100000 };
  const judgeAll = () => JSON.stringify([...forms.map((f) => judgeStandingPoem(f)), classifyTempo(snapshot, 100000)]);
  const baseline = judgeAll();
  const belowGate = validateTaste(tasteFile(entry(densityHead(), { heldOut: 0.29 }))).taste;
  const earned = validateTaste(tasteFile(entry(densityHead()))).taste;
  assert.equal(poemFitRequest(belowGate, { form: forms[0] }), null, 'below the gate the head is silent');
  assert.ok(
    poemFitRequest(earned, { form: forms[0] }),
    'the earned fixture head CAN speak — through its own door only',
  );
  assert.equal(judgeAll(), baseline, 'the heuristic judges identically whatever the taste carries');
  for (const src of ['fieldRevision.mjs', 'fieldRevisionLive.js']) {
    const text = readFileSync(join(here, src), 'utf8');
    assert.ok(!text.includes('poemFit'), `${src}: the live path never consults the head in this slice`);
  }
  ok(
    'byte-identity: no head, below-gate head, earned head — the live request path output is identical; it never reads the head',
  );
}

console.log(`poemFit.selfcheck: OK (${checks} checks)`);
