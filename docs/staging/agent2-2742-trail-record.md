# TL4.1 (#2742) — the `kc-trail/1` per-citizen record

Branch `agent2/2742-trail-record`, stacked on `agent2/2741-touch-transforms` (b15bc6f). No PR, no merge. **No fenced file touched**; the record is a pure leaf (`engine/trail.mjs`, imports nothing) and is not wired. The wiring it needs is reported below with exact lines.

## What it is

A per-citizen ring buffer of where a moving citizen has been, plus sample spacing, `lingerBeats`, a dissolve curve and a width taper. Citizens = cast heroes, creatures, beasts, constructs (any stable string id, e.g. `layerId|key`); not swarm agents. Deterministic — there is no randomness at all, so same inputs → same buffer.

- **Time** arrives only as the loop clock's beat `pos` via `advance(pos)`; a rewind empties the record (a take that restarted has no history).
- **Sampling:** `step(id, x, y)` keeps a sample at each exact multiple of the spacing moved, so the line's detail does not depend on the frame rate (selfchecked: 1 px, 6 px and 30 px per frame give the same count ±2). The citizen's exact position is a separate live head, so the line always reaches it. A jump over 6 spacings (a deal, cut, wrap) starts a new stroke (`brk`) instead of drawing across the stage. A step fills at most 12 samples.
- **Dissolve:** default **exponential** (house doctrine). Normalised so it is exactly 1 at birth and **exactly 0 at the linger** — a bare e^-ku never reaches zero. A sample older than the linger is removed. `linear` is selectable, never default.
- **Taper:** default **widest at the head**, thinning to 10% at the tail; `tail` and `none` also exist.
- **Caps:** 48 samples per citizen, 64 citizens (a newcomer past the cap is ignored, first come), a total budget the governor can lower with `shedTo(n)` (oldest first, ties by id). Citizens × points is bounded: 3072 samples at most.
- **Off:** `amount` 0 (the TRAILS dial at 0) makes every call an early return: nothing recorded, `active()` false, `snapshotState()` null.
- **Snapshot:** `snapshotState()` (null when empty) / `restoreState()` — plain JSON, tolerant of junk and hostile sizes, built to ride the resolver snapshot as an OPTIONAL key. No `PERFORMANCE_VERSION` change.
- **Stills (the open choice — not decided):** the record holds history only. A still that draws **no trail** never steps it (empty record, null snapshot). A still that **rehearses K steps** like `wetWarmup` calls the exported `rehearseTrails(record, K, beatsPerStep, endPos, positionsAt)`, selfchecked equal to stepping those frames by hand. Both are one call away.

## Selfchecks (`engine/trail.selfcheck.mjs`, 15; registered; manifests regenerated)

cap holds (ring, citizens, total + governor shed); dissolve reaches exactly zero and nothing outlives the linger; same inputs → same buffer, byte for byte, and a restored snapshot continues identically; the source reads no clock/`Math.random`/DOM and imports nothing; taper; spacing independence; stroke break; off inert; rewind; hostile input; stills both ways.

## Stop and report — wiring that needs the fenced files (not edited)

This slice is the pure record, so nothing here is wired. For TL4.2 (or the wiring PR), with line numbers at this head:

- `gl/liveResolve.mjs`: create the record beside `lifecycleStage` (l.590); `advance(pos)` and per-citizen `step(id, x, y)` where the lifecycle stage already sees the posed items (l.2212, after `e.items` is final); `reset()` beside `lifecycleStage.reset()` (l.2608); `snapshotState()` as an optional key beside `lifecycle` (l.2639 / l.2676); `restoreState(snap.trails)` beside l.2789. The beat position is `lifecycleStage`'s integrated `pos` today (input `loopTimeMs`/`beatMs`); the trail would share one clock.
- `gl/liveLoop.mjs`: stamp the TRAILS dial (`trails: d`, only when > 0) into the resolver input beside `lifecycle` (l.1310), so a take records the gate.
- **The gate:** the TRAILS dial and its `projectDocument.js` scene/rig row, its `globalSlice` field, `sceneApply`, `recipeSceneKeys`, `projectWatch` and UI control belong with the wiring (TL4.2 renders it), not with a record that nothing reads. No gate lands in this PR.
- Law v0: the record reads no motion-law value (linger is in beats, passed in), so an old golden that never steps it is unchanged.

## Choices for Matt (every taste default, all provisional)

- **Stills: no trail vs rehearse K steps** — NOT decided; both possible (above). `wetWarmup` uses K = 90.
- Sample spacing **10 canvas px**; linger **4 beats** (one bar); dissolve **exponential, k = 4**; taper **head-wide, tail 10%**; **48** samples per citizen; **64** citizens; stroke break at **6 spacings**; fill cap **12**.
- Whether the TRAILS dial should scale linger, width or both (TL4.2's call; the record takes `lingerBeats` and the taper as parameters).
  Opinion: 64 × 48 samples is generous for the cost tier TL4.2 will add; the governor rung `shedTo` is already there if it proves heavy.

## Verification

lint 0 errors (11 baseline warnings), format:check clean, build green. Full sweep: only the known environment failures — `rollSafety` (sandbox Chromium) and `stillBakeWait` (fails on clean main CI). Nine `scripts/kc*` contract suites failed once, legitimately: a new `kc-*/N` record name is indexed by `kcRecordIndex`, and `kcRecordContracts` requires every family classified — I put `kc-trail` in the `stage-records` group beside `kc-gait` / `kc-rebuild` (one line in `scripts/kcRecordContracts.mjs`), regenerated the index, the contracts and the seven dependants; all nine pass
