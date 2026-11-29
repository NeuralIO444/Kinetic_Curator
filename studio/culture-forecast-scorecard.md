# CULTURE dish forecasting head — first earn-in scorecard (#2571)

Run 2026-11-29, on origin/main fb3e2caa (the #2571 rails as merged). One honest
configuration, as-run: shipped trainer, shipped hyperparameters (depth 3, 60 rounds,
seed 2571), shipped thresholds, no tuning. A failed earn-in is a result, not a defect.

## Corpus

- Generator: `studio/gen_culture_forecast_corpus.mjs` — drives the shipped CULTURE sim
  as-is (no CULTURE-owned file modified), rows emitted only through
  `buildForecastRow` / `buildForecastDataset`.
- **Rows: 1,167 valid (0 excluded by the trainer), from 36 distinct takes.**
- Takes vary by seed (36 distinct), cast sheet (8 shapes rotating: default dish sheet,
  full take roster, dish×6, moth×4, strandbeest×3, two rosters, dish×10), room
  (8 rooms rotating: low/mid/high energy, 72–150 bpm, silent rooms, one no-reading
  room; every 4th take switches room mid-take), and length (112–176 beats).
  Snapshots sampled every 4 beats per take.
- Rows file: `studio/culture-forecast-rows.json`
  (sha256 `46a7eee003b14c037a8f207de797dd8ffcade39b1b9ab7ffb25dc35083e4ce99`).
- dieOff labels: 91 of 1,167 rows have a nonzero death share in the horizon — deaths
  are real but sparse in this sim. deadGround labels span 0.4356–0.5017 (a narrow
  band; the soil's dead share barely moves over one horizon in these takes).

## Beat definition

One beat = one beat of the dish's own gait clock (`world.gait.beats`, accumulated by
cultureGait on the swarm cadence at the room's tempo — the CLOCK_BEAT lineage).
`takeAge` and citizen ages are in gait beats; each snapshot is paired with the outcome
realized when the gait clock first reaches snapshot beat + 8
(FORECAST_HORIZON_BEATS, one restage cycle).

## Snapshot fields: populated vs absent

Populated (row counts of 1,167): citizens, beasts, young, old, meanAge, meanFat,
starvingShare, food, foodPerCitizen, deadShare, liveShare, meanActivity, onDeadShare,
takeAge — all 1,167; deadDelta 1,131 (absent on each take's first snapshot, which has
no previous reading); roomEnergy 964 (absent on the no-reading room's takes).

Absent on every row, honestly: **densityField** (→ densityTotal/densityMax/densityMean)
— `dishDensityLive` publishes the *stage* dish's resolver-fed contact-density field;
a headless CULTURE world has no resolver frame to read. **pressure / pins** —
`dishPressure` reads the stage's pins; a headless world has none. Absence is the
encoding law's consistent fact on both sides of the train/walk boundary.

## dishCost label: null, by design

The label means the live dish's realized frame cost. A headless sandbox has no dish
frame; a wall-clock sim-step timing measured here would not be that quantity, and
timing labels would break the sim's byte-determinism. Rows therefore carry
`dishCost: null` (the rails' sanctioned shape: such rows train the share outputs
only), and the dishCost head is untrained in this attempt.

## Determinism proof

The sim is CPU-deterministic by law (`cultureWorldSimLaw` = 'js-exact') and, with
dishCost null, every row is a pure function of (seed, sheet, room, schedule).
Regenerating the first 6 takes produced a **byte-identical** file
(sha256 `787b6b9a7013126307b5d85eeab42b8e5bb34ebb9cda1bd26b7a1137c844962f`, both runs;
re-confirmed a third time after a formatting-only pass over the generator).

## Split (the trainer's take-whole holdout, as-run)

- Train: 921 rows · Held out: 246 rows (every 5th take by takeId held out whole —
  takes 05, 10, 15, 20, 25, 30, 35; takes never straddle).

## Results (trainer report: `studio/culture-forecast-report.json`)

| output | labeled rows | held-out Spearman | gate verdict (rails: ≥200 rows AND ≥ 0.3) |
|---|---|---|---|
| **dieOff** (primary) | 1,167 | **0.340** (0.339505) | **EARNED IN** |
| deadGround | 1,167 | −0.056 (−0.055531) | NOT earned in |
| dishCost | 0 (all labels null) | — (not trained) | NOT earned in (no entry) |

- deadGround calibration (band ±0.05): **withinBand 1.00** of 246 held-out rows,
  **MAE 0.0085** — the predictions sit inside the band essentially everywhere, but
  with near-zero rank correlation: the realized dead share varies so little over a
  horizon (0.436–0.502 across the corpus) that there is almost no ordering to learn.
  Calibration passes trivially; the Spearman gate does not, and the gate is the law.
- Model sizes: dieOff 60 trees / depth 3 / 804 nodes; deadGround 60 / 3 / 876 —
  well inside the artifact bounds (≤512 / ≤6 / ≤20000).

## Artifact validation (JS side)

- `validateCultureForecast` (cultureForecastHead.mjs) **accepts** the trained artifact
  `studio/culture-forecast-model.json`; per-output `cultureForecastEarnedIn` agrees
  with the table above (dieOff true; deadGround false; dishCost no entry).
- JS and Python walks agree: max |Python predict_forecast − JS scoreForecastHead|
  over all 1,167 rows = 4.4e-16 (dieOff) / 3.9e-16 (deadGround) — float epsilon.

## Bottom line

**dieOff — the primary metric — earned in on the first attempt** (0.340 vs the 0.3
bar, 1,167 rows vs the 200 floor). deadGround and dishCost did not. Per the rails,
nothing is wired live by this slice: the artifact stands in studio/ and the gate
opens per output only for a future consumer that reads it.
