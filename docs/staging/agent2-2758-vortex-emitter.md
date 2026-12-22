# teamLab TL10.1 (#2758): movement makes vortices, the pure emitter

Branch `agent2/2758-vortex-emitter`, stacked on 2349b5d (TL8.2), the head of the teamLab train. It touches none of TL8.2's files. No PR, no merge. Builder: agent2 (Opus 5.5); QA must be a different model. Read on 2026-12-17: #2758 (no comments yet), spec §11, research note part C.

**Nothing is wired, so nothing on stage changes.** TL10.2 (#2759) feeds it to the wet field behind WETNESS > 0.

## What was built

`app/src/gl/handVortex.mjs`, pure. Give it the recorded hand (the pointer or camera hand) and loop time each frame. It returns no vortons, or one pair.

- **Only movement emits.** A hand that is present but still, trembling under the floor, gone, or reappearing elsewhere emits nothing.
- **A force, never a body.** It stirs circulation only, with no water and no pigment, unlike `emitFromInstances`.
- **The field's own conventions.** Each pair is + then −, square across the motion, `VORTEX_PAIR_SEP` apart, so net circulation is 0. The + vorton sits on the side `emitFromInstances` uses. Strength is `VORTEX_GAMMA_PER_SPEED` per scene unit per 60th of a second.
- **Follows recorded time, not frame rate.** At most one pair per field step (`VORTEX_DT`), each carrying the whole path walked since the last. 30, 60 and 120 fps lay the same circulation within 3 %.
- **Capped.** One pair per field step, and no pair stronger than a stroke at `SMEAR_MAX_SPEED`.
- **When the hand stops, the flow dies away** by the field's own `VORTEX_DECAY`: under 1 % of the moving flow after 10 s.

`gl/vortex.mjs` gains one export, `emitVortons(state, vortons)`, which pushes ready-made vortons into the ring. Nothing live calls it yet.

## Done when

- **A still pointer emits nothing:** A1 to A3.
- **Deterministic from recorded inputs:** C1 to C3.
- **Emission capped:** D1 to D3.

## Suites

- `handVortex` 18 checks, registered beside `vortex`.
- 18 deliberate breaks, all caught; the first run missed four, and checks were added. One was a redundant speed clamp, now removed.
- 38 related suites pass, 0 fail: every vortex, wet and governor suite plus every `scripts/*.selfcheck.mjs`.
- Lint 0 errors, the 11 baseline warnings. Format clean. Build green.
- `liveLoop.mjs`, `liveResolve.mjs`, `particles.js`: zero diff. `PERFORMANCE_VERSION` untouched, and no take keys are added.

## For TL10.2

The research note says the wet field is not a one-writer file. But `noteWetFrame` is called from `liveLoop.mjs`, and the hand has to reach it from there. So TL10.2 will most likely need a grant for one argument at that call (`liveLoop.mjs` near line 1674, `wetness: layoutParams.accumulationWetness`). The emitter then runs inside `noteWetFrame`, after `emitFromInstances`. Moving the hand is already a recorded input, so no new take key should be needed.

## Choices for Matt

1. **Floor:** 120 scene units a second. Slower than that is still.
2. **Gain:** a pair is 1.5× a mark's at the same speed, so the hand stirs harder than one mark.
3. **Gap:** a frame more than 250 ms after the last starts a new stroke instead of emitting the jump.
