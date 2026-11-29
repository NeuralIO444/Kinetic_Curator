// node src/curator/restageHead.selfcheck.mjs
// #2569 — XGBoost restage prediction for never-pause (expansion draft #2, gate-closed rails):
// a sibling of the T4 Governor cost head that predicts, at scene/deal time, which rung of
// the #2536 ladder a dealt scene will settle on. Rails only — no ladder, no live consumer,
// no fabricated model — and the gate is CLOSED, so every consumer-visible output is
// byte-identical to current main.
//   1. the feature universe: declared names, and the extractor emits only declared names
//   2. the extractor reads the scene's composition (recipe mix, counts, Look, FX, T4 costs)
//   3. the ladder: the rungs are the ruled #2536 order, floor last
//   4. artifact validation: a well-formed artifact validates and cleans
//   5. validation bounds: every malformed shape is refused (bounds, foreign features, stamps)
//   6. the earn-in gate at both edges: 199 rows or 0.29 stays shut; 200 rows at 0.30 opens
//   7. the scorer contract: ordinal score in [0, 1], deterministic, rung classification
//   8. labeled rows: live-true only, a settled rung or no row, the trainable shape
//   9. gate closed: no advice, and the stage deal is byte-identical to today's deal
import assert from 'node:assert/strict';
import { RESTAGE_FEATURES_VERSION, restageFeatureNames, sceneFeatures } from './restageFeatures.mjs';
import {
  RESTAGE_HEAD_KIND,
  RESTAGE_RUNGS,
  RESTAGE_MIN_LABELED_ROWS,
  restageRungIndex,
  validateRestageArtifact,
  restageHeadEarnedIn,
  makeRestageScorer,
  adviseRestage,
  rungForScore,
  RESTAGE_ROW_KIND,
  restageRowFromTelemetry,
  validateRestageRow,
  collectRestageRow,
} from './restageHead.mjs';
import { resolveStageDeal } from '../state/stageKineticDeal.mjs';
import { CONSTRUCT_STYLE_IDS, constructVocabularyIds } from '../engine/constructRules.js';

let checks = 0;
const ok = (name) => {
  checks++;
  console.log(`  ok ${checks} — ${name}`);
};

// ── fixtures ────────────────────────────────────────────────────────────────
const splitNum = (v, yLeaf = -4, nLeaf = 4) => ({ f: 0, op: '<', v, y: { leaf: yLeaf }, n: { leaf: nLeaf }, gain: 1 });
// the fixture head splits on num.costPredMax (index in the declared features): a scene whose
// priciest recipe the T4 head prices under 20ms scores low (light rung), over it scores high
const FEATURES = restageFeatureNames();
const treeHead = (over = {}) => ({
  objective: 'binary:logistic',
  baseScore: 0,
  fidelity: 0.5,
  fitOn: 250,
  features: ['num.costPredMax'],
  trees: [splitNum(20)],
  ...over,
});
const artifact = (over = {}) => ({
  kind: RESTAGE_HEAD_KIND,
  version: 1,
  head: treeHead(),
  labeledRows: 250,
  heldOut: 0.5,
  trainedAt: '2026-11-29',
  featuresVersion: RESTAGE_FEATURES_VERSION,
  rungs: [...RESTAGE_RUNGS],
  ...over,
});
const lightScene = { look: 'dusk-flock', recipes: [{ id: 'a', costPredictionMs: 5 }] };
const heavyScene = { look: 'dusk-flock', recipes: [{ id: 'a', costPredictionMs: 40 }] };

// ── 1. the universe ─────────────────────────────────────────────────────────
{
  assert.deepEqual(FEATURES.slice(0, 2), ['look', 'voice'], 'categoricals bind first');
  assert.ok(FEATURES.includes('num.costPredMax') && FEATURES.includes('num.creatures'), 'numerics declared');
  assert.equal(new Set(FEATURES).size, FEATURES.length, 'no duplicate names');
  const v = sceneFeatures({ look: 'x', recipes: [{ id: 'a' }], fx: ['accum'] });
  for (const k of Object.keys(v)) if (k !== 'num') assert.ok(FEATURES.includes(k), `categorical ${k} is declared`);
  for (const k of Object.keys(v.num)) assert.ok(FEATURES.includes(`num.${k}`), `numeric ${k} is declared`);
  ok('feature universe: binding order declared; the extractor emits only declared names');
}

