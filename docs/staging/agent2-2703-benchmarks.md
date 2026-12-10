# Staging — #2703 slice 4: the bench harness (pinned scene, snapshots, effect timings, baselines)

Branch `agent2/2703-benchmarks`, built off main `bc45a65`, rebased onto main `7a26372` (#2786) for the handoff. Refs #2703 (the epic stays open).
Zero `app/` files in the diff: everything lives in `tools/gl-inspector/` and is dev-only tooling.

## What it does

One command replays the stage-measurement target scene in the real built app, proves it loaded exactly and repeats, times it, snapshots it, times KC's main effect shaders, and judges all of it against the saved baseline for this machine:

```sh
cd tools/gl-inspector && npm run bench          # judge (exit 0 = no regression, 1 = regression)
npm run bench -- --save-baseline                 # record this machine's baseline
npm run bench -- --gpu                           # real GPU via ANGLE; refuses if still software
npm run bench -- --variants A,C                  # checklist runs (C = ?gpuSwarmLive=1 …)
npm run bench -- --override '{"seed":…}'         # a control: must come out CHANGED
```

- **The pinned scene** (`bench/pinnedScene.mjs`): SWARM BOIDS (`swarm`), BONE DUST (`bone-dust`), seed `d3bc97b4`, count 264, DISH LIFE on, FERROFLUID on, Evolve off. Built only through `window.__KC_UI__` registered controls. There is no set-seed control, so the seed rides the DAVIS shelf's own door: `shelf.load` with a keep record (seed, zero offsets, the live `layoutParams` with mode + count, palette), which is one atomic write.
- **Timed**: 150 fixed-step warm-up frames (`__kcStill`, 1/60 s from t = 0), then 30 timed frames. Gaps use the checklist probe's math. Plus the 41 shaders of the house effect measurer (`app/src/gl/debug/measureCosts.mjs`: FX, ACCUM, renderer, math, scano, contact shadow) at 512² RGBA16F with worst-case params. The bench never writes `measuredCosts.mjs`.
- **Snapshot**: the presented frame (`__kcPresentedGrid`) as a 32×32 mean-colour grid, judged against the baseline grid. The stage-canvas screenshot is saved beside it for eyes (`bench/baselines/<env>--A.still.png`: the landed BONE DUST swarm).
- **Baselines are per environment** (GPU + OS/arch + CPU). The committed one is this sandbox's SwiftShader. Matt's Mac/iPad baselines come from `--gpu --save-baseline` on those machines.
- Exit codes: 0 no regression · 1 regression (slower / picture changed / picture missing) · 2 no baseline for this environment (or options don't match it) · 3 the scene didn't load exactly or didn't repeat · 4 harness error / `--gpu` on software / busy machine on save.

## Every guard in the recipe fixed a measured divergence

| Guard | Without it (measured) |
|---|---|
| Stage paused before the recipe | Free-running frames are wall-paced: node counts 252 vs 198 across two runs |
| Paused 5 s settle after `shelf.load`, before the still | The MIX/morph waits on the async atlas bake (`paletteMix` `bakeReady`). Runs were identical at frame 0 and 32 /255 mean apart by frame 120 (the swarm amplifies it). With the settle: 0.00 at frame 120 |
| DISH LIFE + FERROFLUID switched on in the same task as the still's start | A paused loop still ticks the loop clock that DISH LIFE rides: 1 run in 4 diverged by 8.6 /255 mean |
| 150-frame warm-up | The palette change lands as the 2 s MIX crossfade: frame 30 is still mid-dissolve (factory colours) |
| `__KC_GOVERNOR_OFF` (the #655 test hook) | Sheds follow wall-clock FPS. The bench measures the scene's full cost, not the governor's reaction to it |
| Effects: fastest of 5 × 90 draws, drift divided out, survivors re-measured twice | Median of 3 × 30 flagged 2–4 of 41 effects as +30–64% on unchanged code, a different few each run. The whole VM drifted 8–12% between runs |
| Scene judged on p50 + mean (p95/max reported only) | With 60 frames, one stall moved p95 by +43% (on a control that did *less* work) |

## Verified (all SwiftShader, this sandbox, 2 cores)

- **Loads exactly and repeats**: every run applies the recipe in two fresh browser contexts. Readback matches all fields. The fingerprint (full `layoutParams` + recipe fields + frame-0 hash `b2b3022b7efbaf47`) is identical. Grid Δ between runs is 0.00–0.02 mean / ≤ 1.55 max /255.
- **Baseline**: scene p50 650 ms, mean 667 ms (software GL, so relative numbers only). Effects 2.8–55 ms/draw.
- **Judged against it, unchanged code**: ✓ no regression in three runs (scene + effects, then effects only). Machine drift ×1.08 / ×1.09 was divided out. Two of those runs had a stray bench process loading the machine and still passed.
- **Controls**:
  - seed + 1 → `✗ CHANGED`, grid Δ 55.5 mean / 178 max, exit 1.
  - A doctored baseline (scene p50 + mean × 0.6, `accum/glow` × 0.5, one grid cell + 40) → flags exactly those: scene SLOWER, glow SLOWER, snapshot CHANGED, exit 1.; on that run the re-measure pass cleared 5 transient effect suspects (sharpen, haze, grain, posterize, fade) and only the doctored `accum/glow` survived all three passes.
- **Re-probed on rebased main `7a26372`** (53 `app/src` files moved since the baseline, dish/culture work among them): ✓ no regression. The scene loaded exactly with the same frame-0 hash, the picture matched the baseline (grid Δ 0.01 / 1.55), scene p50 / mean were +20% / +15% (inside 25%, with machine drift ×1.11 that run), and effects were 41/41 same. The baseline stands.
- `--gpu` here → refuses ("renderer is software … Refusing to measure"), exit 4. A busy machine → save refused, exit 4.
- **Package**: `npm run selfcheck`: capture 30 ok + bench 38 ok (new `selfcheck/bench.selfcheck.mjs`: probe math, env keys, verdicts, drift, grid verdicts, recipe readback, fingerprint). `tsc` build clean.
- **App** (untouched): lint 0 errors (11 pre-existing warnings), `format:check` clean, build green.
- **Full selfcheck sweep on rebased main `7a26372`** (942 suites). Everything passes except one main-side crash in this sandbox:
  - `src/fx/rollSafety.selfcheck.mjs` fails with `page.evaluate: Target crashed` in `renderViaGL` (line 244). That happened on both sweeps (on `bc45a65` and on `7a26372`) and reproduced standalone. This branch's diff has no app files, so it's main's state here, not this change. Worth its own issue if CI doesn't see it.
  - The runner stops at the first failure, so I ran the suites after it from the manifest. On that pass `src/gl/bgWhiteScene.selfcheck.mjs` sat in its presented-frame convergence wait for 60 min under the sweep's load. Standalone it passes in 88 s (EXIT 0), and it also passed in the first sweep, so I'm treating it as a load flake.
  - The remaining 542 suites after it pass (exit 0).
- The earlier sweep on `bc45a65` was the same picture: all ok apart from the `rollSafety` crash.

## Could NOT verify / for Ember and Matt

- **The snapshot does not see DISH LIFE or FERROFLUID in this scene.** Turning either one off leaves the presented frame within noise at the measured frame (grid Δ 0.01 / 1.8). DISH LIFE off does change the NODES readout (150 vs 214). With no magnets placed (checklist §0), the fluid moves nothing visible in 3.3 s of sim. So the forces are proven on by the state readback only, and their cost shows in the timings. If the bench should *see* them, the scene needs magnets or a longer window. That's a ruling, not a builder call.
- **A finding**: an earlier draft used a canvas screenshot as the judged picture, and that was wrong. The canvas's on-page size moves with the panels (DISH LIFE off hides a transport row: 591 → 641 px tall), so a screenshot diff flags UI changes as stage regressions. Hence the grid.
- No real-GPU numbers. The Mac Studio / iPad baselines need Matt's machines (`--gpu --save-baseline`).
- Variants B–E (GPU swarm / contacts / fluid / culture) are wired and flag-checked (run E only counts if both GPU flags survive), but I didn't measure them here. Under SwiftShader they wouldn't be device truth.
- Snapshot tolerances (1 / 8 /255) and timing tolerances (25% / 30%) are modest defaults. **Choices for Matt.**
- Wall time: about 7 min per full run on this sandbox (two scene reps at ~90 s each, effects ~2.5 min, plus re-measures).

## Next level
Once Matt's Mac baseline exists, the same command becomes a CI job on a fixed runner class: one "slower/faster than baseline" line per PR.
