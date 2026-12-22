# claude/2927-tile-reroll: double-click a layout tile to re-roll it (#2927)

Stacked on the fill-the-stage change (#2926). Merge that one first.

**What it does.** A double-click, or a double-tap on touch, on any layout tile gives that mode a new seed and new values for its own
dials. The marks travel to the new picture over the MIX time, eased, and what they land on stays in the scene. One undo brings the old
picture back. A single click still selects the mode.

**Press the lit tile for a variation.** Matt asked for a quick way to vary a layout without leaving it. A press on the tile that is already lit
deals another arrangement of the same layout. The places are dealt again, and with them each mark's own size
and turn, inside the dials. The dials, the palette, the cast and the master seed stay. In a few layouts (VEIN, FLOW) a mark's colour follows its
place, so some marks change colour. Every press is one undo step. A double-click on the lit tile varies it first and then re-rolls it, so that
one takes two.

GRID, PHI, RAD, ORBIT, FLOW, BRUSH and STREAM used to ignore a new arrangement. ORBIT, FLOW, BRUSH and STREAM drew from a named hash channel
that skips the seed offset. GRID, PHI and RAD had nothing to deal: a seed now deals GRID's bond and brick length, how far PHI is turned, and
RAD's ring count and twist.

MORE is exempt: there each press opens or closes it.

**The glide.** A tap glides to the new arrangement over the MIX time, as the double-click does. `gl/liveResolve.mjs` now sees a tap as a change of picture. A
re-roll of one seed stream in an old take still snaps, so old takes replay as they were.

**What each mode rolls.** Every mode gets a new COUNT, from 120 to 420. On top of that:

| Mode              | Also rolls                                              |
| ----------------- | ------------------------------------------------------- |
| PHYLLO            | DIVERGENCE, -6 to 6                                     |
| GAUS              | SPREAD, 8% to 30%                                       |
| NOISE             | noise frequency and displacement                        |
| BRUSH             | number of strokes, how fast they turn, and their wobble |
| FROND             | depth and branch angle                                  |
| CORAL, BLOOM      | growth rate and branching                               |
| BRANCH            | reach, spacing and branching                            |
| STREAM            | number of lines and their length                        |
| SWARM, HYPE, DEEP | flock size, cohesion and gravity                        |
| the other modes   | JITTER, 0 to 24                                         |

The seed alone already gives the other modes new rows, tilts and spacings under the new layout rules. Locked dials never move, and a
locked MODE refuses other tiles.

**Choices to check.**

- The glide uses the MIX dial, which is 2 s unless the player set it, so there is no second setting for it.
- Two presses count as a double when they are 350 ms apart or less. This is worked out from the presses, because a double-tap does not
  fire the browser's own double-click everywhere.
- A double-click on another tile first starts the usual MIX toward it, then the roll takes over from what is on screen.

**Checks.** `tileRoll.selfcheck.mjs` (new, 8 checks): the ranges, no empty or broken picture at either end of them, one undo, locks,
and that the glide eases in and out through the real resolver. Tried in the running app in Chromium with a mouse and with emulated touch.
Not tried on a real iPad.

**Capture.** `docs/captures-2927-tile-reroll/sheet.png`: PHYLLO, RAIL, STREAM and FROND. Left is before the double-click, then 0.5 s,
1 s, 1.5 s and 2.1 s after it.

## Landing

At Matt's word (2026-12-22, "Whatever is fast and clean") this branch lands the six stacked layout changes as one merge: #2931 (shape family), #2929
(structured), #2930 (scatter), #2928 (denser textures), #2926 (fill the stage) and #2927 (this one). Each keeps its own staging report.
