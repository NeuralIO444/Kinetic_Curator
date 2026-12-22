# BC6 (#2818): CULTURE on the loop clock

Built on BC4 (#2816). Spec: `docs/design/beat-clock-spec.md`, ruling C7. **Live as clock law 4.** The dish is not drawn yet, so nothing on the
stage looks different and there is nothing to capture.

## What changed (clock law 4)

- **Loop clock.** The shell runs no `requestAnimationFrame`. The loop makes one stamp per built frame, `culture: { dtS, room, rock, trails }`, puts it on the resolver input, and feeds the world from it.
- **HOLD.** Pause or a governor freeze gives `dtS: 0`. Nothing is owed on release.
- **Cap.** At most 4 steps (33 ms) per frame. The rest is counted in `world.droppedSteps`.
- **Room.** The bridge only notes what it hears. The world gets it from the frame's stamp.
- **Two more live inputs** are stamped, because both change the sim: the performer's rock (TL6.3) and the TRAILS amount.

Under laws 0 to 3 there is no `culture` key and the rAF path is unchanged. `advanceCultureWorld` gained an optional `maxSteps` (default 240, as before).

## Files

- New: `app/src/engine/cultureClock.mjs` and `cultureClock.selfcheck.mjs`.
- Changed: `engine/clockLaw.mjs`, `engine/cultureWorld.mjs`, `hooks/useCultureWorld.js`.
- Wiring in `gl/liveLoop.mjs` (Matt's grant): one call before the resolve feeds the dish, and its stamp rides the input.
- `LIVE_CLOCK_LAW` 4. Takes and projects write `clockLaw: 4`; older stamps load and replay as recorded.

## Proof

- `engine/cultureClock.selfcheck.mjs`, 6 groups: the law and the wiring; HOLD; 4-step cap; room only through the stamp; replay (240 stamps through the input-log codec, same `cultureWorldHash` on a world born the same); shell without rAF.
- No browser run: the dish has no picture yet.

## Behaviour to know

- The dish follows the **live** law, not a played take's law, so it keeps living while an old take plays.
- A take now **carries** the dish's inputs, but no replay drives a dish from them yet, and the take does not carry the dish's birth state (choice 1).
- `buildFrame()` with no arguments (the `waitForReady` warm-up) would feed one 1/60 s frame (two dish steps).
- The dish now keeps the loop's time, which counts a frame as 8 to 50 ms like every other sim: a display faster than 125 Hz runs it a little fast, as
  it does the rest of the stage. The old rAF path stays only for the selfchecks that name an older law; the app never takes it.

## Choices for Matt

| #   | Choice                                                                                          | Built                         | Recommendation                                                                                         |
| --- | ----------------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| 1   | A take cannot rebuild a dish that was already running. Cast a fresh dish when recording starts? | No                            | Yes, as its own issue before the first CULTURE takeover (the spec already says each take casts fresh). |
| 2   | Catch-up cap of 4 steps: below 30 fps the dish runs slow instead of catching up.                | 4                             | Keep. It is the issue's number.                                                                        |
| 3   | Does a governor freeze hold the dish, as pause does?                                            | Yes                           | Keep. It is the same "held" the other sims read.                                                       |
| 4   | While a take plays, does the on-stage dish follow the take's stamps?                            | No, it follows the live stage | Keep until the dish is drawn.                                                                          |
