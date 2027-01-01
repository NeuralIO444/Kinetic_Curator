# Staging report — Organic multi-channel CHOREO beat mover (garden law 15)

Branch: `feat/choreo-multichannel-beat` · Issue: No issue (requested by Matt 2026-12-31, Refs #3060) · Base: `origin/main` `78f963cf`

## What was built

Replaces the uniform whole-canvas zoom (`+ lift` on `breathScale`) on live CHOREO stages (law 15+) with a pure, deterministic, multi-channel CHOREO mover on the `'beat'` layer:

- `app/src/engine/garden.js` — adds `BEAT_GARDEN_LAW = 15`, bumps `GARDEN_LAW_VERSION = 15` and `LIVE_GARDEN_LAW = 15` (all older takes `< 15` replay byte-identically).
- `app/src/engine/choreo/score.mjs` — adds `withBeatLift(input, beatLift)` carrying raw un-pre-multiplied `beat.breath` so `applyChoreo` scales `layer: 'beat'` exactly once via `layerGain('beat', levels, presence)`.
- `app/src/engine/choreo/beatPulse.mjs` (new) — registers Motion Core source `choreo:beat` (`layer: 'beat'`, `timeBase: 'bars'`, `costTier: 'engine/choreo-beat'`) and CHOREO mover `'beat'` gated on `gardenLaw >= BEAT_GARDEN_LAW`, `t > 0`, and `o.choreo.beatLift > 0`. Drives three staggered, size-weighted channels per mark (scale `2.2%–6.8%`, tilt `±1.2°–3.2°`, micro-nudge `0.3%–0.9%` of short side; ~25% anchors stay still; heavy marks lag by `BEAT_WEIGHT_LAG_BEATS = 0.16`). Local `BEAT_LIFT_REF = 0.035` avoids any `engine ↔ gl` cycle.
- `app/src/engine/choreo/stage.mjs` — imports `./beatPulse.mjs`.
- `app/src/engine/gardenTrails.mjs` — strips `beatLift` in `gardenSpeeds()` so beat pulses do not saturate `gardenBloom`/`gardenTrail`.
- `app/src/gl/liveLoop.mjs` — drops uniform whole-canvas `+ lift` only when `!clockRec.loop && stageLaw >= BEAT_GARDEN_LAW && !swarmsOnly(s, layoutParams)` and forwards `withBeatLift(..., Math.max(0, beat.breath))`; loop captures, legacy takes (< law 15), and swarm-only stages keep `+ lift` unchanged.
- `app/src/engine/choreo/beatPulse.selfcheck.mjs` (new, 6 checks), updated `choreo.selfcheck.mjs` and `garden.selfcheck.mjs`, registered in `app/selfcheck.manifest` and regenerated `app/scripts/selfcheckSystem.manifest.json`.

## Verification

- Independent QA (different model): Round 1 caught 5 BLOCKING findings (double-scaling, law 15 bump, loop captures, `t=0`/`Infinity` anchor law, `gardenSpeeds` bloom saturation) — all 5 fixed; Round 2 verdict: **CLEAN**.
- `beatPulse`, `choreo`, `flockWind`, `garden`, `gardenBreeze`, `gardenTrails`, `routesStartEmpty`, `stageBreath`, `selfcheckManifest`, `kcContractPin`, `lint`, `format:check`, `build`: all green.

## Not done (by design)

- Opened as a **Draft PR** (stage motion feel change) for Matt's eyes before merging.
