# Staging: INTERLOCK and the ghosts in the machine (the garden game, step 2)

Matt, 2026-12-23: the other personas are "ghosts in the machine". His answers: a ghost is an old tool that woke up; "They stir, I let them in"; "Some lean, some don't"; one at a time, "or two rivals"; INTERLOCK is "The god between them". Step 1 (DAVIS's grove, LOIS's moon, a keep takes a side) is claude-garden-gods.md.

## What it does
- **A ghost stirs.** One mark swells and flickers by itself and the ones beside it dim. Left alone, it is gone after a few bars and nothing has changed.
- **A touch lets it in.** Tap that mark and the ghost acts around it for four bars. COMPRESSION breaks the picture into slipping bands. BLAST throws the marks outward and kicks on the beat. SWISS GRIT pulls them onto a tight grid and stands them straight. NEAR GRID lines them up small, with one left out of line.
- **Two rivals.** BLAST and SWISS GRIT often stir together. Let both in, then touch the one you side with: the other goes home.
- **Some lean.** BLAST is on DAVIS's side, SWISS GRIT and NEAR GRID on LOIS's, COMPRESSION on nobody's. Letting one in moves the garden's balance half as far as a keep.
- **INTERLOCK closes the border.** While neither god leads, the marks on both sides of a line close up into each other like the teeth of a zip. A keep for him brings the balance halfway back to even.

## When
A ghost may stir at bar 29 of every 64 (for 6 bars) and at bar 80 of every 128 (for 4). With its act it is over before the next big move, and it keeps out of DAVIS's phrase, which deals the marks anew. INTERLOCK takes bar 40 every second time round, when no god leads.
**Changed for LOIS's older moves:** his sound move waits on the bars INTERLOCK takes.

## The artist wins
- A hand on the layout, a roll or the undo sends the ghosts away for 32 bars. A locked layout, a god's move, the Director's rest and a playing take keep them still.
- A tap is a press that did not travel; a drag still pans the view. A tap where no ghost waits does nothing.
- One line and one undo in DIRECTORS, by callsign, with the entry of the persona's library behind it.
- The flicker stays under three times a second up to 240 beats a minute.
- Nothing is written to the document. A take records the moves as CHOREO input.

## How it is built
Six moves registered with CHOREO (`engine/choreo/ghostMoves.mjs`). The rules are `curator/ghosts.mjs` (pure), the driver `curator/ghostsLive.js`. CHOREO gained three small things: a move may be asked for at a `spot`, one move can be called off (`dropMove`), and a `local` move does not make the rest of the stage step back. No change in the loop, the resolver or the renderer.

## Not in this step
- Swarms: CHOREO does not reach them, so nobody stirs on a swarm layout.
- The other specialists as ghosts. The four from the sketch are in.
- INTERLOCK joins marks along a border, not two chosen creatures as in the sketch.
- A ghost picks a mark of the layer the artist works on.
- INTERLOCK has no tier of his own: he comes once DAVIS and LOIS both know the artist well enough (tier 3).
