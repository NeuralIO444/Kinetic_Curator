# Staging — #2831 ROTATE spin carries rig parts with the body

Branch `agent2/2831-spin-rig-parts`, off main `61c2fb3`. Closes #2831.

## Ruling
Matt, 2026-12-11 (motion audit): **the whole figure spins as one about the body's centre; parts keep their own
kinemes on top.** The issue also asked for a selfcheck, since nothing pinned this before.

## The bug
`spinning` (`gl/sceneContract.js`) is a `Map` keyed by instance object, filled when the layer's items become
instances. A creature or beast tile then expands (`expandCreatureInstances`) into a body plus parts, and every part
is a spread copy, a new object. The kineme pass later asks `spinning.get(inst)`:
- the parts were never in the map, so they stood still;
- the body spun only when it happened to be the original object (no hero scale and no outfit), and even then it
  turned about its own centre, alone.

## What it does
- **New pure module `engine/figureSpin.mjs`.** `spinFigures(instances, tiles, t)` turns each figure whose tile spins
  rigidly about the tile's centre:
  - each member's position is rotated about that centre;
  - its `rotation` gains the same angle.
- **The angle** is exactly the shader spin the tile itself would take: same variant (`spinVariant` of the tile's
  seed offset and key), phase 0, and the contract's `kinemeTime`, which is the clock the renderer uploads as
  `u_kinemeTime`. A figure therefore turns at the speed and direction a plain mark in its place would. The formula
  is transcribed from QUAD_VS kind 1, and parity with the CPU reference `spinPose` is pinned in the suite.
- **Members** are the body (key = the tile key) plus every `<tile key>#…` instance (parts and ornament satellites).
  The figure ground (`#ground`) and the beast's foot trace (`#trace<n>`) are excluded: they are the floor, the gait
  never moves them, and the floor band rule (W4, #2897) keeps them under everything.
- **No double turn.** Members are new instances, so none of them is in `spinning` and the shader never adds a second
  turn. A part whose asset has its own kineme keeps that slot and plays it on top (the ruling).
- **The kineme pass's rule still holds.** A tile whose asset has its own kineme takes that kineme instead of the
  layer spin, so its figure doesn't turn. Plain marks on a spinning layer spin in the shader exactly as before.
- **Wiring (`gl/sceneContract.js`, +14 lines)**, inside the existing creature-expansion block:
  - before expansion, read the spinning tiles (key, centre, seed offset, rev/s);
  - after expansion, run `spinFigures`.
  A scene with no spinning figure gets the very same array back, so its contract and hash are unchanged.
- **Untouched:**
  - the one-writer files, and no record or schema changes;
  - the renderer and shader;
  - mirror copies, which carry their own keys and so turn about their own centre.

## Verified (branch tree, `npm ci` in `app/`)
- **New suite `gl/figureSpin.selfcheck.mjs`, 8 checks:**
  - membership, including that ground and trace are excluded;
  - angle parity with `spinPose` across 4 keys × 3 rates × 5 times (including t = 3600.5);
  - purity, and the very array returned when nothing turns;
  - a creature turns rigidly about the tile centre, with every member rotated by the tile angle;
  - members carry no spin slot while a plain mark on the same layer does;
  - parts keep their own asset kineme (`pulse`) and still turn;
  - a beast turns the same way;
  - spin 0, or a tile asset with its own kineme, leaves the figure as it was.
  The rig is held at rest with `reducedMotion`, so only the spin moves.
- **Control:** with main's `sceneContract.js` restored, the suite fails at
  `C#l0.0 x: 208.705 vs 343.079`, because the part stood still. So the suite pins the bug.
- **Wider runs:** every manifest suite that mentions sceneContract, creature, beast, rig, spin, kineme or figure
  (503 suites) was run in 3 full passes.
  - Pass 1 surfaced two census fences, both fixed:
    - `creatureAssembler.selfcheck`'s list of allowed readers of creature records now includes the new suite (it
      builds tiles through the assembler door, like `figurePartKineme`);
    - `kinemeSources.selfcheck`'s census of files that import the CPU reference stays exact, because
      `figureSpin.mjs` inlines the formula rather than importing it.
  - After the fixes, passes 2 and 3 had 0 failures across 1,006 runs.
- **Manifests:** the suite is registered next to `figurePartKineme` in `selfcheck.manifest`, and the system manifest
  is regenerated. `selfcheckManifest`, `kcContractPin` and `kcRecordContracts` all pass.
- **Lint:** eslint reports 0 problems and prettier is clean on every touched file.

## Choices for Matt
- **The figure ground doesn't turn.** It is a disc of the palette ground under the figure, so turning it would only
  matter for a non-round ground.
- **The beast's foot trace doesn't turn.** It is a record of where the feet stepped.
- **Reduced motion:** figures keep spinning under `reducedMotion`, as plain marks do today (the shader spin doesn't
  read it either). If reduced motion should stop all spin, that is one rule for the whole layer, not this slice.

## Not done
- No PR and no merge. Ember QAs and publishes. This is stage-visible, so it is a review for Matt.
- No GPU captures from the sandbox. A spinning-layer capture of a creature and a beast at phone and desktop widths
  is the visual check.
