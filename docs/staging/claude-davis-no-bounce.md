# Staging: DAVIS stops sending a route back and forth

Branch `claude/davis-no-bounce`. No issue: Matt's report and log, 2026-12-22 ("The new glow seems to pop on", "Maybe it is davis working").

On a flat show DAVIS moves one of his own routes every phrase. With two good candidates he sent the mids to the glow, back to the breath, and to the glow again, six times in Matt's log. On stage the glow and the breath popped in turn.

Now a target he has just moved a route off is left alone for 32 bars (`LEFT_BARS`). He goes somewhere new, or he lets it play. The skip trace names the reason `just-left`. The bars start afresh when a take restarts the count. An artist's own routes are untouched, as before.

The rule stands at the one door every route move comes through, so it holds for a model that speaks for him too. Models are not shown it. A project load forgets it.

Verified: `mindConduct.selfcheck.mjs` plays 160 flat bars; without the memory he flips, with it he never does and still answers. `trioLive.selfcheck.mjs` walks the live wiring: recorded on landing, refused inside 32 bars, run out after, kept across a bar restart, forgotten on a load.
