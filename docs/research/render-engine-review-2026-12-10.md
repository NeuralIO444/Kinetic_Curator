# KC-1 render engine review: path to a filmic, world-class render

Status: **research**, 2026-12-10. Reviewed at `main` dac4949. Matt's direction (2026-12-10): "a very pretty render quality that is filmic", in the spirit of the teamLab loot (epic #2717).

## Verdict

The engine is well governed but not yet physically lit: every light, tone curve and blend runs on sRGB-encoded values, so the sun, the bevel and ACES all fight the gamma curve. Fix that first. A linear working space is the one change that makes every later upgrade look right, and it adds no pass.

After linear light, the order is: a filmic curve that holds chroma, blue-noise dither, palette-bound POOL, SDF height fields for the bevel, 2D radiance cascades for shadow and bounce, then wide-gamut and HDR output on the M3's XDR screen through the #2184 WebGPU path.

Files read: `gl/shaders.mjs`, `gl/resolveFs.mjs`, `gl/resolveBind.mjs`, `gl/contactShadow.mjs`, `gl/exposureModel.mjs`, `gl/renderer.mjs`, `gl/effects/chunks.mjs`, `data/light.js`, `data/palettes.js`, `docs/CHIAROSCURO.md`, `docs/PLENUM.md`, `docs/design/contact-shadow.md`, `docs/design/teamlab-spec.md`.

## The engine today

Every mark is an instanced quad from a rasterised SVG atlas (400 px cells), drawn into RGBA16F premultiplied targets, composited with CSS blend modes, run through ACCUM feedback and the FX finish chain, then out through one resolve pass to RGBA8.

| Stage | What ships | Where |
| --- | --- | --- |
| Sun | One scene light: position, height, intensity, ambient, palette-slot colour | `data/light.js` |
| Per-instance light | Flat normal (0,0,1) diffuse, per vertex | `QUAD_VS` |
| Bevel | Normal from 4 alpha taps 2 texels out, 2/255 dead zone, wrap diffuse, Blinn-Phong spec (power 48, viewer straight on) | `QUAD_FS` |
| Glass | Wider taps, caustic value noise, striations | `glassBevel/Caustic/Striation.mjs` |
| Pool | Mixes toward fixed ink (0.07, 0.04, 0.03) and paper (0.94, 0.86, 0.72) | `QUAD_FS` |
| Contact shadow | Half-res silhouette, 9-tap blur x and y, laid in the palette's darkest swatch | `contactShadow.mjs` |
| Resolve | Exposure (stops) → Narkowicz ACES fit → FXAA 3.11 (off by default) → 4×4 Bayer dither | `resolveFs.mjs` |
| Fake light | One-tap contact darken, warm wrap, highlight shoulder (debug sweep only) | `resolveFs.mjs` `u_fake` |

The discipline around it is strong and stays: off is byte-identical, every pass declares a cost tier, the governor sheds in order, and stills are readbacks of the live renderer.

## What holds it back (worst first)

