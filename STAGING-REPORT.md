# STAGING REPORT — #2599 Casting C4: the live wire

Branch: `agent2/2599-casting-c4-live-wire`, stacked on `agent2/2632-rebuild-bake` at `3b733b8`.
(This file replaces the #2632 staging report, per the per-slice convention.)

## What it does

With **CAST on**, the live resolver and the studio still run the casting step on each layer's own stage-A points and deal the layer around the cast. With CAST off (the default) nothing is called and `buildPlacements` gets `cast: null`, so the deal, the scene contract and every hash are exactly what they were.

- `engine/castLive.js` (new, pure): `castForLayer({castOn, layoutParams, seed, seedOffsets, activeAssets, caps, canvasW, canvasH, hold})`. Runs `computeGeometrySoA` zone-free, then `castStage`, then `sanitizeCast`. Returns `null` when CAST is off, the pool holds no hero, or `layoutParams` is missing. The per-layer `hold` keeps the cast while its signature stands (mode, count, jitter, density, mirror, scale, poem, seed, pool ids, canvas, castCount, castRoom) and recasts when any of them change. The cast is a pure function of those inputs, so held and fresh are always equal.
- `gl/liveResolve.mjs`: one call before `buildPlacements`, `cast` handed in. The hold lives on the layer's existing placement cache.
- `gl/liveLoop.mjs`: stamps `castOn: true` on the resolver input only when the scene has it on (the `constructPieces` pattern), so a frame without it carries the older input shape.
- `studio/render.mjs`: the same call, from `doc.castOn`.
- `engine/creatureRig.js` + `engine/cast.js`: a creature whose key is a cast hero's (`h<slot>-…`, new `isCastHeroKey`) is **not** grown by `HERO_CREATURE_SCALE`. Ordinary `p…` creature marks still are. The predicate lives in `cast.js` (a leaf) to avoid an import cycle.
- Constructs, creatures and beasts as heroes still expand, wear gaits and break up as today: nothing else on their path moved. Only the one scale line checks the key.

## Acceptance

- **CAST off → unchanged:** `buildPlacements(null)` equals the CAST-off path byte for byte (`castLive.selfcheck` 1); the golden placement hash is **not** re-blessed; `goldenPlacement`, `sceneContract` and `sceneApply` pass in the full run.
- **CAST on → the first frame shows the heroes at their spots and sizes:** `castLive.selfcheck` 4 asserts every cast hero is dealt at the record's `x`, `y`, `scale`, with its asset, under an `h<slot>-…` key, and that no ordinary mark carries such a key.
- **No double scale:** `creatureRig.selfcheck` new check. A creature keyed `h0-…` expands to a figure whose sha equals the same figure with the hero factor off; a `p4-…` creature still grows 1.6×.

## Choices for Matt

1. **The hero scale rule follows the issue, not the spec's footprint line.** The issue says the cast hero is not scaled again; the spec §3.3 reserves the creature's room at its footprint *including* `HERO_CREATURE_SCALE`. Now a cast creature draws at the cast's scale (1.0×) while its keep-out zone was sized for 1.6×, so a creature hero gets more clear room than it uses. I left `castStage`'s footprint alone (C2 is shipped and its selfcheck pins it). If you want the room to match the drawn size, drop the 1.6 in `heroFootprintPx`. Say so and I will.
2. **Cast creatures read smaller than they do today as ordinary marks** at the same scale number (by that 1.6). That is the rule as written: the cast sizes them.
3. **Layout modes with no stage A** (live swarms) get no cast: they never reach this call.
4. Stage-A points are recomputed once per cast signature (not per frame) with the layout's own geometry fields. A layout field the cast signature does not list will not recast until another listed field moves. The list is in `castSignature`.

## Files

- New: `app/src/engine/castLive.js`, `app/src/engine/castLive.selfcheck.mjs` (5 checks).
- Edited: `app/src/engine/cast.js` (+`isCastHeroKey`), `app/src/engine/creatureRig.js`, `app/src/engine/creatureRig.selfcheck.mjs` (+1 check), `app/src/gl/liveResolve.mjs`, `app/src/gl/liveLoop.mjs`, `studio/render.mjs`, `app/selfcheck.manifest` (+1 line).
- Regenerated, derived only: `scripts/selfcheckSystem.manifest.json` (the new suite). The other contract manifests regenerate unchanged.
- One-writer files touched: `liveResolve.mjs` (one block, +16 lines) and `liveLoop.mjs` (+2 lines). `particles.js` untouched.

## Verification

- `npm run lint`: 0 errors, 11 warnings (the same 11 as before; none in files I touched).
- `npm run format:check`: clean.
- `npm run build`: OK.
- `npm run selfcheck` (full manifest): passes, exit 0, zero FAILED lines, run on the final tree (includes `castLive`, `castStage`, `castPlacement`, `castToggle`, `creatureRig`, goldens and every `kc*` contract suite).

## Not done

- **No desktop or phone screenshots.** This sandbox has no GL-capable capture path to the live stage, and a cast needs banked hero tiles in the pool, which the library does not ship. Ember to cover captures at QA: turn CAST on in a scene with a banked construct or creature and look at the first frame.
- Nothing stores the cast in the take yet (C6), and nothing recasts on a phrase (C9). The hold is per-layer and in memory only.
- No PR opened, nothing merged.
