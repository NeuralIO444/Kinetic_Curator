# bgWhiteScene: the white-field wait could not be met (#2911)

**Failure.** `bgWhiteScene.selfcheck.mjs` ran past its 25-min watchdog in "marks on the white field", with the renderer
still presenting. Twice on 2026-12-21: PR #2948 (1434 s, 714 frames, modal `[8,8,8]`) and `main` at ca14862 (896 s,
432 frames, modal `[0,0,0]`, in the ACCUM step).

**Cause.**
- The suite booted the default URL, which applies a random wild roll (#946). It tested a different scene every run.
- Some rolls cover most of the stage with near-black or saturated marks. The pass criterion needs the most common grid
  cell to be white, so those scenes can never meet it. BG WHITE itself works: white shows between the marks.
  Sampled locally with the suite's own steps: 3 of 17 rolls failed (modal `[8,8,8]`, `[168,192,188]`, `[0,205,163]`).
- The only bound was 2400 presented frames. At about 2 s a frame that is longer than the watchdog.

**Change.** Test only; no app code.
- The suite boots `?boot=factory`, the fixed opener.
- Each wait also has a 240 s deadline. An unmet one fails by name with the grid and the scene (seed, mode, composition,
  palette). The pass criterion is unchanged.
- Grid stats, criteria and wait bounds moved to `gl/bgWhiteGrid.mjs`, pinned by `gl/bgWhiteGrid.selfcheck.mjs`.

**Proof.** Local Chromium/SwiftShader: the changed suite passed 3 of 3, about 58 s each. A copy with an unmeetable
criterion and a 20 s deadline failed by name in 46 s. `bgWhiteGrid`, `pageDeadline` and `selfcheckManifest` selfchecks
pass; ESLint and Prettier are clean. CI has not run this branch.

**Choices for Matt.**
1. **The later steps do not see their palette change (not fixed here).** Every `__kcStill` restarts the loop clock, and
   the loop holds still between calls, so the mark morph (2 s by default) never finishes. A screenshot at the smoke step
   shows smoke selected and praystation colours on the canvas, and the step passes. Recommendation: a follow-up that
   lets the test hook keep its clock running across stills. That touches `liveLoop.mjs` (one-writer file).
2. **The suite no longer covers random boot scenes.** Recommendation: accept; a random scene cannot carry a
   white-modal assertion.
