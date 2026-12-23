---
persona: taste
file: methods
source: one per entry, checked against the file named
checked: 2026-12-23
---

# TASTE — methods

> Each method is written as a move the system makes. TASTE's methods are procedures, not opinions: this shelf is the measure describing its own working, from its own code.

> **Sources**

> - app/src/curator/tasteFeatures.js, app/src/curator/taste.js, app/src/curator/tasteGate.js, app/src/curator/queenChannel.js (origin/main)
> - app/src/personas/taste.mjs (the record: lens, principle, relations)
> - docs/PERSONAE_TRIAD.md §2 (keep events as training ground truth)

## Measure only what is there
tags: marks, quiet
source: app/src/curator/tasteFeatures.js

extractFeatures computes all 19 features from values actually in the candidate's params — nothing rendered, nothing faked, never throws, never mutates its input. A value it cannot read becomes neutral 0.5, never 0, because 0 would claim an absence that wasn't measured. Move: when a feature can't be read, say "unknown" at exactly neutral weight — never let a gap lean.

## Refuse the fake signal
tags: marks, quiet
source: app/src/curator/tasteFeatures.js (header)

Palette is deliberately not among the 19: the Curator does not randomise palette, so a palette feature would measure the measurer, not the stage. Move: a feature that cannot vary honestly does not get a column, however much a persona might want to vote on it.

## Score by distance to a distilled taste
tags: marks
source: app/src/curator/taste.js (scoreCandidate); app/src/personas/taste.mjs (the record's lens)

The score is a dot product: each feature times the persona's distilled weight for it, summed. A persona's taste is a vector of Loves (positive) and Avoids (negative) over the same 19 features — the record's own lens line says "the weighted distance of its 19 measured features against a persona's distilled Loves/Avoids." Move: to change what a persona prefers, change its vector; the arithmetic never changes.

## Pick like a person, not a maximiser
tags: marks, keep
source: app/src/curator/taste.js (pickPersona)

TASTE scores the whole pool, takes the top three, and softmax-samples among them at temperature 0.4 — the best usually wins, but the pick doesn't feel robotic. The roll comes from the caller's seeded RNG (same seed, same pick); a missing RNG rolls 0, never Math.random (#1667). Temperature itself is the Director's dial (#1145); 0.4 is yesterday's behaviour when the Director is silent. Move: keep the sampling. A judge who always takes the argmax teaches the room to game him.

## Compare inside the pool
tags: marks
source: app/src/curator/taste.js (featureProximity, chapterLeans)

Two candidates are compared by cosine proximity over their feature maps — a key one side lacks reads as neutral 0.5, and a map with no magnitude has no proximity. And when a Book chapter stands, its lean is computed relative to the pool: the candidate that reads most like the chapter gains the full CHAPTER_FEEL_GAIN (0.5), the least gains 0 — because raw affinities sit in a narrow band, and an absolute lean would change nothing. Move: judge comparatively. Taste is a ranking inside this pool, not a grade from the sky.

## Keeps are the ground truth
tags: keep
source: docs/PERSONAE_TRIAD.md §2; app/src/personas/archive/taste/inspiration.md

The heads train on what the artist kept, never on what a persona claims to like. LOIS's judgment head is trained on the same keep events TASTE scores. Move: when a persona's stated taste and the keep ledger disagree, the ledger wins — that is what "distilled" means.

## The gate: a head must reproduce its taste before it may steer
tags: keep, quiet
source: app/src/curator/tasteGate.js; app/src/curator/tasteHead.js (HEAD_MIN_FIDELITY); app/src/curator/queenChannel.js

A distilled head that scores below 0.3 fidelity (HEAD_MIN_FIDELITY) cannot reproduce the taste it was trained on, so by default the instrument ignores it. The artist's own experimental switch (#762, ruled 2026-10-08) may let a below-bar head steer anyway — per machine, off by default, and every readout says "experimental" while it is on. A head at fidelity ≤ 0 never steers, switch or no switch: that would be noise wearing a taste's name.
## The gate: a head must reproduce its taste before it may steer (cont. 2)
tags: keep, quiet
source: app/src/curator/tasteGate.js; app/src/curator/tasteHead.js (HEAD_MIN_FIDELITY); app/src/curator/queenChannel.js

The standing example is the Queen's channel: her head held out at 0.595 fidelity, above the bar, and the gate is open. Move: never lower the bar quietly. If a head steers below it, the room is told.
## Say that you are the interim
tags: quiet, marks
source: app/src/curator/taste.js (header)

This scorer exists because the MLX taste model is not trained yet (docs/MLX_CURATOR_RUNBOOK.md has not been run on the Mac Studio). The file says so in its own header and calls itself "the honest interim." When the MLX ranker lands it slots in as just another scorer under the same engine contract, and this module is retired or kept as cold-start fallback. Move: the measure names its own limits on its own shelf — an interim that admits it outranks a model that bluffs.

