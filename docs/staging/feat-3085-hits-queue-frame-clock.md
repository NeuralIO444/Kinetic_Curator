# Staging report — #3085 HITS QUEUE: read the frame clock, not the 120 BPM fallback

Branch: `feat/3085-hits-queue-frame-clock` · Issue: #3085 (CHOREO fold-in sweep §2.6) · Base: `origin/main` `277baf5f`

## What was built

Folds the HITS queue transport's BEAT-mode advance onto the frame clock's beat/bar record, removing the third hard-coded 120 BPM tempo source:

- `app/src/state/queueTransport.js` — removes `QUEUE_BEAT_FALLBACK_BPM`; adds `queueClockBpm(clockOrBpm, fallbackBpm)` (preferring the frame clock record's live BPM, falling back to shared `BEAT_DEFAULT_BPM`), `queueBeatIndex(tick)`, and pure `createQueueBeatTracker(beatsPerHit)` to count whole beats off the frame clock's beat/bar record (ignoring duplicate indices and re-anchoring cleanly on `CLOCK_RESTART`). TIME mode (`secondsPerHit`) and all setlist policy (`visibleQueue`, `nextQueueIndex`, `clampQueueIndex`) stay untouched.
- `app/src/panels/davis/QueueTransport.jsx` — in BEAT mode, subscribes to `Events.CLOCK_BEAT` and `Events.CLOCK_RESTART` (published by `composition/clockLive.js` from `gl/frameClock.mjs`) via `createQueueBeatTracker`, and reads `getMusicalTime()` for the live BPM display. TIME mode keeps its untouched `setTimeout` timer.
- `app/src/state/queueTransport.selfcheck.mjs` — pins `queueClockBpm`, `queueBeatIndex`, real `createFrameClock()` → `observeFrameClock()` → `Events.CLOCK_BEAT` bar-line alignment at 90 BPM, duplicate-beat dedupe, `CLOCK_RESTART` re-anchor, manual jump reset, and source wiring (no `QUEUE_BEAT_FALLBACK_BPM`).

## Verification

- `node src/state/queueTransport.selfcheck.mjs` — OK
- `node src/panels/loisLines.selfcheck.mjs` — 8/8 checks passed
- `node src/agentUi/uiRegistry.selfcheck.mjs` — OK
- `node scripts/kcPanelsHooks.selfcheck.mjs` — OK
- `npm run lint` — clean
- `npm run format:check` — clean
- `npm run build` — clean

## Not done (by design)

- TIME mode, favorites order, visible window (12), and recall/morph firing policy are unchanged.
- No merge — waits on Matt's review and CI.
