# agent2/2814-bc2a-law-v1 — Beat clock BC2a: clock law v1, dark (#2814, part 1 of 3)

**Grant.** Matt, 2026-12-21: BC2 may touch `liveLoop.mjs` / `liveResolve.mjs`, with the lines named per slice. Merge if clean green.

**Rulings (Matt, 2026-12-21).**

- BC2 lands in three slices:
  - **BC2a:** law v1, `motionBeats`, the rate steps, CPU drivers and gaits.
  - **BC2b:** GPU / region kinemes and phrases.
  - **BC2c:** the rig, beast crank / roam and moth hover.
- v1 goes live at BC2c, so a v1 take always means one law.
- An unstamped project played live runs the current law. Only takes replay as recorded.

**One-writer lines.**

- `gl/liveResolve.mjs` only:
  - the import of `motionSecOf` / `gaitBeatOf`;
  - one `const motionSec = motionSecOf(input.frameClock) ?? driverSec;` after the driver clock;
  - `motionSec` in place of `driverSec` in the three `livingMotion(…)` calls (the layer's driver floor and the two morph entries);
  - the gait break-up's `driverSec: motionSec`;
  - the gait stage's `beatPos: gaitBeatOf(input.frameClock)`.
- `liveLoop.mjs` and `particles.js` are untouched. The frame clock defaults to `LIVE_CLOCK_LAW`, and that is still 0.

**Change.** Stacked on BC0 (#2812).

- **`engine/clockLaw.mjs`**
  - `CLOCK_LAW_VERSION 1` (known); `LIVE_CLOCK_LAW 0` (not live).
  - `isStampableClockLaw`: a law above 0 and ≤ live. Until BC2c, `clockLawStamp(1)` throws and the take and project doors refuse a present `clockLaw`.
  - The pure readers:
    - `motionBeatsOf(rec)`: v1 `motionBeats`, else null.
    - `motionSecOf(rec)`: the same × `MOTION_SEC_PER_BEAT` 0.5, so 120 BPM at 1× is identical to v0.
    - `gaitBeatOf(rec)`: v1 `motionBeats`, v0 `beatPos` (BC0).
- **`gl/frameClock.mjs`**
  - The musical rate steps (C3): `RATE_STEPS` ¼ ½ ⅔ 1 2 4, and `snapRateStep` (nearest in ratio; nonsense reads 1×).
  - The v1 integrator: `motionBeats` counts beats × the step in force.
    - A new step waits for the next bar line, and that frame's beats are split at the line.
    - A restart re-anchors; a NaN frame holds.
  - A v0 clock's record is unchanged byte for byte (`rateStep` = the dial, `motionBeats` null).
- **`engine/creatureGait.mjs`:** creatures wearing gaits read `gaitBeatOf`, so they count the same beat as constructs.
- **`engine/gaitTempo.selfcheck.mjs`:** the source pins follow the seam's new name.

**What moves under v1 (dark until BC2c).**

- CPU drivers (breath, drift, pulse, palette breath, brush wobble) and rhythm patterns: the driver floor's ctx `driverSec` becomes `motionSec`.
- The world boil step rides the same ctx, so it counts beats under v1 too. Its only reader is the brush-wobble driver, whose output is still unapplied (#894/#897), so nothing visible moves.
- Gaits (constructs, creatures) and the gait break-up.
- Not moved: the gait fades (`gaitBlend`, on their own driver clock), figure births, GPU / region kinemes and phrases (BC2b), and the rig, beast and moth (BC2c).

**Proof.** `gl/clockLawV1.selfcheck.mjs` (6 checks):

- A: the steps.
- B: the v0 record is today's, and a v1 record matches it on every shared field over 1200 frames (tempo changes, dial moves, a restart, a NaN frame).
- C: `motionBeats` never jumps. Each frame's advance is the beat advance × the step, split at the bar line on a step change. A mid-bar step waits for the line; restart re-anchors; NaN holds.
- D: the readers are null under v0 (`driverSec` stands). Under v1, drivers and gaits share one phase.
- E: v1 is known, not live, not stampable, and the recorder, take and project doors refuse it.
- F: the wiring (all three driver floors, the break-up, the gait stage, creatures).

Locally, 262 / 262 related suites pass (every suite reading liveResolve, the frame clock, clock law, gaits, kinemes, performanceFile, projectDocument and musicalClock). Lint and prettier are clean.

**Choices for Matt.**

1. **The beat → seconds scale `MOTION_SEC_PER_BEAT` 0.5 (120 BPM)** for drivers that count seconds. It is identical to today at 120 BPM and 1×. BC3 (#2815) later snaps the library periods to note values.
2. **The boil step counts beats under v1.** Nothing reads it visibly yet. If you want boil on seconds, it is one line at BC2c.

**Next.** BC2b (#2814): GPU / region kinemes and phrases onto `motionBeats` (dark).
