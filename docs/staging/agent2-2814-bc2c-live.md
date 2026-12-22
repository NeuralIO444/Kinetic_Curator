# agent2/2814-bc2c-live — Beat clock BC2c: clock law v1 goes live (#2814, part 3 of 3)

**Grant.** Matt, 2026-12-21: BC2 may touch `liveLoop.mjs` / `liveResolve.mjs`, with the lines named per slice. Merge if clean green.

**Rulings (Matt, 2026-12-21).**

- v1 goes live at BC2c. BC2a and BC2b landed dark.
- BC2c is the live flip (the re-slice).
- Only takes replay as recorded (C6).
- An unstamped project played live runs the current law.

**One-writer lines.** `gl/liveLoop.mjs` only, one line: the frame clock's tick takes `law: s.clockLaw`, a replayed take's law laid over the view (live: undefined = the live law). `liveResolve.mjs` and `particles.js` are untouched.

**Change.**

- **`engine/clockLaw.mjs`:** `LIVE_CLOCK_LAW = 1`, so v1 is now stampable. v0 stays the frozen reference path.
- **`gl/frameClock.mjs`**
  - The law can change per tick (`tick({ …, law })`). Both laws' integrators always run, so a v0 take played on the v1 stage ticks v0 and the stage picks v1 back up on the same clocks, with no restart and no jump. That keeps BC1's ruling that the bus resumes on the same clock.
  - **Found while flipping:** v1's `motionBeats` is now anchored at loop zero, like v0's kineme clock (`kinemeTime = loopSec` at 1×). The first frame and a restart set it to the loop time in beats × the step.
    - BC2a had anchored it at the musical clock's first frame, which put v1 a first-frame offset (14 ms in the probe) behind v0 at the default tempo. Every default-stage capture and golden would have shifted.
    - Now, at 120 BPM and 1×, v1 equals v0 to < 1e-9, so the default stage, its captures and goldens hold. Gaits get back their pre-BC0 steady-tempo phase (`driverSec × bpm / 60` counted from loop zero).
- **`gl/playback.mjs`:** a take's `clockLaw` (absent = v0) is read through the door and laid over the view (`out.clockLaw`). The loop's frame clock, and with it the contract's GPU kinemes, phrases and rig, counts the take's clocks. The resolver already reads each recorded frame's own frame-clock record.
- **`gl/performanceFile.mjs`:** the recorder takes `clockLaw = LIVE_CLOCK_LAW` and stamps `clockLaw: 1`. v0 takes carry no key and still pass the door; a newer law is refused by name.
- **`state/projectDocument.js`:** a project written now notes `clockLaw: 1`. Per the ruling nothing loads from it. An unstamped project loads; a newer law is refused.
- **Generated:** `gl/take.manifest.json` lists the take header's `clockLaw`; the selfcheck manifests are regenerated.
- **Selfchecks**
  - `frameClock.selfcheck`: BC1's equivalence runs on `law: 0` explicitly; D pins the v0 stamps.
  - `clockLawV1.selfcheck`: E pins the live state; C's restart check uses the loop-zero anchor.

**Proof.** `gl/clockLawLive.selfcheck.mjs` (6 checks):

- A: the stage runs v1.
- B: stamps. Takes and projects name v1; v0 takes and unstamped projects load; newer laws are refused.
- C: playback. A v0 take ticks v0, a v1 take v1, and stopping hands back the live law.
- D: switching. Over 900 frames with a v0 take mid-session, every tick equals the pure clock of its law, byte for byte.
- E: steady. At 120 BPM and 1× over 3600 frames, v1 kineme time equals v0's to < 1e-9. At 90 BPM v1 counts slower, which is the fix.
- F: the wiring.

Locally, every related suite passes (354 / 354 reading liveLoop, liveResolve, the frame clock, clock law, playback, performanceFile, takeManifest, projectDocument, sceneContract, phrases, kinemes, rig, gaits and musicalClock; plus the recipe and project field suites, where the `clockLaw` scene key was found and fixed). Lint and prettier are clean.

**What you will see live.**

- At the default tempo (120 BPM, rate dial 1×), nothing changes.
- Tap a new tempo and every mover (GPU kinemes, phrases, CPU drivers, gaits, rig, beast, moth) bends with the beat together. Nothing jumps.
- The rate dial moves in musical steps (¼ ½ ⅔ 1 2 4) on the next bar line.
- Physics (swarm, DISH, ferrofluid, CULTURE) stays on loop seconds (C7).

**Choices for Matt.**

1. **Anchoring at loop zero** keeps the default stage identical to v0.
2. **The project's `clockLaw` note** is informational only, per your ruling.

**Next.** BC3 (#2815): snap kineme library periods to note values, so phrase and GPU periods agree for every kineme.
