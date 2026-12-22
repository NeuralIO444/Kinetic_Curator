# DAVIS may move the stage, not only the sound

Step 5 of the persona plan Matt approved on 2026-12-22. No issue. Matt approved the clip on 2026-12-22.

- **Loop:** DAVIS could only touch audio routes, and only while sound was on. BUILD and colour were closed to him.
- **Change:** once every 16 bars he may move one of three controls: CROOKED, SQUASH and hue. No sound is needed.
  - **His library picks.** The entry that fits the room comes first (one of the three best, by seed); the control is one of
    the systems that entry speaks to, never the same one twice running. The DIRECTORS row names the entry.
  - **The doorway limits it**, as for his audio moves: on a phrase, eased over a bar, one notch at the room's peak and less
    when it is quieter, waiting while the Director rests, one move a phrase in all, one tap to undo.
  - **He never wanders.** A control he has moved goes home the next time he picks it, and home is where the artist left it.
    However long a set runs, each control is at the artist's value or within one notch of it.
- **The artist wins:** locked controls are never picked, a hand on one makes it theirs for 32 bars, and a roll, preset,
  recalled hit or undo sets a new home. His moves never land on the artist's undo
  stack, never let go of the chosen voice (a tap on the lit voice brings its values back), and wait while a crossfade runs.
- **Who gets this:** only at engagement tier 3 and up, so a stage nobody is playing with stays still.
- **Why these three:** each one shows on every layout tried, the artist has a dial for each, and none is part of the
  placement signature, so easing one never rebuilds the layout. Jitter, density and count do rebuild it; they stay closed.
  Spin stays closed too: its angle is the clock times the rate, so easing the rate late in a set whirls every mark.
- **Models:** the rules make these picks for every backend. A model may name the same op and it is checked and limited the
  same way (inside his range, one notch from home), but no voice file asks for one yet.
- **Takes:** the moves are recorded like any other write of a layout parameter, and in the conduct log. Old takes are
  untouched.
- **Choice for Matt:** the three controls, their notches, and the 16-bar pace.

Checks: `stageMoves.selfcheck` 16. Pins that follow the new op: `unlockTree`, `trioLive`.
