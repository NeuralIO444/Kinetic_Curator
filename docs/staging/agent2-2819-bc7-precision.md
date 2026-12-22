# BC7 (#2819) — kineme time precision on long runs

Branch `agent2/2819-bc7-precision`, stacked on `agent2/2815-bc3-note-periods`. Spec: `docs/design/beat-clock-spec.md` §3.4.

## What changed

- **New** `app/src/gl/kinemePhase.mjs` (pure). The per-slot phase origin, in double on the CPU:
  - `slotPhase(t, period)` = `fract(t / period)` in double, in [0, 1).
  - `gpuSlotPhase(t, period)` = that phase rounded once to float32. This is the small number the GPU would receive.
  - `naiveGpuSlotPhase(t, period)` = today's float32 path, kept for comparison only.
  - `phaseDistance(a, b)` = circular distance on [0, 1).
- **New** `app/src/gl/kinemePhase.selfcheck.mjs` (6 checks, see Proof).
- **Edited** `app/selfcheck.manifest`: one line registering the new suite.
- **Regenerated** `app/scripts/selfcheckSystem.manifest.json`. The other seven generated manifests came out unchanged.

## What did not change (and why)

Nothing reaches the GPU yet. `renderer.mjs` still uploads the float32 `u_kinemeTime` (line ~1944), and the shaders in `shaders.mjs` still compute `fract(u_kinemeTime / per + …)`. Wiring the phase origin in changes the numbers a shader reads, including for short takes. Under the byte-for-byte rule that has to sit behind a new clock law, so I did not wire it. No clock law was added, `clockLaw.mjs` is untouched, and no take changes. The one-writer files (`liveLoop.mjs`, `liveResolve.mjs`, `particles.js`) are not touched.

So this slice delivers the precision primitive and its proof. It does not yet fix the stutter on stage. That needs the choice below.

## Proof

`node app/src/gl/kinemePhase.selfcheck.mjs` → 6 checks passed. The suite is in `selfcheck.manifest`.

- **A** The double phase matches an exact integer-millisecond reference (BigInt) to 1e-9 at 1 min, 24 h and 30 days, for periods 125 ms to 8 s.
- **B** The float32 path is visibly wrong for a 125 ms kineme at 24 h and 30 days (error > 1e-3). This is the stutter target. The test uses an off-grid time, since 24 h is an exact multiple of 0.125 s and would show no error.
- **C** The GPU value stays within 2⁻²³ of the exact phase at 24 h and 30 days.
- **D** Pose at t = 7 days equals the pose at the wrapped equivalent (0 ms) for every period that divides 7 days. This is the acceptance in the issue body.
- **E** For short runs (t < 1 h) the double phase equals the plain float phase to 1e-12, so the primitive agrees with today's maths wherever that maths is precise.
- **F** Guards: non-finite time, non-positive period and negative time all return a phase in [0, 1), never NaN.

Suites run with `RUN_DIR=/home/claude/wt-bc7/app runlist.sh`, all exit 0: `frameClock`, `clockLawV1`, `clockLawShared`, `clockLawLive`, `kinemePhase`, `kinemePhrase`, `kinemeRateAudio`.

Lint: `eslint` clean on both new files. Prettier: clean on both new files (`selfcheck.manifest` has no Prettier parser, so it is not checked).

## Hook (to wire at its turn)

None for the one-writer files. Wiring the GPU path is a renderer and shader change, with no line needed in `liveLoop.mjs`, `liveResolve.mjs` or `particles.js`. It is listed under Choices.

## Choices for Matt

1. **Wire the phase origin now behind a new clock law (law 3)?** Recommendation: yes, as a separate PR after this one. Law 3 would send the GPU `gpuSlotPhase` in place of the float32 time for each slot, and the shaders would add the small in-cycle remainder. This changes numbers for law-3 takes only. Existing takes stay on v0–v2 and replay byte for byte. The change touches `renderer.mjs` and `shaders.mjs`, and `rotateSpinSlot.selfcheck.mjs` asserts shader text, so those assertions need the law-3 variant.
2. **Add law 3 as known but not stampable, like BC2 was?** Recommendation: yes, when wiring starts. It keeps the door closed until the stage runs it. I did not add it here, because `CLOCK_LAW_VERSION` is asserted by existing selfchecks.
3. **Keep the naive float32 comparison in the module?** Recommendation: keep it. It is what proof B relies on and costs nothing at runtime.

## Notes

- The worktree is at `/home/claude/wt-bc7` and `app/node_modules` is symlinked to the shared install.
- No PR opened, no comment, no merge, as instructed.
