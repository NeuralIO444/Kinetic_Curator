# DAVIS evolves the layout and plays a phrase, LOIS brings a keep back (persona plan step 7, last part)

Matt, 2026-12-23, on a card: "All three, one after another": sound reactions, then palettes and Looks, then evolve, morph and phrases.
Each gets a clip for his yes before it merges.

## What changes
- **DAVIS evolves.** At bar 4 of 64, two dials that shape the layout (scale, rotate, jitter, density, breath, drift) turn part of the way
  to a fresh roll of the artist's own dice: 30, 40 or 50 percent, by how high the room is.
- **LOIS morphs.** At bar 20 of 64 the stage wears one of the artist's own favorites: its layout and its picture, under the colours and
  the marks that are on stage. With no favorites he does nothing.
- **DAVIS plays a phrase.** At bar 13 of 128 the picture turns three times, two bars each, and comes home at bar 19.
- **They take turns.** Evolve, keep and cover share one layout, so one of them is out at a time, for 64 bars, and each goes home to what
  the artist left. A dial that anyone moved since keeps its value. When a return is missed (its owner is off duty, or the room rests), the
  layout goes home on the first bar it can.
- DIRECTORS shows each move, the entry of the library behind it, and one undo.

## The artist wins
- A hand on the layout keeps all three off it for 32 bars. Locked dials stay. A new roll during a phrase ends the phrase and stands.
- While the artist's own EVOLVE, PHRASE or hits queue runs, the persona leaves the picture alone.
- Nothing is added to the undo list. When REC starts the bars over, a phrase goes home first, so the take opens on the artist's picture.
- The phrase does not touch the PHRASE sequencer's settings, and evolving does not touch EVOLVE's.

## Checks
- `curator/sceneMovesLive.selfcheck.mjs` (17): E1 dials, reach, locks, same bar same move; E2 one at a time and home; E3 the phrase, its
  undo, a roll and REC; E4 a keep, its undo, and the store's own write.

## Choice for Matt
- LOIS leaves the colours alone when he brings a keep back. The other way is the whole favorite, colours and marks too.
