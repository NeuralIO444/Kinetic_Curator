// node src/curator/cultureForecast.selfcheck.mjs
// #2571 — XGBoost CULTURE dish forecasting head, READ-ONLY rails (expansion draft #4):
// a tree head per output (die-off pressure, dead-ground spread, dish frame cost) over
// dish-state features read from the telemetry the dish already publishes. Gate CLOSED:
// no artifact exists, no consumer is wired, and below the A2 earn-in bar every
// consumer-visible output is the null that stands today.
//   1. the feature universe: declared names, and the extractor emits only declared names
//   2. the extractor reads the snapshot's own surfaces (population, food, ground, pins)
//   3. the labeled-row path: snapshot + realized outcomes -> a trainable row; junk refused
//   4. artifact validation: a well-formed artifact validates and cleans; bounds refuse
//   5. the earn-in gate at both edges (199 rows or 0.29 shut; 200 at 0.30 open), per output
//   6. the scorer contracts: shares in [0, 1], cost >= 0, deterministic, stamp provenance
//   7. gate-closed byte-identity: no artifact / below-bar artifact -> the null of today
//   8. the boundary: neither new module imports a CULTURE-owned file (source-shape pin)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CULTURE_FORECAST_FEATURES_VERSION,
  FORECAST_HORIZON_BEATS,
  CULTURE_FORECAST_OUTPUTS,
  dishForecastFeatureNames,
  dishForecastFeatures,
  buildForecastRow,
  validateForecastRow,
  buildForecastDataset,
  FORECAST_ROW_KIND,
} from './cultureForecastFeatures.mjs';
import {
  CULTURE_FORECAST_KIND,
  FORECAST_MIN_LABELED_ROWS,
  FORECAST_MIN_HELD_OUT,
  DEAD_GROUND_CALIBRATION_BAND,
  validateCultureForecast,
  validateForecastEntry,
  cultureForecastEarnedIn,
  makeCultureForecastScorer,
  makeCultureForecastScorers,
  forecastDish,
} from './cultureForecastHead.mjs';

const here = dirname(fileURLToPath(import.meta.url));
let checks = 0;
const ok = (name) => {
  checks++;
  console.log(`  ok ${checks} — ${name}`);
};

// ── fixtures ────────────────────────────────────────────────────────────────
const splitNum = (featIdx, v, yLeaf = 0.2, nLeaf = -0.2) => ({
  f: featIdx,
  op: '<',
  v,
  y: { leaf: yLeaf },
  n: { leaf: nLeaf },
  gain: 1,
});
const NAMES = dishForecastFeatureNames();
const idxOf = (name) => NAMES.indexOf(name);
const treeHead = (features, split, over = {}) => ({
  kind: 'xgboost-trees',
  objective: 'reg:squarederror',
  baseScore: 0.5,
  fidelity: 0.5,
  fitOn: 250,
  features,
  trees: [split],
  ...over,
});
// dieOff splits on num.citizens: a small dish reads low pressure, a crowded one high
const dieOffHead = () => treeHead(['num.citizens'], splitNum(0, 10, -0.3, 0.3));
const deadGroundHead = () => treeHead(['num.deadShare'], splitNum(0, 0.5, -0.2, 0.2));
const dishCostHead = () => treeHead(['num.densityTotal'], { ...splitNum(0, 100, 2, 14) });
const entry = (kind, head, over = {}) => ({
  version: 1,
  kind,
  head,
  labeledRows: 250,
  heldOut: 0.5,
  trainedAt: '2026-11-29',
  featuresVersion: CULTURE_FORECAST_FEATURES_VERSION,
  ...(kind === 'deadGround' ? { calibrationBand: DEAD_GROUND_CALIBRATION_BAND } : {}),
  ...over,
});
const artifactFile = (outputs) => ({
  kind: CULTURE_FORECAST_KIND,
  version: 1,
  featuresVersion: CULTURE_FORECAST_FEATURES_VERSION,
  trainedAt: '2026-11-29',
  outputs,
});
const earnedOutputs = () => ({
  dieOff: entry('dieOff', dieOffHead()),
  deadGround: entry('deadGround', deadGroundHead()),
  dishCost: entry('dishCost', dishCostHead()),
});
const SNAPSHOT = {
  roomEnergy: 'mid',
  citizens: [
    { kind: 'folk', age: 40, fat: 0.8, starving: false, onDead: false },
    { kind: 'folk', age: 2000, fat: 0.2, starving: true, onDead: true },
    { kind: 'beast', age: 300, fat: 0.5, starving: false, onDead: true },
  ],
  morselCount: 6,
  densityField: { total: 30, max: 5, cols: 4, rows: 3, cellSize: 8, tick: 9 },
  lifeField: { cols: 2, rows: 2, gen: 4, level: [1, 0, 0.4, 1], activity: [0.1, 0.3, 0, 0.2] },
  pressure: 0.25,
  pinCount: 3,
  takeAgeBeats: 64,
  prevDeadShare: 0.4,
};

