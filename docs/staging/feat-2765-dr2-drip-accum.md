# Staging Report — `feat/2765-dr2-drip-accum`

**Issue:** `#2765` (Loot DR2: drip deposit into ACCUM, armed per Look; Refs `#2412`)

## Summary
- **Deterministic Drip Trail Simulator & Deposit Packer (`app/src/gl/dripField.mjs`):**
  - Consumes DR1's pure emitter (`app/src/engine/dripEmitter.mjs`) to spawn slime beads along marks' lower edges and advance them along `dripAngle` (default `90°`, canvas down, per ruling L3) with gravity acceleration and viscous wobble.
  - Rasterizes active beads into a premultiplied `192×192` RGBA8 deposit pack (`{ n, rgba }`) in GL texture orientation (`y=0` bottom).
  - Early-returns `{ dripStep: 0, dripDep: null }` with zero allocations whenever a Look is unarmed, scanography is armed, ACCUM is off, or wetness is below `DRIP_MIN_WETNESS`.
- **ACCUM Feed Injection (`app/src/gl/accum.mjs`, `app/src/gl/liveLoop.mjs`):**
  - Adds integer-gated `dripStep` / `dripDep` to `accumRecipeParams` (same discipline as `wetStep` and `pigStep`).
  - Composites `dripTex` (lazily allocated only when armed) onto the ACCUM buffer using the existing `over` shader (`OVER_FS`) after `frameIn OVER cur` and before `glow`, mirrored identically in `mirrorAccumStep`.
  - Drip trails become ordinary ACCUM content and fade naturally on ACCUM's spectral fade; marks remain whole and undeformed; unarmed Looks and scanography are byte-identical.
- **Per-Look Arming (`app/src/data/layout-modes.js`, `layoutSlice.js`, `kineticSweep.mjs`, `presets.js`):**
  - Adds `DRIP_KEYS` (`['dripArmed', 'dripAngle', 'dripRate', 'dripCap']`) with **no** `DEFAULT_LAYOUT_PARAMS` entries (scanography / overprint precedent), reset on all three Look-switch roads (`applyPreset`, `kineticRoll`, `lookPass`).
  - Arms drip on Look `neon-brood` (`accumulation: true`, `accumulationFade: 14`, `accumulationWetness: 0.65`, `dripArmed: true`, `dripAngle: 90`, `dripRate: 0.85`).
  - Re-pins `canon.selfcheck.mjs` after verifying per-record stripping reproduces the prior hashes (`f3ef0d81c552f325`, `dc045094aedfdbae`) identically.

## Checks
- `node src/gl/dripField.selfcheck.mjs`: 7/7 passed
- `node src/engine/dripEmitter.selfcheck.mjs`: 7/7 passed
- `node src/gl/scanography.selfcheck.mjs`: 18/18 passed
- `node src/gl/overlapMode.selfcheck.mjs`: 17/17 passed
- `node src/gl/lookLandingReset.selfcheck.mjs`: 3/3 passed
- `node src/gl/costTiers.selfcheck.mjs`: passed
- `node src/data/canon/canon.selfcheck.mjs`: passed
- `node scripts/selfcheckManifest.selfcheck.mjs`: passed
- `npm run lint`, `npm run format:check`, `npm run build`: clean
