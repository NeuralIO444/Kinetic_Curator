# One doorway for persona moves

Step 4 of the persona plan Matt approved on 2026-12-22. No issue.

- **Loop:** a persona's audio move landed whole, at whatever size it asked for, whatever the room was doing, and the
  artist could not take it back in one tap.
- **Change:** `curator/stageDoorway.mjs` holds the rules every persona move shares, and DAVIS's audio routes are the first
  to go through it.
  - **When:** on the phrase boundary, as before. While the Director rests the room after a peak, the move waits for the
    next boundary. The Director only says a rest is over at its next pick, so a rest is read as over after 8 bars.
  - **How big:** at most 30, 40 or 50 percent of a control's reach, by the room's intensity (low, mid, peak). His own
    openers already fit at their own energy. A route moved to a new target is trimmed the same way. Letting go of a target
    is always whole: it only makes the stage quieter, and it eases out.
  - **How:** easy-ease over one bar of the beat, a write every 100 ms.
  - **Why:** each move names the entry of his library that covers the systems it touches.
  - **Undo:** the PERFORM row in DIRECTORS shows the last move and an undo button. Undo works while the move is still
    easing. After it, the control is the artist's for 32 bars and it counts as a revert.
- **The artist wins:** a hand on the control stops the move where it is; a lock stops a marks dial mid-way; a control
  touched while the move waited drops it (new for audio routes, already so for marks). A value set mid-way by an undo, a
  preset or a recalled hit stands too: the move stops there.
- **The artist's undo:** an entry taken while a move eases holds where the move ends, so Cmd-Z never brings back a half-way
  value (`setUndoSettle` in `state/history.js`). That also holds when the artist grabs the very control that is moving:
  Cmd-Z then gives the persona's full value, as it did before moves eased.
- **Choice for Matt:** the 30/40/50 percent sizes and the 8-bar limit on a rest.
- **Takes:** the route table is recorded frame by frame, so a take replays the ease as it happened. Old takes are
  untouched. An undo is recorded as what it does to the table; it has no row of its own.
- **Not in this step:** BUILD and colour stay closed to him (step 5, with a clip). The third voice has no lane here.

Checks: `stageDoorway.selfcheck` 24. Two pins moved: `personaUndo` follows the write to its new helper, `trioLoadReset`
asks for 0.38 where 0.42 is now over the mid-room size. Tried in the running app: move, ease, undo, panel height the same.
