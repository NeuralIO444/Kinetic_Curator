# Staging report — ember/loot-2832

Issue: the 2026-12-11 motion-audit item "Delete dead createBeastBuilder; note dWobble as parked" (the parent issue in prose; this slice is its full scope).

## Premise check (against current main, 27c8a369)

- `createBeastBuilder` (`app/src/engine/beastBuilder.js`) has NO production caller: `liveResolve.mjs` never imports or calls it (only a comment mentions beasts); the live beast is posed analytically through `beastRig.js`, which reads this file's constants and pose math.
- Its only caller anywhere was its own suite, `beastDraw.selfcheck.mjs`.
- Everything else the file exports is live and widely read: `BEAST`, `BEAST_BARS`, `BEAST_NODES`, `sanitizeMeasures`, `beastHostFromGenome`, `legPoints`, `buildBeastPose`, `stepCrank` (~25 importers).

## What changed

- `app/src/engine/beastBuilder.js` (429 → 140 lines): deleted `createBeastBuilder` and its four exclusive helpers (`normalizeHost`, `measuresKey`, `chroma`, `easeOut`); dropped the two imports only it used (`evaluateGenome`, `groundTreatment`). Header rewritten to describe what the file now is. All live exports untouched, byte for byte.
- `app/src/engine/beastDraw.selfcheck.mjs`: deleted. The suite's sole subject was the deleted builder; the live pose path's laws are covered by `beastRig.selfcheck` and the beast family suites (all run, below).
- `app/selfcheck.manifest` + `app/scripts/selfcheckSystem.manifest.json`: the beastDraw line removed; system manifest regenerated with the repo's own scripts (diff is the removal + order renumbering only; suite count 250 → 249).
- `app/src/engine/kineme.js`: comment only — the brush-wobble evaluator (`dWobble`) is now marked PARKED until brush mode (the #894/#897 work) is ordered. No code change.

## Behaviour / feel / visuals

None. No production code path changes: the deleted function was unreachable from the app, and the kineme change is a comment. Off-state and on-state stage output are untouched by construction.

## Verification (firsthand, this worktree)

Suites importing `beastBuilder.js` or touching the edited files, all exit 0:
beastRig ok · beastKinds 5 · beastAdapter 9 · cultivate 62 · cultureBeast 9/9 · cultureGait 9/9 · motionLaw 14 · BEAST foundation green · beastTile ok · beastTrace ok · beastRoam ok · kineme OK · kinemeCulture 8 · kineme.driverTable all · contentFeatures 10 · beastReadout ok · wetLabBeast 8 · dishFluidPull 9 groups · mobileFigure 10 groups · figurePose 13 groups · rigSources 11.
Lint clean on both edited source files; prettier clean after one `--write` pass on beastBuilder.js (re-ran beastRig after formatting: ok).

Note: `cultureBody.selfcheck.mjs` does not exist in the tree (cultureBody.mjs has no suite of its own) — an early loop iteration reported it as a failure; that was a wrong path, not a red suite.

## Not done

- Historical docs and logs that mention the deleted builder (old staging reports, the motion-systems audit, sweep logs at repo root) were left as-is: they are records of their time. `docs/design/motion-map.md` still names it — that inventory refresh is a separate open item, not folded in here.
- No PR opened, nothing merged — coordinator QA + publish per the loot lane.
