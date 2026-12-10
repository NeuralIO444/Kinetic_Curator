# Pigment survey: every site where KC-1 mixes colour today (PG0)

Status: **survey**, 2026-12-10. Phase PG0 of the pigment program in
`docs/design/loot-gaps-spec.md` §2 (parent issue 2361; this survey is issue
2760). Docs only — nothing in this document changes any behaviour.

Probed against `origin/main` at `980a5182` only. Every `file:line` below is
`app/src/…` on that tree, verified by reading the file at that line. The
earlier coordinator survey (12+ sites) was never committed to the repo, so
this survey re-derives the census from the tree: the issue's start list plus
a full-source sweep for `lerpHex` / `lerp` / `mix` / `blend` / `multiply` /
`overprint` on colours and for hex/RGB interpolation.

## The law the classifications apply

From the parent issue's rulings (2026-11-18, Q1–Q4; 2026-12-09, L1):

- **PAINT** — deposited material (ink, deposits that soak and stain) mixes
  spectrally (Kubelka–Munk). Declared per system, never a global switch.
- **LIGHT** — ACCUM trails, glow, bloom add as light and are never touched.
- Pigment strength is the per-style named constant `PIGMENT_STRENGTH`,
  house default 1.0 (it does not exist in the tree yet — PG1's job).
- The Riso finish stays plain multiply (L1); it is not converted to
  spectral mixing.
- The ink→accent gradient inside a single asset (`assets/gradient.js`) is
  **not paint** (ruled 2026-12-07): an authored two-stop ramp is one
  material's own shading, not two deposited materials meeting.

A site is **ambiguous** when the tree and the rulings do not settle whether
two materials are meeting there. Ambiguous sites are listed in §4 with the
question that decides each one. None of them is decided in this survey.

## Counts

| Class | Sites |
|---|---|
| PAINT | 9 |
| LIGHT | 2 |
| Ambiguous (flagged for Matt) | 9 |
| Not a colour mix / ruled out of scope | 6 |

## 1. PAINT sites

### P1 — The Kubelka–Munk core (already spectral)

`gl/pigmentKM.mjs` — `spectrumFromRgb` :108, `deriveKM` :170,
`mixtureSpectrum` :244, `mixtureReflectanceRgb` :284, `mixColorsRgb` :292,
`mixturePigmentColor` :306.

The KM engine itself (spectrum reconstruction from sRGB, K/S inversion,
mixture colour). This is the maths every later migration slice builds on;
it is not itself a call site. PAINT by construction.

### P2 — The deposited wet layer's reflectance (already spectral)

`gl/vortex.mjs` — `packPigmentDeposited`, reflectance computed at :1303
via `mixColorsRgb`.

Per cell, the reflectance of the deposited mixture at its deposited
density (finite-layer KM over the paper). Deposited material, already
mixing as pigment. PAINT, already done.

### P3 — ACCUM's absorption through the deposited layer (already spectral)

`gl/accum.mjs` — the `pigDep` term in the wet fade shader (injected at
:1142–:1151: `depRefl = texture(u_pigDep, …); rgb *= depRefl`), the pack
declared at :2466 (`pigDepTex`), uploaded and bound at :2651–:2695.

ACCUM itself is LIGHT (see L1 below) and stays untouched. This one term is
the ruled exception that already ships: light in the buffer is *absorbed
by* the deposited KM pigment layer. The deposit side is PAINT and already
spectral; the light side keeps its law. No migration owed here.

### P4 — Dish pigment exchange between bodies in contact

`engine/dishPigment.mjs` — `stepDishPigment` :148 (the symmetric RGB delta
is applied in the pair loop below it); `syncDishPigment` :129 re-seeds the
working copy on a palette re-deal.

On sustained contact each body's colour closes a fraction of the gap to
its partner's — the module's own law calls the working copy *pigment*
("the trade moves the engine's one pigment working copy", header :14–:20).
Two deposited materials meeting on a body is the textbook PAINT case.
Today the trade is a plain RGB lerp toward the partner, not KM — a
migration candidate for a later phase, not for the proof slice (the sim
carries determinism/behaviour pins, so it is the heaviest PAINT site to
move).

### P5 — The #287 leak: drift toward the neighbourhood average

`engine/particles.js` — neighbour pigment accumulators at :1592 and
:1650–:1656, the drift applied at :1680–:1688
(`LEAKRGB[…] += (leakR / cohCount − LEAKRGB[…]) * kk`).

This is the other writer of the same `leakRgb` working copy P4 trades
(dishPigment's header names it: "#287's leak drifts it toward the
neighbourhood average"). An agent's pigment drifts toward the average
pigment of its neighbours. PAINT, RGB-average today; same migration
family as P4 and should move with it, never separately — one working
copy, one law.

### P6 — GROUND lean: a mark's colour mixes toward the ground tile

`engine/kernel/color/index.js` — `applyLean` :75 (per-channel RGB lerp,
:84–:86). Reached by every mark standing on a pattern ground, and by
creatures and beasts through `engine/groundTreatment.mjs` `recolor`
(:42–:46; the SNAP branch beside it takes the tile colour exactly —
replacement, not a mix, and not counted as a site).

A mark's pigment blends with the pigment of the ground it stands on —
two materials meeting at a place. PAINT, RGB lerp today. **This is the
proof-slice site; see §3.**

### P7 — Dish creature: the slime dries toward the ink

`engine/dishCreature.js` — `mixHex` :210; call sites :665 (body) and
:712 (limbs): `mixHex(wet, ink, pinDryT)` — "the band dries the slime
toward the ink".

Wet slime colour (itself a ground-treatment recolour of the base) mixes
toward the palette ink as the band dims. Wet material meeting ink on one
body: PAINT, RGB lerp today.

### P8 — The wet over-composite: two deposits blend while wet

`gl/accum.mjs` — `OVER_WET_FS` :1154, the mix at :1165
(`pigment = (sc * s.a + dc * d.a) / max(s.a + d.a, …)`), with its CPU
mirror at :2054–:2057.

The shader's own header (:1151) says it plainly: "cheap pigment mix. Not
Kubelka-Munk. While the wet mask is up, two deposits blend toward their
concentration average instead of stacking toward white." Two deposits
meeting in the wet field: PAINT, concentration-average today. (The dry
`OVER_FS` source-over beside it is ordinary compositing, not a mix site.)

### P9 — The Riso finish: PAINT material, ruled multiply — not spectral

`engine/risoFinish.mjs` — the law and CPU reference (`applyRisoFinish`,
the straight-space multiply at :76–:83); GPU mirror `RISO_GLSL` in the
same file, registered as the FX kind in `fx/fxFilters.js` :316–:323 and
`gl/effects/fxShaders.mjs` :466; SVG/stills mirror `buildRiso` in
`fx/fxFilters.js` (:1051, `feBlend mode: 'multiply'`).

Ink on paper, multiplying where the two misregistered passes overlap —
material, so PAINT by family. But L1 (2026-12-09) rules it stays plain
multiply and the finish stands as built. It is listed here so the census
is complete and PG3 can declare it; it is **excluded from KM migration**
by ruling, not by this survey's judgement.

## 2. LIGHT sites

### L1 — ACCUM trails, glow, bloom

`gl/accum.mjs` — the additive feedback itself (header :27: taps hold past
frames, additive ghosts), mip-chain bloom (:52–:55: "accum.rgb +=
bloomAmount * mipGlow"), and the audio→glow note at :532 ("bloom is an
additive per-frame feedback").

Ruled LIGHT (Q1): exposure semantics — photons add toward white, never
toward green. Never touched by any pigment phase; PG2 pins this path
byte-identical.

### L2 — The palette MIX frame dissolve

`gl/paletteMix.mjs` — `createPaletteMix` (the two-deck dissolve state
machine; header :1–:12 explains why: token blending would need an atlas
rebake every frame, so the outgoing *frame* is snapshotted and the
composite shader dissolves between two finished frames).

What mixes here is two rendered pictures, pixel by pixel — light, not
material. The colour tokens themselves never blend in this module. LIGHT
(frame-level), out of migration scope. (Whether the *token* crossfades
that other modules run are paint is a separate question — see A1–A3.)

## 3. The proof-slice site (for PG2): P6, `applyLean`

**Named site: `engine/kernel/color/index.js` `applyLean` :75.**

Reasoning:

1. **It is unambiguously two materials meeting.** A mark's colour mixes
   toward the colour of the ground tile it stands on, by the GROUND lean
   dial. No temporal-crossfade reading, no single-material-shading
   reading — the two candidate defences that make A1–A5 ambiguous do not
   exist here.
2. **It is one pure function.** `(color, groundHex, lean) → hex`, no
   state, no RNG, no GL. PG1's `mixPaint(a, b, t, strength)` drops into
   exactly this shape; the before/after is one function swapped, not a
   pipeline re-plumbed.
3. **It is stage-visible at scale.** The lean reaches every mark on a
   pattern ground and, through `groundTreatment`, creatures and beasts —
   a before/after pair on one stage is easy to capture and easy to read:
   a blue mark leaning halfway into a yellow ground reads olive under
   the RGB lerp and green under KM, which is the program's reference
   test (blue `#002185` + yellow `#FCD200` → green, per the parent
   spec).
4. **Its zero is already a contract.** `lean = 0` returns the input
   string untouched, byte-identical (the function's own header) — so the
   slice inherits a standing byte-identity discipline instead of
   inventing one, and the LIGHT pin PG2 owes is unaffected (this path
   never touches ACCUM, glow, or bloom).
5. **The ruled first target could not be found, and this is the closest
   lawful stand-in.** The parent spec's build shape names "the Canon ink
   blend" as the proof slice, but the premise check in the loot-gaps
   spec §2 already established that no such colour site exists in the
   repo: the Canon BLEND at `data/canon/response.js` :87–:119 blends
   *kineme amounts* (`breath`, `drift` — see X3 below), not colour. P6
   is the smallest site that carries the same shape the spec wanted —
   one blend, already ruled as a dial (the lean), with a screenshot
   acceptance that reads at a glance.

Runner-up, recorded so the choice is auditable: P7 (`dishCreature`
`mixHex`) is equally pure and equally PAINT, but the slime is one
creature family on dish stages only; P6's proof reads on any stage with
a ground.

## 4. Ambiguous sites — flagged for Matt, none decided here

### A1 — WASH palette adoption: `gl/tintWash.mjs` `lerpHex` :91

Call sites: background :234, per-item colour/accent :267–:268. On a
palette change each item's colour lerps from the old palette to the new
over the MIX time. The module's own metaphor is soaking ("WASH soaks
color through the marks", header :4–:5).

**The question:** during the wash, do the old ink and the new ink
*co-exist in the mark* (two paints meeting → PAINT, and the mid-wash
colour should go green, not olive), or is the wash a *substitution over
time* — one ink replacing another, where the intermediate frame is a
transition artefact, not a mixture (→ leave the lerp)?

### A2 — INJECT dye propagation: `gl/tintInject.mjs` `lerpHexRaw` :92, `lerpHex` :106

Call sites: field background :220, per-agent colour/accent :252–:253.
Same shape as A1 with a dye metaphor ("the field dyes first, agents
catch up", header :2–:8). **Same question as A1** — the two should be
answered together; answering them differently would need a reason.

### A3 — Voice-state crossfade: `data/voices.js` `lerpHex` :743

`blendVoiceStates`: palette `bg` :793, `ink` :794, and every swatch
:777–:780 crossfade colour-by-colour when voices blend. **Same question
as A1**, third instance: a voice crossfade is a palette crossfade wearing
a persona's name.

### A4 — The wash body ramp: `engine/washBody.mjs` `mixHex` :163, `washShade` (GLSL) :144–:146

A wash-flagged glyph's ink channel is painted as a ramp between the
item's own accent (top) and ink (bottom): `mix(accent, ink, …)` per
fragment; the stills path bakes the same mix into SVG stops (:195).

**The question:** is this two paints meeting, or one mark's authored
shading? The `assets/gradient.js` ruling (2026-12-07) says an authored
ink→accent ramp inside one asset is *not* paint — but that ramp is baked
per-asset by its author, while this ramp is applied by a *material*
system (the wash body) to any glyph it flags. Does the gradient ruling
cover it, or does the wash's material claim override?

### A5 — The plate ramp: `engine/plateBody.mjs` `plateRampAt` :130

`inkMix: lerp(mixOf(a), mixOf(b), f)` — the same accent↔ink stop
interpolation as A4, in radial form for plate-flagged glyphs.
**Same question as A4**; the two are one family and should be answered
together.

### A6 — The quad shader's two-channel tint composite: `gl/shaders.mjs` :467

`color = inkA * v_ink + accA * v_accent + vec3(t.b)` — every mark on the
stage is resolved from its atlas ink and accent channels by *addition*,
plus the related `specColour` move of ink toward accent at :317 and
:918 (`mix(v_ink, v_accent, …)`).

This is the most fundamental colour combination in the instrument, and
the survey flags it rather than classifying it: the channels are a
mask decomposition of one mark (like the gradient ramp, arguably one
material), yet where ink and accent coverage overlap in a texel, two
palette colours genuinely combine — additively, today.

**The question:** when a mark's ink and accent overlap, are they two
paints meeting (→ the composite should be spectral, an enormous change),
or is the two-channel mask one material's encoding, whose resolution is
compositing, not mixing (→ untouched)? This survey recommends Matt rule
on this one explicitly before any PG4 list is drawn from §1 — it is the
only ambiguous site whose "PAINT" answer would re-scope the program.

### A7 — Layer blend modes: `gl/shaders.mjs` `blendF` :1019, modes from `data/layout-modes.js` `BLEND_MODES` :101

The composite shader's CSS-style blend set (multiply :1020, screen
:1021, overlay, darken, lighten, dodge, burn, hard/soft-light,
difference, exclusion, hue, saturation, color, luminosity), chosen per
layer by the performer.

**The question:** the set mixes light-like modes (screen adds toward
white) with ink-like modes (multiply) behind one per-layer switch. Is a
layer set to *multiply* an ink overprint (PAINT family — noting L1
already keeps the ruled overprint systems at plain multiply, so even a
PAINT answer may change nothing), or is the whole blend set compositing
vocabulary that the pigment law never reaches?

### A8 — The coalesce membrane bridge: `gl/coalesceFinish.mjs` :64

`o = vec4(mix(s.rgb, bridgeCol * bridge, wgt), bridge)` — where two dish
bodies fuse, the membrane that bridges them is tinted by the pair's
colour and mixed into the source by the membrane's alpha share.

**The question:** the bridge is new material grown between two bodies —
does its tint mix as the bodies' pigment (PAINT, kin to P4's exchange),
or is it a rendering seam whose colour is presentation, not material?

### A9 — Dish creature shading: `engine/dishCreature.js` `shade` :203

`shade(hex, f)` scales a colour toward black (f < 1) or mixes it up
toward white (f > 1, per its own comment at :202); used for the slime's
rim and core (:686, :688, :739, :741).

**The question:** shading one material toward black reads as the same
material in shadow (not a mix), but mixing toward white is literally
blending in a second pigment (white). Is `shade` one material's shading
(out of scope, like the gradient ramp), or is the f > 1 half a
white-pigment mix that belongs to the PAINT family?

## 5. Not a colour mix — checked and ruled out of scope

- **X1 — `assets/gradient.js`** (`gradientDefs` :62, `applyGradient`
  :88). The authored ink→accent ramp inside a single asset. **Ruled NOT
  paint by Matt, 2026-12-07.** Untouched; listed so no later phase
  re-opens it.
- **X2 — Gradient map** (`fx/gradientMap.mjs`: stop interpolation
  `sampleGradient` :153, CPU reference `applyGradientMap` :172; shader
  mirror in `gl/effects/fxShaders.mjs` :871). A per-tone *recolour*: a
  pixel's luminance selects a new colour; no two colours meet. The
  module already declares exactly this under the spectral law in its
  own header (:9–:13). Neither PAINT nor LIGHT — out of scope.
- **X3 — Canon BLEND** (`data/canon/response.js` :87–:119,
  `RESPONSE_BLEND_PULL` :93). Blends *kineme amounts* (`breath`,
  `drift`) partway toward a style's amounts. No colour is involved.
  Cited because the parent spec's original proof-slice wording ("the
  Canon ink blend") points here and there is no colour site at this
  address — see §3, point 5.
- **X4 — Single-colour transforms** (checked, none mixes two colours):
  `engine/fieldMap.mjs` `saturateHex` :163 (one colour's saturation
  moves toward a target), `gl/wetLook.mjs` `shadeWetPixel` :135 (wet
  shading multiplies one colour), `engine/engraveBody.mjs` (a multiply
  factor darkens one body's own ink, :147). Transforms of a single
  colour, not meetings of two.
- **X5 — Numeric and kineme blending** (checked, not colour):
  `engine/castLive.js`, `engine/kernel/itemMorph.mjs`,
  `hooks/useMorphEvolve.js` and the many scalar `lerp`s across the tree
  interpolate positions, scales, amounts and parameters. The word
  "blend" in `engine/gaitBlend.js`, `engine/creaturePose.js`
  (`POSE_BLEND`) and `curator/mindFace.js` likewise names motion/state
  blending. None touches a colour.
- **X6 — Quantizing mixes inside FX** (`gl/effects/fxShaders.mjs` :356,
  :426): dither/stipple mix the frame with *its own quantized self* by
  the effect amount — one colour, two precisions. Not a colour mix.

## 6. What this survey hands forward

- **PG1** builds `mixPaint` + `PIGMENT_STRENGTH` against the KM core
  (P1) — no site in §1 blocks it.
- **PG2** runs at the named proof site, P6 (`applyLean`), at the style's
  strength, with the LIGHT path (L1) pinned byte-identical.
- **PG3** declares per system: PAINT — the wet field (P2, P3, P8), dish
  pigment (P4, P5), ground lean (P6), dish creature drying (P7);
  multiply-not-spectral — Riso (P9); LIGHT — ACCUM (L1) and the frame
  dissolve (L2). The ambiguous sites (§4) get declarations only after
  Matt answers their questions.
- **PG4**'s candidate list, in the order this survey would take them:
  P7 (small, pure), P4+P5 together (one working copy), P8 (shader +
  CPU mirror). P2/P3 are already spectral and need no migration.
