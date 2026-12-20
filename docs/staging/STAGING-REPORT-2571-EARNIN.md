# Staging report — #2571 CULTURE forecast first earn-in

Branch `feat/2571-culture-forecast-earnin` off origin/main fb3e2caa. Local commits
only — no push, no PR (coordinator publishes). No CULTURE-owned file modified;
all new code lives in studio/.

## Files changed (all new)

- `studio/gen_culture_forecast_corpus.mjs` — corpus generator (drives the shipped
  sim as-is; rows only via buildForecastRow/buildForecastDataset).
- `studio/culture-forecast-rows.json` — the corpus: 1,167 rows, 36 takes
  (sha256 46a7eee003b14c037a8f207de797dd8ffcade39b1b9ab7ffb25dc35083e4ce99).
- `studio/culture-forecast-model.json` — the trained artifact (trainer's default out).
- `studio/culture-forecast-report.json` — the trainer's report.
- `studio/culture-forecast-scorecard.md` — the scorecard (design, fields, verdicts).
- `STAGING-REPORT-2571-EARNIN.md` — this file.

## Corpus design

36 takes × (seed, 8 rotating cast sheets, 8 rotating rooms incl. silent and
no-reading rooms, mid-take room switch every 4th take, 112–176 beat lengths);
snapshots every 4 gait beats, each paired with the outcome at snapshot + 8 beats
(beat = the gait clock, world.gait.beats). Populated snapshot fields: lifeField,
citizens (strandbeest plan → kind 'beast'), morselCount, roomEnergy, takeAgeBeats,
prevDeadShare. Absent honestly: densityField, pressure, pinCount (stage-resolver /
stage-pin surfaces — no honest headless source; see scorecard). dishCost label null
(no live dish frame headlessly; timing labels would break byte-determinism).

## Determinism result

First 6 takes regenerated → byte-identical dataset
(sha256 787b6b9a7013126307b5d85eeab42b8e5bb34ebb9cda1bd26b7a1137c844962f ×2 runs,
re-confirmed after a formatting-only pass over the generator).

## Training results (trainer as-is, shipped PARAMS, seed 2571)

- dieOff: 1,167 rows, held-out Spearman 0.339505 → **earn-in YES**
- deadGround: 1,167 rows, held-out Spearman −0.055531 → earn-in no;
  calibration withinBand 1.00, MAE 0.0085 (band ±0.05, 246 held-out rows)
- dishCost: not trained (0 usable rows — labels null by design)
- Split: train 921 / held-out 246 rows (take-whole, every 5th take)
- JS loader accepts the artifact; JS/Python walks agree to ≤4.4e-16 over all rows.

## Verification verdicts

- `node app/src/curator/cultureForecast.selfcheck.mjs` → `cultureForecast.selfcheck: OK (8 checks)`
- `studio/train_culture_forecast_head_selfcheck.py` (venv python) → `train_culture_forecast_head_selfcheck: OK (10 checks)`
- Neighbours: `kDealOrder.selfcheck: OK (9 checks)`; `tasteHead.selfcheck: OK`
- `npm run lint` in app/ → exit 0 (0 errors, 11 pre-existing warnings in unrelated files)
- `npm run format:check` in app/ → "All matched files use Prettier code style!"
  (the generator was also prettier-formatted directly and re-verified deterministic)
