# STAGING REPORT — #2709 creatures slice 1: the shared creature-kinds list

Branch `agent2/2709-creatures-shared-list`, off main `b5a6c9a`. Refs #2709 (the epic stays open).

## What it does
- `app/src/engine/creatureKinds.mjs`: the list Matt ruled, `moth`, `dish`, `assembled`. Readers:
  - `kindsOfFamily(family)` maps the creature tile's family option (both / moth / dish) onto the live kinds.
  - `sceneCreatureKinds({ enabledAssets, assetOptions })` gives the kinds a recipe carries:
    - **moth and dish:** the families the creature switch and family option allow. They are born on formed pins at run time, so a recipe can only say which are allowed.
    - **assembled:** any enabled WetLab creature tile (`user:cr-…`). A beast tile never counts.
- No behaviour change: nothing deals, adds or removes a creature, and TASTE stays v5 with no creature keys.

## Verified
- `engine/creatureKinds.selfcheck.mjs`, 5 checks:
  - the list is pinned; strandbeest, beast, type and robot are not creature kinds
  - the culture body plans use the same strings (`moth`, `dish`)
  - the family mapping, the default-on switch, and the beast-tile exclusion
  - TASTE is untouched
- Full selfcheck, lint (0 errors, 11 warnings), format and build all pass.

## For Matt
- The cast's own list still names `type`. The check pins that this list never takes it.
- KINETIC changing a family you set (the ruled creatures slice 4) is a later slice.
