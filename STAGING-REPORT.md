# STAGING REPORT — #2709 beasts slice 2: a beast tile is its own category

Branch `agent2/2709-beast-category`, off main `b5a6c9a`. Refs #2709 (the epic stays open).
Independent of #2712: this branch doesn't need the beast-kinds list.

## What it does
- **New beast tiles mint as category `beast`**, tagged `wetlab` and `beast` with no `creature` tag.
- **Old beast tiles are moved over at the overlay door.** That's the one door every saved, loaded and replayed tile passes. A tile qualifies if it comes from the WetLab, has a `user:beast-…` id and is still marked "creature". The door drops only the `creature` tag; nothing else changes, so a moved tile is identical to one minted today. An import merely named like a beast is left alone.
- **One new test, `isWetlabTile`** (a creature or a beast tile), replaces every place that used to reach a beast through "creature":
  - the overlay door's rig fields
  - the rig lookup that expands a beast into its bars on stage
  - the gait wearer
  - the beast readout and the beast deal
  - the WetLab's body and part filters, and the hand-edit legal bodies
  - the roll pool's import filter and the birth pool
  - the pool locks that stop a WetLab tile being duplicated, renamed or replaced
  
  The test also accepts an unmoved old beast record, so nothing breaks before the door has run.
- **The creature-only checks stay creature-only:** the figure gate, ids taken by a creature tile, and deleting a creature record.
- **The pool panel gets a BEAST chip.** Like CONSTRUCT, it shows only while a beast stands, and beasts no longer count under CREATURE. The asset studio doesn't offer "beast" as a family for imports.
- `liveResolve.mjs` and `liveLoop.mjs` (one-writer files) are untouched. Their only category read is the figure gate, which already excludes beasts.

## Verified
- `engine/beastCategory.selfcheck.mjs`, 6 checks:
  - new tiles are `beast`, with no creature tag
  - a moved old tile deep-equals one minted today
  - no beast reads "creature" after the door; creature tiles and the pool's creature citizen are unchanged
  - **old and moved beasts expand into identical stage instances**
  - they read the same to the gait, readout, deal, cast and style
  - the category list
- `beastTile.selfcheck` is updated to the new category. Every suite touching beasts or creatures passes, and the full selfcheck passes.
- Lint 0 errors (11 warnings). Format and build pass. Manifests are regenerated: the record contracts gain the two new exports, and the agent-UI pool filter gains `beast`.

## For Matt (review lane)
- **Stage-visible:** the pool panel's BEAST chip, and the CREATURE chip's count dropping by the beasts. There's no capture: making one means assembling a beast through the WetLab in a browser. Ember can capture it in QA.
- Searching the pool for "creature" no longer finds beasts; "beast" does.
