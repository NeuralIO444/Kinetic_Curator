# agent2/2813-frame-clock — Beat clock BC1: one frame clock (#2813)

**Grant.** Matt, 2026-12-20: split the frame clock out of `gl/liveLoop.mjs` into `gl/frameClock.mjs` (spec §3.1), with no behaviour change and merge if clean.

**Ruling.** Matt, 2026-12-20, the replay edge: one clock runs. The bus is silent while a take plays and resumes on the same clock with no jump.

**Change.**

- New `gl/frameClock.mjs`: `createFrameClock().tick({ loopTimeMs, bpm, kinemeRate })` returns the record `{ law, loopMs, loopSec, beatPos, bar, beat, phase, bpm, rateStep, motionBeats, kinemeTime, ticks, restarted }`.
  - Law v0: `kinemeTime` is the anchored kinemeRate clock (`createKinemeClock`) and the musical fields are the integrated BEAT clock (`createMusicalClock`), exactly as the loop computed them. `motionBeats` is null until BC2.
  - `driverSec` stays the resolver's: it is resolver state a take replays, and BC2 moves it.
- New `engine/clockLaw.mjs` (pure): the stamp. Absent = v0, and v0 is the only law, so a take (`checkPerformance`) or a project (`parseProject`) that names a `clockLaw` is refused by name.
- `gl/liveLoop.mjs` (the split):
  - its two clocks (`kinemeClock`, `phraseMusic`) are gone;
  - `frameClock.tick` runs once per `buildFrame`, after the audio routes and before the resolve, with the same inputs the contract's clocks read;
  - the record rides the resolver input (`frameClock: clockRec`);
  - the contract reads `kinemeNow` and the phrase position from it.

  Why the move is exact: every `buildFrame` both resolves and builds the contract (its only early return comes after both), and `layoutParams.kinemeRate` is last assigned before the audio routes. So the tick count and inputs are unchanged.

- `composition/clockLive.js`: `observeFrameClock(rec)` drives the bus from the record (ticks, restart, `now()`, loop time). `App.jsx`'s resolve tap calls it with `input.frameClock`. The tap does not run during playback, so the bus is silent there, per the ruling. `observeClock` (the bus's own clock) stays for the selfchecks and loop-less callers.

**Proof.** `gl/frameClock.selfcheck.mjs` (5 checks):

- A: over 900 frames with tempo changes, kinemeRate changes, a rate stop, a loop restart and a NaN frame, the record equals the two old clocks frame for frame (`Object.is` on `kinemeTime`; deep-equal on the musical view, ticks and restart).
- B: the bus fed from the records publishes the identical event sequence, with identical stamps, `now()` and loop time, as the bus's own clock.
- C: through a played take the bus is silent and resumes with at most its own frame's beat. Today's split bursts the missed beats on resume, which this ruling removes.
- D: the doors.
- E: the wiring, pinned to one tick before the resolve, no other clock in the loop, the record on the input, and App's tap.

Re-pin: `clock.inventory.selfcheck`'s must-loop pin follows the kineme clock to `frameClock.tick({ loopTimeMs`, plus a new check that the frame clock reads only the loop time it is handed. Generated: the selfcheck, contract-pin, record-contracts (`clockLaw` joins the take's door fields) and docs manifests.

212 of 214 related node suites pass. The other two: `rollSafety` runs out of memory on this sandbox (it fails the same way on main), and `clock.inventory` was the re-pin above, which now passes. Lint has 0 errors.

**Not in this slice.** BC0 (#2812, the gait tempo jump) and BC2 (#2814, law v1). The spec §3.4 GPU precision change belongs to BC7.
