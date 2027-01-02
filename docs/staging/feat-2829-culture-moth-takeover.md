# Staging Report — `feat/2829-culture-moth-takeover`

**Issue:** `#2829` (CULTURE takeover 2: the moth; Refs `#2828`, WEAVE `#2903`, DO3 `#2897`)

## Summary
Poses moth citizens from the **shared stepped CULTURE world** (`cultureDishStage.getWorld()`) with its physics + 12-Principles feel layer instead of the legacy posed path in `engine/creature.js`:

- **`app/src/engine/cultureDishStage.mjs`:** Exposes `getWorld()` so `cultureMothStage` reads the exact same stepped `cultureWorld` without advancing `replayCultureFrame` twice per frame.
- **`app/src/engine/cultureMothStage.mjs`:** Pure moth takeover driver mirroring `cultureDishStage.mjs`:
  - Strict non-hosted formed moth pin gate (`formed[i] && !hosted[i] && finite(pins[i])`), with optional `cultureMothForce` override for headless tests.
  - Legacy fallback: returns `false` when `input.culture` or `sharedWorld` is absent so older takes replay `engine/creature.js` byte-identically.
  - WEAVE (`#2903`) & DO3 (`#2897`, `drawLaw: 1`): strict `floor (band: 'floor') → limbs (wings/antennae) → body (spine tail-first) → head` draw ordering.
  - Smooth wrap-edge alpha fade (`WRAP_FADE_MARGIN = 36`) and continuous `lastWingBeat()` in `[0, 1]` derived from `phase0 + age / 60`.
  - Governor sheds: `'trimmed'` sheds limb tips symmetrically, `'frozen'` sheds limbs, `'collapsed'` keeps the head alone with no floor disc.
- **`app/src/gl/liveResolve.mjs`:** Steps `cultureDishStage.stepClock(input.culture)` once before both moth and dish blocks; wires `cultureMothItemBound`, `mothTookOver` fallback, `lastFrameMotion.mothBeat`, `dispose()`, optional `cultureMothStage` snapshot key, and fail-closed `restoreState`.
- **`app/src/engine/choreo/census.json` & `app/selfcheck.manifest`:** Registers `engine/cultureMothStage.mjs` and `cultureMothStage.selfcheck.mjs`.

## Checks
- `cultureMothStage.selfcheck.mjs`, `cultureDishStage.selfcheck.mjs`, `choreo.selfcheck.mjs`, `sceneContract.selfcheck.mjs`, `costTiers.selfcheck.mjs`, `selfcheckManifest.selfcheck.mjs`, `lint`, `format:check`, `build`.
