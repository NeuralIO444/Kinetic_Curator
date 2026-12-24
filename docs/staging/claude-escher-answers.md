# Staging: INTERLOCK answers the other directors

Branch `claude/escher-answers`. Refs #3023 (P3, his moves). No issue closed.

## What it does

INTERLOCK is the third director, so nobody has to pick him. Two bars after DAVIS or LOIS makes a move, he makes one small step:

| Layout                                     | His step                                                            |
| ------------------------------------------ | ------------------------------------------------------------------- |
| layouts whose marks can meet               | FIT: neighbours a little closer to fitting, up to 0.6               |
| layouts whose marks can be arranged        | ARRANGE: one family a third further into the next, up to two thirds |
| TOTEM                                      | LITERAL: the shape a little plainer, up to 0.4                      |
| HYPE and the other flocks, where none work | nothing                                                             |

- **Half a step.** Half of what the other directors take at the same intensity, eased over two bars. ARRANGE goes by thirds, because
  between them some marks stand half changed.
- **Never first.** With nobody's move to answer, he does nothing. He answers for two phrases after a move: one step a phrase on
  TOTEM, half as often elsewhere (Matt: "Keeps fitting neighbours, less often").
- **He lays out under LOIS.** Her cut and her hush get no answer.
- **A few steps out, then home.** He walks each dial back to the artist's own value, and all of it goes home after 32 quiet bars.
- **The artist wins**, as with the specialists: a hand on the dial or the undo keeps it for 32 bars, a locked dial is never
  written, a take plays without him.
- DIRECTORS says what he did, in plain words. No line of his own is spoken: Matt signs those first.

## Where

`curator/escherFit.mjs` (his rules, pure), the `fit` area in `curator/specialtyLive.js`, `lastMoveBut` in `curator/lastMove.mjs`.

## Checks

`curator/specialtyLive.selfcheck.mjs`, E1 to E7.

## Choice for Matt

How far he goes (0.6 on FIT, two thirds on ARRANGE, 0.4 on LITERAL).
