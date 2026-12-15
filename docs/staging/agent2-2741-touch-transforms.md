# TL3.3 (#2741) — a performer's touch transforms a citizen

Branch `agent2/2741-touch-transforms`, stacked on `agent2/2740-lifecycle-wiring` (8421d42). No PR, no merge.
**No fenced file touched.** `liveResolve.mjs`, `liveLoop.mjs`, `particles.js` are unedited; the slice lives in the stage. Two small wirings that DO need the fenced files are listed under "Stop and report".

## What it does (LIFECYCLE on)

A touch (TL3.2's pen-down hand over a mark) scatters the citizen as before; when it **regrows it is another kind**, drawn from the current deal pool, and it keeps that kind while it stands. One transform per citizen per phrase (16 beats). Type/poem stamps and user-locked citizens are exempt. Off: untouched (the stage is never called).

- Pool = the other kinds standing in the same layer's deal, weighted by how often the deal dealt them, so chapter/style weighting carries over without reading the resolver's asset tables. Never a poem/type stamp, never its own kind; a one-kind deal leaves it unchanged. No new asset authored.
- The draw rides the registered rng channel `lifecycle-kind` (`kernel/rng.js` `STRING_CHANNEL_GROUPS`, group `asset`, so re-rolling ASSET re-deals it). Drawn when the regrow starts (the then-current pool), seeded by scene seed + citizen id + generation: replay-identical.
- Snapshot: optional keys `kinds`, `phrases`, `pending` inside the existing `lifecycle` key; absent until a transform exists. No `PERFORMANCE_VERSION` change; no new input (touch = the recorded `lifecycleHand` from TL3.2).

## Files

`engine/lifecycleStage.mjs` (transform, exemptions, phrase gate, snapshot), `engine/kernel/rng.js` (one registered channel), `engine/lifecycleTouch.selfcheck.mjs` (6), `gl/liveResolve.lifecycleTouch.selfcheck.mjs` (3: touched mark regrows as another kind, replay + mid-flight restore, off unaffected with a stray hand). Registered in `selfcheck.manifest`; manifests regenerated.

## Stop and report — needs the fenced files (not edited)

1. **User lock.** `lifecycleStage.begin` already accepts `locked: ['layerId|key', …]` and honours an item flag `locked: true`, but nothing feeds it. Wiring is in `gl/liveResolve.mjs` at the `lifecycleStage.begin({…})` call, **l.1376–1383** (add `locked: …`). Which lock counts (there is no per-item lock in the repo; locks today are `lockedParams` per parameter) needs Matt's ruling: until then the lock exemption is a tested API with no live source.
2. **Pointer.** Only the hand reaches the stage: `gl/liveLoop.mjs` l.1307 stamps `lifecycleHand` only when `handPen` (l.1177). The issue says pointer AND hand; a pointer-press source is not in `liveLoop` (the attractor at l.1343 is position only), so it needs a press flag there. I did not guess one.
3. Audio touch: there is none in the loop, so nothing to exclude.

## Choices for Matt

Phrase = 16 beats (pinned equal to `CULTURE_PHRASE_BEATS`); a second touch in the phrase is ignored (not queued); kind pool = the layer's standing kinds (an approximation of "current deal pool", exact chapter/style tables unread); reach stays TL3.2's 0.5×size until TL6.1's RADIUS lands; draw happens at regrow start. Opinion: if you want touch in a different chapter's kinds than the layer shows, the pool should come from the resolver's enabled-asset table — a fenced edit.

## Verification

lint 0 errors (11 baseline warnings), format:check clean, build green. Full sweep (972 lines): only the known environment failures — `rollSafety` (sandbox Chromium) and `stillBakeWait` (fails on clean main CI); `bgWhiteScene` passed this run. No re-pins were needed; no other failures
