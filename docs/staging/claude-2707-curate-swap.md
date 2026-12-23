# Staging: a KINETIC tap may swap an effect

Branch `claude/2707-curate-swap`, on top of `claude/soft-switches`. Issue #2707, step 2 of the approved spec. Step 1, the training pool, is #3021.

Loop: a KINETIC tap in CURATE → the layout nudge, as before → this taste scores the effects on the stage with that layout → one may give way to another → the CURATOR line says which.

## What changed
- After the nudge is chosen, each visible effect is scored against each effect of the add menu that is not already there. The best swap lands only when it is clearly better: 0.25 in log-odds, which turns an even chance of a keep into 56 in 100.
- One swap a tap at most, and one every 4 bars.
- INVERT is never brought in and never taken away.
- An effect the artist placed or adjusted is theirs for 32 bars. So is one they brought back by undoing a swap. One they took off, or undid, does not come back in that time.
- When the dead-frame guard undoes a swapped tap, that is not the artist's word: the pass it deals again leaves the effects alone.
- The new effect gets the settings a roll would give it, its own slot in the rack, and bloom stands before halo. The track keeps its opacity, blend and visibility.
- The two cross over in one beat.
- The nudge and the swap are one undo step. The CURATOR line reads "swapped tear for bloom" until it is undone.

## Asleep until a retrain
With no taste file, or one that gives effects no weight, nothing here runs: a tap draws the same dice and lands the same layout. The swap wakes when a taste trained on the new pool is imported.

A take records the stack that was drawn, so a replay never scores again.

## Checks
`src/state/effectSwap.selfcheck.mjs` (18): the pass, the two clocks, the tap in the real store, the one-beat fade.

## Choices for Matt
- How much better counts as clearly better (0.25).
- Whose effect it is lasts for the session and is not saved: after a reload the 32 bars start empty.
- Reordering effects does not count as the artist's hand; placing one or turning a dial does.
