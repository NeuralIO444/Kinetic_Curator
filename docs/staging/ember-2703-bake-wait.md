# Staging — ember/2703-bake-wait: test stills wait for a pending atlas bake

Issues: #2703 (bench determinism proof), #2781 (capture rig). No issue line in the PR body per coordinator instruction — the coordinator publishes.

## The defect

The atlas bake is async (`startStaticBuild` in `app/src/gl/liveLoop.mjs`). While it runs, the frame machinery keeps presenting from the last landed atlas (spine B: instances whose combos are not in the landed atlas do not draw). `__kcStill` counted presented frames without ever looking at the bake, so which frame the bake landed on — a wall-clock fact — leaked into the frozen picture: a still that starts while a rebake is in flight freezes whatever atlas generation happened to be landed at the count, and two loads of the same scene freeze different pictures. The agent2 lane measured it in the #2703 bench scene: ~1 load in 3–4 lands on a second picture up to ~18/255 off, always the same alternative picture. The export path never had the race because it already waits: `waitForReady`/`waitForSettled` resolve only once `!building` and `captureFrame` refuses while building.

## The fix (app/src/gl/liveLoop.mjs only, still path only)

Two edits, both gated on `stillRun` (live play never sets it, so the running loop is untouched):

1. Tick-top hold: `if (stillRun && building) return;` — while a bake is in flight, a still tick does no frame work at all: no clock advance, no present, no countdown.
2. Countdown gate: the frame whose own `buildFrame` STARTED a bake presents with the pre-bake atlas, so it no longer counts: `if (stillRun && !building && --stillRun.left <= 0) stillRun.done(frameCount);`

Together: every counted frame is presented with no bake in flight, the bake's landing is ordered by counted frames rather than wall time, and the still is a function of (scene, count) again. The bake itself, its scheduling, and what it draws are unchanged. `bakeLiveAtlas` progresses on plain awaits (no rAF dependence), so holding ticks cannot deadlock it.

## The proof suite (app/src/gl/stillBakeWait.selfcheck.mjs, new)

Registered in `app/selfcheck.manifest` at its sorted position (after `exportPool`). Section A: source pins for both gates. Section B (browser, built app): 5 fresh-context loads. Each load settles a seeded scene (seed d3bc97b4, grid, 48 marks, BONE DUST), then races a pure rebake against a still: a second shelf load with the same seed/palette but count 48 → 120 (the combo multiset changes, #2638, so the atlas rebakes) and `__kcStill(12)` start in the same task, so the still's first frame is the one whose buildFrame starts the rebake. The verdict is within the load: a reference still(30) with no further change freezes the fully-baked scene, and the raced grid must match it (mean ≤ 2; max is a gross-error guard at 64 — single-cell ambient jitter measured to 52 on fixed code) while differing from the settled 48-mark grid by ≥ 1.5 mean (the anti-vacuity pin). Cross-load picture comparison was abandoned with cause: the landed field colour itself varies per load (a standing wash tint the shelf load does not reset — [199,196,187] in most loads, [212,210,203] in others), so no tight cross-load tolerance is sound.

### Design iterations (all measured in this sandbox, Dec 10 2026)

- v1 (palette-chip race): passed 12/12 on pre-fix code too — spine D's live mask tint means a palette change does not rebake the live atlas, so there was no bake to race. Void.
- v2 (bench swarm scene, still 90, no settle): on fixed code the still crawls — the combo multiset churns continuously, every churn cycle costs one bake wait, and sandbox bakes take seconds (~1.6 presented frames/s measured). Semantics correct, budget impossible here; on real hardware a bake is ~100 ms. The bench harness remains the swarm scene's proof; this suite proves the seam on a stable-combo scene.
- v3 (settle by chained 6-frame stills; race = seed+1): two measured kills — (a) seed+1 is pictorially identical to the seed (settled grids 0.356 mean apart), no signal; (b) the settle was false: `__kcStill` rewinds `loopTimeMs` to 0 on every call and the palette MIX reads that clock, so chained short stills present the mix's start pose forever — the random boot palette blended in — and "converge" on the wrong picture (settled scenes 58.7 mean apart across loads).
- v4 (shipped): settle = long 180-frame stills (the mix runs its course on an unrewound clock); landed = the presented grid's modal (field) colour identical across two consecutive rounds (measured landed value [199,196,187] for BONE DUST in this scene — a derived field colour, not the raw #e7dcbf; whole-grid still-to-still agreement can't read landed: a stable per-load ambient-phase offset of 0.65–1.50 mean sits between long and short stills). Race = the count change above.

