# claude/2957-still-transitions: a test still no longer strands a palette change (#2957, #2950)

Test tooling only. Nothing in live play changes: the new code runs only inside the test hooks.

**The cause, one for both issues.** `__kcStill` starts the loop clock at 0 again. A palette dissolve, a WASH or INJECT tint, an item
morph and a cast's ease are stamped on that clock. One that began at 4 s then read as four seconds before its own start, showed the outgoing picture, and
never finished however many stills ran.

**Why it looked flaky.** `stillBakeWait` loads BONE DUST on a paused stage and starts a still at once. On a fast machine the still sees the
new palette first, at clock 0, and all is well. On a slow one the paused stage presents in between, on the old clock, and the field stays
on the random palette the app booted with: black, for all four rounds.

**The fix.** When a still rewinds the clock, the transitions under way begin again at 0, so a still long enough for the MIX shows where it
lands, and the same still twice is the same picture (`castRestartStability` holds that). A new hook, `__kcSettle`, ends them at once.

**Proof.** The slow order, forced in the built app: before, the field reads 8,8,8 (the boot palette) after two 180-frame stills. After, it
reads BONE DUST's 199,196,187 after the first. `stillTransitions.selfcheck.mjs` holds them to it without a browser.

**Audit of the suites that call `__kcStill` (#2950).**

| Suite | After a palette, scene or shape change | Now |
|---|---|---|
| `bgWhiteScene` | the COMPLEMENTARY shuffle and smoke steps read 16 frames of a 2 s MIX, so mostly the outgoing palette | settled before the read |
| `stillBakeWait` | its settle rounds, the failure above | fixed by the clock |
| `accumFreezeClear` | none: ACCUM only | unchanged |
| `castRestartStability` | GRID and CAST are switched on before its stills; it waits for the cast to stand first | unchanged: a morph that began at 0 is left alone |
| e2e `recipe-fidelity` | the scene is loaded once and both sides take the same still | unchanged |
| e2e `wetlab-*` | none: they name the hook in a comment and never call it | unchanged |