// ── 1. the universe ─────────────────────────────────────────────────────────
{
  assert.deepEqual(CULTURE_FORECAST_OUTPUTS, ['dieOff', 'deadGround', 'dishCost'], 'the three outputs, one vocabulary');
  assert.deepEqual(NAMES.slice(0, 1), ['roomEnergy'], 'the categorical binds first');
  assert.ok(NAMES.includes('num.deadShare') && NAMES.includes('num.deadDelta') && NAMES.includes('num.takeAge'));
  assert.equal(new Set(NAMES).size, NAMES.length, 'no duplicate names');
  const v = dishForecastFeatures(SNAPSHOT);
  for (const k of Object.keys(v)) if (k !== 'num') assert.ok(NAMES.includes(k), `categorical ${k} is declared`);
  for (const k of Object.keys(v.num)) assert.ok(NAMES.includes(`num.${k}`), `numeric ${k} is declared`);
  ok('feature universe: binding order declared; the extractor emits only declared names');
}

// ── 2. the extractor reads the snapshot ─────────────────────────────────────
{
  const v = dishForecastFeatures(SNAPSHOT);
  assert.equal(v.roomEnergy, 'mid');
  assert.equal(v.num.citizens, 2, 'folk counted apart from beasts');
  assert.equal(v.num.beasts, 1);
  assert.equal(v.num.young, 1);
  assert.equal(v.num.old, 1);
  assert.ok(Math.abs(v.num.starvingShare - 1 / 3) < 1e-9);
  assert.ok(Math.abs(v.num.onDeadShare - 2 / 3) < 1e-9, 'two of three stand on dead ground');
  assert.equal(v.num.food, 6);
  assert.equal(v.num.foodPerCitizen, 2);
  assert.equal(v.num.densityTotal, 30);
  assert.equal(v.num.densityMean, 2.5, 'total over the field cells');
  assert.equal(v.num.deadShare, 0.5, 'two of four cells below the living line (0 and 0.4)');
  assert.ok(Math.abs(v.num.deadDelta - 0.1) < 1e-9, 'dead share now minus the previous reading');
  assert.equal(v.num.pressure, 0.25);
  assert.equal(v.num.pins, 3);
  assert.equal(v.num.takeAge, 64);
  const empty = dishForecastFeatures(null);
  assert.deepEqual(empty, { num: { citizens: 0, beasts: 0 } }, 'no snapshot: counts read zero, never a throw');
  ok(
    'extractor: population by kind/age, food per citizen, ground share + delta, position vs ground, pressure, take age',
  );
}

