# STAGING REPORT — #2709 beasts slice 1: the shared beast-kinds list

Branch `agent2/2709-beasts-shared-list`, off main `b5a6c9a`. Refs #2709 (the epic stays open).

## What it does
- `app/src/engine/beastKinds.mjs`: one kind, `strandbeest` (Matt's ruling). It's the same string as the culture world's strandbeest body plan. Readers:
  - `beastLegCount(tile)` reads the leg count from a beast tile's linkage measures, and returns null for anything else.
  - `sceneBeastKinds(input)` gives strandbeest while an enabled beast tile stands.
  - `sceneBeastLegCounts(input, assets)` gives the enabled beasts' leg counts, in tile-id order.
- No behaviour change: nothing deals a beast, and TASTE stays v5 with no beast keys.
- The category defect (a beast tile is minted as "creature") is NOT fixed here. It's the next beasts slice, because about ten readers rely on that category.

## Verified
- `engine/beastKinds.selfcheck.mjs`, 5 checks:
  - the list is pinned and matches the culture plan string
  - leg count reads 8 and 12 from real tiles, and null for a creature tile
  - scene kinds and leg counts read correctly
  - TASTE is untouched
- Full selfcheck, lint (0 errors, 11 warnings), format and build all pass.
