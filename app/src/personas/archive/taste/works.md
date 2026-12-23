---
persona: taste
file: works
source: app/src/curator/contentFeatures.mjs (the family table is read from its header); the vocabulary files named per entry
checked: 2026-12-23
---

# TASTE — works

> TASTE makes no artworks; its works are vocabularies. Alongside the 19 stage features (the taste.md shelf in this folder), the measure carries a second batch — the **v5 content numerics**: what a scene *carries*, read as 0/1 presences over six families, each read from its own shared list, never a copy. They landed as ONE batch under Matt's ruling for #2707/#2709 — one feature-version bump for one retrain; v4 taste files read as stale and are retrained on a fresh pool. Every kind is a presence both head shapes can weigh; the one exception is a measure, noted in its entry. Persona and cost heads do not weigh content (contentFeatures.mjs keeps their side of that line), and type is never a content numeric — the poem system owns it.
>
> Count note: the six vocab lists as read today give 44 presence kinds (fx 20, pattern 7, creature 3, beast 1, math 12, trail 1) plus the beast_legs measure. A count of "42 kinds plus beast_legs" circulates in project notes [verify: which count the retrain was pinned to — the vocab lists govern].

> **Sources**

> - app/src/curator/contentFeatures.mjs — the family table, the key order, and the rules above (origin/main)
> - app/src/curator/recipeFeatures.js — the v5 batch note and the one-bump ruling (origin/main)
> - The six vocabulary files named per entry (origin/main)

## The effect kinds (fx_)
tags: marks
source: app/src/fx/fxKinds.mjs; app/src/fx/fxFilters.js (FX_EFFECT_DEFS)

Twenty effect kinds the renderer knows — rgbSplit, displace, halo, bloom, grade, gradientMap, sharpen, haze, feedbackWarp, slice, tear, grain, scanlines, dither, stipple, riso, posterize, invert, solarize, edge — read as fx_<kind>. The list is every kind the renderer knows, not only the dealt menu: a performer can add the others by hand, and a scene that carries one carries it.

## The pattern modes (pt_)
tags: marks
source: app/src/pattern/patternKinds.mjs; app/src/state/patternTrack.js (PATTERN_MODES)

Seven modes — QUILT, GLYPH, FIELD, TIDES, REWRITE, BLOCKS, PICTURE — read as pt_<MODE>. TIDES, BLOCKS, REWRITE and PICTURE are hand-only for now: parked library work, left out of the deal so existing seeded deals don't move, but a scene that carries one is measured as carrying it.

## The creature kinds (cr_)
tags: marks
source: app/src/engine/creatureKinds.mjs

Three kinds the pool can allow — moth, dish, assembled — read as cr_<kind>. What the scene's citizens are, as presences.

## The beast, and its legs (beast_)
tags: marks
source: app/src/engine/beastKinds.mjs; app/src/engine/jansenMeasures.js (MEASURE_RANGES)

One kind — strandbeest — read as beast_strandbeest, and the batch's single measure: beast_legs, the mean leg count of the standing beasts scaled over the ruled 6..12 range to 0..1. It reads 0 when no beast stands or its legs are unknown — legs are never read without a standing beast, and none are invented.

## The math ops (math_)
tags: marks
source: app/src/fx/mathKinds.mjs; app/src/fx/mathFilters.js (MATH_EFFECT_DEFS)

Twelve ops — gain, lift, contrast, saturate, threshold, quantize, knee, tempTint, vignette, channelMix, hueRotate, levelsFixed — read as math_<op>. The arithmetic a scene does to itself, counted separately from its effects.

## The trail (trail_)
tags: marks
source: app/src/engine/trailKinds.mjs (teamLab TL4.4, #2745)

One kind — line — read as trail_line when the TRAILS dial is up (> 0). It joined the same v5 batch after the batch landed (TL4.4, #2745): no v5 file had been trained yet, so the key joined v5 rather than forcing a v6. The batch's own history, recorded in recipeFeatures.js, is the precedent: a vocabulary may grow inside a version only while nothing has trained on it.

