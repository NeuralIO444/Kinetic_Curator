# STAGING REPORT — #2691 castLive lean pass-through

Branch `agent2/2691-cast-lean` (stacked on `agent2/2606-casting-c11`). Closes #2691.

## What changed
- `engine/castLive.js`: `castForLayer` takes `lean` (sanitized: finite, ≥ 0, junk/empty → none) and passes it to `castStage`'s `lean`. It joins the cast signature only when non-empty, so older stamps still match.
- `gl/liveResolve.mjs`: passes `input.castLean`.
- `gl/liveLoop.mjs`: stamps `castLean = heroStyleWeights(castForChapter(chapter), voiceStyles(activeVoice))` only while CAST is on and something leans, so a take records the weights.
- New suite `src/engine/castLean.selfcheck.mjs` (4 checks), registered.

## Verified
- Fixed-seed: over 300 deals, a weighted style is picked more often than unweighted; tally exact on rerun.
- No / empty / junk / even lean = pick as before. Held cast re-deals when lean moves; matching stamp replays verbatim.
- castLive, castStage, castTake suites green; lint 0 errors; format clean; full selfcheck exit=0. CAST off unchanged; golden hash not re-blessed.

## Choices for Matt
1. Lean applies only to tiles with their own `style` field (constructs). Creatures/beasts take style from `assetStyle()`, which `castStage` does not read, so they are unaffected. Out of #2691's scope; suggest a follow-up.
2. Lean is a recorded input (`castLean`), so takes replay the weights they were dealt with.
