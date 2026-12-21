# agent2/2814-bc2b-kineme-beats — Beat clock BC2b: every kineme-time mover on motionBeats, dark (#2814, part 2 of 3)

**Grant.** Matt, 2026-12-21: BC2 may touch `liveLoop.mjs` / `liveResolve.mjs`, with the lines named per slice. Merge if clean green. Stacked on BC2a.

**One-writer lines.** `gl/liveLoop.mjs` only, two lines:

- the frame-clock import (`musicalOf` → `phraseViewOf`);
- the phrase clock's input (`phraseClock.at(phraseViewOf(clockRec))`).

`liveResolve.mjs` and `particles.js` are untouched.

**A re-slice to flag (Choice 1).** The ruled split put the rig, beast and moth in BC2c. Tracing the clocks shows they can't move separately without a second clock:

- The GPU kinemes, region / cell kinemes, phrases, the assembled rig (`t: doc.kinemeTime`), the beast crank (linkage) and roam, and figure spin all read one time base: the contract's `kinemeTime`, Motion Core `timeBase: 'kineme'`.
- Splitting them would mean running two kineme clocks for a slice, which is the very divergence BC2 removes.
- The moth already hovers on the layer's living-motion floor, which BC2a moved.

So BC2b moves the whole kineme base, and BC2c becomes the live flip: the recorder stamp, `LIVE_CLOCK_LAW = 1`, and re-pinned captures. Still dark here, so nothing on stage changes.

**Change.**

- **`gl/frameClock.mjs`**
  - Under v1, the record's `kinemeTime` is `motionBeats × MOTION_SEC_PER_BEAT`, the same count as the CPU drivers' `motionSec` and the gaits' beat. v0 keeps the anchored kinemeRate clock, byte for byte.
  - New `phraseViewOf(rec)`. v0 returns the record's musical view (`musicalOf`). v1 counts `motionBeats` at the fixed `MOTION_BPM` (120), so a phrase cycles on the GPU kinemes' clock and a tap never re-anchors it.
- **`engine/clockLaw.mjs`:** `MOTION_BPM = 60 / MOTION_SEC_PER_BEAT`.
- **`gl/liveLoop.mjs`:** the phrases read `phraseViewOf(clockRec)`.
- **Selfchecks**
  - `frameClock.selfcheck` E pins the new phrase line.
  - `clockLawV1.selfcheck` B now compares every shared field except `kinemeTime`, which v1 deliberately changes, and asserts its value.

**Proof.** `gl/clockLawShared.selfcheck.mjs` (5 checks) is the issue's acceptance: a mixed scene holds one shared phase through 1500 frames of taps (120 → 122 → 97 → 140 → 64) and rate steps (1, 2, ½, 4, ⅔).

- A: under v1, kineme time = CPU driver time = gait beat × ½ on every frame.
- B: v0 still diverges under a rate change (the audit's finding), which old takes keep.
- C: a phrase kineme (spin, whole beats) stays in lockstep with the GPU kineme, anchored once and never re-anchored. The v0 phrase view is unchanged.
- D: no jump; the GPU phase and the phrase cycle move at most a 4× frame per frame.
- E: the wiring. The loop gives the phrases `phraseViewOf` and the contract `kinemeTime`. The contract's rig / beast / roam, figure spin and GPU table read `doc.kinemeTime`.

Locally, 344 / 344 related suites pass (liveLoop, liveResolve, frame clock, clock law, sceneContract, phrases, kinemes, rig, figure spin, gaits, performanceFile, projectDocument, musicalClock). Lint and prettier are clean.

**Choices for Matt.**

1. **The re-slice above.** BC2b moves everything on the kineme base; BC2c is the live flip.
2. **Phrase periods vs GPU periods.** A phrase snaps its kineme's period to whole beats at 120 (ruled), so spin (4 s = 8 beats) stays in lockstep with the GPU kineme. Rock (2.4 s) cycles in 5 beats as a phrase and 4.8 as a GPU kineme, as it does today. BC3 (#2815) snaps the library periods to note values and closes that.

**Next.** BC2c (#2814): v1 goes live (`LIVE_CLOCK_LAW = 1`, the recorder and project stamp), with captures re-pinned for your review lane.
