# Staging Report — `feat/3081-choreo-doorway-fold`

**Issue:** `#3081` (CHOREO step 5: fold the stage-doorway channel into move admission; Refs `#3060`)

## Summary
Eliminates the split persona-move arbiter so no persona can dodge CHOREO's 16-bar big-move cap or clash with another persona's eased move:

- **`app/src/engine/choreo/score.mjs`:** Added `admitPersonaMove({ by, big, resting, intensity })`, `roomForBigMove()`, and `lastBigMoveBy()`, tracking who spent the shared 16-bar `BIG_MOVE_BEATS` budget.
- **`app/src/curator/stageDoorway.mjs`:** Added `admitDoorwayMove({ by, big, gate, bar, mayMove })` and canonicalized the one-notch-from-home cap as `oneNotchCap` (aliased by `capStage`). Resting refusals never consume CHOREO's budget.
- **Live persona drivers (`trioLive.js`, `loisCutLive.js`, `sceneMovesLive.js`, `specialtyLive.js`, `App.jsx`):** Routed all four live persona move drivers through `admitDoorwayMove` wired to `takeBigMove` in `App.jsx`, while preserving every persona law (tier gates, 32-bar artist ownership, one-notch-from-home, sovereignty, `easeWithWeight` 12-Principles easing).

## Checks
- `choreoDoorwayFold.selfcheck.mjs` (4/4), `stageDoorway.selfcheck.mjs`, `choreo.selfcheck.mjs` (25/25), `loisCut.selfcheck.mjs`, `sceneMoves.selfcheck.mjs`, `specialty.selfcheck.mjs`, `trioLive.selfcheck.mjs`, `selfcheckManifest.selfcheck.mjs` (11/11), `lint`, `format:check`, `build`: all green.
