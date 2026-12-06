# STAGING REPORT — #2591: wetlab-construct hang — hold the stage still for the WetLab steps

Branch `fix/2591-kc-still`, built on origin/main `52e0bf6f` (step 10, PR #2669). The change: `app/e2e/wetlab-construct.spec.js` (+13 lines, insertions only) plus one regenerated contract artifact (below). No production code, no timeouts raised, no assertion changed. PR body line for the publisher: `Closes #2591` (the coordinator's call at publication).

## The ruling

Matt, 2026-12-02 (issue comment 7352234199): **hold the stage still** — the test-only `__kcStill` hook for the WetLab steps, following the settle-switch precedent from the never-pause work (test-only; the performed design is unchanged). The longer-timeout option is rejected.

## The failure

`wetlab-construct.spec.js` — "kept shapes build constructs; three keeps open CREATURE; the bank survives a reload" — hung intermittently in CI: after `page.reload()`, `openLab()`'s click on the USER `.cat-chip` stalled at "done scrolling" until the 60 s test timeout, on a stage first seen crawling (`Perf tier1 … FPS below 16`, restage governor levels 1 → 3/4, `fps-crawl`). The spec already paused the run flag (`setRunning(false)`), but that pause lands only once the boot evaluate runs — the factory stage crawls, and the governor restages against the crawl, in the window before it, and again after the reload. Locally in a slow sandbox the same starvation failed an earlier step (`keepShapesOfOneStyle`).

## What was built

The spec's shared `boot()` init script now sets the settle switch before any app code runs, in the exact shape of the precedent (PR #2583, Matt's 2026-11-30 ruling; already wired in `wetlab-ladder-e2e`, `fx-editor-size`, `fx-row-opens-editor`, `room-codec`, `topbar-expand`):

- `window.__KC_TEST_SETTLE = true` — the render loop keeps its rAF cadence but does no frame work (`app/src/gl/liveLoop.mjs`, tick): the last presented frame holds, the sim clock stands still, the main thread belongs to the spec.
- `window.__KC_GOVERNOR_OFF = true` — the governor cannot shed or restage against the held loop (`app/src/hooks/usePerformanceGovernor.js:145`, the #655 gate).

Because the flags ride `page.addInitScript`, they are in force on every navigation in the page — including the bank test's `page.reload()`, which is precisely where the hang lived. All five tests in the file drive WetLab steps, so the hold is wired once in `boot()` rather than per test. The existing run-flag pauses stay (they document intent and cost nothing). Nothing this suite asserts needs the live loop: the WetLab strips draw from the store, and the construct tiles settle on the panel's own React rAF (`WetLabConstructStrip.jsx`'s `animate()`), which the hold does not touch — the two settle assertions pass under it (see evidence).

**Regenerated mechanical consequence, committed with the slice:** the step-9 panels/hooks contract censuses every window-hook setter site in the tree, and this slice adds one — so `app/scripts/kcPanelsHooks.manifest.json` was regenerated with its own write script (+2 lines: `app/e2e/wetlab-construct.spec.js` recorded as a setter of each flag). Every other contract artifact regenerates byte-identical (all nine family write scripts re-run). This is the same consequence pattern the migration slices applied to each other; the panels suite passes on the regenerated artifact (see Verification).

### Flagged call for QA — the name

The ruling names the hook `__kcStill`. In the tree, the literal `window.__kcStill` is already taken: it is the #2477 still-capture **function** (`liveLoop.mjs`, gated on `__KC_EXPOSE_STORE`), which runs the clock *forward* a fixed number of frames to a checksum frame and then freezes — the opposite of a hold, and relied on as a function by `recipe-fidelity.spec.js`, `accumFreezeClear.selfcheck.mjs` and `bgWhiteScene.selfcheck.mjs`. A boolean hold under that exact name would be overwritten by the app at loop start and could not work; renaming the #2477 function would be a production-code change beyond the precedent's shape. So the hold is delivered by the mechanism the ruling itself points to — "following the settle-switch precedent" — and the spec's comment states the mapping in the open. If Matt wants the literal name moved, that is a separate rename slice across the #2477 consumers, not this fix.

## Evidence — the spec, repeatedly

Local runs (Playwright's bundled Chromium, `--project=app --workers=1`, against the worktree's own `vite preview` build):

- Baseline, unmodified spec: 1 run, 5/5 passed (35.1 s) — a single pass, proving nothing either way for an intermittent hang.
- With the hold wired: **10 consecutive full runs, 10/10 passed (50/50 tests)**, each ~17 s — about half the baseline's wall time, the held loop no longer competing for the main thread.
- Under deliberate CPU saturation (one `yes` burner per core, 4 cores): **2 more full runs, 2/2 passed** (1.6 m and 1.8 m) — the condition closest to the saturated CI runner where the hang was seen.
- Total: **12/12 consecutive full passes** with the fix.

## Collateral

- Governor-sensitive presented-frame suites the hold pattern touches, run standalone: `bgWhiteScene.selfcheck` **ok (11 groups, exit 0)**; `pausedRecallPresent.selfcheck` **ok (18 groups, exit 0)**. (Both gate the governor off in their own harnesses already; unchanged by this slice, which touches no shared code.)
- The already-wired sibling `wetlab-ladder-e2e.spec.js` passes (in the family run below).
- Neighboring WetLab family (one run each, same session): descriptors, kin, paint, paint-genome, rail, shape and ladder-e2e passed. `wetlab-beast` and `wetlab-ladder-creatures` — the two family specs **not** wired with the settle switch — failed intermittently with the same main-thread-starvation signature (visibility/click timeouts), worsening as the sandbox's load average climbed past 6: across three attempts they went 2 failed → 6 failed. They execute none of this slice's files and the app build they run against is byte-identical with or without it (the diff is one e2e spec plus a regenerated contract JSON under `app/scripts/`; no `src/` file changed), so this is the #2591 disease still present in two unwired specs in a loaded sandbox — **not** collateral from this change. Wiring them is the same one-comment change whenever Matt wants it; it is outside #2591's scope as ruled. CI on the Mac runner is the authority for those two.

## Verification

- The spec itself: 12/12 consecutive full passes (above).
- **Lint:** 0 errors (11 warnings, all pre-existing; the edited spec is clean under `npx eslint e2e/wetlab-construct.spec.js`). **format:check:** clean. **Build:** succeeds (`vite build`, ✓ built in 4.92 s).
- **Full selfcheck sweep:** 893 pass / 5 fail across all 898 suites (continue-on-error manifest loop, durable record `/tmp/sweep2591-results.txt` in the builder session). The 5 failures: the sandbox-environmental trio — `swarmWasm`, `rollSafety`, `accum` (SIGABRT), A/B-proven on clean main — plus `kcPanelsHooks` and `kcDocsBorderline`, which were this slice's own census consequence (above): the panels suite's hook census re-derives setter sites and found the new one unrecorded, and the docs suite's precedent pin cascaded from it. After the regeneration, both pass standalone (kcPanelsHooks OK, byte-pinned; kcDocsBorderline OK, byte-pinned), as do kcToolingBelt and selfcheckManifest (11 checks). No other suite failed; `bgWhiteScene` and `pausedRecallPresent` passed in-sweep as well as standalone.

## Next level

The two unwired WetLab specs (`wetlab-beast`, `wetlab-ladder-creatures`) show the same starvation signature locally; the settle wiring is a copy of this slice's init-script block. And if the `__kcStill` name should ever be literal, the rename slice is small: the #2477 function has exactly three consumers.
