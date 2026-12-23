# Staging: DAVIS recolors, LOIS plays a cover

Branch `claude/persona-looks`, on top of `claude/persona-lois-sound`. Persona plan, step 7, second part. No issue.

Matt, 2026-12-23, on what DAVIS and LOIS should control next: "All three, one after another": sound reactions, then palettes and Looks.

## What it does
- **DAVIS recolors.** Once every 64 bars, at bar 36, the palette turns to one of the five closest ones. The ground stays about as light or
  as dark as it was, so the picture never flashes.
- **LOIS plays a cover.** Once every 64 bars, at bar 52, the stage wears another Look of the family it already wears (Swiss to Swiss).
  The palette and the marks stay.
- **They come home.** The next move goes back to the artist's palette, and takes back what the cover changed. A dial that
  anyone moved since (a hand, a roll, DAVIS) keeps the value it has. Undo works while the change is still fading in.
- Both ride the crossfade the artist's own taps use, and both land on phrases no other persona move uses.
- DIRECTORS shows the move, the entry of the library behind it, and one undo.

## The artist wins
- A hand on the colours keeps DAVIS off them for 32 bars; a hand on the layout keeps LOIS off it. A roll or a favorite does both.
- DAVIS never replaces colours the artist mixed or pinned, and does nothing with MIX at 0. LOIS leaves a locked layout alone, and locked
  dials stay where they are.
- Nothing is added to the undo list.

## Unlike the cut
The new palette or Look is the scene, so a project saved meanwhile is saved with it.

## Checks
`curator/sceneMovesLive.selfcheck.mjs` (11, new).

## Choice for Matt
- How often (every 64 bars), and whether a cover may leave the family.
