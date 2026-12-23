# Staging: claude/escher-measures. The three things INTERLOCK judges a stage by

Issue: #3023, phase P2 of the spec. The issue stays open for his answers, the jam and the ROOM.

## What it does

`curator/stageMeasures.mjs` reads a stage from where its marks stand and gives three numbers, 0 to 1:

- **fit**: do neighbours meet? High when edges touch, low when marks are strangers or lie on top of each other.
- **morph**: does one family of marks give way to another across the stage, step by step? It finds the direction by itself: eight ways across, or out from the middle. Mixed families, a hard border and a stage with one family read as none.
- **ground**: has the empty part a shape of its own? It must be held by the marks around it, be one piece and not crumbs, and have a plain outline: a gap that winds between marks is not a shape. Margins do not count.

It needs no picture, so a hand can be read before it is drawn. A stage of 150 marks took under 15 ms here.

## What it reads today

| Stage | fit | morph | ground |
|---|---|---|---|
| SCATTER, 159 marks | 0.23 | 0 | 0 |
| the same with FIT (#3052) full on | 0.94 | 0 | not read |
| GRID | 0.45 | 0 | 0.02 |
| the same with FIT full on | 0.98 | 0 | not read |
| CIRCLE PACK | 0.64 | 0 | 0 |
| TOTEM, the field alone | not read | 0 | 0 |
| TOTEM with a ring in it, as the shape or as a hole | not read | 0 | over 0.5 |

No layout deals a change from one family to another today, so **morph** is 0 on every layout with the pool used here. That is what he will be there for.

## What changes on stage

Nothing. Nobody reads these numbers yet. KINETIC, CURATOR, TASTE and a Canon baseline for him come with his answers (P3), because each of them changes what is dealt, and TASTE's features need a retrain.

## Choices for Matt

- A family is a mark's category (radial, line work, stamps and so on).
- The bounds are first settings, set on drawn examples: edges within 6% have met, beyond 45% they are strangers.

## Checks

`curator/stageMeasures.selfcheck.mjs`, four groups: fit (touching, gaps, apart, piled up, scattered); morph (four directions, three families, a hard border, one family, mixed, there and back); ground (a round hole, a column, an even field, one clump, loose gaps, a real TOTEM field with a ring); honest (same numbers in any order and at twice the size, unseen marks do not count, every layout with 800 marks).