// ── 3. the labeled-row path ─────────────────────────────────────────────────
{
  const row = buildForecastRow(SNAPSHOT, { deaths: 1, deadShare: 0.6, dishCostMs: 9.5 }, { takeId: 'take-7' });
  assert.ok(row, 'a snapshot with citizens labels');
  assert.equal(row.takeId, 'take-7');
  assert.equal(row.horizonBeats, FORECAST_HORIZON_BEATS);
  assert.equal(row.liveTrue, true);
  assert.ok(Math.abs(row.labels.dieOff - 1 / 3) < 1e-9, 'deaths over the snapshot population');
  assert.equal(row.labels.deadGround, 0.6);
  assert.equal(row.labels.dishCost, 9.5);
  assert.ok(validateForecastRow(row));
  assert.equal(buildForecastRow({ citizens: [] }, { deaths: 0, deadShare: 0.5 }), null, 'nobody home: no row');
  assert.equal(buildForecastRow(SNAPSHOT, { deaths: 1 }), null, 'no realized dead share: no row');
  const noCost = buildForecastRow(SNAPSHOT, { deaths: 0, deadShare: 0.5, dishCostMs: null });
  assert.ok(noCost && noCost.labels.dishCost === null, 'an unmeasured cost labels the shares only');
  assert.ok(!validateForecastRow({ ...row, liveTrue: false }), 'a synthesized row is not live-true');
  assert.ok(!validateForecastRow({ ...row, horizonBeats: 99 }), 'an off-horizon row refuses');
  const ds = buildForecastDataset([row, { junk: true }, noCost]);
  assert.equal(ds.kind, FORECAST_ROW_KIND);
  assert.equal(ds.rows.length, 2, 'only valid rows land in the dataset');
  ok('labeled rows: snapshot vs realized outcomes at the ruled horizon, live-true only, trainable shape');
}

// ── 4. artifact validation ──────────────────────────────────────────────────
{
  const r = validateCultureForecast(artifactFile(earnedOutputs()));
  assert.ok(r.ok, 'a well-formed artifact validates');
  assert.equal(r.forecast.outputs.dieOff.head.kind, 'xgboost-trees', 'the head cleans to the tree kind');
  assert.equal(r.forecast.outputs.deadGround.calibrationBand, DEAD_GROUND_CALIBRATION_BAND);
  const partial = validateCultureForecast(artifactFile({ dieOff: entry('dieOff', dieOffHead()) }));
  assert.ok(
    partial.ok && partial.forecast.outputs.dieOff && !partial.forecast.outputs.dishCost,
    'a partial artifact stands',
  );
  const deepSplit = (d) =>
    d === 0 ? { leaf: 0 } : { f: 0, op: '<', v: 1, y: deepSplit(d - 1), n: { leaf: 0 }, gain: 1 };
  const fullSplit = (d) =>
    d === 0 ? { leaf: 0 } : { f: 0, op: '<', v: 1, y: fullSplit(d - 1), n: fullSplit(d - 1), gain: 1 };
  const bad = {
    'wrong file kind': { ...artifactFile(earnedOutputs()), kind: 'kc-taste' },
    'a stale featuresVersion': { ...artifactFile(earnedOutputs()), featuresVersion: 99 },
    'an unknown output': artifactFile({ spread: entry('dieOff', dieOffHead()) }),
    'kind is not its key': artifactFile({ dieOff: entry('deadGround', dieOffHead()) }),
    'a stale entry featuresVersion': artifactFile({ dieOff: entry('dieOff', dieOffHead(), { featuresVersion: 99 }) }),
    'heldOut beyond the clamp band': artifactFile({ dieOff: entry('dieOff', dieOffHead(), { heldOut: 2 }) }),
    'a non-integer labeledRows': artifactFile({ dieOff: entry('dieOff', dieOffHead(), { labeledRows: 12.5 }) }),
    'the classification objective': artifactFile({
      dieOff: entry('dieOff', treeHead(['num.citizens'], splitNum(0, 10), { objective: 'binary:logistic' })),
    }),
    'a feature outside the universe': artifactFile({
      dieOff: entry('dieOff', treeHead(['num.boredom'], splitNum(0, 1))),
    }),
    'a tree deeper than the bound': artifactFile({ dieOff: entry('dieOff', treeHead(['num.citizens'], deepSplit(9))) }),
    'a head with 513 trees': artifactFile({
      dieOff: entry(
        'dieOff',
        treeHead(['num.citizens'], splitNum(0, 10), {
          trees: Array.from({ length: 513 }, () => ({ leaf: 0 })),
        }),
      ),
    }),
    'a head with more than 20000 nodes': artifactFile({
      dieOff: entry(
        'dieOff',
        treeHead(['num.citizens'], splitNum(0, 10), {
          trees: Array.from({ length: 200 }, () => fullSplit(6)),
        }),
      ),
    }),
    'deadGround with a loosened calibration band (0.2)': artifactFile({
      deadGround: entry('deadGround', deadGroundHead(), { calibrationBand: 0.2 }),
    }),
    'deadGround without its calibration band': artifactFile({
      deadGround: (() => {
        const e = entry('deadGround', deadGroundHead());
        delete e.calibrationBand;
        return e;
      })(),
    }),
    'one good output, one bad': artifactFile({
      dieOff: entry('dieOff', dieOffHead()),
      dishCost: entry('dishCost', dishCostHead(), { version: 0 }),
    }),
  };
  for (const [name, file] of Object.entries(bad)) {
    const rr = validateCultureForecast(file);
    assert.ok(!rr.ok, `${name}: the artifact refuses (${rr.error})`);
  }
  assert.equal(
    validateForecastEntry('dieOff', entry('deadGround', dieOffHead())),
    null,
    'the entry validator refuses a kind/key mismatch',
  );
  assert.equal(
    validateForecastEntry('deadGround', entry('deadGround', deadGroundHead(), { calibrationBand: 0.2 })),
    null,
    'a loosened calibration band (0.2) refuses — the band is pinned to the constant',
  );
  assert.ok(
    validateForecastEntry('deadGround', entry('deadGround', deadGroundHead(), { calibrationBand: 0.05 })),
    'the pinned calibration band (0.05) passes',
  );
  assert.equal(validateForecastEntry('deadGround', entry('deadGround', deadGroundHead())).calibrationBand, 0.05);
  ok(
    'validation bounds: kind, versions, unknown outputs, objective, foreign features, depth, 513 trees, >20000 nodes, missing/loosened band — all refuse',
  );
}

