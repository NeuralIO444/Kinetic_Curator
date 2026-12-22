# claude/creature-figures-flake: the creature browser test no longer depends on luck or speed

**What was wrong.** `stage-creature-figures.spec.js` rolls CHAOS and checks that a dealt creature is drawn with its figure parts. It failed now and
then, on main as well (1 of 72 local runs) and on PR #2979 in CI. There were two reasons:

- On a slow runner the quality governor collapses figures to their body tile to save time. The test then saw creatures with no parts, which is what
  the governor is meant to do.
- It read the stage once, half a second after each roll, for six rolls. Creatures could still be on their way in.

**What changed.** Only the test. It turns the governor off, watches each roll for up to five seconds, and allows eight rolls. It still fails if the
first creature to be placed does not get its parts, which is the bug it was written for (#2612). The app is untouched.

**Checks.** All 18 repeat runs in Chromium passed, with three at a time.
