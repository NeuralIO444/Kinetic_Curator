# STAGING REPORT — Casting footprint: a cast hero's keep-out is its drawn size

Branch: `agent2/2599-cast-footprint`, stacked on `agent2/2599-casting-c4-live-wire` (`8bd44a9`, PR #2680).
(This file replaces the previous staging report, per the per-slice convention.)

## What it does

Matt's ruling (2026-12-07): drop the 1.6 in `heroFootprintPx`. C4 stopped the rig growing a cast hero by `HERO_CREATURE_SCALE`, so a cast creature draws at exactly its cast scale; the casting step still reserved its keep-out at 1.6x that. Now `heroFootprintPx` is the footprint times the scale, nothing else, so the keep-out matches the drawn size.

- `engine/castStage.js`: `heroFootprintPx` loses the creature factor; the `creatureRig` import goes; comments updated.
- `docs/design/casting-spec.md` section 3.3: the "including HERO_CREATURE_SCALE" clause now says the footprint is the drawn size.
- `engine/castStage.selfcheck.mjs`: the footprint check now expects 50 x sqrt 2 for a creature at scale 1.
- `engine/castLive.selfcheck.mjs`: a new check 6 asserts every hero's zone radius is `heroFootprintPx x (1 + room)`, and **pins the fixture cast** (sha256 `cdb66390...45dfd`). That is the re-pin: a creature hero's zone is smaller, so cast-on deals move; any later move of a cast deal now fails here until re-pinned on purpose.

## What did not move

- **CAST off:** nothing here is reached; `buildPlacements` gets `cast: null`. The golden placement hash and the scene contract hash with CAST off are unchanged and **not re-blessed** (`goldenPlacement`, `sceneContract` pass in the full run).
- Constructs and beasts: their footprint never carried the factor.
- No derived manifest changed (no suite added); the regeneration is a no-op.

## Verification

- `npm run lint`: 0 errors, the same 11 warnings. `npm run format:check`: clean.
- `npm run selfcheck` (full manifest): passes, exit 0, zero FAILED lines, on the final tree.
- Cast suites: `castStage` 10, `castPlacement` 8, `castLive` 6, `cast` 8, `castToggle` 8.

## Choices for Matt

None new. The 1.6 is gone from the footprint, so a cast creature now takes less room than in C4's first cut; `castRoom` still sets the clearance as a multiple of the drawn radius.

## Not done

No PR opened, nothing merged. Next in the lane: Casting C5 (#2600).
