# agent2/2911-page-deadline — shared page-read deadlines; pausedRecallPresent adopts them (#2911)

**Defect.** On #2936's CI, shard 3 sat 50 min after `pausedRecallPresent` printed its source pins. Its build is now bounded (#2932), so the wedge is in the browser phase. There, its 21 `page.evaluate` reads have no deadline, so its own HANG_MS checks (which run between reads) never got to run. This is the same failure `bgWhiteScene` had (#2915/#2918).

**Fix.** New `app/scripts/pageDeadline.mjs`, the shared form of `bgWhiteScene`'s bounds:

- `guardPage(page)`: a Proxy whose `evaluate` races a 120 s Node-side deadline and rejects by name (`renderer unresponsive: <label> #k`). Every other member is the page's own.
- `boundedClose(closers)`: the cleanup, bounded at 30 s. It returns false and logs when the close itself hangs.
- `suiteWatchdog(name, ms)`: a whole-suite deadline that prints the current wait and the last read, then exits 1.

`pausedRecallPresent` reads through `guardPage` (its `waitForFunction` calls already carry Playwright timeouts, enforced on the Node side). It runs a 25-min watchdog whose waits are labelled via `watch.at` in `waitScene` and `waitPresented`, bounds its close, and hard-exits if the close hung.

**Proof.**

- `app/scripts/pageDeadline.selfcheck.mjs` (6 checks, fake pages): pass-through and named rejection; a guarded evaluate on a hung read; members kept; ordered and hung closes; the watchdog's print and exit, and its stop. It also pins `pausedRecallPresent`'s adoption.
- A local run of `pausedRecallPresent`: 18 groups OK in 97 s.
- Lint and prettier are clean.

**Not fixed.** Why the renderer wedges. Other browser suites can adopt `guardPage` as their hangs surface.