// ── 5. the earn-in gate at both edges ───────────────────────────────────────
{
  assert.equal(FORECAST_MIN_LABELED_ROWS, 200, 'the count is the one earn-in law’s 200');
  assert.equal(FORECAST_MIN_HELD_OUT, 0.3, 'the bar is A2’s 0.3');
  const good = earnedOutputs().dieOff;
  assert.ok(cultureForecastEarnedIn(good), '250 rows at 0.5 Spearman earns in');
  assert.ok(!cultureForecastEarnedIn({ ...good, labeledRows: 199 }), '199 rows: shut');
  assert.ok(cultureForecastEarnedIn({ ...good, labeledRows: 200 }), '200 rows: the count edge opens');
  assert.ok(!cultureForecastEarnedIn({ ...good, heldOut: 0.29 }), '0.29 Spearman: shut');
  assert.ok(cultureForecastEarnedIn({ ...good, heldOut: 0.3 }), '0.30 Spearman: the bar edge opens');
  assert.ok(!cultureForecastEarnedIn(null) && !cultureForecastEarnedIn(undefined), 'no entry: shut');
  const mixed = validateCultureForecast(
    artifactFile({
      dieOff: entry('dieOff', dieOffHead()),
      deadGround: entry('deadGround', deadGroundHead(), { heldOut: 0.1 }),
    }),
  ).forecast;
  const scorers = makeCultureForecastScorers(mixed);
  assert.ok(scorers && scorers.dieOff && !scorers.deadGround && !scorers.dishCost, 'the gate is per output');
  ok('earn-in gate: ≥200 labeled rows AND held-out ≥ 0.3, per output; 199 / 0.29 stay shut, 200 / 0.30 open');
}

