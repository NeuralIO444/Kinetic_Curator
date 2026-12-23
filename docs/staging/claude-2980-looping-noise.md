# RENDER MOVIE closes its loop (looping noise)

**Loop:** PIPELINE, RENDER MOVIE, then play the file on repeat. The marks end where they began.

Part of #2980 (HYPE leftovers): HYPE's looping noise walks a circle, so its end is its start.

**Before.** The recording ran straight on and its last second dissolved into its first. The two showed different
moments, so every loop had a second of double image.

**Now.** Each frame of the recording reads the clock round the loop (`gl/frameClock.mjs`, `loopedRecord`).

- What moves to the beat, the metro's pulse too, counts whole bars, the nearest to the length asked for (one at least).
- What drifts slowly goes round a circle: breath, drift, colour breath, the picture's idle sway, the warp, PHYLLO, the
  garden's pools. It leaves at its own speed and comes back, so a 25 second breath closes in 4 seconds without a rush.
- The dissolve stays, for what remembers: trails, sound, marks that roam, and a beast on its walk.

**Runs on as before, with the dissolve:** swarms, a paused stage, a Look still
changing, and a length so short for its tempo that whole bars
would hurry the picture more than one and a half times (1 second at 60 BPM).

The recorder's wait between frames now leaves out the time a frame cost the stage clock, so the file keeps closer to its length.

**Untouched.** The live stage, stills, takes, and a take that plays while it is recorded. The stage's clock is only read.

**Proof.** `gl/loopedClock.selfcheck.mjs` (9). In the running app, a 4 second loop on GRID with drift, breath, pulse and
life on: the lead-in and the tail differed by 12 to 16 levels of 255 before, and by 0.3 now on every frame, which is the film grain.
If sound starts on stage during the recording, the metro's pulse stops and that part is left to the dissolve.

**Choice for Matt:** at a tempo where the length is not whole bars, the loop's movement is a little faster or slower than
the stage (4 seconds at 100 BPM holds two bars, 20 percent faster; never more than 50). The file keeps the length asked for.
