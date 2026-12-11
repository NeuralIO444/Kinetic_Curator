# Staging report — ember/2791-magnet-drop

**What:** magnets auto-drop a starter set when magnet mode arms on an empty dish (issue #2791, ruled by Matt 2026-12-10). Stage-feel change → Matt's review lane.

## The ruling being built

When the performer arms ferrofluid magnet placement mode and the dish holds no magnets, a starter set of three magnets drops in automatically — at (0.30, 0.38), (0.70, 0.42), (0.50, 0.70), the spread the #2703 bench scene proved visible. Arming on a dish that already has magnets changes nothing: a layout the performer made is never stomped. The rule fires on ANY arming path (the FerroFluidChip's MAGNETS arm, the bridge control `transport.ferro-magnets`, any future surface), exactly once per off→on flip.

## What changed

- `app/src/engine/dishFluid.mjs` — one new constant beside `MAX_MAGNETS`: `MAGNET_STARTERS`, the three dish-coordinate points. Adjustable defaults, no behaviour of their own.
- `app/src/state/slices/globalSlice.js` — `setDishFluidMagnetArm` now carries the rule, at the store-action level so every arming path gets it:
  - it records whether the call is an off→on flip, sets the arm as before, and — only on a flip with an empty `dishFluidMagnets` list — places the starters by calling the store's own `placeDishFluidMagnet(x, y)` once per point. The drop goes through the existing action, so the starters are sanitized, capped, and recorded exactly like tapped magnets (they ride takes the same way, per the issue).
  - No new state fields; the arm's shape and the magnet list's shape are unchanged.
- Tests (both suites already registered in `app/selfcheck.manifest`; no new suite):
  - `app/src/components/dishFluidChip.selfcheck.mjs` — new group against the real store: arm off→on on an empty dish drops exactly the three starters (read back equal to `sanitizeMagnets(MAGNET_STARTERS)`); affirming an already-on arm drops nothing more; disarm + re-arm over a standing layout adds nothing; emptying the dish by hand while still armed does NOT re-drop (the drop rides the flip, not the emptiness); disarm + re-arm on the emptied dish drops again; a dish with one hand-placed magnet is never stomped; after a drop, further taps still stop at the MAX_MAGNETS cap of 8. (The pre-existing store group now arms over a full dish, which correctly does not drop — noted in a comment there.)
  - `app/src/gl/dishFluidMagnets.selfcheck.mjs` — new group D: the starter set against the real store + the real stage gesture. After the drop, a press on a starter is consumed as a hold (drag), not a new placement, and an alt-press lifts a starter off — the dropped magnets are indistinguishable from tapped ones downstream.

## What did not change

- `app/src/gl/dishFluidMagnetsDom.mjs` — untouched; the stage gesture's behaviour is exactly as before.
- Magnet physics and rendering — untouched. No changes to the fluid engine beyond the new constant.
- The chip (`FerroFluidChip.jsx`) — untouched; it already flips the store action, so it gets the drop for free, as does the bridge.

## Live verification (the running app, driven only through `__KC_UI__`)

Built the branch, served it headless (Playwright bundled Chromium + SwiftShader, route-interception host), and drove the bridge:

- **Case A — arm on an empty dish:** boot read `dishFluidMagnets: []`, arm off. `transport.ferro` on, then `transport.ferro-magnets` on. Readback: `dishFluidMagnets: [{"x":0.3,"y":0.38},{"x":0.7,"y":0.42},{"x":0.5,"y":0.7}]` — exactly the starters. Capture: `docs/captures-2791-magnet-drop/a-arm-empty-dish.png` — the stage with the fluid grown around the dish, and the ferrofluid chip in the dock reading **MAGNETS 3**.
- **Case B — arm with a magnet already placed:** placed one magnet through the bridge (`transport.ferro-magnet-place`, {0.5, 0.5}), then armed. Readback after arming: `dishFluidMagnets: [{"x":0.5,"y":0.5}]` — nothing added. Capture: `docs/captures-2791-magnet-drop/b-arm-existing-magnet.png` — chip reading **MAGNETS 1**.
- Capture mechanics, for the record: the first-run overlay is pre-dismissed via its own `kc:first-run-seen` localStorage flag (an early Escape lands before the overlay mounts on the sandbox's starved CPU and the shot comes back covered); screenshots go through CDP `Page.captureScreenshot`, as full-page Playwright screenshots time out in this sandbox.

## Verification

- `node src/components/dishFluidChip.selfcheck.mjs` — ok (5 groups, incl. the new starter-drop group).
- `node src/gl/dishFluidMagnets.selfcheck.mjs` — ok (5 groups, incl. the new group D).
- `node src/engine/dishFluid.selfcheck.mjs` — ok.
- `npm run lint` — 0 errors (11 warnings, all pre-existing on main, none in the touched files).
- `npm run format:check` — clean (the one flagged file was `globalSlice.js`'s import wrap; fixed with `prettier --write` on the touched files only, suites re-run green).
- `npm run build` — green (exit 0).
- Full selfcheck sweep (continue-on-error over all 946 command lines in `app/selfcheck.manifest`): **940 passed, 6 failed** — every failure accounted for, none in or near the touched surface:
  - The known sandbox-environmental trio (standing A/B-proven record; fail identically on clean main here): `src/engine/kernel/bake/swarmWasm.selfcheck.mjs`, `src/fx/rollSafety.selfcheck.mjs` (headless-browser crash), `src/gl/accum.selfcheck.mjs` (SIGABRT).
  - Three browser-measurement suites that failed only under the sweep's parallel load and **pass when re-run alone**: `src/styles/truncationOverflow.selfcheck.mjs` (passes alone on this branch AND on clean main), `src/gl/retroCapture.selfcheck.mjs` (passes alone on both), `src/gl/resolverProbe.selfcheck.mjs` (a timing probe; passes alone on both). Load flakes of the same class as the standing bgWhiteScene record, not defects in this diff (which touches no layout, capture, or resolver code).
  - Sweep mechanics, for the record: two sandbox runtime restarts killed the sweep loop mid-run; it was resumed from the persistent progress log both times (at manifest #374 and #929), and all 946 commands are accounted for exactly once.
- Note for publish: origin/main advanced while this built (the CAST bridge, PR #2792, landed; main at dac4949a). This branch is based on e9aa0407 and touches no file that moved — the coordinator's rebase at publish is mechanical.

## Draft PR body (for the coordinator to publish)

**Title:** feat(dish): magnets auto-drop a starter set when magnet mode arms on an empty dish (#2791)

**Body:**

Closes #2791

**What changed** — Turn on magnet mode with an empty dish and three magnets now drop in on their own, spread across the dish, so the ferrofluid has something to pull on right away instead of waiting for you to tap each one in. If you've already placed magnets yourself, arming adds nothing — your layout is never touched. The dropped magnets are ordinary magnets: drag them to move them, alt-click to lift one off, tap to add more. This works the same however you arm — the chip or any other surface — because the rule lives in the one place every arming path goes through.

**Screenshots**

- Arm on an empty dish — the starter set is in (the chip in the dock reads MAGNETS 3):
  `docs/captures-2791-magnet-drop/a-arm-empty-dish.png`
- Arm with one magnet already placed — nothing added (the chip reads MAGNETS 1):
  `docs/captures-2791-magnet-drop/b-arm-existing-magnet.png`

**Review this:**

- [ ] Open the build, turn FERROFLUID on, and arm MAGNETS with an empty dish: three magnets should be on the dish and the chip should read MAGNETS 3.
- [ ] Drag one of the dropped magnets: it should move like any placed magnet. Alt-click one: it lifts off.
- [ ] Disarm, then arm again without removing the magnets: nothing new should appear.
- [ ] Remove all the magnets by hand, disarm, and arm once more: the starter set drops again.
- [ ] Place one magnet yourself first, then arm: only your magnet is on the dish (MAGNETS 1).

Localhost: http://localhost:5173/Kinetic_Curator/ (dev server, per AGENT_SOP)

tech check PR #N (number assigned at publish)
