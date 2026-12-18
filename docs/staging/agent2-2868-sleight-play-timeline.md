# #2868: Sleight moves to the play timeline. Stopped at the premise check

Branch `agent2/2868-sleight-play-timeline`, off current `origin/main` 596c6ca. The dispatch named 5867e5b, which is TL7.1; main has since gained TL7.2 (#2885). The report only, with no code. No PR, no merge. Builder: agent2 (Opus 5.5). Read on 2026-12-18: #2868 whole, with Matt's five rulings and his clarification comment.

## The premise that does not hold

**The issue says:** "Playback (`gl/playback.mjs`) has no morph at all today: recorded board changes stand up with no transition."

**On current main, playback already morphs, through the live resolver.**

- `playback.mjs` has no morph code of its own. But playback works by handing the take's recorded inputs to the loop's own resolver, one per frame (its header and `playbackStep`, through `resolveTap.withResolveTap`).
- The morph is planned inside that resolver, from recorded input only: `liveResolve.mjs` lines 2192–2245. It reads `nowMs = input.loopTimeMs`, `input.mixSeconds`, `input.beatMs`, the item signature `e.morphSig` and the seed `e.morphSeed`.
- So any take whose live performance morphed re-performs that morph on playback, frame for frame.

**Measured on a take recorded the way today's loop records** (motion law 1 stamped, MIX 1.5 s and beat in the input), with one board change (seed 1234 → 5678 at frame 120), played through the real `startPlayback` / `playbackStep` seam:

| comparison                                                                          | frames that differ                          |
| ----------------------------------------------------------------------------------- | ------------------------------------------- |
| live, MIX 1.5 s, against the same performance with no morph possible (law 0, MIX 0) | 89                                          |
| playback of that take, against playback of the no-morph take                        | 89: frames 120–208, exactly 1.5 s at 60 fps |

`verifyPerformance` passes on it.

**The two real takes in the repo (`app/src/gl/fixtures/`):**

| take                    | law        | MIX    | board changes              | transitions on playback |
| ----------------------- | ---------- | ------ | -------------------------- | ----------------------- |
| `replayGate.kcperf`     | none (= 0) | absent | 3 (frames 900, 2000, 3001) | 0, as live              |
| `creatureRepipe.kcperf` | none (= 0) | absent | 0                          | 0                       |

Both verify against their live-recorded checkpoints (61 and 16). `replayGate` is the only kind of take where the claim holds: no MIX and law 0, so the morph never ran live either. Every take recorded under law 1 (since TL1.2) morphs on every board change, because v1 floors the MIX at max(1 beat, 0.75 s). Those takes replay their morphs.

## Why that blocks the build as dispatched

1. **Ruling 1 would take the morph out of playback too.** "liveResolve stops planning morphs for board changes" removes it from the one resolver that both live and playback run. A playback-side planner in `playback.mjs` then has no morph to replace. Unless the resolver can tell the two apart, live and playback cannot differ, and that needs `liveResolve.mjs`.
2. **Old takes would fail verification.** Every law-1 take's checkpoint hashes include its live morphs. If the resolver stops morphing, `verifyPerformance` fails on all of them, and they replay differently from how they were recorded. The way the repo has handled this before (TL1.2) is a motion-law version: the resolver keeps today's morph for takes stamped law 0 or 1, and a new law 2 means a plain live stage. `PERFORMANCE_VERSION` stays as is.
3. **The old-take acceptance line reads differently.** "Takes recorded before this change … gain transitions too": law-1 takes already carry their recorded transitions, and only law-0, MIX-absent takes like `replayGate` would gain any. So the real question is whether a playback MIX re-times the morphs a law-1 take already recorded, or replaces them.

## The fenced sites a build would need (for a grant once ruled)

**`app/src/gl/liveResolve.mjs`**

- Lines 2192–2245, the board-change morph: `morphState.set(... planMorph(prevShown.items, e.items, e.morphSeed, input.stateWave ...))` and the `blendItems` read after it. It needs a branch: plan the live morph only under the take's old law, or when the input says it is playback. Under a plain live law it plans nothing.
- Line 2198, `mixSeconds = lawMixSeconds(law, input.mixSeconds, input.beatMs)`: in playback the MIX would come from the playback MIX, not the recorded one (ruling 3).
- Lines 2264–2320, the review morph (`planMorphByKey`, `input.reviewMorph`). It is a second item-level transition the issue's audit does not mention. **It needs a ruling:** does it stay live?

**`app/src/gl/liveLoop.mjs`**

- Lines 1870–1885, the pixel dissolve. It exists, but since #278 only a manual MIX scrub reads it: `mix: !(s.voiceMix && !s.voiceMix.auto) ? ... : ...`. Making it the live transition, one dissolve per board-changing click, means reading it for automatic changes again.
- Lines 919 and 1372 pass `mixSeconds` into the resolver input. Under a plain live law the live MIX would drive the dissolve instead.

## The other premises

| premise                                                                                               | on main                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| sleight is the live stage's item-level transition, planned in liveResolve on a morph-signature change | holds (lines 2200–2231). The review morph is a second one, see above                                                                                                             |
| FADE / WASH / INJECT are its colour half                                                              | holds: `tintWash` and `tintInject` share the morph's conventions but are separate machines                                                                                       |
| the WASH ripple does not depend on the morph engine                                                   | holds: `tintWash.mjs` imports `colorHex`, `motionLaw` and `wave`, nothing from `itemMorph`. One correction: it runs in `liveLoop.mjs` (lines 98, 247, 1454), not in the resolver |
| TL5.3's wave choreography rides `planMorph`                                                           | holds: `planMorph(..., input.stateWave === true ? { law, from, to } : null)` calls `beatChoreo.transitionPlan`                                                                   |
| TL5.2 stands the take's colour mode up                                                                | holds: `overlayScene` sets `out.colorMode = active.colorMode`                                                                                                                    |
| a ceiling near 0.75 s of MIX                                                                          | holds: `itemMorph.mjs` line 58                                                                                                                                                   |
| the loop's pixel cross-dissolve exists                                                                | holds, but dormant for automatic changes since #278 (above)                                                                                                                      |

## Rulings needed before any build

1. **Where the live/playback split lives.** **Recommended:** a motion-law bump (law 2 = plain live stage), with `liveResolve` planning the morph only for law 0/1 takes or when a playback input asks for it. One branch in the resolver, old takes verify unchanged, and the morph code stays where it is tested.
2. **What a playback MIX does to a law-1 take's recorded morphs:** re-time them, or play them as recorded (Choice for Matt).
3. **Whether the review morph (`reviewMorph`) is a board change that moves to playback,** or stays live.

## Choices for Matt (unchanged from the issue, still open)

1. Default playback MIX.
2. The set-level colour override at take boundaries.

## Also seen (not in scope)

In the probe, playback of the new take matched live through the whole transition, then differed on frames 241–299. The only input difference is `world` (`null` from the take, `undefined` as given live). It is unrelated to the morph; noting it for QA.
