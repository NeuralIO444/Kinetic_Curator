# agent2/2911-bgwhite-watchdog — bgWhiteScene exits by name when the renderer wedges (#2911, part 3)

**Defect.** Part 2 (#2915) raced every page read against a Node deadline, but on #2917's CI shard 4 still sat 40+ min after `pausedStillCoalesce`. A read's deadline fires and the error unwinds through `finally`, where `browser.close()` on the wedged renderer never returns. So the error never surfaced, and the job ran on toward the cap.

**Fix.** Every remaining wait is bounded:

- the build: `execFileSync` with a 10-min timeout;
- the Escape key: 120 s, and a hang is rethrown rather than swallowed;
- the cleanup: `page.close()` + `browser.close()` raced against 30 s, then `process.exitCode = 1`, and the suite exits even with the browser child alive;
- a whole-suite watchdog at 25 min (an unref'd timer) that exits by name if anything else wedges. A healthy run takes about 10 min on CI.

**Proof.**

- The suite's own `within` and `finally` code, extracted and run against a browser whose `close()` never resolves, with a live handle and a thrown hang error: it exits 1 after 3 s (`CLOSE_MS` set to 3 s for the proof) and prints both the close hang and the original error. Before the fix the same code never exits.
- Lint and prettier are clean.
- A full local run of the suite can't finish on this 2-core sandbox today. One run was cut off by my outer 900 s `timeout` midway through ACCUM, where it was slow but passing. CI runs the healthy path.

**Not fixed.** Why the renderer wedges under load is still open on #2911.
