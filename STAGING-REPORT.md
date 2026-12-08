# Casting C6 (#2601) — stamp the cast in the take; replay from the stamp

Branch `agent2/2601-casting-c6`, stacked on `agent2/2600-casting-c5` (PR #2684).

## What changed
- `castLive.js`: `castForLayer` takes `stamp` (`{ sig, cast }`). A stamp whose signature equals the one the inputs give is read verbatim (through `sanitizeCast`) and not re-derived. Any other stamp is ignored and the cast is derived as before.
- `liveResolve.mjs`: reads `input.casts[layer.id]`; publishes the casts it stood on (`getLastCasts()`).
- `liveLoop.mjs`: stamps the last resolve's casts on the next input as `casts`, only while CAST is on. The recorder stores the whole resolver input, so the take carries the stamp with no recorder change.
- New selfcheck `liveResolve.castTake` (registered in `selfcheck.manifest`).

## Verified
- Record → replay is frame-identical across a mid-take recast (reseed).
- A doctored stamp moves the frame (replay reads the stamp). A stale stamp is ignored.
- An older take with no stamp replays frame-identical, derived as today.
- CAST off: no `casts`, nothing published, frames equal the ungated frames. Golden placement hash not re-blessed.
- The cast is never in layout params, so never in a recipe.

## Honest caveat — one-frame lag
The stamp rides the next frame's input, so the first frame of a take and the frame of a recast derive the cast (a pure function of the inputs, so replay is identical). "Replay never re-derives" holds for every frame after those.

## Choices for Matt
1. Stamp by layer id and key it with the signature (as built), versus a single global cast stamp. The per-layer form is safe with several layers.
2. Accept the one-frame lag, versus a second resolve pass to stamp same-frame. I chose the lag: no extra cost, same frames on replay.

## Not done
No screenshots: the sandbox has no GL capture. Ember covers QA captures.
