# Staging Report — `feat/choreo-multichannel-beat`

**Status:** Draft PR `#3097` for Matt's eyes (stage motion feel change, Refs `#3060`)

## Summary
Upgrades `■ B` (BEAT, with no audio routes) from a flat whole-canvas zoom (`+3.5%` lockstep) to a **12-Principles Easy-Ease multi-channel CHOREO mover** (`app/src/engine/choreo/beatPulse.mjs`, `gardenLaw = 15`) that plugs directly into the codebase's existing shared systems:

- **Shared 12-Principles Feel Layer (`app/src/engine/feel.mjs`, `#2827`):**
  - Uses `accentAt(beatTime * FEEL_BAR_BEATS)` for **Easy Ease** (`smooth` cubic Hermite), **Anticipation** (`-30%` wind-up before the downbeat), **Quick In** (`PUSH_BEATS`), and **Slow Settle with 9% Overshoot** (`OVERSHOOT = 0.09`).
  - Uses `styleFeel(style)` so tight Canon styles (`swiss`, `pixel`) stay crisper while loose styles (`organic`, `memphis`) swing and stretch more.
- **Shared Size-is-Weight Layer (`app/src/engine/gardenBreeze.mjs`):**
  - Uses `weightOf()` and `meanSize()` so small/light shapes move faster and answer earlier while large/heavy shapes move slower, lag further behind, and trail longer on follow-through.
- **Multi-Channel Motion (3 overlapping channels + quiet anchors):**
  1. **Arced Micro-Nudge** (leads on the downbeat, sweeps along a soft perpendicular arc)
  2. **Volume-Preserving Squash & Stretch** (follows `+0.04` beats, `sx * sy = iso²`, clamped safely inside `STRETCH_TOLERANCE = 0.15`; `moveMark` in `choreo/index.mjs` sets `scaleY` when `sy !== sx`)
  3. **Overlapping Tilt / Rotation** (lags `+0.09` beats with damped follow-through)
  4. **Staging (~25% Anchors)** stay completely still so moving marks read against calm structure.
- **Backward Compatibility & CHOREO Citizenship:**
  - `BEAT_GARDEN_LAW = 15`, `GARDEN_LAW_VERSION = 15`, `LIVE_GARDEN_LAW = 15` (`app/src/engine/garden.js`). All pre-law-15 takes and loop captures replay identically.
  - `withBeatLift()` passes raw un-pre-multiplied `beat.breath` so `applyChoreo` scales `layer: 'beat'` exactly once; `gardenSpeeds()` strips `beatLift` so beat hits never saturate `gardenBloom`/`gardenTrail`.

## Checks
- `node src/engine/choreo/beatPulse.selfcheck.mjs`: 7/7 passed
- `node src/engine/choreo/choreo.selfcheck.mjs`: 25/25 passed
- `node src/engine/feel.selfcheck.mjs`: 10/10 passed
- `node src/engine/garden.selfcheck.mjs`: 9/9 passed
- `npm run lint` & `npm run format:check`: clean
