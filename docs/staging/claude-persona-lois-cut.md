# Staging: LOIS clears the stage, and persona moves have weight

Branch `claude/persona-lois-cut`, on top of #3006 (persona steps 1 to 5) and #3008 (marks and dials with weight). Persona plan, step 6, second half. No issue.

Matt's asks, 2026-12-22: "Clear the stage to a few big marks"; "Yes" to having it as a BUILD dial too; "12 principles of animation. Weight, over shoots etc", with the wind-up "only for persona moves", overshoot "clearly, about 9%", and "yes, size is weight".

## What it does
- **LOIS's cut.** Once every 32 bars, at bar 24, the small marks leave for one phrase (4 bars) and come back. Five big marks stay, apart from each other, and grow a little. It never lands on a phrase DAVIS's stage moves use. How far it goes follows the room: 0.7, 0.85 or 1.
- **The CLEAR dial** in BUILD (0 to 1) does the same by hand.
- **Weight.** A persona's shape move leans back 7%, goes, swings 9% past and settles, over one bar. DAVIS's CROOKED and SQUASH moves use the same curve. His hue moves only ease.
- **Size is weight.** The smallest marks leave first and the biggest last. On the way back the big ones return first.

## The artist wins
- While the CLEAR dial is up or locked, LOIS leaves the stage alone.
- A hand on any stage control, a roll, or the undo brings the marks back, and he keeps off for 32 bars.
- Another layout, a variation or a favorite also brings them back, and so does an undo while the stage is paused.
- A still, a snapshot or a loop capture shows the stage as it is, cut included. A batch edition and the headless export never show the cut; the headless still does follow the CLEAR dial.
- A take keeps the same five marks when it is joined halfway.
- The cut is not in the document: a saved project, a kept hit or an undo entry never holds a half-empty stage.
- The entry of his library behind the cut shows in DIRECTORS, and one tap undoes it.

## Takes
A take records the cut as it was drawn. A take from before has none. With CLEAR at 0 and no cut the frame is the same as before.

## Verified
- `gl/stageClearing.selfcheck.mjs`, `curator/loisCutLive.selfcheck.mjs`, `curator/stageDoorway.selfcheck.mjs`, `gl/markSeed.selfcheck.mjs`, and the take and layout suites that read the stage.
- The running app, filmed on two stages.

## FILM on by default had to get cheaper
With FILM on by default, software GL drew a frame about 40% slower, and the page tests and one live check timed out. FILM did the same work many times over, so it now does it once:

- With FXAA on, the curve was worked out about ten times for every pixel. It is drawn once into a picture of its own, and FXAA smooths that (`gl/renderer.mjs` `filmDisplay`). In the live app about 110 of 432,000 pixels differ from the old way by more than one step in 255, single edge pixels by up to 26: FXAA decides by a threshold, and a half-float copy rounds some pixels across it.
- The curve holds the hue by scaling a and b, not through an angle. Up to two steps in 255 on a few pixels.
- A mark's two colours were converted to linear at every pixel it covers. They are converted once a mark, in the vertex stage.
- A stage drawn with live tint has no baked colours to convert, so that step is compiled out (`QUAD_FEATURES` `texel`).
- A layer laid down with no blend mode, hue turn or luma matte uses the short composite.

Factory stage, 1280 by 800, software GL: 430 ms a frame before, 288 now, 276 with FILM off.