1. **Light runs in gamma space.** All colour is premultiplied sRGB bytes (resvg's convention). The sun multiplies sRGB-encoded colour, so half-lit marks fall off too dark and saturated swatches go muddy in shadow. The 16F targets hold display values, so HDR headroom is mostly unused.
2. **ACES gets display values, not scene values.** The Narkowicz fit expects linear scene light. Fed sRGB-encoded input it crushes mids and pushes saturated hues toward yellow/white near the top, fighting the authored palettes and the #2414 ruling (full chroma, never white).
3. **The bevel is only as good as 8-bit alpha.** A 4-tap alpha gradient forces the dead zone, allows one soft slope only, and loses detail under minification. No bevel profile control, nothing to ray-march for shadows.
4. **Shadows are decals, not light.** The contact shadow is an offset blur; `u_fake` is a one-tap darken. Neither widens its penumbra with distance, and marks cannot shade each other or bounce colour into shadow.
5. **Fixed hexes bypass the palette.** POOL's ink/paper and `u_fake`'s wrap/shoulder are constants, against `light.js`'s "always harmonious, never a free hex".
6. **SDR sRGB output with ordered dither.** RGBA8 sRGB canvas on a P3, XDR-capable M3; the 4×4 Bayer grid shows in slow dark gradients and ACCUM fades.

## Roadmap, ranked

Each step ships behind a gate, off is byte-identical, and a golden re-bless happens only when Matt turns it on. One sun stays the law.

| Step | What | Issue |
| --- | --- | --- |
| L1 + L2 | **FILM**: linear light, plus an AgX-style filmic sigmoid on OKLCH lightness with hue and chroma held and out-of-gamut colour scaled back along the hue ray | #2794 (model:opus) |
| L6 | Blue-noise dither: in-repo spatiotemporal mask (64×64×32), TPDF ±1 LSB, slice from the take frame | #2795 (model:sonnet) |
| L5 | POOL ink/paper (and `u_fake`) from the palette's darkest/lightest swatch, gated by FILM | #2796 (model:sonnet), blocked by #2794 |
| L3 | SDF height fields: jump-flooding SDF per atlas cell at bake (~9 passes for 400 px), height = profile curve of distance; smooth normals at any scale, bevel profile choice, analytic AA edges | #2797 (model:opus) |
| L4 | 2D radiance cascades: layer marks as occluders, the sun as the only emitter; soft shadows whose penumbra grows with distance, AO and coloured bounce. Retires the contact-shadow decal and `u_fake`. Bounce is not a second light. Cost tier 2, half res. Needs L3. | #2798 (model:opus), blocked by #2794, #2797 |
| L7 | Wide gamut and HDR: `drawingBufferColorSpace = "display-p3"` on WebGL2 now; on the #2184 WebGPU path, an `rgba16float` canvas with `toneMapping: { mode: "extended" }` so speculars and bloom cores sit above paper white on XDR. Chrome has shipped this since 129; Safari to be confirmed on stage hardware. | #2799 (model:sonnet), blocked by #2794 |

### Why not AgX or PBR Neutral as-is

Khronos PBR Neutral matches base colours 1:1 up to a set point and AgX gives the more filmic roll-off, but both desaturate bright colour toward white in the shoulder. The teamLab bloom ruling (#2414, spec §3) is "full chroma, never white", built into the composite by gamut-aware chroma-preserving scaling. FILM applies the same rule to the tone curve: AgX's shape on lightness only, chroma kept, gamut-mapped along the hue ray.

## What not to do

- **No shadow maps or 3D depth prepass.** The 2D field from L3/L4 does that job on a flat stage (`CHIAROSCURO.md` "Deliberately not").
- **No TAA.** It breaks take determinism and smears ACCUM trails. Use L3's analytic edges; FXAA stays the fallback.
- **No second light.** L4's bounce gives fill and rim without a light array.
- **No whole-renderer WebGPU rewrite.** Port only resolve and present for L7; move L4 to compute once the #2184 spike's numbers are in.

## Sources

- Khronos PBR Neutral release: https://gamedev.net/news/khronos-pbr-neutral-tone-mapper-released-for-true-to-life-color-rendering-of-3d-objects-r2733
- AgX vs PBR Neutral colour accuracy: https://sites.google.com/view/juliamoller/blog/colour-accuracy
- Holographic Radiance Cascades for 2D Global Illumination (Freeman, Sannikov, Margel 2025): https://arxiv.org/abs/2505.02041
- Radiance cascades walkthrough: https://jason.today/rc
- RTSDF, jump-flooding SDFs for soft shadows: https://arxiv.org/abs/2210.04449
- Spatiotemporal Blue Noise Masks (Wolfe et al., EGSR 2022): https://research.nvidia.com/publication/2022-07_spatiotemporal-blue-noise-masks
- WebGPU HDR canvas tone mapping (Chrome 129): https://developer.chrome.com/blog/new-in-webgpu-129
- WebGL `drawingBufferColorSpace` (MDN): https://developer.mozilla.org/en-US/docs/Web/API/WebGLRenderingContext/drawingBufferColorSpace
- Working copy (Claude Doc): https://claude.ai/artifact/U4o6JpHTqxU99mCwDssprY
