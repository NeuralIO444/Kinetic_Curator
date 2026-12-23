# Staging: claude/escher-measures. The three things INTERLOCK judges a stage by

Issue: #3023, phase P2 of the spec. The issue stays open for his answers, the jam and the ROOM.

## What it does

`curator/stageMeasures.mjs` reads a stage from where its marks stand and gives three numbers, 0 to 1:

- **fit**: do neighbours meet? High when edges touch, low when marks are strangers or lie on top of each other.
- **morph**: does one family of marks give way to another across the stage, step by step? It finds the direction by itself: eight ways across, or out from the middle. Mixed families, hard borders and a stage with one family read as none.
- **ground**: has the empty part a shape of its own? It must be held by the marks around it, be one piece and not crumbs, and have a plain outline: a gap that winds between marks is not a shape. Margins do not count.

It reads the engine's own items, needs no picture, and so can judge a hand before it is drawn. 150 marks take about 10 ms here, 800 with mirror on about 50 ms, so it is for judging a candidate, not for every frame.

## What it reads today

200 marks asked for (about 160 dealt), 1600 by 1000, seven marks from four families, seed 1:

| Stage | fit | ground |
|---|---|---|
| SCATTER | 0.24 | 0 |
| the same with FIT (#3052) full on | 0.95 | not read |
| GRID | 0.46 | 0 |
| the same with FIT full on | 0.98 | not read |
| CIRCLE PACK | 0.64 | 0 to 0.2 |

TOTEM with 640 marks and a thick ring, on a wide stage: 0 with LITERAL off, about 0.7 to 1 with LITERAL full, as the shape and as the hole.

**morph** stays at or near 0 on all 30 layouts, because no layout deals a change from one family to another. The same marks dealt that way by hand, 200 marks through four families across a 1600 by 1000 stage, read 0.55 to 1 on average on 27 of them. L-SYSTEM, DLA and EDEN read near 0 even then: their marks sit in one place, so there is no way across. On a square, a tall or a very wide stage fewer layouts get there. Making that change is what he will be there for.

## What it cannot tell

- With few marks a gap or a run of one family can be luck. **morph** is 0 under 40 marks; at 60 it finds a change through two or three families, but not reliably through more. **ground** counts in full from 120.
- A hard border that runs in deep waves reads as a change, in part with two families and in full with four: the fingers do reach into each other.
- On a very wide stage (8 to 1) a slanted or round hard border can read as part of a change.
- **ground** wants one clear shape. Three or four holes read low, and so does a TOTEM with a thin ring, or with a ring on a tall stage.
- A solid figure with nothing empty in it (a disc) reads 0: the empty part around it is margin.

## What changes on stage

Nothing. Nobody reads these numbers yet. KINETIC, CURATOR, TASTE and a Canon baseline for him come with his answers (P3), because each of them changes what is dealt, and TASTE's features need a retrain.

## Choices for Matt

- A family is a mark's category (radial, line work, stamps and so on).
- The bounds are first settings, set on drawn examples: edges within 6% have met, beyond 45% they are strangers.
- A mark four times the usual size is ground the others stand on, not a neighbour.

## Checks

`curator/stageMeasures.selfcheck.mjs`, four groups. Fit: touching, gaps, apart, piled up, scattered, doubled marks, a backdrop, faint marks. Morph: four directions, three to five families, hard bands of every kind (upright, level, slanted, round), one family, mixed, there and back, and catalogue marks dealt onto real items of four layouts. Ground: a round hole, a column, an even field, one clump, 24 loose scatters, and TOTEM off the engine with a ring. Honest: the same numbers in any order and at twice the size, broken input, every layout with 800 marks.
