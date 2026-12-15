# TL3.2 (#2740) — LIFECYCLE wiring (supersedes the stop report)

Branch `agent2/2740-lifecycle-wiring`, stacked on `agent2/2739-lifecycle-record` (783becb). No PR, no merge.
Fence ruling (Matt, #2740 comment 7726136153): I own `gl/liveResolve.mjs` and `gl/liveLoop.mjs` for this PR only; `particles.js` untouched.

## What it does

New LIFECYCLE toggle (project/scene key, default off). Off = early return everywhere: byte-identical frames, takes, projects.
On: a **deal** grows in from scale/alpha 0; a **cut** is held at its last pose and withers for the full 8 beats; a **touch** scatters (2 beats), rests (4), then **regrows** near its slot with seeded drift (≤ one slot spacing).
Citizens are keyed `layerId|item.key`. Deal/cut are derived inside the resolver from previous vs current shown lists; a first-seen layer adopts everything live. Touch is a new input.

## Where

- `engine/lifecycleStage.mjs` (new): the stage the resolver holds — fold, poses, piece budget, snapshot/restore.
- `engine/lifecycle.mjs`: added `adopt`, `reset`, `setSeed` (record otherwise untouched).
- `gl/liveResolve.mjs`: import; stage beside `gaitBreak`; `begin` before the layer loop (budget = `HIER_GLOBAL_BUDGET − creatureTaken`); `apply` after `e.items = shown`; `end` before the REVIEW morph; `reset` beside `gaitBreak.reset`; optional `lifecycle` snapshot key (absent when empty/off); restore.
- `gl/liveLoop.mjs`: stamps `lifecycle: true` and, with the pen down, `lifecycleHand {x,y}` into the resolver input (recorded in takes like every input; no `PERFORMANCE_VERSION` bump).
- Toggle: `globalSlice` (`lifecycle`, `setLifecycle`, undoable), `projectDocument` (written only when on; scene-class row; both parse sites), `sceneApply`, `recipeSceneKeys`, `projectWatch`, `uiRegistry` row `transport.lifecycle`, `LifecycleChip` in `MasterBar` beside CONSTRUCTS. UI manifest regenerated.

## Piece caps

Ghosts count against the shared budget. Over the cap, a cut scatters (2 beats) instead of withering (8): still no one-frame vanish. A returning key stands as itself (never doubled).

## Evidence

- `lifecycleStage.selfcheck` (10), `liveResolve.lifecycle.selfcheck` (5: off byte-identical, steady = off, cut/deal, determinism, mid-wither snapshot restore, touch), `lifecycle.selfcheck` re-pinned (its "no importer" check now allows `engine/lifecycleStage.mjs`). Registered in `selfcheck.manifest`; manifests regenerated.
- Capture (`docs/captures-2740-lifecycle/`): vanish alpha 97.52 → 0.03, appear scale 1.04 → 0.
- lint 0 errors (11 baseline warnings), format:check clean, build green. Full sweep (970 lines): only the known environment failures remain (`rollSafety` sandbox Chromium, `bgWhiteScene` timeout, `stillBakeWait` — all fail identically on clean main). Seven `scripts/kc*` contract suites failed once, legitimately: the project-format contract lists document fields and I added `lifecycle`; regenerated (`writeKcProjectFormats` + the six dependants), all pass.

## Limitations (honest)

- Scatter is item-level and seeded, **not** the M4 `gaitBreak` pieces nor the `scatter`/`assemble` kinemes (gaitBreak needs a field signal and gait). Constructs do not assemble pieces on deal; ghosts are flat items.
- Governor shed is not wired explicitly; it lowers item counts, which raises ghost room.
- Snapshot carries full previous items while LIFECYCLE is on (size).
- Items without `key` are not citizens. Touch source is a pen-down hand within 0.5×size; no other gesture.
- Browser capture not filmed (see capture README).

## Choices for Matt (modest defaults)

scatter 0.3, drift 0.5, wither shrink 0.3, touch reach 0.5, over-cap → fast scatter, first-sight adopts, 120 BPM default beat, hand-pen as the touch.
Opinion: the M4-piece scatter for constructs is worth a follow-up slice; item-level scatter is the honest minimum.
