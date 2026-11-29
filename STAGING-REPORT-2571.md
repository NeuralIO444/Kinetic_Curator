# STAGING REPORT — #2571: XGBoost CULTURE dish forecasting head — read-only rails (expansion #4, gate-closed)

Branch: `feat/2571-culture-forecast-head` · Base: `origin/main` @ `577bdb36` (verified with
`git rev-parse` before building). Local commit only — not pushed, no PR (coordinator publishes).

## What shipped (rails only, gate CLOSED, zero live behavior change)

1. **Feature module** — `app/src/curator/cultureForecastFeatures.mjs` (NEW)
   - Universe v1 (`CULTURE_FORECAST_FEATURES_VERSION = 1`): categorical `roomEnergy`; 20 numerics —
     citizen counts by kind (folk/beasts) and age band (young/old, mean age), mean fat, starving
     share, food + food-per-citizen, density total/max/mean, dead-ground share + recent delta
     (`deadDelta` vs the previous reading), live share, mean activity, share of citizens standing
     on dead ground, dish pressure, pin count, take age.
   - Horizon: `FORECAST_HORIZON_BEATS = 8` — one restage cycle (the draft's ruled default).
   - Extractor `dishForecastFeatures(snapshot)` reads a plain snapshot object only (see surfaces
     below); absence stays absence per the shared encoding law.

2. **Scorers for the three outputs** — in `app/src/curator/cultureForecastHead.mjs` (NEW):
   (a) `dieOff` die-off pressure next horizon (regression, share clamped [0,1]);
   (b) `deadGround` dead-ground share next horizon (regression, share clamped [0,1]);
   (c) `dishCost` predicted dish frame cost in ms at forecast population (regression, ≥0 —
   the T4 cost head's feedforward shape). Walk = raw margin (baseScore + Σ leaves), the
   costHead.mjs regression precedent; objective `reg:squarederror`.

3. **Labeled-row collection path** — in the features module: `buildForecastRow(snapshot,
   outcome, { takeId })` pairs a snapshot with outcomes realized 8 beats later (deaths →
   dieOff share over the snapshot population; realized dead share; realized frame ms, nullable),
   `validateForecastRow` (live-true only, ruled horizon, universe-bound features, finite labels),
   and `buildForecastDataset(rows)` emitting the `kc-culture-forecast-rows` v1 document the
   studio script consumes. Sourced entirely from existing exports (below).

4. **Offline training script** — `studio/train_culture_forecast_head.py` (NEW) +
   `studio/train_culture_forecast_head_selfcheck.py` (NEW, stdlib-only, 7 checks OK).
   House style after `train_cost_head.py`: bounded artifact (≤512 trees / depth ≤6 / ≤20000
   nodes, enforced at export), take-whole deterministic holdout (every 5th take), per-output
   held-out Spearman measured by walking the EXPORTED fold head, live-true set only (re-checked
   at load), report with rows used / held-out Spearman / earn-in per output, and the calibration
   criterion recorded: deadGround `calibration { band: 0.05, withinBand, mae }` in the report and
   `calibrationBand: 0.05` stamped into the deadGround artifact entry (the app requires it).
   Smoke-tested end-to-end on a synthetic 60-row dataset in /tmp (NOT committed, not a shipped
   model): Spearman 0.915 / 0.964 / 0.952, calibration 0.80 within ±0.05 (MAE 0.0281), earn-in
   correctly NO at 60 rows; the emitted artifact validates through the JS loader and the JS and
   Python walks agree to 6 decimals on every output (0.290046 / 0.383523 / 4.862580).

5. **Artifact loader + earn-in gate** — `cultureForecastHead.mjs`: artifact kind
   `kc-culture-forecast` v1 (its own file, the cost head's precedent — not a taste.json section;
   its labels are realized dish outcomes, not Matt's calls). Validation at the file trust
   boundary rebuilds every node clean, binds features to the universe, enforces the bounds, and
   refuses the whole file on any malformed entry. Gate per output: ≥200 labeled rows AND
   held-out Spearman ≥0.3 (`cultureForecastEarnedIn`). No fabricated model; NO live consumer
   wiring — nothing in the app imports the head module.

6. **Selfchecks** — `app/src/curator/cultureForecast.selfcheck.mjs` (NEW, 8 checks OK),
   registered in `app/selfcheck.manifest` after `kDealOrder`.

## Exact telemetry/export surfaces read (all pre-existing, all read-only)

The new modules import NOTHING from the CULTURE lane; the extractor consumes a plain snapshot
assembled from these published surfaces:

- `app/src/curator/dishDensityLive.js` → `getDishDensityField()` — contact-density field
  `{ cellSize, originX, originY, cols, rows, counts, total, max, tick }`
- `app/src/engine/cultureWorld.mjs` → `cultureLifeField(world)` — the soil's published face
  `{ cols, rows, gen, level, activity }` (level 1 = living ground, 0 = dead)
- `app/src/engine/cultureWorld.mjs` → `cultureCitizenAt(world, i)` / `cultureCitizenLife(world, i)`
  — per-citizen life readings (fat, starving, decay, cause)
- `app/src/engine/cultureWorld.mjs` → `cultureMorsels(world)` — food standing in the dish
- `app/src/engine/cultureWorld.mjs` → `cultureSoilAt(world, x, y)` — `{ living, level, … }`,
  how a citizen's live/dead ground is read
- `app/src/curator/dishPressure.js` → `getDishPressure()` / `getDishReading()`
- `app/src/curator/dishPins.js` → `sanitizePins(...)` (pin count)
- the world's room (`world.gait.room`, fed by `app/src/curator/cultureRoomLive.js`) → `energy`

## HARD BOUNDARY — compliance

- No CULTURE-owned file modified: nothing under `app/src/engine/culture*`, no dish mechanics,
  no Queen/Governor behavior. No read-side surface (`cultureRoomLive.js`, `dishPressure.js`,
  `dishDensityLive.js`, `dishPins.js`) was touched either — zero additive edits were needed.
- The selfcheck pins this in source shape (check 8): every import/export-from/dynamic-import
  specifier in the new modules is asserted against an allowlist —
  `cultureForecastFeatures.mjs` imports nothing, `cultureForecastHead.mjs` imports only
  `./cultureForecastFeatures.mjs` — and neither module calls a CULTURE door.
- `git diff --stat origin/main` evidence is in the handoff (coordinator re-verifies firsthand).
- No boundary collision was hit: every part of the build was completable from published
  telemetry shapes alone, so nothing was stopped at the lane line.

## Verification

- New suite: `cultureForecast.selfcheck: OK (8 checks)` — scorer contracts, artifact validation
  bounds (kind/version/objective/foreign features/depth/missing calibration band), gate at both
  edges (199 rows shut, 200 open; 0.29 shut, 0.30 open), gate-closed byte-identity
  (`forecastDish` === null, JSON-identical, with no artifact and with a below-bar artifact).
- Neighbours, all green: cultureRoomLive (5/5 groups), dishPressure (ok), dishPins (ok),
  tasteHead (OK), kDealOrder (OK, 9 checks).
- Studio selfcheck: `train_culture_forecast_head_selfcheck: OK (7 checks)`.
- `npm run lint`: 0 errors, 11 warnings (pre-existing, none in the new files).
- `npm run format:check`: PASS — "All matched files use Prettier code style!"
- Full selfcheck sweep (continue-on-error over `app/selfcheck.manifest`, after
  `npx playwright install chromium`): **845 pass / 9 fail of 854**. Every failure is in the
  engine-bake / fx / gl browser band; none is in curator/state/hooks. All 9 dispositioned by
  A/B against a fresh detached worktree at clean `origin/main` (577bdb36) plus solo re-runs:
  - Fail identically on clean main (environmental, base-identical): `swarmWasm`
    ("cargo not found on PATH" — no Rust in the sandbox), `rollSafety` (Chromium target
    crash in GL render), `accum` (Node heap OOM at ~2 GB after 265 s), `bgWhiteScene`,
    `pausedRecallPresent` (the standing suspect: `page.evaluate: Target page, context or
    browser has been closed` at varying call sites, never a behavior assertion — branch
    0/3 solo, main 1 pass / 2 fail across repeated runs, same signature both trees).
  - Pass solo on this branch (sweep-contention artifacts): `accumFreezeClear`, `vortex`,
    `wetWarmup`, `phase6` — each failed only inside the contended sweep and passes both
    solo here and on clean main.
  - The new suite and all CULTURE-adjacent neighbours pass inside the sweep itself.
  (Two runtime restarts interrupted sweep runs; the final counts come from a sweep whose
  per-suite progress was persisted in-worktree, completed by running its remaining 28
  suites from the recorded checkpoint — 826 + 28 = 854, no suite skipped or double-run.)
- Source-shape pin sweep: grepped the selfchecks for every touched file name; the only suite
  naming the new files is the new suite itself; the manifest-listing suites that mention
  `selfcheck.manifest` run in the full sweep.

## Files

- NEW `app/src/curator/cultureForecastFeatures.mjs`
- NEW `app/src/curator/cultureForecastHead.mjs`
- NEW `app/src/curator/cultureForecast.selfcheck.mjs`
- EDIT `app/selfcheck.manifest` (+1 line)
- NEW `studio/train_culture_forecast_head.py`
- NEW `studio/train_culture_forecast_head_selfcheck.py`
- NEW `STAGING-REPORT-2571.md` (this file) — renamed from STAGING-REPORT.md because #2576 (poem-fit, landed on main mid-build) already carries a root STAGING-REPORT.md; an add/add collision at publish helps nobody

What was NOT done: no live consumer wiring (future slice), no trained artifact committed
(none exists — 0 labeled rows banked today), no taste.json change, no CULTURE file touched.
