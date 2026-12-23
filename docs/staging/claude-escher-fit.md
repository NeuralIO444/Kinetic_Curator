# Staging: claude/escher-fit. FIT, marks that find their neighbours

Issue: #3023, first part. The issue stays open for ESCHER's own record, the jam layer and the ROOM. Matt asked for this part first, with on and off clips on SCATTER and GRID.

## What it does

- **FIT** (BUILD, APPEARANCE, after CLEAR) moves neighbouring marks until their edges meet. Two that lie on each other come apart, two with a small gap close it, and what is far away stays far away. Then a mark grows or shrinks a little to meet the nearest one and turns a side to it.
- **The layout keeps its form.** No mark goes further than 7.5% of the stage's height, and of two marks the bigger one moves less.
- **It moves with weight** like CLEAR and CROOKED: eased, a small overshoot, a settle. 0 is exactly the layout as it was.
- **Marks that have met sway less.** At full FIT they give up four fifths of the sway and swell of the KIN drivers and of GARDEN (RHYTHM is where a mark stands, so it stays whole); otherwise every kind of mark drifts its own way and the pairs part again. The beat still sizes them, and spins and bends still play.

Measured on 100 marks: lying on a neighbour went from about half the marks to under 5% on GRID, and from about 80% to about 10% on SCATTER.

## Where

- `engine/interlock.mjs`: the solver (pure) and the quiet. Solved once for each deal, about 4 to 10 ms for 100 to 300 marks here and at most about 30 ms for 600 very large ones (a crowded stage gets fewer rounds, counted by its pairs). A frame only takes the dial's share, 0.3 ms. While COUNT or SCALE travels with FIT up, it is solved on each frame.
- `engine/buildPlacements.js` lays it over the placed marks before everything that moves them, and undoes it after. `gl/liveResolve.mjs` holds GARDEN back by it.
- `docs/design/escher-interlock-persona-spec-2026-12-22.md`: Matt's ESCHER spec, word for word.

## Choices for Matt

- The dial is called FIT. INTERLOCK is ESCHER's name on the surface, so the dial does not use it.
- Nothing deals it yet: no Look, voice, KINETIC or persona turns it up. ESCHER will.
- SWARM, HYPE, MURMUR, FLOW, TOTEM, FILL, CIRCLES, CORAL, BLOOM and CELLS ignore it: they never rest, or their marks already hold together. So does a layer with a cast on it.
- Marks are measured as circles, so the points of a triangle or a square can still touch a neighbour.

## Checks

`engine/interlock.selfcheck.mjs`, five groups: overlaps come apart and nobody goes far; the dial from 0 to 1 and back with the cached places whole, and never an older deal's fit; pinned marks; the quiet; the dial's road. Seen in the running app on SCATTER and GRID. TASTE's features do not change.
