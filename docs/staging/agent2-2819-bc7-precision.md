# BC7 (#2819) — kineme time precision on long runs

PR 1 of 2 (Matt's ruling, 2026-12-21): the law constants and the CPU primitive, no pixel change. Spec: `docs/design/beat-clock-spec.md` §3.4.

## What changed

- **New** `app/src/gl/kinemePhase.mjs` (pure). The per-slot phase origin, in double on the CPU:
  - `slotPhase(t, period)` = `fract(t / period)` in double, in [0, 1).
  - `gpuSlotPhase(t, period)` = that phase rounded once to float32. This is the small number the GPU would receive.
  - `naiveGpuSlotPhase(t, period)` = today's float32 path, kept for comparison only.
  - `phaseDistance(a, b)` = circular distance on [0, 1).
- **New** `app/src/gl/kinemePhase.selfcheck.mjs` (6 checks, see Proof).
- **Edited** `app/src/engine/clockLaw.mjs`: law 5 (`KINEME_PHASE_LAW`) is known, not live and not stampable, as v1 was during BC2.

## What did not change

Nothing reaches the GPU: `u_kinemeTime` is still the float32 seconds, the live law is still 4, and no take changes. This slice does not yet
fix the stutter on a stage that runs for days. PR 2 does, under law 5. The take manifest already stamps the live law since BC4 (#2816).

## Proof

`node app/src/gl/kinemePhase.selfcheck.mjs` → 6 checks passed. The suite is in `selfcheck.manifest`.

- **A** The double phase matches an exact integer-millisecond reference (BigInt) to 1e-9 at 1 min, 24 h and 30 days, for periods 125 ms to 8 s.
- **B** The float32 path is visibly wrong for a 125 ms kineme at 24 h and 30 days (error > 1e-3). This is the stutter target. The test uses an off-grid time, since 24 h is an exact multiple of 0.125 s and would show no error.
- **C** The GPU value stays within 2⁻²³ of the exact phase at 24 h and 30 days.
- **D** Pose at t = 7 days equals the pose at the wrapped equivalent (0 ms) for every period that divides 7 days. This is the acceptance in the issue body.
- **E** For short runs (t < 1 h) the double phase equals the plain float phase to 1e-12, so the primitive agrees with today's maths wherever that maths is precise.
- **F** Guards: non-finite time, non-positive period and negative time all return a phase in [0, 1), never NaN.
