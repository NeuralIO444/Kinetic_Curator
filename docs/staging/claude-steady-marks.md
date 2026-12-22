# Staging: marks keep their hand-made look while they move, and the bending dials have weight

Branch `claude/steady-marks`, off main. No issue: Matt asked for it on 2026-12-22 ("smooth organic animation. Crooked and any other poppy jitters i want easy ease 12 principles of animation. Weight, over shoots etc").

## What was wrong
- **CROOKED re-dealt every moving mark on every frame.** The quad shader hashed the mark's live position for its bend, pinch, stretch, nick and mirror, so any motion gave it a new shape. The same number places the glass noise and the direction of the spectrum's push, which jittered the same way.
- **Half of the marks mirrored in one frame** the moment CROOKED left 0.
- **CROOKED and SQUASH started at full speed.** Their damping had no ease out of the old value and no settle.

## What changed
- `gl/markSeed.mjs`: the number belongs to the mark (its key and layer). It rides the fourth material float, which no body reads, and the fraction of a mesh item's index.
- The mirrored half turns over between 0.02 and 0.2 of the dial, each mark in its own time. From 0.2 up, a mark is as mirrored as it was before.
- `gl/dialWeight.mjs`: CROOKED and SQUASH ease out, go about 9% past, and settle. There is no wind-up on the artist's own tap.
- CROOKED reaches big marks later than small ones ("size is weight").

- When a layout change turns one mark into another halfway through its travel, its bend relaxes first and the new one grows in (`loose` on the item, only under mark law 1).
- A tap while the stage is paused shows the chosen value at once, and play goes on from it. When a take stops, the dials ride on from what the take left on stage.

## Old takes
Every recorded frame now carries `markLaw: 1`, and `crookedLate` while big marks are still on their way. A take without the stamp plays under mark law 0: position seeds, the one-frame mirror, and the old damping.

## What looks different
- A stage with CROOKED up deals its marks other bends than before, because the number comes from the mark and not the place. The same goes for glass noise and the spectrum's push.
- The WetLab field's own marks stand still, so their path is unchanged.

## Matt's answers (cards, 2026-12-22)
Overshoot about 9%; big marks slower; wind-up only for persona moves; looks that step on purpose (line boil, strips, BLINK, TEAR) stay as they are.

## Verified
- `gl/markSeed.selfcheck.mjs`, 12 checks.
- The running app, built before and after, filmed at 30 frames a second with 24 marks in orbit: before, a mark's shape changes on every frame; after, it holds.

## Still steps
Glass noise and the spectrum's push direction change in one frame when a layout change turns one mark into another. Both changed on every frame before.

## Not in this change
Persona moves with a wind-up, LOIS's cut, and beat hits ("quick in, slow settle") follow in their own pull requests.
