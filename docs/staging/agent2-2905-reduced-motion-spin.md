# Staging — #2905 reduced motion slows ROTATE spin to a quarter

Branch `agent2/2905-reduced-motion-spin`, off main `1781c89`. Closes #2905.

## Ruling
Matt, 2026-12-18: with the OS reduced-motion setting on, ROTATE spin **slows to a quarter** of its speed. It stays the
layer's look, at 25% speed, for plain marks and figures together.

## What it does
- **`gl/sceneContract.js`:** a new `REDUCED_MOTION_SPIN = 0.25`, applied in one place, the layer's rev/s
  (`spinOf(rotateSpin) × 0.25` when `doc.reducedMotion`). That one value feeds both the plain marks' shader spin
  kineme and the figure spin (`engine/figureSpin.mjs`, #2831), so they can't drift apart. Off (the default) is
  byte-identical.
- **New `gl/reducedMotionSpin.selfcheck.mjs` (4 checks):**
  - the constant is 0.25;
  - a plain mark's period is exactly 4× with the same direction, and it is the full-rate period when off;
  - a spinning creature turns by the quartered angle;
  - the constant is declared once and applied once.
- **`gl/figureSpin.selfcheck.mjs`:** its stage fixture runs under reduced motion (to hold rigs at rest), so its expected
  stage angle now uses `0.5 × REDUCED_MOTION_SPIN`. The unit and parity checks still use 0.5.
- **`creatureAssembler.selfcheck`:** the new suite is added to its allowed readers (it builds a tile through the
  assembler door).

## Verified (branch tree, `npm ci` in `app/`)
- The four touched suites plus the manifest checks pass.
- I ran 280 suites that mention reducedMotion, rotateSpin, sceneContract, creature, beast or spin. 278 passed; the 2
  heavy browser suites (`cultivatePress`, `stillBakeWait`) were left to CI because they exceed the 2-core sandbox.
- Lint and prettier are clean.

## Choices for Matt
None open.
