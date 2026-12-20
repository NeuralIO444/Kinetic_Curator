# agent2/2911-bgwhite-diag — the bgWhiteScene watchdog says where it was (#2911, part 5)

**Why.** On #2932's CI the 25-min watchdog fired about 20 min after "a standing scene is up", with no other line. The read deadlines (#2915) never fired, so the renderer kept answering. Either a white-field wait converged too slowly or it never met its criterion. The log can't tell which.

**Change.** Diagnostics only; no criterion, budget or deadline changes. `waitForGrid` records its wait's name, its start time, the presented frames spent past its baseline, and the last grid it read. The watchdog prints all four when it fires. A slow-but-moving convergence (frames climbing, grid near the bar) then reads differently from a stuck criterion (frames climbing, grid flat or wrong) and from a dead renderer (frames frozen).

**Proof.** Lint (including the determinism rule) and prettier are clean, and the message shape was checked. The healthy path is unchanged; CI runs it. A full local run doesn't finish on this 2-core sandbox.
