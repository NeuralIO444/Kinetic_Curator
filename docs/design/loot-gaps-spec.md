# Loot gaps: the parked and part-built loot issues, phased (2026-12-09)

Status: **spec**, 2026-12-09. Covers every open loot issue except the teamLab epic (`teamlab-spec.md`): #2361 spectral pigment, #2362 persona heads, #2408 trend family (#2412, #2413, #2415, #2417), #2466 Slicer. #2414 (bloom) folded into the teamLab slice and is corrected here. Nothing is built by this document. Matt queues the phase issues himself (`queue:todo` + a model label).

## 0. Where the specs live, and what I could not read

Most of these issues went through question-by-question spec sessions (2026-11-18 and 2026-11-29). The rulings sit in the issue comment threads. The spec documents those comments point to are **not in this repo**:

- `goals/kinetic-curator-generative-art-instrument/files/design/trend-gaps-spec-2026-11-29.md` (#2412–#2417)
- `.../slicer-spec-2026-11-29.md` (#2466)
- `.../per-persona-heads-spec-2026-11-29.md` (#2362)
- the coordinator's pigment blend-site survey and `kc1-open-questions.md` (#2361; it numbers at least 12 sites)

This spec is built from the comment threads and from a code survey of `main` @ `cfe20b9`. Where a spec doc may say more than the comments, I do not know. The rulings are now copied here so they live beside the code.

## 1. Rulings made on 2026-12-09 (this pass)

| # | Question | Ruling |
|---|---|---|
| L1 | Overprint (#2415 multiply) vs pigment (#2361 KM) | **Multiply.** An overprint Look uses plain GL multiply per #2415. Spectral Kubelka–Munk governs dish deposits and ink blends only. The Riso finish (#2008) stays as built. |
| L2 | Bloom: #2414 vs teamLab "bright core" | **#2414 governs**: own pass, halo untouched, full chroma never white by construction, chroma-gated sources, no chroma dial. Core brightness comes from intensity at full chroma. TL2.1 (#2736) and `teamlab-spec.md` §3/§11 are corrected. |
| L3 | Drip direction (#2412) | **Canvas down by default, with an optional per-Look angle constant.** No new global gravity. (No gravity direction exists in the stage; only a `wind` strength.) |
| L4 | Slicer starter presets (#2466 Q5) | **Matt sends the settings; they are recorded as named presets with the session noted.** No invented presets. |

## 2. #2361 Spectral pigment mixing

**Rulings carried (2026-11-18):** PAINT mixes spectrally, LIGHT adds as light, declared per system in the strata record, never a global switch. ACCUM trails, glow and bloom are LIGHT and are never touched. Old takes **re-blend** (no per-take versioning, **no `PERFORMANCE_VERSION` bump for colour**). Pigment strength is a per-style named constant `PIGMENT_STRENGTH`, house default **1.0**; styles override downward; Mind/MegaMind propose through the constants, never silently edit. Mixing happens before the ACES tone map. Site 12 (`assets/gradient.js`, the authored ink→accent ramp) is **not paint**: leave it (2026-12-07).

**Premise check (code, verified):**
- KM maths already ships. `gl/pigmentKM.mjs` (#1811: spectrum reconstruction from sRGB, K/S inversion, mixture colour) and `engine/dishPigment.mjs` (#1412: pigment exchange in the dish), and ACCUM already absorbs light through a deposited KM layer (`gl/accum.mjs` ~1132, ~1860, `pigDepTex` ~2466). **WET deposits already blend as pigment**, so the ruled order ink → Riso → WET is already partly done: only the *ink* side and the declarations are missing.
- **`PIGMENT_STRENGTH` does not exist** anywhere in `app/src`.
- The ruled "proof slice: the Canon ink blend" cannot be identified in the repo. The Canon BLEND at `data/canon/response.js:87-119` blends *kineme amounts* (`breath`, `drift`), not colour. Colour lerps I found: `gl/tintWash.mjs` `lerpHex` :91 (WASH palette adoption), `gl/tintInject.mjs`, `engine/washBody.mjs`, `engine/dishCreature.js`, `data/voices.js`. Which one the proof slice targets is **unknown**, so PG0 re-derives the survey in-repo.
- Riso overprint is a stage-wide multiply finish (`engine/risoFinish.mjs`, #2008). Under L1 it stays multiply.
- Whether `pigmentKM` reproduces the reference pair (blue `#002185` + yellow `#FCD200` at equal factors → green `#3D933E`) is **untested by me**; PG1 checks it.

**Phases:**
- **PG0** (sonnet, docs): commit the colour-mix survey as `docs/design/pigment-survey.md`: every site where KC-1 mixes colour, classified PAINT / LIGHT / ambiguous, with file:line. Ambiguous sites are listed for Matt; none is silently decided. Names the proof-slice site.
- **PG1** (sonnet): `PIGMENT_STRENGTH` (1.0) in one constants place; a per-style downward-override table; a pure `mixPaint(a, b, t, strength)` over `pigmentKM`. Selfcheck pins the reference pair and records the delta if `pigmentKM` differs from the reference.
- **PG2** (opus): the proof slice at the PG0 site, at the style's strength. Acceptance: a before/after pair on one stage, blue over yellow reads green not olive; a selfcheck pins the LIGHT systems (ACCUM, glow, bloom) byte-identical before/after. Goldens are regenerated deliberately (REBLEND is ruled); never weakened to pass.
- **PG3** (sonnet): declare PAINT / LIGHT per system in the strata record (data) and pin it with a selfcheck. WET is declared PAINT; Riso overprint is declared **multiply, not spectral** (L1).
- **PG4** (opus, one PR per site): migrate remaining PAINT sites from PG0's list. Filed after PG0 names them.

**Risks:** REBLEND changes golden hashes for takes touching those sites; iPad frame budget (precompute reflectance per palette, LUT rounding under the 10% parity bar); the survey is not in the repo.

## 3. #2412 Drip

**Rulings (2026-11-29, + L3):** the mark stays whole; its run is deposited as a drip trail **in ACCUM** (no mark deformation). The Look arms it (scanography precedent); wetness is the rate inside an armed Look and never arms an unarmed Look. **Drip stands down under scanography.** Carried defaults: trails run along the drip direction (L3); a trail is ordinary ACCUM content and fades on ACCUM's fade; deposits are deterministic sim events (no new input stream); the mark rig is untouched.

**Premise check:** no drip deposit exists. `gl/itemDistort.mjs` has a `melt` axis (#2010 P3, per-glyph column drip in `QUAD_FS`): a *different* mechanism, a deformation inside one quad, and out of scope here by ruling; do not duplicate or conflict with it for poem type. The scanography arming pattern is the model (`gl/scanography.mjs` header; Look params carried only by arming Looks; `liveLoop.mjs` stands ACCUM down). ACCUM is fed by the rendered frame (`gl/accum.mjs`); how a deposit is injected into that feed is **not yet surveyed**.

**Phases:**
- **DR1** (sonnet): pure drip emitter: seeded drip sites on a mark's lower edge, rate from wetness inside an armed Look, capped, deterministic. Selfchecks: unarmed Look emits nothing; scanography armed emits nothing.
- **DR2** (opus; one-writer files if touched): inject the deposits into the ACCUM feed so they fade on ACCUM's fade; per-Look constants `dripAngle` (default canvas down) and the arming record, following the scanography param pattern (no defaults in `layout-modes.js`). Capture: the acidwave build (`neon-brood`) before/after.
- **DR3** (sonnet): the loot law: Canon record, TASTE visibility (batched into the next feature-version bump, not its own), and the Look that arms it.

**Overlap:** teamLab TL4 trails are a per-citizen vector line; drip is an ACCUM field deposit. They are different mechanisms and both can run.

## 4. #2413 Chrome fill

**Rulings (2026-11-29):** the ramp runs through the **Look's own palette stops** (no fixed silver, no new per-Look ramp to author). A **hard horizon band** (compressed dark–bright–dark with a sharp line); band position is a per-Look constant. Chrome is a fill type assigned by the Look wherever fills are assigned (per pool/role); it composes with glass as assigned; it is a render property in the scene contract and replays exactly.

**Premise check:** there is no chrome and no fill vocabulary beyond (a) the atlas R/G ink/accent mask and (b) `gradient` (`assets/gradient.js`: two stops, **palette slots only**, baked into the mask, free per frame). A dark–bright–dark band with a hard horizon **cannot** ride a two-stop mask. The per-instance `glass` flag (`a_glass`, `gl/sceneContract.js` ~205–213, selects a shader treatment) is the precedent for a shader-side fill. Look-side assignment by asset tag already exists (#2416, PR #2705: `data/assetDescriptor.js`, `panels/assetPoolLogic.mjs`).

**Phases:**
- **CH1** (opus): a shader-side `chrome` per-instance flag modelled on `a_glass`: ramp from the Look's palette stops, hard horizon band from mark-local y, `chromeHorizon` per-Look constant. A mark without the flag is byte-identical.
- **CH2** (sonnet): Look assignment through the #2416 tag binding (per pool/role), contract field, take replay.
- **CH3** (sonnet): the loot law (Canon record; TASTE visibility batched) and the Y2K proof: Look `circuit` with chrome vs the 2026-11-18 proof (`docs/research/trend-experiment-2408/proofs/02-y2k-futurism.png`).

**Risk:** the horizon needs mark-local coordinates in the quad shader; builder confirms they exist there before CH1.

## 5. #2415 Flat overprint

**Rulings (2026-11-29, + L1):** a **per-Look** content-layer overlap mode (`alpha` as today, or `overprint`). **True multiply**: crossings darken and hue-mix, black prints full, **white ink prints nothing** (ruled knowingly: pale marks show only where they cross nothing; over dark ink they darken). Governs the content layer only; patterns/glyphs below and FX above keep their behaviour; composites **upstream of ACCUM**; the ground is the base the first ink prints on; deterministic.

**Premise check:** `gl/renderer.mjs` already composites per-layer blend modes including multiply (`blendIdFor`, `composite`, ~2018–2088; `gl/shaders.mjs:22,1020`). That is *between layers*. Marks *inside* a layer draw through `drawInstances` with alpha blending, so overprint is a change to the instanced content draw (a multiply blend function on the premultiplied target, or an isolated pass): **not surveyed to the line**. The Riso finish (#2008) is a different thing (a stage-wide misregistered finish over the finished frame); name the new field `overlapMode` and never call it Riso. **Limit to record:** multiply over a dark ground is invisible, so overprint Looks need a light/paper ground.

**Phases:**
- **OV1** (opus, one-writer files if touched): `overlapMode` Look field; multiply in the content instance draw when `overprint`. Selfchecks: default `alpha` byte-identical; overprint white prints nothing, black prints full, a red/blue crossing darkens.
- **OV2** (sonnet): a Look arming it plus the Neo-Brutalism proof build (`transit` palette, red/navy/black/paper, alpha 100%, no FX) against `proofs/07-neo-brutalism.png`.
- **OV3** (sonnet): the loot law (Canon record; TASTE visibility batched).

## 6. #2417 Scene and figure families

**Rulings (2026-11-29):** scene elements (arch, horizon, sun, perspective pieces) are **ordinary dealt marks**; the scene emerges from composition; no scene-ground kind. Figures are **graphic**: flat, poster-style, the library's own language; the cartoon reference translated, not copied (consistent with the creature law: graphic, not creatureoid, more layout than creature). **Ember drafts; Matt curates**: nothing enters the dealable pool without his keep/cut at asset level. `pxg_arch` stays benched under the type law; the scene family gets its own arch. Families register in the taxonomy so pool weights and #2416 colour bindings can address them; the deal itself does not change.

**Premise check:** `FAMILIES` is a closed list of 12 (`data/assetStyle.js:214-227`). `FAMILY_BY_PREFIX` maps prefix `scn` to `experimental` (:238-241), but a quick grep found **no `scn_` asset ids**, so the prefix is unused. No figure/character assets exist. Undealt-until-kept needs an existing mechanism (`state/rollPool.mjs` `NEVER_DEALT`, named in `data/chapters.js`); not read in full.

**Phases:**
- **FM1** (sonnet): register two families, `scene` and `figure`, in `FAMILIES`, `FAMILY_BY_PREFIX` (re-point the unused `scn`; add `fig`), `ASSET_CATEGORIES.md` and the census. Selfcheck: while the families are empty the deal and every golden are byte-identical.
- **FM2** (opus, Ember): scene family draft batch, held undealt behind the `NEVER_DEALT` mechanism. A contact sheet goes to Matt.
- **FM3** (opus, Ember): figure family draft batch, same shelf and rules.
- **FM4** (Matt, then sonnet): Matt's keep/cut pass; kept assets flip to dealable; redo the Synthwave and Vector-Surrealism proofs (`proofs/09`, `proofs/10`).

## 7. #2466 Slicer

**Built:** `fx/slicer.mjs` + FX_SLICE (PR #2701, audio first); KINETIC can deal it (PR #2706; `slice` is in `FX_MENU_KINDS`); Canon kinds on file (PR #2726); TASTE FX-kind features are PR #2727, **not merged** at `cfe20b9`.

**Rulings carried (2026-11-29 / 12-08):** one shipping law for new effects and Looks (named starter presets from real experiments, no backfill; the effect works with its presets deleted); the standard driver set, **audio first** (heat and persona drivers bind only when those signals exist); per-Look orientation, count and offset range; relax law; offset continuous, reorder peak-gated and Look-armed. Loot law (2026-12-08): dealt, reachable by CURATOR/personas, in Canon, visible to TASTE; the CURATOR swap (#2707) waits on the retrain.

**Open defect (2026-12-08, Ember's trace):** with audio ON and slices/range HIGH the running app shows no movement. Resolver and contract halves are proven; **not proven:** the pass rendered at `level > 0` through the real compositor, and a real session's drive level. Decisive field test (a Matt action): audio OFF + BEAT metro ON.

**Phases:**
- **SL1** (sonnet): an e2e/selfcheck that renders the slice pass at `level > 0` through the real wrap (clears or convicts "an unseen renderer seam").
- **SL2** (sonnet): a drive readout on the effect's tile so starved is distinguishable from broken (coordinate with the instrumentation epic #2703).
- **SL3** (sonnet): the preset record shape in the effect's own definition (named, with the session noted, deletable). **Values wait on Matt (L4).** Scaffold and selfcheck first.

## 8. #2362 and #2408: status only

- **#2362** (per-persona heads): slices 1–5 merged (PRs #2654, #2672, #2696, #2697, #2714, probe #2699). The attributed action record, gate-closed head rails, stage-context record, ruling join, and the end-to-end adjust chain are in. **Binding the ranker waits for a candidate-generating surface** (persona-interface program #2461), ruled 2026-12-09. No new phases.
- **#2408** (ten trends): umbrella. 1 covered, 8 mostly, 1 partial. Gap issues: #2412 (drip), #2413 (chrome), #2414 (bloom → TL2.1), #2415 (overprint), #2416 (**closed**, PR #2705), #2417 (families). teamLab palettes are reference material for the trend Looks.
- **#2180** (Full WebGL program) is a program with its own workstreams, not a thin loot spec, and is left alone.

## 9. Conventions for every phase issue

One PR; CI green; a selfcheck per behaviour; staging report in `docs/staging/<branch-slug>.md`; taste values are modest defaults listed as **Choices for Matt**; builder and QA are different models; new gates get a `projectDocument.js` scene/rig row; "off" is an early return to the legacy path; golden hashes are never weakened; loot law applies to every new kind (KINETIC, CURATOR/personas, Canon, TASTE).

## 10. Phase issues

| Parent | Phases |
|---|---|
| #2361 pigment | PG0 #2760 · PG1 #2761 · PG2 #2762 · PG3 #2763 (PG4 filed after PG0) |
| #2412 drip | DR1 #2764 · DR2 #2765 · DR3 #2766 |
| #2413 chrome | CH1 #2767 · CH2 #2768 · CH3 #2769 |
| #2415 overprint | OV1 #2770 · OV2 #2771 · OV3 #2772 |
| #2417 families | FM1 #2773 · FM2 #2774 · FM3 #2775 · FM4 #2776 |
| #2466 Slicer | SL1 #2777 · SL2 #2778 · SL3 #2779 |
| #2414 bloom | folded into teamLab TL2.1 #2736 (corrected, §1 L2) |
