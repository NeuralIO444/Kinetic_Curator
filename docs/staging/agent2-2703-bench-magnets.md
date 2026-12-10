# Staging — #2703 bench magnets: BLOCKED at the determinism proof (item 3)

Branch `agent2/2703-bench-magnets`, off main `e9aa040` (with #2788, #2789 and #2790 merged). Refs #2703.
No app files change. The stage-measurement checklist recipe is untouched.

**Status: items 1 and 2 are done. Item 3 fails honestly: the amended scene does not repeat within the standing bound on about 1 load in 3–4.** The cause is app-side (below). I did **not** re-save the SwiftShader baseline. The committed baseline is still the magnet-free one, and with this branch the bench refuses it ("the baseline was recorded for a different pinned recipe", exit 2) rather than judging a different scene. **Do not publish this branch until the fix below lands.** After that it needs only the determinism re-run and `--save-baseline`.

## 1. The recipe places magnets through the bridge — done

- `PINNED_SCENE.magnets` holds 3 frozen dish-coordinate points, placed in order: (0.30, 0.38), (0.70, 0.42), (0.50, 0.70).
- Each one is placed with `act('transport.ferro-magnet-place', undefined, {x, y})` (#2790), in the forces phase, in the same task as the still's start (the same rule as DISH LIFE/FERROFLUID).
- The bridge has no clear control, so a dish that already holds magnets is a **refusal**, never a guess. A factory boot holds none.
- The load check reads `state(['dishFluidMagnets'])` and requires the exact list: count and every position. The scene fingerprint includes the list.
- Live: both loads read back all 3 magnets exactly, with frame-0 hash `b2b3022b7efbaf47` on every load.
- `run.mjs` gains a guard: a plain run against a baseline recorded for a different pinned recipe is refused (exit 2) instead of judged. `--override` control runs are exempt, since they differ on purpose.
- `bench.selfcheck` is 44/44 (was 38). New cases: the 3 frozen in-dish magnets, a missing magnet named by count, a moved magnet named by index, an unreadable list failing, a no-magnet recipe verifying against an empty dish, and the fingerprint seeing the magnets.

## 2. The snapshot now sees both systems — measured

32×32 presented-frame grid, /255. The reference is the full magnet scene, from the majority outcome (runs 1, 3 and 4 of four agreed to ≤ 0.07):

| Toggled off | mean | max | vs the bound (1 / 8) |
|---|---|---|---|
| **DISH LIFE** | 0.33 | **28.9** | changed |
| **FERROFLUID** | 1.06 | **159.7** | changed |

Before the magnets, both of these sat inside noise. FERROFLUID off now reproduces the old magnet-free picture exactly (same 1.06 / 159.7 against it), so the magnets act only through the fluid, as designed. Each "off" scene repeats on its own (4 loads each: DISH LIFE off ≤ 0.07 max, FERROFLUID off ≤ 1.82 max).

## 3. Determinism proof — FAILS, cause found

The full scene (DISH LIFE + FERROFLUID + magnets) had one divergent load out of two in session 1, and one out of four in session 2. The outlier landed on the **same** picture both times (0.15 / 16.73), and 0.10 / 17.97 in a third probe. So there are two possible end states, with a race deciding which one a run gets, not noise. The other loads agree to ≤ 0.07.

**The race:** the live loop never waits for an atlas bake. "New combos simply do not draw until baked" (`app/src/gl/liveLoop.mjs` ~1679, Spine B #388), and the bake completes on wall time. I traced every texture upload by still-frame across 5 loads. With magnets, the combination set keeps changing, so the 1728² atlas (and mips) is rebuilt **every 6 frames for the whole still**. The first rebuild lands on frame **4 in some loads and frame 5 in others**, and the rest follow on that phase. So the final frame is drawn from an atlas whose age varies by a frame with machine timing. Without magnets, the combination set barely churns and the race never showed.

It can't be fixed in the harness, because `__kcStill` has no "wait for the bake" mode and the loop deliberately never blocks.

**Recommendation (app-side, one PR, coordinate on `liveLoop.mjs` since it's a one-writer file):** during a test still (`stillRun` set, test hooks only), a frame whose combination set needs a bake holds until the bake lands. That's the same rule `waitForReady` already applies to exports, so the still frame becomes a function of (scene, frame count) alone. Live play is unchanged. This also unblocks #2781 (Job 3), whose acceptance is byte-stable captures, and it hardens the recipe-fidelity e2e, which uses the same still.

## Verified

- Package: selfcheck capture 30 + bench 44 + shaders 73 ok; typecheck and build clean; changed files are Prettier-clean (app config).
- App: lint 0 errors (11 pre-existing warnings), format:check clean, no app files in the diff.
- Live (SwiftShader, 2 cores): about 30 scene loads across the determinism runs, the toggle controls, and the upload trace.

## Could NOT verify

- The determinism proof and the baseline re-save (item 3), blocked as above.
- Whether the race also shows on a real GPU. Bakes and frames there run at very different speeds, so the phase may differ, but the design has the same race.
- The magnet positions are a modest choice (spread through the swarm, well inside the dish). **Choice for Matt.**
