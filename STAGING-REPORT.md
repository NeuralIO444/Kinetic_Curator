# STAGING REPORT — #2536 Never pause — restage instead

Branch: `feat/2536-never-pause-restage`, branched from origin/main
`2bcab939d5bc26f671f75ac62343ecb7b0e4d3de` (verified by `git fetch` +
`rev-parse` at build start; the head named in the dispatch).

Issue read whole before scoping: body + all 5 comments (Matt's five
ladder rulings, 2026-11-25, and the SPEC COMPLETE declaration). The
comments govern; this build implements exactly the ruled ladder.

## What changed and why

The perf watchdog's PERF PAUSED trip is abolished as a stop. All three
perf-pressure paths in the governor hook (fps-critical, loop-time
crawl, stalled frame stream) now escalate a RESTAGE ladder instead of
calling `tripWatchdog`. `tripWatchdog` itself is unchanged and remains
the hard stop for true faults only — its remaining callers are the
correctness trips (`accum-nan` in liveLoop, `render-error` in
ErrorBoundary) and the GPU context-loss fault state (`glContext`),
none of which pass through the governor's perf paths.

Files:

- `app/src/state/restageLadder.mjs` (new) — the pure ladder law, in
  the watchdogLaw/governorCuts pattern: stage table, one-rung
  escalation/recovery steps, skeleton count, freeze-lift rule, badge
  labels. No React, no store.
- `app/src/state/slices/globalSlice.js` — session-only `restageLevel`
  / `restageReason` + `setRestageLevel` (clamped, junk → lower/safer).
  Never serialized (same overlay class as the governor cuts);
  `tripWatchdog`'s doc comment updated to fault-only.
- `app/src/hooks/usePerformanceGovernor.js` — the three perf paths
  call `escalateRestage` (one rung per 4 s dwell, shared across paths);
  a new recovery effect climbs one rung per 4 s of sustained headroom
  (≥ recoverFps); the ladder effect no longer re-lands the cut-6
  freeze at rung 2+, and its restore no longer clears the count clamp
  out from under a standing restage. The hook no longer subscribes to
  `tripWatchdog` at all (pinned by source shape).
- `app/src/components/TapeCounter.jsx` — the quiet restage badge,
  rendered where PERF PAUSED stood (below the render-fault and fault
  watchdog pills, above every shed readout) for the whole restage.
- `app/src/state/restageLadder.selfcheck.mjs` (new) + one line in
  `app/selfcheck.manifest` — the pins (below).
- `app/e2e/pattern-controls.spec.js` — the one e2e surface whose
  meaning changed: its "loop frozen by the watchdog" escape hatch now
  also matches the RESTAGED badge / FREEZE FRAME pill, since a perf
  collapse no longer produces PERF PAUSED. Comment updated to say so.

## The five rulings, implemented

1. **Order — Governor sheds first, node counts thin, directors last.**
   Restage level 1 is entered only once the existing governor ladder
   (governorCuts cuts 0–6.5: tiers, resolution, finishes, population,
   clamp, freeze, construct collapse) is exhausted — the #1919
   ladder-first gate (`watchdogMayTrip`) is unchanged and now gates
   the restage instead of the trip. Level 2 thins nodes (live clamp
   48), levels 3–4 are the directors' rungs (24, then skeleton 12).
2. **Authority — thin and simplify only; the Look NEVER changes.**
   Every restage stage is a render-only overlay in the governor's own
   class: the only operative writes are `perfClampOverride` counts and
   lifting the cut-6 freeze. No stage names a look, palette,
   composition, layout param, or quality ceiling — pinned by
   construction (stage objects carry only
   count/directors/id/label/level) and by slice test (layoutParams
   reference, quality, and qualityCeiling identical after walking the
   whole ladder). Nothing is serialized.
3. **Recovery — rung by rung as sustained headroom allows.** The
   recovery effect steps exactly one level per 4 s window of sustained
   effFps ≥ recoverFps; a re-collapse inside a window resets it. The
   pure law's step functions move exactly ±1 (pinned for every level).
   Note: the governor's OWN cuts below the restage keep their
   pre-existing #264 restore convention (whole, on healthy) — the
   stepwise law governs the restage rungs, which are the visible
   design changes the ruling was about.
4. **Floor — the current scene thinned to its skeleton.** Level 4
   clamps the live count to 12, same scene, same Look, no fallback.
   At rung 2+ the cut-6 freeze is lifted and can never re-land, so the
   skeleton keeps MOVING — a frozen skeleton would be the held still /
   dead tab the ruling forbids.
