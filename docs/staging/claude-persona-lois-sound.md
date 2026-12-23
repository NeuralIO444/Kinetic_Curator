# Staging: LOIS lets one part of the music lead

Branch `claude/persona-lois-sound`, on top of #3025. Persona plan, step 7, first part. No issue.

Matt, 2026-12-23, on what DAVIS and LOIS should control next: "All three, one after another", sound reactions first.

## What was already there
DAVIS changes the sound reactions today: he adds one, turns one, moves one to another target or lets one go, one edit a phrase,
eased, with a reason and an undo. LOIS had no hand in the sound.

## What it does
- **LOIS takes away.** Once every 32 bars, at bar 8, the part of the music that moves the stage most leads for one phrase (4 bars).
  The other reactions fall back by 60, 75 or 90%, by how intense the room is, and then return. Both ways ease over a bar.
- It is sixteen bars from his cut, on a phrase DAVIS's own stage moves never use.
- **The lead** is the input with the most depth in the route table, each depth measured against its target's ceiling.
- DIRECTORS shows "let the beat lead", with the entry of his library behind it. Only entries about both sound and beat can be the reason.

## The artist wins
- A hand on a reaction, any stage control, a roll or the undo brings everything back at once, and he keeps off for 32 bars.
- DAVIS turning a reaction meanwhile does not end it.
- With no sound on, or only one part of the music moving the stage, he does nothing.
- When the lead itself is let go meanwhile, the others ease back at the next bar.
- The route table is never written, so a saved project or an undo entry never holds a quieted stage.

## Takes
A take records how far the hush had gone and which part led, frame by frame. A take from before has none and plays as it did.

## Checks
`gl/soundHush.selfcheck.mjs` (7, new), `curator/loisCutLive.selfcheck.mjs` (4 new, 15 in all).

## Choice for Matt
How often (every 32 bars) and how far the others fall back.
