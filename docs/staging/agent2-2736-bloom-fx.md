# Staging report — TL2.1 (#2736): the `bloom` FX kind (colour as light)

Branch `agent2/2736-bloom-fx`, stacked on `agent2/2735-governor-relax` (91bb006). No PR, no merge. Builder: this session; QA is Ember's.
Spec: `docs/design/teamlab-spec.md` §3 (as corrected 2026-12-09), research update on #2736.

## Built
- **Kind** `bloom` in `FX_EFFECT_DEFS` (`fx/fxFilters.js`): `gate` (0..0.4, def 0.08), `intensity` (0..2, def **0**), `radius` (4..128, def 24), `soften` (0..1, def 0.35). No `chroma` dial, no luminance `threshold` (the spec's correction). Inert at defaults: intensity 0 draws nothing.
- **GL**, two passes, no blur pass and no pyramid (#308): (1) a chroma-GATED bright-pass, the mean of each 4x4 source block with every pixel weighted by an OKLCH-chroma smoothstep, into a 1/4-size mip-capable scratch target; the hardware builds the chain (`generateMipmap`, the ACCUM path); (2) the composite reads seven mip levels (weights from `radius`), adds in LINEAR LIGHT and fits the sum **along the ray from black** (one scalar for all channels, ceiling = output alpha). No per-channel clip, no limiter after the fact.
- **SVG** approximation (`buildBloom`): chroma gate from `|src - gray|`, gaussian glow, arithmetic add. Documented as an approximation; SVG clips per channel where GL does not.
- **CPU reference** `fx/bloomMath.mjs`: the law in plain JS (OKLab, gate, level weights, ray fit, mip chain, whole-image reference).
- **Engine support** (not fenced files): `gl/bridge/bridge.mjs` gains a scratch pass (a bridge-owned mip glow target at 1/div size, mips built after the draw) and an `inert(params)` early-out; `gl/effects/template.mjs` gains an optional `glow: {div}` + `inert` descriptor and `fsGlow`. Single-pass effects are untouched.
- **Rows the existing suites force** (the spec puts the Canon row in this PR): `sceneCost` map, `efRackTile` face, Canon `content.js` row, `beatsLeans` family row (`bloom` -> `lift`), `measuredCosts` row, plus `blockStops` stop rows and the `declaredCostTiers.json` row (found by the sweep, see Verification).

## Fences and scope
`liveLoop.mjs`, `liveResolve.mjs`, `particles.js`: **not touched**. Loot-law wiring is TL2.2 and is **not done**: `bloom` is NOT in `FX_MENU_KINDS`, not in an EF-4 slot, not dealable. The Canon content row and the `beatsLeans` row above are the minimum the existing coverage suites require once the kind exists; flagged here so you can see them. No `PERFORMANCE_VERSION` change, no take key, no schema.

## Done-when, as checks (`src/fx/bloom.selfcheck.mjs`, 26 checks, registered in `selfcheck.manifest`)
| issue / spec | check |
|---|---|
| own pass, halo untouched, stack | halo def/shader pinned; GL: halo+bloom in one chain |
| full chroma, never white, by construction | ray fit keeps channel ratios (CPU and GL); hot sum lands on the ceiling with g/r, b/r intact |
| bloom over a coloured mark never exceeds its hue | every lit pixel's OKLCH hue within 0.02 rad (CPU) / 0.05 (GL half-float) of the mark's |
| grey and white emit nothing | grey/white-only image unchanged; a grey mark beside red RECEIVES red light |
| chroma readout, top-5% luminance, halo vs bloom, over black | GL: source 0.1448, bloom 0.1586, halo 0.1438 (synthetic); real scene in the capture README |
| mip chain, no pyramid/blur | shader source pins; one scratch glow pass + hardware mips |
| off / d=0 early return | same GL target returned, byte-identical to the untouched upload |
| premultiplied invariant | rgb <= a everywhere, incl. glow over a transparent ground |
| SVG carries the kind | `sanitizeFxEffects` keeps it; gate + glow built; intensity 0 builds no blur |
| shader == reference | GPU vs CPU within 0.02-0.03 across radius/gate/soften |

Neighbour pins re-pinned for the new kind (cause: bloom is a 43rd/20th/Nth kind): `fxShaders.selfcheck` kind list, `content.selfcheck` (19 -> 20 effect rows, 42 -> 43 records), `beatsLeans.selfcheck` (42 -> 43 kinds, `bloom->lift`). `gl/debug/selfcheck.page.mjs` gains a coverage line for the glow program.

## Captures
`docs/captures-2736-bloom-fx/` (README is honest about the rig). Over black, top-5% luminance chroma: swarm none 0.1092, halo 0.0336, bloom 0.0910; fibonacci none 0.0705, halo 0.0360, bloom 0.0759. Bloom keeps saturation where halo washes; on the swarm it still gives up 17% where neon hues overlap. `halo+bloom` washes like halo (order matters). Legacy frames are not byte-identical across pages (chaotic sim); the evidence is in `capture.json` and the README.

## Verification
Sandbox: 2 cores, software GL, ~8 GB shared. Full manifest sweep (965 suites) run sequentially on the TL2.1 tree.

- **Mine, fixed (bloom is the cause):** the sweep caught four pins the new kind legitimately moves, each re-run alone and green after:
  - `curator/tasteFxKinds.selfcheck` (FX_KIND_VOCAB gains `bloom`, so `num.fx_bloom` enters TASTE v5 as the spec says),
  - `curator/contentFeatures.selfcheck` (feature count 19 -> 20 FX keys),
  - `panels/build/blockStops.selfcheck` -> **new source rows** in `blockStops.mjs` `FX_PARAM_STOPS` for the four bloom params (taste stop values: gate 0/.08/.2/.4, intensity 0/.5/1/2, radius 4/24/56/128, soften 0/.35/.65/1; defaults are stops),
  - `gl/mlx/mlxExport.selfcheck` -> **new source row** in `gl/mlx/declaredCostTiers.json` (`bloom`, tier 2, matching the shader cost declaration).
  Also green: `kcRecordContracts`, `kcContractPin`, `costTiers`.
- **Fails identically on clean main fa9bb77 (A/B, same sandbox, run alone; not mine):**
  - `fx/rollSafety.selfcheck`: exit 1, `page.evaluate: Target crashed` on both (headless Chromium OOM in this sandbox).
  - `gl/stillBakeWait.selfcheck`: timeout (exit 124 at 480 s) on both; main reached only load 1/5 here. Per your addendum, clean main is red in CI run 49363504116 on this same suite (load 3/5, race-vs-reference mean 1.780 tol 2, max 79.10 tol 64): the known load-sensitive failure, not chased in TL2.1. My sandbox timeout is the same signature class (load), not a bloom difference.
- Everything else PASS. `npm run lint`: 0 errors (11 pre-existing warnings). `format:check`: clean. `build`: exit 0.
- Fences: `liveLoop.mjs`, `liveResolve.mjs`, `particles.js` untouched.
- Not run: the moth capture scene (not applicable: bloom is not reachable from the UI until TL2.2). The legacy-identity proof is byte-level in the selfcheck, not from captures.


## Choices for Matt
- Default `intensity` 0 (inert until placed, the family's convention) vs a lit default; `gate` 0.08, `radius` 24, `soften` 0.35.
- Glow base 1/4 canvas and seven mip levels; level tilt 0.5^(k/2) (a bright core, soft falloff). A true pyramid still needs his word on #308.
- `beatsLeans` mood `bloom -> lift`; Canon row `tradition/reference: null` (teamLab may be cited code-side only; none cited).
- Cost declaration: tier 2, `timeMs` 2.0.

## Opinion (marked; not built)
- **Cost.** In the software-GL sandbox a 128 px chain pass measured bloom 7.1 ms vs halo 3.2 ms vs grade 1.0 (net of upload): about 2.2x halo. The glow pre-pass plus `generateMipmap` carries fixed overhead SwiftShader exaggerates; on a real GPU it should be nearer halo, but I have no reference-rig number. `measuredCosts` gets a hand-committed estimate row at the family ceiling (the #1805 precedent) because the sweep lab is single-pass and cannot measure a two-pass effect. A reference-rig measurement should replace it before TL2.2 deals bloom.
- **Order.** `halo+bloom` loses the saturation (halo first). TL2.2 should place bloom before halo in the EF-4 order, or the deal should avoid pairing them.
- **Overlap.** Adding in linear light mixes overlapping neon hues toward a paler colour; a stricter reading of "never white" could cap the SUM in OKLCH, but the spec forbids a limiter after the fact. Left as built.
- The sweep lab (`gl/debug/sweepEffects.mjs`) has no bloom entry: it renders one pass. Coverage for bloom is this suite's GL half plus the compile/audit lines for both programs.
