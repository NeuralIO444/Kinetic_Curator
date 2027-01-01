# Staging report — #3084 STIMULI ROUTES: motion-strength targets become askLevel calls

Branch: `feat/3084-stimuli-motion-routes` · Issue: #3084 (CHOREO fold-in sweep §2.5, Refs #3060) · Base: `origin/main` `277baf5f`

## What was built

Adds the per-target motion / non-motion split on the STIMULI route table and folds motion-strength targets into CHOREO `askLevel` asks:

- `app/src/gl/audioRoutes.mjs` — adds frozen `ROUTE_TARGET_CHOREO_LAYER` mapping every `ROUTE_TARGETS` entry to its CHOREO layer (`render.scale`, `render.breath`, `render.squash` → `'beat'`; `render.kineme`, `clock.kinemeRate` → `'breeze'`) or `null` (non-motion targets: `render.alpha`, `render.glow`, `render.hue`, `color.hue`, `render.accum`, `render.sun`, `light.intensity`, `pattern.*` stay STIMULI's own). Exports `MOTION_ROUTE_TARGETS`, `NON_MOTION_ROUTE_TARGETS`, `isMotionRouteTarget`, `splitAudioRoutes` (now cached per table, so an unchanged table allocates nothing per frame), `motionRouteLevelAsks`, `applyMotionRouteLevels`, and `createMotionRouteDispatcher` (the live path: remembers which layers it moved, and asks them back to 1.0 once when audio goes quiet, a route is removed, or depth is 0 — layers it never moved, like a dial's own level, are never touched).
- `app/src/gl/audioRoutes.selfcheck.mjs` — pins complete partition of `ROUTE_TARGETS`, `splitAudioRoutes`, zero asks on silence or non-motion-only tables, `[0, LEVEL_MAX]` clamping, real `createChoreoScore()` easing over `LEVEL_EASE_BEATS`, and (section G, from QA) loud → silent / route removed / depth 0 easing back home to 1.0 with no jump, an untouched layer keeping its own level, and the split cache.

## Verification

- `node src/gl/audioRoutes.selfcheck.mjs` — OK (sections A–G)
- `routeDepthExplain`, `modMatrixDepth`, `stageDoorway`, `eventRegistry` selfchecks — OK
- `node src/engine/choreo/choreo.selfcheck.mjs` — 25/25 checks passed
- `npm run lint` — clean
- `npm run format:check` — clean
- `npm run build` — clean

## Not done (by design) — this PR is slice 1 of #3084, the issue stays open

- **The live cutover is not wired.** `liveLoop.mjs` (one-writer file) still renders routes directly through `audioRoutes()`; switching motion targets over to `createMotionRouteDispatcher` changes how the stage moves on screen, so it belongs with CHOREO step 4's by-ear tuning pass (#2069) and needs Matt's eyes.
- The "delicate half" (spectrum ops that displace marks belong in the forces' fixed order) is not touched.
- Independent QA (round 1) found the missing return-to-1.0 on silence (BLOCKING) — fixed here and pinned in section G.
- No merge — waits on Matt's review and CI.