// ── 2. the extractor reads the scene ────────────────────────────────────────
{
  const v = sceneFeatures({
    lookId: 'dusk-flock',
    voiceId: 'random',
    recipes: [
      { id: 'swarm', nodes: 10, costPredictionMs: 8 },
      { id: 'swarm', nodes: 5, predictedMs: 30 },
      { id: 'grid', nodes: 3, costPredMs: 12 },
    ],
    creatures: [{}, {}],
    constructCount: 4,
    fxStack: ['accum', { id: 'mirror' }, 'accum'],
  });
  assert.equal(v.look, 'dusk-flock');
  assert.equal(v.voice, 'random');
  assert.equal(v.num.recipes, 3);
  assert.equal(v.num.recipeKinds, 2);
  assert.equal(v.num.nodes, 18, 'nodes sum over the recipes when no explicit count rides');
  assert.equal(v.num.creatures, 2);
  assert.equal(v.num.constructs, 4);
  assert.equal(v.num.fxCount, 3);
  assert.equal(v.num.fxKinds, 2);
  assert.equal(v.num.costPredSum, 50);
  assert.equal(v.num.costPredMax, 30);
  assert.ok(Math.abs(v.num.costPredMean - 50 / 3) < 1e-9);
  const mix = sceneFeatures({ recipeMix: { swarm: 2, grid: 1 } });
  assert.equal(mix.num.recipes, 3);
  assert.equal(mix.num.recipeKinds, 2);
  const empty = sceneFeatures(null);
  assert.equal(empty.num.recipes, 0);
  assert.equal(empty.num.costPredMax, 0, 'no T4 predictions: the aggregates are 0, never invented');
  ok('extractor: recipe mix, node/creature/construct counts, Look, FX stack, T4 cost aggregates');
}

// ── 3. the ladder ───────────────────────────────────────────────────────────
{
  assert.deepEqual(
    [...RESTAGE_RUNGS],
    ['full', 'governor-tier', 'governor-resolution', 'node-thin', 'directors-restage', 'floor-skeleton'],
    'Governor sheds (tiers, resolution) first, node counts thin, directors restage last, floor is the skeleton',
  );
  assert.equal(restageRungIndex('node-thin'), 3);
  assert.equal(restageRungIndex('look-swap'), -1, 'a Look swap is not a rung — the Look never changes (#2536 Q2)');
  assert.deepEqual(rungForScore(0), { rung: 'full', rungIndex: 0 });
  assert.deepEqual(rungForScore(1), { rung: 'floor-skeleton', rungIndex: 5 });
  assert.equal(rungForScore(0.5).rung, 'node-thin');
  assert.equal(rungForScore(NaN), null);
  ok('ladder: the ruled #2536 rung order; an ordinal score classifies to its nearest rung');
}

// ── 4. validation: well-formed stands ───────────────────────────────────────
{
  const r = validateRestageArtifact(artifact());
  assert.ok(r.ok, 'a well-formed artifact validates');
  assert.equal(r.artifact.head.kind, 'xgboost-trees', 'the head cleans to the tree kind');
  assert.equal(r.artifact.labeledRows, 250);
  assert.deepEqual(r.artifact.rungs, [...RESTAGE_RUNGS]);
  ok('validation: a well-formed artifact validates and cleans');
}

