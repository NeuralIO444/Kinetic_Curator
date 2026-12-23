---
persona: taste
file: taste
source: app/src/curator/tasteFeatures.js (extractFeatures — every range below is read from that file); app/src/curator/personaTastes.js (the weights live there)
checked: 2026-12-23
---

# TASTE — the 19 features, in plain words

> TASTE has no taste of its own; it is the measure the tastes are written in. This shelf is the measure explained: each of the 19 features `extractFeatures` reads off a candidate's parameters, what it actually counts, and the range it is scaled over. Every feature is normalised 0..1, computed only from values actually in the params, and never throws. Two honesty rules govern the whole list: a missing or unknown value reads **neutral 0.5, never 0** (0 would read as "absent" and lie), and **palette is deliberately not a feature** — the Curator does not randomise palette, so a palette signal would be fake (tasteFeatures.js says so in its own header).

> **Sources**

> - app/src/curator/tasteFeatures.js — the whole list, its ranges, and its two honesty rules (origin/main)
> - app/src/curator/taste.js — the scorer that consumes these features
> - app/src/personas/stock.mjs and app/src/personas/archive/davis/taste.md — the persona weights quoted as examples (origin/main)

## markDensity — how many marks
tags: marks
source: app/src/curator/tasteFeatures.js (count, 30..600)

The candidate's mark count, scaled over 30 to 600. The plainest feature: how much stuff is on the stage.

## markSize — how big the marks run
tags: marks
source: app/src/curator/tasteFeatures.js (scale range mean, 0.1..3.0)

The midpoint of the candidate's scale range. Big marks or small ones, on average.

## sizeVariety — how wide the sizes spread
tags: marks
source: app/src/curator/tasteFeatures.js (scale range span, 0.1..3.0)

The span of the scale range: a stage of one-size marks reads low; a few large among many small reads high. DAVIS's taste entry "big beside small" is written against this number.

## rotationSpread — how far the marks turn
tags: marks, motion
source: app/src/curator/tasteFeatures.js (rotate range span, −180..180)

The span of the rotation range. Aligned marks read low; marks turned every which way read high.

## opacity — how solid the marks are
tags: marks, looks
source: app/src/curator/tasteFeatures.js (alpha range mean, 10..100)

The midpoint of the alpha range: ghosted marks or solid ones.

## opacityVariety — how much the solidity varies
tags: marks, looks
source: app/src/curator/tasteFeatures.js (alpha range span, 10..100)

The span of the alpha range: some marks faint, some full, reads high.

## disorder — how far marks stray from their places
tags: marks, motion
source: app/src/curator/tasteFeatures.js (mean of jitter 0..150 and displacement 0..150)

The average of two stray-distances: jitter and displacement. DAVIS's strongest avoid (disorder −0.8 in his vector) is this number; his shelf calls its high end "noise with nobody in it."

## coverage — how much of the stage is claimed
tags: marks
source: app/src/curator/tasteFeatures.js (density, 20..120)

The candidate's density setting, scaled 20 to 120: how much of the frame the deal intends to fill. STOCK's strongest avoid (coverage −0.6) is this number — his deep negative space is measured here.

## depth — how many layers deep the stage goes
tags: marks, layout
source: app/src/curator/tasteFeatures.js (zTiers, 1..10)

The number of depth tiers, 1 to 10. A flat stage reads low; a stage you can look into reads high.

## flowEnergy — how fast the field moves
tags: marks, motion
source: app/src/curator/tasteFeatures.js (noiseSpeed, 0.1..2.0)

The noise field's speed. STOCK leans toward it (0.6); it is the tempo of the weather, not its shape.

## flowWarp — how hard the field curls
tags: marks, motion
source: app/src/curator/tasteFeatures.js (noiseFreq, 0.002..0.015)

The noise field's frequency: how tightly the flow bends. STOCK's strongest love (0.7) — the nearest measured proxy for his filamentary curl [the feature reads frequency, not filament itself].

## swarmDrive — how strongly the marks flock
tags: marks, motion
source: app/src/curator/tasteFeatures.js (swarmCohesion, 0.2..4.0)

Swarm cohesion: how hard the marks hold to each other as a body.

## attractors — how much placed gravity organises the stage
tags: marks, motion
source: app/src/curator/tasteFeatures.js (gravityWells, 0.1..3.0)

The strength of the candidate's gravity wells. STOCK leans against it (−0.5): his vortices are born from instability, not gathered around wells, and this is the number that says so.

## particles — how much of the stage is particle-borne
tags: marks, motion
source: app/src/curator/tasteFeatures.js (particleCount, 50..300)

The particle count, 50 to 300. For STOCK (0.6) this is the medium itself; for a mark-based stage it reads low and that is honest.

## calm — how damped the motion is
tags: marks, quiet
source: app/src/curator/tasteFeatures.js (damping, 0.9..0.98)

Damping, over the narrow band 0.9 to 0.98: how quickly movement settles. High calm is a stage at rest; STOCK leans against it (−0.3) because his instant is the peak, not the settling.

## windPush — how hard the wind drives
tags: marks, motion
source: app/src/curator/tasteFeatures.js (wind, 0..3; #518 motion features)

One of the four motion features added under #518, read from the same keys the Motion factors drive. STOCK leans toward it (0.4).

## breathSwell — how much the stage breathes
tags: marks, motion
source: app/src/curator/tasteFeatures.js (breath, 0..1; #518)

The breath factor: a slow swell in the stage's life, 0 to 1.

## drift — how much the stage wanders over its life
tags: marks, motion
source: app/src/curator/tasteFeatures.js (lifeDrift, 0..1; #518)

Life drift: how far the stage's character travels while it stands. STOCK leans mildly toward it (0.3).

## flowRate — the wingbeat rate
tags: marks, motion
source: app/src/curator/tasteFeatures.js (flap, 0..1; #518)

Flap: the wing/tail beat rate, 0 to 1. The most creature-facing of the 19 — the measure remembering that some marks have wings.

