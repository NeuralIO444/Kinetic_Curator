# pausedRecallPresent: "waitScene dark" could not be met (#2911)

**Failure.** CI run 50963149241, job 157330239220: the suite ran past its 25-min watchdog in `waitScene dark`
(1498 s, read #207), in the boot gate. Frames were still being presented, or the 120 s stall detector would have fired.

**Cause.**

- The suite booted the default URL, a random wild roll (#946). The scene waits set only the palette.
- Some rolls cover the stage with bright marks, so the mean luminance never reads dark under `hydra`. One boot in 17
  sampled locally read 122.6, past the `< 70` threshold and the `< 100` plateau margin.
- Heavy rolls present at well under 1 fps here, so the 2400-frame budget outlasts the watchdog.
- `?boot=factory` alone does not fix it. The factory opener stands the `house` world, whose ground `#ece7db` overrides
  every palette's background (`hydra` read 173).

**Change.** Test only; no app code.

- Boot `?boot=factory`, then set `world: null` and layout `count: 60` before the first wait. Sampled: `hydra` ≈ 45,
  `transit` ≈ 193.
- Each scene and present wait has a 240 s deadline that fails by name.
- The ACCUM variant's 4000 ms and 1200 ms sleeps now count presented frames (12 and 2).
- Criteria and assertions are unchanged.

**Proof.** Local Chromium/SwiftShader, 2 cores.

- `pausedRecallPresent`: 3 of 3, 18 groups, 64 s / 65 s / 71 s.
- Unchanged suite, one local run: not finished after about 10 min, stopped.
- The new deadline fired by name on an intermediate build (factory boot with the world standing): 263 s, seed
  `0xa17e9b21`, luminance 173.3.
- `bgWhiteScene` 11 groups (117 s), `accumFreezeClear` 10 groups (81 s), `selfcheckManifest` 11 checks: pass.
- `stillBakeWait` (not touched): **not completed here.** Two runs stopped at the 580 s limit and one at 1750 s, after 2 of
  5 loads passed. The same CI run took 1080 s for it.
- ESLint and Prettier are clean. The manifest writers changed nothing. CI has not run this branch.

**Coverage note.** The suite no longer covers random boot scenes or a standing world during a paused recall.
