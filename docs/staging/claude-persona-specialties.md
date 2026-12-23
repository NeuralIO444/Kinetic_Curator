# Staging: the persona you pick controls its own area (touch and shaders)

Branch `claude/project-thread-1b9r0m`. No issue. WET LAB follows in its own pull request.

Matt, 2026-12-23: find where the other personas can control touch, WET LAB and shaders, and give them hooks into their specialities. His answers:
"Only the one I pick"; touch is "How the stage answers my finger"; shaders "Also bring one effect in".

## What it does

- **Who.** The voice picked in the Taste menu, and a horn handed the stage. Nobody picked, or DAVIS or LOIS: nothing changes.
- **Touch.** On the next phrase the swarm's answer to the finger eases to the persona's own (follow, part, how far) and stays until
  the persona is let go. Only layouts that move with the finger (SWARM, HYPE, MURMURATION).
- **Shaders.** Once in 16 bars one ACCUM effect moves for a phrase and goes home. With ACCUM off, one effect fades in alone, with
  a longer trail so it shows, falls to nothing, and ACCUM goes off again.

| Persona       | Touch                             | Shader effects                  |
| ------------- | --------------------------------- | ------------------------------- |
| LATENT DRIFT  | marks drift with the finger, wide | curl, wetness                   |
| VORTEX        | a small hard rock                 | curl, glow                      |
| GROWN         | marks part softly                 | wetness, glow                   |
| COMPRESSION   |                                   | tunnel, prism                   |
| PROCESS FIELD | marks gather                      | curl                            |
| NEAR GRID     | only the nearest step aside       |                                 |
| MONO AXIS     | a clean gap                       |                                 |
| HARD EDGE     |                                   | takes glow, prism and curl down |
| SPECIMEN      |                                   | a little glow                   |
| BLAST         | a wide hole                       | tunnel                          |
| SWISS GRIT    |                                   | a little prism                  |
| HYBRID        |                                   | prism, glow                     |

QUEEN, GOVERNOR, TASTE and TE hold no brush and stay as they are.

## The artist wins

- Every dial is borrowed: the artist's value is kept and goes back after the phrase, when the persona is let go, on undo and on a
  layer switch. An undo entry holds the artist's value, not the borrowed one.
- A dial moved by hand or by a new Look is the artist's for 32 bars. A locked dial is never touched.
- DIRECTORS shows the move with the one undo. The Director's rest keeps the persona still, and a take plays without it.

## Known limit

A hit or project saved while a persona holds a dial keeps what is on the stage, as with DAVIS's moves.

## Checks

`curator/specialtyLive.selfcheck.mjs` (20, new).

## Choice for Matt

The amounts in `curator/specialties.mjs`, and how often an effect lands.