// ── 6. the scorer contracts ─────────────────────────────────────────────────
{
  const forecast = validateCultureForecast(artifactFile(earnedOutputs())).forecast;
  const s = makeCultureForecastScorer(forecast, 'dieOff');
  assert.equal(s.id, 'xgb-culture-forecast-dieOff-v1');
  assert.deepEqual(s.meta, { artifactVersion: 1, headKind: 'xgboost-trees' }, 'the stamp provenance rides the scorer');
  const quiet = { ...SNAPSHOT, citizens: SNAPSHOT.citizens.slice(0, 2) };
  // rebuild a low-population snapshot: citizens feature counts folk only — use a bare snapshot
  const few = dishForecastFeatures({ citizens: [{ kind: 'folk' }] });
  assert.equal(few.num.citizens, 1);
  const pFew = s.score({ citizens: [{ kind: 'folk' }] });
  const pMany = s.score({
    citizens: Array.from({ length: 20 }, () => ({ kind: 'folk' })),
  });
  assert.ok(pFew < pMany, `the fixture head reads more pressure on a crowded dish (${pFew} vs ${pMany})`);
  assert.ok(pFew >= 0 && pMany <= 1, 'die-off is a share in [0, 1]');
  assert.equal(s.score({ citizens: [{ kind: 'folk' }] }), pFew, 'the walk is deterministic');
  const cost = makeCultureForecastScorer(forecast, 'dishCost');
  const ms = cost.score(SNAPSHOT);
  assert.ok(Number.isFinite(ms) && ms >= 0, 'dish cost is a non-negative ms reading');
  const out = forecastDish(forecast, SNAPSHOT);
  assert.ok(
    out && out.dieOff !== null && out.deadGround !== null && out.dishCost !== null,
    'an earned-in artifact forecasts all three',
  );
  assert.equal(makeCultureForecastScorer(forecast, 'spread'), null, 'an unknown output has no scorer');
  void quiet;
  ok('scorer contracts: { id, score, meta }; shares in [0, 1], cost ≥ 0, deterministic, head-ordered');
}

// ── 7. gate-closed byte-identity ────────────────────────────────────────────
{
  assert.equal(forecastDish(null, SNAPSHOT), null, 'no artifact: no forecast — today’s output');
  assert.equal(makeCultureForecastScorers(null), null, 'no artifact: no scorers');
  const belowBar = validateCultureForecast(
    artifactFile({
      dieOff: entry('dieOff', dieOffHead(), { heldOut: 0.29 }),
      deadGround: entry('deadGround', deadGroundHead(), { labeledRows: 199 }),
      dishCost: entry('dishCost', dishCostHead(), { heldOut: 0.1, labeledRows: 12 }),
    }),
  ).forecast;
  assert.equal(makeCultureForecastScorers(belowBar), null, 'every output below the gate: no scorers');
  assert.equal(
    JSON.stringify(forecastDish(belowBar, SNAPSHOT)),
    JSON.stringify(null),
    'below the bar, the forecast is byte-identically the null of today',
  );
  assert.equal(JSON.stringify(forecastDish(undefined, SNAPSHOT)), 'null', 'an absent artifact is the same null');
  ok('gate-closed byte-identity: no artifact or only below-bar heads forecast exactly the null that stands today');
}

// ── 8. the boundary: import allowlist ───────────────────────────────────────
{
  // Extract every module specifier: static import-from, side-effect import,
  // export-from, and dynamic import() — so a dynamic or read-side import
  // cannot slip past a pattern that only looks at static `from '...'` lines.
  const specifiersOf = (src) => {
    const specs = [];
    const patterns = [
      /\bimport\s+[\s\S]*?\bfrom\s*['"]([^'"]+)['"]/g,
      /\bimport\s*['"]([^'"]+)['"]/g,
      /\bexport\s+[\s\S]*?\bfrom\s*['"]([^'"]+)['"]/g,
      /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    ];
    for (const re of patterns) {
      let m;
      while ((m = re.exec(src)) !== null) specs.push(m[1]);
    }
    return specs.sort();
  };
  const allowlist = {
    'cultureForecastFeatures.mjs': [],
    'cultureForecastHead.mjs': ['./cultureForecastFeatures.mjs'],
  };
  for (const [f, allowed] of Object.entries(allowlist)) {
    const src = readFileSync(join(here, f), 'utf8');
    assert.deepEqual(specifiersOf(src), [...allowed].sort(), `${f}: imports exactly its allowlist`);
    assert.ok(
      !/setCultureRoom|stepCultureWorld|dealCulture|retireCulture/.test(src),
      `${f}: no CULTURE door is called`,
    );
  }
  ok(
    'boundary: cultureForecastFeatures.mjs imports nothing; cultureForecastHead.mjs imports only ./cultureForecastFeatures.mjs (all specifier forms checked); no CULTURE door called',
  );
}

console.log(`cultureForecast.selfcheck: OK (${checks} checks)`);
