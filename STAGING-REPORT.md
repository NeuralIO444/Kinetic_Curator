# STAGING REPORT — #2416: colour targeting by tag (review lane: stage-visible)

Branch `agent2/2416-colour-targeting`, off main `bec42e9`.

Closes #2416

## Ruling change (Matt, 2026-12-08: "tags")
The ruled unit was the mark family. The library's families are source packs (`organic-geo` holds the blobs and the geometric crosses), so the unit is now the mark's authored tag (`asset.tags`). Everything else stands.

## What it does
- A Look may declare `colorTargets: [{ slot, tag }]`. Hard both ways: bound slots deal only onto marks with the tag, and those marks draw only from them. Both inks obey (fill and accent).
- Holds through the still deal, cast heroes, palette-breath, the live swarm and the baked swarm.
- Only colour changes: no random draws, so positions, asset picks, scale and rotation are as before. Deterministic from Look + pool + palette.
- Looks without the field are untouched. A binding is dormant when no mark in the pool has its tag.
- RASTER declares `blob` on slots 1 and 5 (the green slots of the #2408 Neo-Swiss build).

States: `docs/research/colour-targeting-2416/before-after.png` (the running app, headless, the #2408 Neo-Swiss recipe, main vs this branch).

## Choices for Matt
1. **Blobs go flat.** Slots 1 and 5 are the same green in that recipe, so a blob's fill and accent match and its inner dots and rings disappear (visible in the capture). To get them back: bind `blob` to a dark slot as well, or let a bound mark's accent use any slot.
2. RASTER is the only declaring Look. With a blob in its pool, RASTER now keeps slots 1 and 5 for blobs under any palette.
3. The tag is the authored one: `blob` = 8 marks. The broader normalized vocabulary would add petals, pods and drops.
4. Creature figure ink, word-form ink and mixed dish pigment keep their own colour laws.

## Verified
- `engine/colorTargets.selfcheck.mjs`: 9 checks, including the live resolver in grid and swarm.
- Canon re-pin in three suites: only RASTER changed, only by `colorTargets` (stripping it gives the old hashes).
- `npm run selfcheck` exit 0 with the browser hidden (see the #2466 report). Lint 0 errors (11 warnings). `format:check` clean. Build OK.