5. **Indication — a quiet badge where PERF PAUSED used to be, for the
   whole restage.** TapeCounter renders `RESTAGED · GOVERNOR SHED /
   THINNED / SIMPLIFIED / SKELETON` whenever restageLevel > 0 and no
   true-fault stop stands; `restageBadgeLabel` answers for every
   active level (pinned), so there is no silent restage at any rung.

Performer pause untouched: a restage never writes `running` or
`evolveMode`; `shouldSpaceResume` still keys on the fault stop only,
so Space keeps its normal toggle meaning during a restage (pinned);
the #2481 grace now governs the performer's pause and fault stops.

## Judgment calls (flagged per the 2026-11-29 standing order)

- **Stall and crawl escalate too.** #1919 treated the stalled frame
  and the loop-time crawl as hang-class carve-outs that bypassed the
  ladder. Under #2536's "hard stop ONLY for true faults," both are
  perf pressure (frames completing at 3–5 fps is a collapse, not a
  fault; a silent frame stream's store write still lands because the
  poll runs on timers, so frames resume at the thinned rung). The
  pure predicates (`frameStalled`, `measureLoopRate`) are unchanged;
  only their payoff changed. True faults = accum-nan, render-error,
  GPU context loss.
- **Skeleton count = 12; thin/simplify counts = 48/24; dwell and
  recovery windows = 4 s each.** The issue fixes the shape, not the
  numbers. 12 keeps a composition's gesture readable at negligible
  cost; the governor's own cut-5 floor (80) is a crowd, not a
  skeleton. All numbers are named constants in restageLadder.mjs /
  the hook header, one-line retunes.
- **Directors' rungs act through the governor's overlays**, not
  through the LOIS/DAVIS persona machinery: the personas' real-time
  authority is exercised in the resolver, and the least-surprise
  mechanism consistent with ruling 2 (thin/simplify only, Look never)
  is the existing live-only clamp class. No persona, CULTURE, or
  creature file was touched; no one-writer file (liveLoop.mjs,
  liveResolve.mjs, particles.js) was touched.
- **Governor-disarmed clears the restage outright** (with its clamp):
  the performer turned the governor off, so its overlays go with it —
  consistent with how the ladder's other overlays behave when
  disarmed. This is the one non-stepwise exit, and it is
  performer-initiated, not a recovery jump.
- **Restage steps are not written to the governor event log**: the
  log's CUT_KINDS registry predates several rungs and throws on
  unknown kinds; steps are console-logged with reason + reading, and
  the badge + store state are the durable surface. Extending the
  log's registry is a follow-up, not smuggled in here.

## Drift reconciled (issue specced 2026-11-25; tree moved since)

- A8's tier-1 shed exists as described and is the ladder's first
  movement, as the issue says. The governor ladder has since grown
  rungs (dish/ferrofluid/weather/warp/feed/steer/construct-collapse);
  their order is untouched.
- `curator/restageHead` (#2569, XGBoost restage prediction, gate
  closed) already uses the word "restage" for predicting rungs; it is
  untouched and its suite still passes — the names coexist
  (prediction head vs. the ladder law in state/restageLadder.mjs).
- TapeCounter had already merged the old pills; PERF PAUSED lived in
  its state-2 block. The badge takes that block's place in the order.

## Pins added (restageLadder.selfcheck.mjs, 9 groups)

Trip sheds instead of pausing (slice: running/evolve/slowRender
untouched at every level) · shed order (stage ids + descending
counts + directors last) · Look never mutated (construction + slice
reference tests) · recovery one rung at a time, both directions,
junk clamping · floor is skeleton count, freeze lifted · badge label
for every active level · true faults still hard-stop (accum-nan,
render-error, simulated context loss via setGlContext('lost')) ·
performer Space pause exactly as before (Space not claimed during a
restage; plain pause/resume arms no grace) · source shape (hook
contains no tripWatchdog call or subscription; all three reasons
escalate; badge position in TapeCounter).

## Verification (this sandbox, exact tree)

- restageLadder.selfcheck: PASS, 20/20 repeat runs.
- governorCuts.selfcheck: PASS, 20/20 repeat runs. watchdog 5/5.
- Also PASS (1× each): governorCreatureShed, governorDishLife,
  governorDishFluid, governorHostileScene (16 cuts, 95 passes),
  constructCollapse, watchdog, watchdogLaw, governorThresholds,
  recallWhilePaused, governorEventLog, governorXray, restageHead,
  tapeBudget, allEraGolden, bundle, firewall, allOffLoad,
  budgetCeiling, enabledAssetsRoundTrip, casingInCss.
