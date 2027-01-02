# Staging Report — `feat/2767-chrome-fill-flag`

**Issue:** `#2767` (Loot CH1: chrome: the shader-side fill flag; Refs `#2413`, `docs/design/loot-gaps-spec.md` §4)

## Summary
Adds the per-instance shader-side `chrome` fill flag and Look-palette horizon ramp without changing instance buffer stride or affecting unflagged marks:

- **`app/src/engine/chromeBody.mjs`:** Pure chrome fill module — derives 5 luminance-ordered RGB stops from the Look's own palette (`chromeStopsFromPalette`, no fixed silver), resolves the per-Look `chromeHorizon` constant (`chromeHorizonFrom`, clamped `[0.1, 0.9]`, default `0.52`), provides the JS reference `chromeShade` and matching `CHROME_GLSL` fragment helper (compressed dark–bright–dark band with sharp horizon line in mark-local `y`), and registers cost tier `material/chrome-fill`.
- **`app/src/gl/shaders.mjs`:** Decodes material body code `4` in `a_plate` into `v_chrome` (`QUAD_VS`; zeroed in `FIELD_VS`/`MESH_VS`), adds `u_chromeHorizon` and `u_chromeStops[5]` + `else if (v_chrome > 0.5)` branch in `QUAD_FS`, and registers `'chrome'` in `QUAD_FEATURES` / `QUAD_FEATURE_TESTS` so `quadFsVariant` compiles it completely out for non-chrome draws. Because `a_glass` is untouched, `chrome` composes cleanly with `glass`.
- **`app/src/gl/renderer.mjs`:** Packs `it.chrome ? 4 : ...` in `packInstanceData`, sets `QBIT.chrome` in `quadFeatureMask` for code `4`, binds `u_chromeHorizon` and `u_chromeStops` (decoded to linear under FILM via `srgb2lin3`), and reads `contract.chrome` in `renderFrameInto`.
- **`app/src/gl/sceneContract.js`:** Carries `chrome: true` on flagged instances and `chrome: { horizon, stops }` on the scene contract only when at least one instance is flagged, keeping unflagged contracts and golden hashes byte-identical. Validates `scene.chrome` in `assertSceneContract` and discloses `chrome` in `warnUnsupportedMaterials` alongside `plate` and `wash`.
- **`app/src/engine/chromeBody.selfcheck.mjs`:** Pins horizon clamping, palette-derived stops, dark–bright–dark horizon sharpness, `QUAD_FS`/`quadFsVariant`/`quadFeatureMask` wiring, `packInstanceData` chrome+glass composition & unflagged byte-identity, and `buildSceneContract` exact replay & validation.

## Choices for Matt (Modest Taste Defaults)
- `CHROME_HORIZON_DEFAULT = 0.52` (horizon sits just below mark center)
- `CHROME_HORIZON_EDGE = 0.018` (horizon cut sharpness)
- `CHROME_SPEC_WIDTH = 0.024` (specular glint width above horizon)
- `CHROME_DARK_SCALE = 0.65` / `CHROME_BRIGHT_LIFT = 0.25` (horizon trough depth & specular lift while keeping palette hue)