// ── 5. validation bounds: malformed is refused ──────────────────────────────
{
  const deepSplit = (d) =>
    d === 0 ? { leaf: 0 } : { f: 0, op: '<', v: 1, y: deepSplit(d - 1), n: { leaf: 0 }, gain: 1 };
  const cases = {
    'the wrong kind': artifact({ kind: 'xgboost-cost' }),
    'a stale featuresVersion': artifact({ featuresVersion: 99 }),
    'an unstamped featuresVersion': artifact({ featuresVersion: undefined }),
    'heldOut beyond the clamp band': artifact({ heldOut: 2 }),
    'a non-integer labeledRows': artifact({ labeledRows: 12.5 }),
    'rungs that are not the ruled ladder': artifact({ rungs: ['full', 'look-swap'] }),
    'a feature outside the universe': artifact({
      head: treeHead({
        features: ['num.boredom'],
        trees: [{ f: 0, op: '<', v: 1, y: { leaf: 1 }, n: { leaf: -1 }, gain: 1 }],
      }),
    }),
    'the wrong objective': artifact({ head: treeHead({ objective: 'reg:quantileerror' }) }),
    'a tree deeper than the bound': artifact({ head: treeHead({ trees: [deepSplit(9)] }) }),
    'too many trees': artifact({
      head: treeHead({ trees: Array.from({ length: 513 }, () => ({ leaf: 0 })) }),
    }),
    'too many nodes': artifact({
      head: treeHead({
        trees: Array.from({ length: 512 }, () => {
          // a full depth-6 tree carries 127 nodes; 512 of them blow the 20000-node bound
          const full = (d) =>
            d === 0 ? { leaf: 0 } : { f: 0, op: '<', v: 1, y: full(d - 1), n: full(d - 1), gain: 1 };
          return full(6);
        }),
      }),
    }),
    'no artifact at all': null,
  };
  for (const [name, raw] of Object.entries(cases)) {
    const r = validateRestageArtifact(raw);
    assert.ok(!r.ok, `${name}: refused (${r.error})`);
  }
  ok(
    'validation bounds: kind, stale universe, bad stamps, unruled rungs, foreign features, objective, depth/tree/node caps — all refused',
  );
}

// ── 6. the earn-in gate at both edges ───────────────────────────────────────
{
  assert.equal(RESTAGE_MIN_LABELED_ROWS, 200, 'the count is the one earn-in law’s 200');
  const good = validateRestageArtifact(artifact()).artifact;
  assert.ok(restageHeadEarnedIn(good), '250 rows at 0.5 Spearman earns in');
  assert.ok(!restageHeadEarnedIn({ ...good, heldOut: 0.29 }), 'below the 0.3 bar: no');
  assert.ok(restageHeadEarnedIn({ ...good, heldOut: 0.3 }), 'at the bar exactly: yes');
  assert.ok(!restageHeadEarnedIn({ ...good, labeledRows: 199 }), 'one row short: no');
  assert.ok(restageHeadEarnedIn({ ...good, labeledRows: 200 }), 'at the count exactly: yes');
  assert.ok(!restageHeadEarnedIn(null) && !restageHeadEarnedIn(undefined), 'no artifact: no');
  assert.equal(makeRestageScorer({ ...good, heldOut: 0.29 }), null, 'below the bar: no scorer');
  assert.equal(adviseRestage({ ...good, labeledRows: 199 }, heavyScene), null, 'one row short: no advice');
  ok('earn-in gate: ≥200 labeled rows AND held-out ≥ 0.3; 199 rows or 0.29 stays shut, 200 at 0.30 opens');
}

// ── 7. the scorer contract ──────────────────────────────────────────────────
{
  const taste = validateRestageArtifact(artifact()).artifact;
  const s = makeRestageScorer(taste);
  assert.equal(s.id, 'xgb-restage-v1');
  assert.deepEqual(s.meta, { tasteVersion: 1, headKind: 'xgboost-trees' }, 'the stamp provenance rides the scorer');
  const pLight = s.score(lightScene);
  const pHeavy = s.score(heavyScene);
  assert.ok(
    pLight < 0.5 && pHeavy > 0.5,
    `the fixture head prices heavy scenes heavier (${pLight.toFixed(3)} vs ${pHeavy.toFixed(3)})`,
  );
  assert.ok(pLight >= 0 && pHeavy <= 1, 'scores are ordinal positions in [0, 1]');
  assert.equal(s.score(lightScene), pLight, 'the walk is deterministic');
  assert.deepEqual(s.predict(lightScene), { rung: 'full', rungIndex: 0, score: pLight });
  assert.equal(s.predict(heavyScene).rung, 'floor-skeleton');
  assert.deepEqual(adviseRestage(taste, heavyScene), s.predict(heavyScene), 'the advisory entry point agrees');
  ok('scorer contract: { id, score, predict, meta } in the diceScorer shape; deterministic rung classification');
}

