# GARDEN per-mark glow (#2842 follow-up): moving-mark bloom draws

Matt ruled on 2026-12-21: "build a per-mark glow pass for moving-mark bloom, as its own Opus slice after trails". It is stacked on GD8 (#2844).

## What changed

- **New `gl/glowPass.mjs` (pure).**
  - `glowRows(instances)` makes one halo per instance that carries `glow`: 7 floats (x, y, radius, alpha, rgb).
    - The radius is the mark's half-box × `GLOW_REACH` (1.6).
    - The alpha is glow × opacity × `GLOW_GAIN` (0.35).
    - The ink is the instance's own tint, after WASH/INJECT/FADE.
  - It also holds the halo's shaders: a soft (1 − r²)² falloff, premultiplied light added with ONE, ONE.
- **`gl/sceneContract.js`.**
  - `toInstance` carries the item's `gardenBloom` as an OPTIONAL `glow` key, rounded and clamped to (0, 1]. A mark with no tag carries no key, so a frame with nothing moving is byte-identical.
  - `assertSceneContract` refuses a glow outside (0, 1].
- **`gl/renderer.mjs`.** A new `glowHalo` program (tier 2, with its cost entry). `drawGlow` runs once per layer, after the layer's marks and before the field body. It fails closed: with no glow key, no GL state is touched.
- **`gl/parity/corpus.mjs`.** `KNOWN_DIVERGENCES` gains 'glow-gl-only': the print path draws no halo. Corpus scenes have no moving GARDEN marks, so they are byte-identical.
- **`engine/gardenShed.mjs`.** `GARDEN_SHED_FED` gains 'bloom', because the rung now buys frames back. The governor's GARDEN steps are now level 1 (bloom), 3 (trails) and 6 (relax).
- **`engine/gardenTrails.mjs`.** Comment only: the bloom tag is now drawn.

## Proof

`gl/glowPass.selfcheck.mjs`, 6 groups, with the browser section run here on SwiftShader:

- **Contract:** the key rides only on tagged marks, and an untagged contract is byte-identical.
- **Validator.**
- **Rows:** radius, alpha and ink.
- **GL:** the halo lifts the mark's surround in its own ink, and nothing changes beyond its reach.
- **Determinism:** the same glow gives the same frame, and no glow gives a byte-identical frame.
- **Wiring.**

`gardenShed.selfcheck` H re-pins the walk.

Capture: `docs/review/2842/glow-still-vs-moving.png` (still on the left, moving at bloom 1 on the right).

## Matt's ruling (2026-12-21, from a live law-8 take)

At stage scale the first values (reach 1.6 half-boxes, gain 0.35, every moving mark) read as haze. Matt chose both remedies:

- **Subtler.** `GLOW_GAIN` goes from 0.35 to 0.18, and the halo reaches at most `GLOW_MAX_PX` (40 scene px) past the mark's edge.
- **Fast movers only.** A mark glows from bloom weight `GLOW_MIN` (0.5) and reaches full strength at 1.

Both live in the glow pass, so GD6's recorded tags and every take are unchanged.

## Choices for Matt

1. **Additive light, as ruled.** The halo also brightens the mark itself a little.
2. **One pass, no blur target.** The halo is analytic, so it costs one instanced draw per layer that glows.
