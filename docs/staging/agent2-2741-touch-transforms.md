# TL3.3 (#2741) — a performer's touch transforms a citizen

Branch `agent2/2741-touch-transforms`, stacked on `agent2/2740-lifecycle-wiring` (8421d42). No PR, no merge.
The slice lives in the stage; the two follow-up wirings (lock, pointer) used the grants below. `particles.js` untouched.

## What it does (LIFECYCLE on)

A touch (TL3.2's pen-down hand over a mark) scatters the citizen as before; when it **regrows it is another kind**, drawn from the current deal pool, and it keeps that kind while it stands. One transform per citizen per phrase (16 beats). Type/poem stamps and user-locked citizens are exempt. Off: untouched (the stage is never called).

- Pool = the other kinds standing in the same layer's deal, weighted by how often the deal dealt them, so chapter/style weighting carries over without reading the resolver's asset tables. Never a poem/type stamp, never its own kind; a one-kind deal leaves it unchanged. No new asset authored.
- The draw rides the registered rng channel `lifecycle-kind` (`kernel/rng.js` `STRING_CHANNEL_GROUPS`, group `asset`, so re-rolling ASSET re-deals it). Drawn when the regrow starts (the then-current pool), seeded by scene seed + citizen id + generation: replay-identical.
- Snapshot: optional keys `kinds`, `phrases`, `pending` inside the existing `lifecycle` key; absent until a transform exists. No `PERFORMANCE_VERSION` change; no new input (touch = the recorded `lifecycleHand` from TL3.2).

## Files

`engine/lifecycleStage.mjs` (transform, exemptions, phrase gate, snapshot), `engine/kernel/rng.js` (one registered channel), `engine/lifecycleTouch.selfcheck.mjs` (7), `gl/liveResolve.lifecycleTouch.selfcheck.mjs` (5: touched mark regrows as another kind, replay + mid-flight restore, off unaffected, lock mapping incl. no-invented-locks, pointer-press stamping pinned). Registered in `selfcheck.manifest`; manifests regenerated.

## Fence grants used (TL3.3 PR only; comments 7743808441, 7743869115 on #2741) — particles.js untouched

**1. User lock — `gl/liveResolve.mjs`, the `lifecycleStage.begin({…})` call (l.1376 on this branch).** It now feeds `lockedLayers` (the stage also still takes per-id `locked` and an item flag `locked: true`). Layer-level, not id-level, because a lock is a property of a layer and the layer's citizens do not exist yet when `begin` runs.
Param-to-citizen mapping (the exact one):

- **`lockedParams.fieldForm` (HOLD) while that layer has a standing `layoutParams.fieldForm`** → every citizen standing in that layer is exempt. Same predicate as `layoutSlice.poemHeld` ("locked against re-deals"); a transform is a re-deal of that mark, so HOLD is the one lock that honestly governs it. Read as the layer's own locks are read elsewhere in the resolver: the active layer from the top-level `lockedParams`/`layoutParams`, every other layer from its snapshot.
- **No other lockedParams key exempts anyone.** I found no layout param that governs which kind a mark is (count, scale, jitter, displacement, … are geometry/life), and a touch changes only the kind (plus the temporary scatter). HOLD without a standing poem form is not a hold. No invented locks. (Type/poem stamps remain exempt by their own rule.)

**2. Pointer press — `gl/liveLoop.mjs` + two non-fenced files.** `hooks/useCanvasViewport.js` keeps `pressRef` (set on pointerdown to the attractor's world point through pan/zoom, cleared on lift — mouse, touch and pen all arrive as pointer events); `panels/CanvasPanel.jsx` exposes it as `viewRef.current.press`; `liveLoop.mjs` stamps the same `lifecycleHand` the pen-down hand stamps, when LIFECYCLE is on and no hand pen is down (hand wins when both). Recorded in the input, so replay reproduces it. Note: a press on the canvas is also the pan gesture; both happen, only the transform is new.
Audio touch: none exists in the loop, so nothing to exclude.

## Choices for Matt

Phrase = 16 beats (pinned equal to `CULTURE_PHRASE_BEATS`); a second touch in the phrase is ignored (not queued); kind pool = the layer's standing kinds (an approximation of "current deal pool", exact chapter/style tables unread); reach stays TL3.2's 0.5×size until TL6.1's RADIUS lands; draw happens at regrow start. Opinion: if you want touch in a different chapter's kinds than the layer shows, the pool should come from the resolver's enabled-asset table — a fenced edit.

## Verification

lint 0 errors (11 baseline warnings), format:check clean, build green. Full sweep re-run after the wirings: only the known environment failures — `rollSafety` (sandbox Chromium) and `stillBakeWait` (fails on clean main CI). No other failure, no re-pins
