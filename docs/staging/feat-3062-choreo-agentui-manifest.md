# Staging report — #3062 CHOREO 1b-ii: agentUi manifest entries for level, move, calm

Branch: `feat/3062-choreo-agentui-manifest` · Issue: #3062 (Refs #3060) · Base: `origin/main` `277baf5f`

## What was built

Completes the one remaining unchecked item from #3062 ("The three calls are in the agentUi manifest, with a selfcheck each"):

- `app/src/engine/choreo/score.mjs` — adds a read-only `calm: () => calmAsk` getter on the score and exports `choreoCalm = live.calm` alongside `choreoLevels` and `choreoMoves`, so `build.choreo-calm` has live readback without altering `input()`, `frame()`, or take records.
- `app/src/agentUi/uiBridge.mjs` — registers `engine/choreo/score.mjs#askLevel`, `#askMove`, `#askCalm` in `MODULE_CHANNELS` and `#choreoLevels`, `#choreoMoves`, `#choreoCalm` in `MODULE_READS`, matching `window.__KC_UI__.choreo` refusal semantics.
- `app/src/agentUi/uiRegistry.mjs` — adds `build.choreo-level`, `build.choreo-move`, and `build.choreo-calm` to the `build` panel with `source: 'engine/choreo/api.mjs'`.
- `app/src/agentUi/uiRegistry.selfcheck.mjs` — adds behavioural selfchecks for all three controls through `act()` and `read()` (valid asks, clamping, refusal past `MOVES_MAX`, invalid layer/move/beats rejection, and `resetChoreo()` cleanup).
- Regenerated `app/src/agentUi/agentUi.manifest.json` (`node scripts/writeUiManifest.mjs`) and `app/scripts/kcPanelsHooks.manifest.json` (`node scripts/writeKcPanelsHooks.mjs`).

## Verification

- `node src/agentUi/uiRegistry.selfcheck.mjs` — OK (368 controls, 14 panels)
- `node src/agentUi/uiManifest.selfcheck.mjs` — 11/11 checks passed
- `node src/engine/choreo/choreo.selfcheck.mjs` — 25/25 checks passed
- `node scripts/kcContractPin.selfcheck.mjs` — OK (22 sections, 14 contracts byte-pinned)
- `npm run lint` — clean
- `npm run format:check` — clean
- `npm run build` — clean

## Not done (by design)

- No changes to `liveResolve.mjs`, `PERFORMANCE_VERSION`, or default stage behaviour.
- No merge — waits on Matt's review and CI.
