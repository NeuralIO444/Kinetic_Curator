# STAGING REPORT — #2569: XGBoost restage prediction head for never-pause (expansion #2, gate-closed rails)

Branch `feat/2569-restage-head` off origin/main `577bdb36`. Built under Matt's 2026-11-29 direct
order to build all three XGBoost expansion heads, on the rails that shipped for the K-deal
ordering head (#2551, PR #2560). This is a continuation build: a first builder was killed by a
runtime fault mid-build with nothing committed; the coordinator verified the tree, and this
builder audited every file firsthand, fixed what was missing, and finished verification.

## What this implements (issue #2569, verbatim design)

A sibling of the T4 Governor cost head that predicts, at scene/deal time, which rung of the
never-pause ladder (#2536) a dealt scene will settle on — so a future restage can start at the
right rung instead of stepping down through visible collapse. Rails only: this slice does NOT
build the restage mechanism, the ladder, or any live consumer wiring. #2536 owns the mechanism;
this head ships advisory rails with its gate CLOSED.

## The honest headline: the gate ships CLOSED, and the labels cannot exist yet

- **No trained artifact exists, and none is fabricated.** No `studio/restage-head-model.json`
  is shipped. Nothing in the live app imports the scorer, so with the gate closed the only
  consumer-visible answer is null (no advice) and scene/deal output is byte-identical to
  current main (pinned, group 9 of the new suite).
- **The settled-rung label does not exist in telemetry yet — exactly as the issue anticipates.**
  The ladder that settles is #2536's and is unbuilt; a take's stress record
  (`curator/stressRecord.js`) and the Governor's shed state are NOT a settled rung. The
  collection path therefore takes the settled rung only from telemetry that carries one
  (`settledRung`/`rung`, stamped by a future ladder) and REFUSES to invent one when it is
  absent: no settled rung in the telemetry, no row. Rows accrue in trainable shape from the
  day the ladder lands; the 2026-11-24 stress corpus can seed the feature side only, never a
  fabricated label. The trainer says the same in its header and trains only on rows the
  collection path lands.

## Audit of the inherited tree (continuation builder, firsthand)

All five inherited files were complete implementations, not stubs — read line by line against
the issue's acceptance list and the pattern heads on main (`tasteHead.js`, `kDealFeatures.mjs`,
`train_cost_head.py`, `curator.py`'s XGB section). Two defects were found and fixed by this
builder: (1) the three new app files failed `prettier --check` — formatted, suite re-verified
9/9 after; (2) the new suite tripped the creatureAssembler stage-reader census (the same census
that caught #2551's suite) — re-pinned, below. The one npm-install side effect
(`app/package-lock.json`) was reverted; it is not part of this change.

## What was built, file by file in plain terms

- **`app/src/curator/restageFeatures.mjs` (new)** — the declared + bound feature universe,
  versioned (`RESTAGE_FEATURES_VERSION = 1`): categoricals `look`, `voice`; numerics for the
  scene's composition (recipe count/kinds, nodes, creatures, constructs, tiles, FX count/kinds)
  plus the T4 per-recipe cost predictions aggregated over the scene (mean / max / sum).
  `sceneFeatures()` is the ONE extractor both sides of the train/walk boundary use — the
  trainer binds its columns to `restageFeatureNames()` and encodes rows through the same shape.
- **`app/src/curator/restageHead.mjs` (new)** — the app-side rails. The rung classification's
  classes are the #2536 ladder as ruled 2026-11-25, in order: `full`, `governor-tier`,
  `governor-resolution`, `node-thin`, `directors-restage`, `floor-skeleton` (Governor sheds
  tiers then resolution first, node counts thin, directors restage last, the floor is the same
  scene thinned to its skeleton; the Look is never a rung). The artifact (kind `kc-restage-head`)
  is validated at the taste-file trust boundary through the shared tree validator
  (`validateTreeHeadFor`) against the restage universe — bounded `xgboost-trees` family,
  ≤512 trees, depth ≤6, ≤20000 nodes — and walked by the shared scorer (`scoreTreeHeadWith`).
  The ensemble scores an ordinal position in [0, 1] over the ladder; the predicted rung is the
  nearest rung. Earn-in is the one A2 law: **≥200 labeled rows AND held-out Spearman ≥ 0.3**
  (`HEAD_MIN_FIDELITY`); no experimental switch. `adviseRestage()` is the one advisory entry
  point a future consumer would call — null whenever the gate is closed. The labeled-row
  collection path (`restageRowFromTelemetry` / `validateRestageRow` / `collectRestageRow`)
  lands rows in the trainer's shape (`kc-restage-row` v1), live-true only (A2), in-universe
  features only, carrying `timeToStableMs` when telemetry has it — the no-harm check's raw
  material, recorded as a criterion for the future wiring, never as a number this slice invents.
- **`app/src/curator/restageHead.selfcheck.mjs` (new, in the manifest)** — 9 groups: the
  universe and extractor honesty; the extractor reading the full composition (recipe mix,
  counts, Look, FX stack, T4 aggregates); the ruled rung order; artifact validation and its
  bounds (wrong kind, stale universe, bad stamps, unruled rungs, foreign features, wrong
  objective, over-deep / too-many trees / too-many nodes — all refused); the earn-in gate at
  both edges (199 rows or 0.29 stays shut; 200 rows at 0.30 opens); the scorer contract
  (deterministic ordinal score in [0, 1], rung classification, stamp provenance); labeled rows
  (live-true only, a settled rung or no row, no fabricated labels); and gate-closed
  byte-identity of the stage deal.
- **`studio/train_restage_head.py` (new)** — the offline trainer, in the T4/XGB house style:
  stdlib-only shaping/filtering/gate math (live-true only, ruled rungs only, in-universe
  features only — everything else excluded with a named reason, never imputed), a deterministic
  every-5th-row held-out split, training through `curator.py`'s distill path
  (`convert_xgb_dump` + `calibrate_base_score`), and an artifact + report carrying rows used,
  rows held out, held-out Spearman against settled rungs, the gate verdict, the model stats
  (bounds enforced at export: >512 trees / depth >6 / >20000 nodes raises), and the no-harm
  criterion recorded verbatim. With too few trainable rows it writes nothing and says so.
- **`studio/train_restage_head_selfcheck.py` (new)** — stdlib sections prove the universe
  mirror, the row filter, the design binding, and the gate edges; the end-to-end section
  trains a 60-row synthetic set when xgboost is present (held-out Spearman 0.9975 in the
  project venv; 60 rows correctly reports gate CLOSED) and skips loudly when it is not.
- **`app/src/engine/creatureAssembler.selfcheck.mjs`** — one census line: the new suite joins
  the stage-side reader census's allowed list, with the same "a test, not a stage reader" note
  its siblings carry. (The census caught the new file on its first sweep run — the re-pin is
  the census working as designed, exactly as it did for #2551.)

## What was NOT built, deliberately

- **No ladder, no restage mechanism, no live consumer.** #2536's lane. Nothing imports
  `adviseRestage` or `makeRestageScorer` outside the suite.
- **No artifact.** No labeled rows exist (the label cannot exist until the ladder lands), so
  there is nothing lawful to train; the slot stays empty rather than fabricated.
- **No live no-harm proof.** The draft's no-harm check (time-to-stable-frame must not regress
  on the stress corpus with the head live) is recorded as a criterion in the head module, the
  row shape, and every trainer report — it can only be proven by the future #2536 wiring.

## Verification

- New suite: 9/9 groups pass (re-verified after the Prettier pass). Python trainer selfcheck:
  stdlib sections pass under system python; full end-to-end synthetic train passes under
  `~/workspace/.venv-xgb` (held-out Spearman 0.9975, artifact inside all bounds).
- Neighbours run firsthand: tasteHead, kDealOrder (9), stageKineticDeal (10), costHead — all
  green. Source-shape pin sweep: grepped all selfchecks for the files this change touches; the
  only pin was the creatureAssembler census (fixed, re-verified 11/11).
- Lint: 0 errors (11 warnings, all pre-existing in untouched files; the touched files are
  eslint-clean). format:check: clean.
- Full manifest sweep (859 suites, run in chunks after the first monolithic run was OOM-killed
  by the sandbox): **849 pass, 10 fail.** Of the 10: creatureAssembler was this change's own
  census catch — fixed and re-verified 11/11. truncationOverflow, vortex, and wetWarmup pass on
  standalone re-run. The remaining six — swarmWasm, rollSafety, resolverProbe, accum,
  bgWhiteScene, livingMotion — were A/B'd against a fresh detached worktree at clean
  origin/main `577bdb36` in this same sandbox: **all six fail identically on clean main**
  (WASM bit-for-bit reproduction, Chromium dbus/WebGL environment, and millisecond perf
  budgets — resolver 7.55 ms vs 5 ms budget, livingMotion floor 6.25 ms vs 2 ms — on the
  shared 1.5-CPU sandbox). Sandbox-only failures with base-identical evidence; none of the six
  imports or is imported by anything this change touches. CI on the PR is the authoritative
  run for them.
