# Staging Report — `feat/2768-chrome-tag-binding`

**Issue:** `#2768` (Loot CH2: chrome: Look assignment via the tag binding; Refs `#2413`, `docs/design/loot-gaps-spec.md` §4)

## Summary
Wires Look-level `chromeTargets` assignment (modelled on `engine/colorTargets.mjs`, `#2416`) into `buildPlacements.js` so any Look can assign `chrome` fills by asset tag, placement role, wildcard `'*'`, or layer-wide `material: 'chrome'`:

- **`app/src/engine/chromeTargets.mjs`:** Pure resolver (`resolveChromeTargets` + `isChromeTarget`). Dormant tags bind nothing, returning `null` so unflagged Looks stay byte-identical and zero-overhead.
- **`app/src/engine/buildPlacements.js`:** Resolves `chromeTargets` beside `colorTargets`, assigns `it.chrome = true` only when matched and `delete it.chrome` otherwise (preventing pooled-item leakage while omitting the own key so `frameHash()` and legacy replays stay byte-identical), composes orthogonally with `it.glass`, and suppresses conflicting mutually exclusive ink ramps (`plate`/`wash`/`stipple`) on chrome-flagged items.
- **Role & swarm matching (`chromeTargets.mjs`):** `{ role: 'hero' }` matches real `castSlot` markers, `{ role: 'lead' }` matches `castLead === true`, explicit `item.role` matches directly, and tag matching handles both string `item.assetId`/`item.asset` and object `item.asset.id`. Combined `{ tag, role }` entries use OR semantics.
- **No shipped Look mutated** in CH2 (arming `circuit` + Y2K proof belongs to CH3 `#2769`), so every existing canon hash is untouched.
- **`app/src/engine/chromeTargets.selfcheck.mjs`:** Covers absent/dormant bindings, tag/role/wildcard/`material: 'chrome'`, real cast-hero integration (`{ role: 'hero' }` and `{ role: 'lead' }`), `buildPlacements` elision & glass composition, unflagged byte-identity, and end-to-end `buildSceneContract` replay parity.

## Checks
- `chromeTargets.selfcheck.mjs`, `stateWave.selfcheck.mjs`, `replayGate.selfcheck.mjs`, `creatureGate.selfcheck.mjs`, `takeManifest.selfcheck.mjs`, `refreshFixtureCheckpoints.selfcheck.mjs`, `chromeBody.selfcheck.mjs`, `colorTargets.selfcheck.mjs`, `sceneContract.selfcheck.mjs`, `selfcheckManifest.selfcheck.mjs`, `lint`, `format:check`, `build`.