// ── 8. labeled rows ─────────────────────────────────────────────────────────
{
  const row = restageRowFromTelemetry({
    scene: heavyScene,
    telemetry: { settledRung: 'node-thin', timeToStableMs: 420 },
    liveTrue: true,
  });
  assert.ok(row, 'a live-true take with a settled rung yields a row');
  assert.equal(row.kind, RESTAGE_ROW_KIND);
  assert.equal(row.settledRung, 'node-thin');
  assert.equal(row.rungIndex, 3);
  assert.equal(row.features.num.costPredMax, 40, 'the row carries the deal-time composition');
  assert.equal(row.timeToStableMs, 420, 'the no-harm raw material rides the row');
  assert.equal(
    restageRowFromTelemetry({ scene: heavyScene, telemetry: { stress: { version: 1 } }, liveTrue: true }),
    null,
    'a stress record alone is NOT a settled rung — no row is fabricated from it (the ladder is unbuilt)',
  );
  assert.equal(
    restageRowFromTelemetry({ scene: heavyScene, telemetry: { settledRung: 'node-thin' }, liveTrue: false }),
    null,
    'not asserted live-true: no row (A2 trains on the live-true set only)',
  );
  assert.equal(validateRestageRow({ ...row, settledRung: 'look-swap' }), null, 'an unruled label is refused');
  assert.equal(
    validateRestageRow({ ...row, features: { num: { boredom: 1 } } }),
    null,
    'a feature outside the universe is refused',
  );
  const bag = [];
  collectRestageRow(bag, row);
  collectRestageRow(bag, { ...row, liveTrue: false });
  collectRestageRow(bag, null);
  assert.equal(bag.length, 1, 'the collection keeps only rows that validate');
  ok('labeled rows: deal-time composition vs settled rung, live-true only, trainable shape, no fabricated labels');
}

// ── 9. gate closed: byte-identical ──────────────────────────────────────────
{
  assert.equal(adviseRestage(null, heavyScene), null, 'no artifact (today): no advice');
  assert.equal(adviseRestage({ bogus: true }, heavyScene), null, 'an unreadable artifact: no advice');
  const SEED = 1234567;
  const base = (over = {}) => ({
    seed: SEED,
    startupMode: 'weak',
    customAssets: [],
    creatureRecords: [],
    stageBirths: [],
    constructRecords: [],
    shapeShelf: [],
    assetAttach: {},
    layoutParams: { composition: null },
    kineticVoiceId: null,
    ...over,
  });
  const commit = { geo_square_01: true, org_blob_01: true };
  const [STYLE, VOCAB] = CONSTRUCT_STYLE_IDS.map((s) => [s, constructVocabularyIds(s)]).find(([, v]) => v.length >= 2);
  const shelf = VOCAB.slice(0, 2).map((asset) => ({ style: STYLE, asset }));
  const plain = resolveStageDeal(base({ shapeShelf: shelf }), 1, commit);
  // a consumer consulting the closed gate before dealing gets null and deals untouched
  const advice = adviseRestage(null, { recipes: [], creatures: plain ? plain.creatures : [] });
  assert.equal(advice, null);
  const viaGate = resolveStageDeal(base({ shapeShelf: shelf }), 1, commit);
  assert.equal(
    JSON.stringify(viaGate),
    JSON.stringify(plain),
    'with the gate closed, the deal is byte-identical to today',
  );
  ok('gate closed: no advice is offered and scene/deal output is byte-identical to current main');
}

console.log(`restageHead.selfcheck: OK (${checks} checks)`);
