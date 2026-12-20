# agent2/2911-bgwhite-deadline — bgWhiteScene names a wedged renderer (#2911, part 2)

**Defect.** On #2913's CI, `selfcheck-browser shard 4/4` sat 44 min after `pausedStillCoalesce`. The next suite in that shard was `bgWhiteScene`. Its `waitForGrid` HANG_MS check runs only between page reads. Playwright's `page.evaluate` has no deadline, and the in-page `setTimeout` race in `forceFrames` cannot fire on a blocked main thread. So a wedged renderer never reached the check, and the job ran on toward the 3600 s per-suite cap.

**Fix.** Every page read in the suite goes through `readWithin`, the `stillBakeWait` pattern (#2889/#2892). It races `page.evaluate` against a Node-side deadline: 120 s for reads (equal to HANG_MS), and budget + 120 s for forced stills. A dead renderer now fails as `renderer unresponsive: <read> did not answer within N s (hang)`.

A source pin fails the suite if a bare `page.evaluate(` reappears outside `readWithin`. Proven by inserting one: the suite threw `bare page.evaluate outside readWithin`.

**Scope.** Test harness only. No app code, no one-writer files, no criteria changed. A healthy run is unchanged: local run `bgWhiteScene.selfcheck: ok (11 groups)`.

**Not fixed.** Why the renderer wedges is still open on #2911. This slice turns a 44-min to 1-h stall into a named failure within about 2 min, so a re-run costs minutes and the log names the read.