### Repetition reasoning

The wild failure rate is ~1 load in 3–4 diverging. Each of the 5 loads is an independent race trial with a per-load verdict; if the pre-fix per-load divergence probability were only 1/4, the chance all five pass is (3/4)^5 ≈ 24% — and the measured pre-fix divergence (15.6 mean against a tolerance of 2, on the very first load) is an order of magnitude past the line, so the effective per-load failure probability for this race is far higher than 1/4. On the fixed code the agreement is structural (counted frames cannot straddle a bake), not statistical: all five loads read 0.06–0.29 mean.

## Results

- Fixed tree, full suite as committed: **PASS — 17 groups, exit 0.** Per load (race-vs-settled / race-vs-reference, 0–255 cell means): L1 5.920 / 0.130 (max 7.10), L2 2.684 / 0.057 (max 2.46), L3 5.315 / 0.104 (max 4.42), L4 9.615 / 0.294 (max 14.82), L5 7.631 / 0.071 (max 3.59). Every raced still froze the post-bake picture to within the ambient floor while the rebake's own delta measured 2.7–9.6 mean. (Two earlier full runs informed the shipped tolerances: load 5 of the first run tripped the vacuity floor at a real change of 2.880 — CHANGE_MIN is now 1.5, against a vacuity floor of ~0.15 — and one load's single-cell ambient jitter read max 52.09, which is why MAX_TOL is a gross-error guard at 64 while the mean carries the verdict.)
- Pre-fix tree (liveLoop.mjs stashed): the committed suite fails in section A in under a second ("tick-top still/bake hold not found in liveLoop.mjs"). The behavioural run (pins-stripped copy, same directory, deleted after) failed on load 1: **race-vs-reference mean 15.647 (tol 2), max 117.89** — the raced still froze the part-baked picture, worse than the load's whole change delta (14.141). Fix restored with `git stash pop` and re-verified present (both gates grep-found).
- Touched suites (still/settle/export/atlas/pause seams): pausedStillCoalesce ok (7 groups), pausedRecallPresent ok (18 groups), renderStill ok (17 checks), exportStill all checks passed, exportPool / atlas.skip / atlasKeyGuard / liveAtlas / recallWhilePaused all completed green.
- Full selfcheck sweep (all 952 manifest lines, run in two portions after a runtime restart interrupted the first pass): 943 pass. The 9 non-passes, each classified: (1) the sandbox-environmental trio — swarmWasm, rollSafety, accum — fail identically on clean main in this sandbox (standing A/B-proven record; the magnet-bridge sweep on this same base read the same 943-with-trio profile); (2) four contract suites (selfcheckManifest, kcPanelsHooks, kcDocsBorderline, kcContractPin) failed on the hand-edited manifest's stale generated artifacts — fixed by regenerating (`writeSelfcheckManifest.mjs`, `writeKcPanelsHooks.mjs`, `writeKcContractPin.mjs`; the two regenerated JSONs are in this commit) and re-run green (11 checks / OK / OK / OK); (3) bgWhiteScene timed out at the sweep's 1800 s cap under load — its documented starvation signature — and passes alone on this tree (11 groups, ~4 min); (4) stillBakeWait itself was killed by the same 1800 s sweep cap mid-load-3 after loads 1–2 passed inside the sweep (0.116, 0.421) — its standalone full run above is the verdict.
- lint: 0 errors (11 warnings, none in the touched files). format:check: clean. build: green.

## Sandbox note

In this sandbox (SwiftShader, contended) a settle round costs ~10 minutes; the suite's still budgets are hang detectors (1500 s), not pace expectations. On CI's dedicated runners the same frames cost a fraction of this.
