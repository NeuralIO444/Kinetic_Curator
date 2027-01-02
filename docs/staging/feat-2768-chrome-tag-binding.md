# Staging Report — `feat/2768-chrome-tag-binding`

**Issue:** `#2768` (Loot CH2: chrome: Look assignment via the tag binding; Refs `#2413`, `docs/design/loot-gaps-spec.md` §4)

## Summary
Wires Look-level `chromeTargets` assignment (modelled on `engine/colorTargets.mjs`, `#2416`) into `buildPlacements.js` so any Look can assign `chrome` fills by asset tag, placement role, wildcard `'*'`, or layer-wide `material: 'chrome'`:

- **`app/src/engine/chromeTargets.mjs`:** Pure resolver (`resolveChromeTargets` + `isChromeTarget`). Dormant tags bind nothing, returning `null` so unflagged Looks stay byte-identical and zero-overhead.
- **`app/src/engine/buildPlacements.js`:** Resolves `chromeTargets` beside `colorTargets`, includes `preset.chromeTargets || null` in `bindSig` so Look switches re-bind cleanly, assigns `it.chrome` unconditionally (preventing pooled-item leakage), composes orthogonally with `it.glass`, and suppresses conflicting mutually exclusive ink ramps (`plate`/`wash`/`stipple`) on chrome-flagged items.
- **No shipped Look mutated** in CH2 (arming `circuit` + Y2K proof belongs to CH3 `#2769`), so every existing canon hash is untouched.
- **`app/src/engine/chromeTargets.selfcheck.mjs`:** Covers absent/dormant bindings, tag/role/wildcard/`material: 'chrome'`, `buildPlacements` unconditional assignment & glass composition, unflagged byte-identity, and end-to-end `buildSceneContract` replay parity.

## Checks
- `chromeTargets.selfcheck.mjs`, `chromeBody.selfcheck.mjs`, `colorTargets.selfcheck.mjs`, `plateBody.selfcheck.mjs`, `washBody.selfcheck.mjs`, `stippleBody.selfcheck.mjs`, `sceneContract.selfcheck.mjs`, `selfcheckManifest.selfcheck.mjs`, `lint`, `format:check`, `build`.
