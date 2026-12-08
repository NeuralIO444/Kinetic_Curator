# STAGING REPORT — #2694: the style lean reaches creatures and beasts

Branch `agent2/2694-creature-lean`, off main `7acc7cc` (not stacked). Ruling (2026-12-08, on #2694): extend the lean.

## What changed
- `app/src/engine/castStage.js`: the hero pick's lean reads `heroStyleOf`: a construct's own `style`, else `creatureGaitStyle` (the existing creature/beast style derivation). A creature's body is looked up in the stage pool, then the library.
- `app/src/engine/castCreatureLean.selfcheck.mjs`: new, 5 checks in the construct lean suite's shape. Registered; `selfcheckSystem.manifest.json` regenerated.

Why not `assetStyle()` on the tile itself: it returns `organic` for a creature tile with any library body, so the lean could not tell creatures apart.

## Behavior
With no lean (or an even one) the pick is unchanged. With CAST on and a lean standing, picks among creature and beast heroes now shift. A stamped take replays its stamped cast as before.

## Verified
- New suite 5 checks; it fails with the old `castStage.js`.
- `npm run selfcheck` (full manifest) exit 0. Lint 0 errors (11 warnings). `format:check` clean. Build OK.
- Not looked at on the live canvas. This is review lane (visual output).

## Choices for Matt
1. **Beasts are all `swiss`.** That is the existing fixed beast style, so only a swiss lean favors them, and any other lean makes them relatively rarer.
2. **Mobiles and creature tiles without bones are not leaned.** The existing derivation gives them no style.
3. A creature whose imported body is not in the stage pool leans as `organic` (the existing fallback).

## Merge note
This and `agent2/2362-probe-fixture` both replace `STAGING-REPORT.md` and edit `selfcheck.manifest` and `selfcheckSystem.manifest.json`. The second to merge will need a conflict fix and a manifest regeneration.
