# Staging Report — `feat/2830-culture-beast-takeover`

**Issue:** `#2830` (CULTURE takeover 3: the strandbeest; Refs `#2828`, `#2829`, WEAVE `#2903`, DO3 `#2897`)

## Summary
Completes all 3 CULTURE creature takeovers by posing strandbeest citizens from the **shared stepped CULTURE world** (`cultureDishStage.getWorld()`) using closed-form Jansen linkage bones and signed trail stamps:

- **`app/src/engine/cultureBeastStage.mjs`:** Pure strandbeest takeover driver mirroring `cultureDishStage.mjs` and `cultureMothStage.mjs`:
  - Legacy fallback: returns `false` when `input.culture` or `sharedWorld` is absent so older takes replay `creatureRig.expandBeast` byte-identically.
  - Replaces placed legacy beast tile placeholders (`isBeastTileId`) with posed CULTURE strandbeests (preventing double-draw).
  - WEAVE (`#2903`) & DO3 (`#2897`, `drawLaw: 1`): strict `trace (band: 'floor') → legs → beam` draw ordering; `band: 'floor'` omitted under `drawLaw: 0`.
  - Breeding & cap safety: `CULTURE_BEAST_RENDER_CAP = 2`, `CULTURE_BEAST_TRAIL_RENDER_CAP = 12`, and exact hard ceiling `CULTURE_BEAST_ITEM_BOUND = 170` (`2 × (12 trace + 72 leg bars + 1 beam) = 170`).
  - Dead/extinct strandbeests still strip legacy beast tile placeholders so `expandBeast` never resurrects a legacy beast.
  - Governor sheds: `'trimmed'` drops rear leg pair (`leg >= 4`) symmetrically across left & right banks, `'frozen'` sheds legs, `'collapsed'` leaves the beam alone.
  - Smoothness: wrap-edge alpha fade (`WRAP_FADE_MARGIN = 36`), NaN-safe `clamp01`, mid-take `born` frame reset.
- **`app/src/gl/liveResolve.mjs`:** Wires `cultureBeastItemBound`, `cultureBeastStage.append(...)` (reading the shared stepped world), `dispose()`, optional `cultureBeastStage` snapshot key, and fail-closed `restoreState`.
- **`app/src/engine/choreo/census.json` & `app/selfcheck.manifest`:** Registers `engine/cultureBeastStage.mjs` and `cultureBeastStage.selfcheck.mjs`.
- **`beastRig.js` & `beastRoam.js` remain UNEDITED** (pinned byte-identical by `motionCore/rigSources.selfcheck`).

## Checks
- `cultureBeastStage.selfcheck.mjs`, `cultureMothStage.selfcheck.mjs`, `cultureDishStage.selfcheck.mjs`, `beast.selfcheck.mjs`, `beastRig.selfcheck.mjs`, `beastRoam.selfcheck.mjs`, `drawLawFloor.selfcheck.mjs`, `liveResolve.constructCap.selfcheck.mjs`, `choreo.selfcheck.mjs`, `sceneContract.selfcheck.mjs`, `costTiers.selfcheck.mjs`, `selfcheckManifest.selfcheck.mjs`, `lint`, `format:check`, `build`.
