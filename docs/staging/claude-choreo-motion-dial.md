# MOTION, still to wild (CHOREO #3060, step 7)

One dial over everything that moves by itself, at the top of BUILD's Motion & Behavior block. Matt's answers: "Still, breeze, wild"; at Still "The beat and your hand" stay; DRIFT, BREATH and LIFE "Keep them, tucked under MOTION".

- **Still (0):** the movers coast to a stop in a few seconds and the breeze dies down. The beat, the persona moves and the hand stay. Turning marks stop where they are, blinking marks are shown, marks that rock or bob come home. Line marks still redraw on a big moment and the stamps still count.
- **Breeze (a third):** the stage as made. Nothing is recorded or saved for it.
- **Wild (1):** the breeze goes five times as far, never faster. CHOREO's limit on a mark's whole motion stands over it, and a gait the graphics card draws goes at most twice as far.

`engine/choreo/motionDial.mjs` holds the rule. The dial is the scene's (`state.stageMotion`, saved only away from the breeze), so no deal turns it. What it does on a frame is recorded in `input.choreo` (`levels.breeze`, `pace`, `lostMs`) and `input.coast`, so a take plays it back whatever the dial says that day; older takes carry none of it. A loop taken at Still stands still, with its beat, and closes; just above Still the movers stand for the loop rather than hurry to a whole bar. The movers' clock and the wind's clock part below the breeze, so a persona move always ends, and each finds its own way back to the bar. The slow movers (PHYLLO, the drifts by the second) close the loop too: what the dial has held back is counted once, as the loop begins.

LIFE moves from STIMULI's advanced block to sit under the dial, and DRIFT and BREATH get sliders for the first time. `MotionTile` had LIFE as its last user and is gone. The preset shelf under the dial, which has a STILL of its own, is now labelled "presets". MIDI: `stage.motion`. Agent API: `build.motion-dial`.

One change without the dial: after a silence, the wind now finds the bar from what it lost itself. With a sound route on the motion rate it used to borrow the movers' way home and landed up to 0.4 beats off; without such a route nothing differs, and takes replay their recorded clock.

Creatures in the dish rest at Still too: `claude-choreo-flocks.md`.

Rollback: revert the commit. A project saved with the dial turned opens at the breeze.