- pausedRecallPresent.selfcheck (browser): PASS 18 groups on 2
  completed runs; a 3rd run starved in this sandbox (>8 min, killed)
  — environment, not a failure signature; this suite is the known
  standing suspect and both completed runs were on the exact tree.
- cultivatePress.selfcheck (browser): PASS (exit 0).
- `npm run lint`: exit 0 (14 warnings, all pre-existing in files this
  change does not touch; the touched files lint clean individually).
- `npm run format:check`: PASS (all files Prettier-clean).
- `npm run build`: PASS (built in 8.40 s; only the pre-existing
  INEFFECTIVE_DYNAMIC_IMPORT warnings).

## NOT done

- No PR opened (coordinator publishes). No e2e run beyond the spec
  edit above (CI's e2e is the authority for pattern-controls).
- Governor event log not extended with a 'restage' kind (see
  judgment calls). No GOV TUNE surface for the restage constants.
- CULTURE-owned code, creature files, and the one-writer files were
  not touched, per the dispatch exclusions.

## CI e2e investigation (2026-11-29, fix investigator — PR #2583)

CI e2e-smoke failed twice on this branch (persistent:
`e2e/fx-editor-size.spec.js:43` — `.ef-tile .ef-bypass` never visible;
`e2e/room-codec.spec.js:241`), while clean main `fa7214aa` passed the
same evening. QA had cleared the branch on logic; runtime churn was
unmeasured. The working hypothesis was store churn from the restage
machinery starving DOM interactions in a loaded browser.

**Method.** A Playwright route-interception probe (fake host → vite
preview, CDP CPU throttling, a zustand subscription counting every
store notification plus transitions of restageLevel / restageReason /
perfClampOverride / slowRender / quality / renderScale / fps) ran
against BOTH builds at matched throttle 6× and a 60 s window: this
branch @ `9a4c7069` and clean main @ `fa7214aa` (separate detached
worktree, rebuilt at the exact CI head).

**A/B evidence (60 s under total collapse, fps 0.1–3.5 in-harness).**

| metric | branch | main |
|---|---|---|
| store notifications, total | 67 | 70 |
| notifications/sec range | 0.0–3.2 | 0.0–2.8 |
| restageLevel transitions | 4 (0→1→2→3→4, one per 4 s dwell) | — (field does not exist) |
| perfClampOverride writes | 3 (counts 48, 24, 12) | 2 (counts 168, 117) |
| slowRender changes | 0 | 1 (the watchdog trip) |
| quality / renderScale changes | 1 / 0 | 1 / 0 |
| `running` at end | true (show keeps moving) | false (watchdog stopped it) |
| scripted BUILD-tab click, 15 s | FAILED | FAILED (identical) |

**Verdict: the branch is innocent of the churn charge; no code was
changed.** The branch's total restage output over 60 s of sustained
collapse is 4 level transitions + 3 clamp writes, with long stretches
at 0.0 notifications/sec at the floor; its notification rate is
indistinguishable from main's. There is no notification storm, no
restage oscillation, no clamp/slowRender flap for a fix to remove —
the unguarded setters named as suspects (`setRestageLevel`,
`setPerfClampOverride`, `setSlowRender`) are each called at most a
handful of times in the window, gated by the 4 s dwell, the 250 ms
poll's shared dwell ref, and the recovery window. The interactivity
failure reproduces identically on clean main in this harness
(swiftshader at ~0.2 fps starves Playwright clicks on any build), so
the probe cannot reproduce the CI delta — and the one real behavioral
differentiator under collapse is the design itself: where main's
watchdog stops the loop and releases the main thread, this branch, by
the ruled design, keeps rendering. If the CI failures have a
branch-side cause, it is that perpetual motion on a saturated runner
(the very behavior #2536 mandates), not a defect in the machinery;
weakening it is a design ruling, not a fix. Recommended next step if
CI keeps failing these two specs: re-run e2e on the PR to separate
runner load from signal, and consider the standing #655 test hook
(`window.__KC_GOVERNOR_OFF`) for specs that never test the governor —
a test-harness decision, out of this branch's scope.

restageLadder.selfcheck re-run on the exact tree after the
investigation: PASS (no code was touched, so the 15× fix-verification
protocol does not apply).
