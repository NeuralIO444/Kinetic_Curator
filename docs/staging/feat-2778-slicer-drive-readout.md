# Staging Report — `feat/2778-slicer-drive-readout`

**Issue:** `#2778` (Loot SL2: slicer: a drive readout on the tile; Refs `#2466`, `#2703`)

## Summary
Adds a live, zero-store-traffic drive readout directly on the SLICER FX tile so a starved audio source (listening, but quiet or compressed audio fires no beats) is immediately distinguishable from no audio, reduced motion, a hidden layer, or a broken effect:

- **`app/src/fx/slicerDiag.mjs`:** Pure diagnostic bulletin board modeled on `engine/kernel/tracks/patchDiag.mjs` (`#507` / `#1246`):
  - Bounded LRU `Map` (`SLICE_DIAG_MAX_SAMPLES = 32`), explicit `removeSliceSample`, zero store imports, diagnostics only (zero simulation/contract/replay/golden-hash impact).
  - `formatSliceDrive(sample, { now, visible })` classifies 7 distinct states (`hidden`, `waiting`, `reduced`, `nosource`, `starved`, `driving`, `peak`) plus `· held` for paused or stale (`> 2000ms`) samples.
- **`app/src/gl/liveResolve.mjs`:** Records each frame's `level`, `driver`, `hasSource`, `reducedMotion`, `paused`, and `hit` inside `sliceStepFor(...)` without changing its return value; prunes sample on layer removal in `prune(...)`.
- **`app/src/state/slices/layersSlice.js`:** Calls `removeSliceSample` in `removeLayer` and when the last `slice` effect is removed in `fxEffectRemove`.
- **`app/src/panels/build/LayerStack.jsx` & `app/src/styles/panels.css`:** Renders `SliceDriveReadout` (inline bar + status text, polled every `150ms` with shallow equality skip to avoid rerenders) inside `FxEffectEditor` for `fx.kind === 'slice'`. Leaves `.ef-tile`/`.ef-head` and CSS casing untouched.
- **`app/src/fx/slicerDiag.selfcheck.mjs`:** Covers buffer lifecycle/LRU cap, all 7 states + relax tail + `held`, end-to-end `createLiveResolver` wiring & prune, store lifecycle (`removeLayer` / `fxEffectRemove`), and `LayerStack.jsx` wiring.

## Checks
- `slicerDiag.selfcheck.mjs`, `slicer.selfcheck.mjs`, `efRackTile.selfcheck.mjs`, `casingInCss.selfcheck.mjs`, `patchDiag.selfcheck.mjs`, `selfcheckManifest.selfcheck.mjs`, `format`, `lint`, `format:check`, `build`.

## Choices for Matt
- `SLICE_READOUT_POLL_MS = 150` (responsive beat bar without store churn; tweakable if you prefer slower/faster).
- `SLICE_DIAG_STALE_MS = 2000` (matches `PATCH_DIAG_STALE_MS`).
- State copy & colors: amber (`#e2a03f`) for `starved`, soft violet (`#d6d0ff`) for `driving`, magenta (`#e5486f`) for `peak`, dim for `no audio` / `waiting` / `reduced motion` / `layer off`.
