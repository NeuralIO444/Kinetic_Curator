# Staging — OV2 (#2771): the arming Look and the Neo-Brutalism proof

Branch `ember/2771-ov2-arming-look`, stacked on OV1 (`origin/ember/2770-ov1-overprint`,
b7e1306a, PR #2857). Issue #2771 read whole (body, zero comments). Spec:
`docs/design/loot-gaps-spec.md` §5. OV3 (#2772, the loot law) is NOT built here.

## What was built

**One new shipped Look, `neo-brutalism` (NEO BRUTALISM), in `app/src/data/styleLooks.js`** —
the first Look to carry `overlapMode: 'overprint'` (OV1's multiply content draw). Its shape
is the trend experiment's final Neo-Brutalism build (proof
`docs/research/trend-experiment-2408/proofs/07-neo-brutalism.png`): grid mode, TRANSIT
pairing (paper #f5f2ea ground, red/navy/black swatches), alpha [100, 100], count 150,
scale [1, 2.2], no FX in the recipe, categories `['geometric']`, styles
`['bauhaus', 'techno', 'swiss']` (the proof's 47 marks sort exactly so). It says
`blendMode: 'normal'` outright — the multiply lives inside the content layer, not in the
layer's blend. Appended to `LOOKS_OFF_CREATURE_DICE` (the #2107 rule).

Three placement decisions, each forced by a standing pin and recorded in the record's
comment block:

- **Group is `bauhaus`, not `techno`.** styleLooks pins "inside a group no two looks share
  a mode": grid is owned by READOUT (techno) and RASTER (swiss); bauhaus had no grid look.
- **The record stands at the END of STYLE_LOOKS**, not in the bauhaus run: canon's
  pre-#2107 reconstruction reads `COMPOSITION_PRESETS.slice(0, 69)` + the last element, so
  a bauhaus-run insertion would break the byte-identical 70-look hash. Tail placement is
  the #2107/#2252 convention; group membership derives from the `group` field everywhere.
- **Motion numbers sit at the Bauhaus measured centre** (lifeDrift 0.17, noiseSpeed 0.26,
  wind 0.46 — `data/canon/baselines.js`), paletteShift `'band'`. Measured: with the proof
  recipe's rail-yard-derived values (noiseSpeed 0.6 / wind 0.15 / shift 'zone'),
  `canonStyleSettings('bauhaus')` moved outside the baselines' ±0.01 pins (noiseSpeed
  0.0318, wind 0.0282) and the plurality shift flipped band→zone. With centre values every
  measured field stays within tolerance and the shift mode stays 'band' — a new member of
  a measured family holds the family's centre, so Canon does not move.

**Suite coverage:** OV1's `app/src/gl/overlapMode.selfcheck.mjs` extended in place
(11 → 14 checks): the "no shipped Look carries overlapMode yet" pin is replaced by four
OV2 checks — exactly one shipped Look carries the mode (neo-brutalism, 'overprint'); the
Look carries the proof shape (grid, transit, alpha [100,100], geometric); the arming
reaches the scene contract (normalized params → contract carries `overlapMode`;
the same params minus the key carry nothing); the Look is off the creature dice.
No new suite, so no new manifest line; `node scripts/writeSelfcheckManifest.mjs`
regenerates byte-identical (verified, no diff).

## Pin reconciliations (each verified per-record before editing; reason written in situ)

- `sha(COMPOSITION_PRESETS)`: `794ccedb3a9804ea` → `df302fca5bd2cd26` in canon,
  canonSettings, canonMotion selfchecks. Removing neo-brutalism reproduces the old hash
  exactly; the pre-#2107 reconstruction hash stays `f3ef0d81c552f325`.
- Chapter-deck hash: `2ea4c92dde79cf0a` → `5cd0c0f7f220535f` (canon, canonSettings).
  Per-chapter check: only bauhaus moves (looks 4→5, now 83→84); voices/assets unchanged.
- chapters.selfcheck: bauhaus looks 4→5, now 83→84. styleLooks.selfcheck: presets
  83→84, STYLE_LOOKS 49→50, menuCount 83→84. canon.selfcheck: presets length 83→84.
  kineticScope.selfcheck: `deckReadout('med')` looks 82→83.
No assertion was deleted or loosened; every change is a count/hash re-pin with the #2771
cause in a comment.

## Verification (this sandbox, Dec 13, 2026)

- Slice suites ×3 rounds, all PASS every round: overlapMode (14 checks), styleLooks
  ("84 looks in 19 groups, all render"), chapters, canon, canonSettings, canonMotion,
  canonBaselines, kineticScope.
- Neighbours, PASS: taxonomy, creatureAssembler (11), creatureBreed (10), creatureKin (6),
  creatureRepipe (13 groups), risoFieldLook, scanography (18), lookAccumReset, colorTargets
  (9), strandBank, chiaroscuro, growthTiles, voiceDeck, voices, poemRow, figurePartKineme,
  kineticRoll, kineticSweep, rollKits, stageKineticDeal, stubMix, constructGate,
  kineticBirths.
- `npm run lint`: 0 errors (11 warnings, pre-existing class; all touched files eslint-clean
  individually). `npm run format:check`: clean. `npm run build`: green.
- Full manifest sweep (958 suites, continue-on-error): 942 pass / 16 fail in the sweep run.
  Every failure is accounted for below — after reconciliation the branch stands at
  949/958 with 9 failures that reproduce identically on the base tree.
- Fences held: `liveLoop.mjs`, `liveResolve.mjs`, `particles.js` untouched.

## Sweep failures — full accounting (A/B against the base tree)

Five failures were REAL — the grown deck changed catalogue facts other suites pin — and are
reconciled in this branch, each at full strength with the cause written in situ; all five
pass on base (old catalogue) and pass here now:

- `chapterNarrow` — NEO BRUTALISM carries the 'swiss' style into bauhaus, so 'swiss' now
  honestly selects {weaving-workshop, neo-brutalism}: weaving-workshop narrows (it was the
  no-narrow bridge anchor). Re-pinned from both anchors (genre, hands, depth 2, pools
  [5,2,1]); the header's example updated. 14,089 checks pass.
- `personaActionRecord` — the byte-identity leg (tap on/off → identical deals) diverged.
  Proven NOT the tap: with the tap disabled in both legs the drives diverge identically
  (off kamon / on specimen-drawer). Root cause: the leg's reset never cleared
  `kineticChapterVisits`, and the visit weights (1/visits) started moving drive two's walk
  once the deck grew — the leg's own comment admitted the reset was incomplete and the
  first-two-drives exactness was catalogue coincidence. The reset now clears the ledger;
  the assertion itself is untouched. 11 checks pass.
- `fieldReview` / `fieldReviewLadder` / `fieldReviewQuiet` — the census re-pins, in the
  suites' own established pattern (#2107, #2252 did the same for earlier deck growth):
  census A 152 → 148 landings (clean 141 → 137; janky 11, all markCover, all margins
  unchanged); census B verdicts {9,11} → {10,10}, gates markCover 6 → 5 (size and margins
  unchanged); ladder rung split {2:7, 3:4} → {2:5, 3:6}; the drowned fixture moves
  seed 217 poem:1 (m2 0.9851) → seed 210 poem:2 (m2 1.0000) — same walk [1,2,3], same
  rescue, poemDeal 3 — and every fixture-derived pin re-derived from the machinery
  (voice line 99% → 100%, proposal figure 99% → 100%, rung-3 trial m2 0.24 → 0.26,
  the named rung-2/rung-3 sets). 18 / 21 / 16 checks pass.

Two sweep failures pass solo on this branch (sweep-time contention, not defects):
`cultivatePress`, `liveLoop.dishFluid`.

Nine failures reproduce identically on the base tree (browser/GL suites in this sandbox's
documented environmental class): swarmWasm, rollSafety (see A/B below), composite, accum,
accumFreezeClear, pausedRecallPresent, quadLean, bgWhiteScene, stillBakeWait. Base for
this A/B was the current `origin/ember/2770-ov1-overprint` head — note it has been
REBASED since this branch forked (b7e1306a → 54dfda71, "regenerate the system manifest on
the rebased tree"); the coordinator will rebase this branch onto it at publish time.

## A/B — rollSafety (known sandbox-environmental, confirmed identical)

rollSafety dies in this sandbox at the same place on BOTH trees: the node checks and the
three browser "why" checks pass, then the 36-roll sweep crashes with
`page.evaluate: Target crashed` at rollSafety.selfcheck.mjs:244 under memory pressure —
base (b7e1306a, detached worktree) and this branch, solo runs, identical signature. CI is
the authority for the sweep sections. One honest caveat the coordinator should hold: the
suite's dark-palette guard is exactly the guard that would meet the armed Look in a chaos
roll, and its browser sections could not be completed in this sandbox on either tree.

## Dark-ground probe (the slice's open risk, measured, not hidden)

OV1 recorded the limit: multiply over a dark ground is near-invisible. I probed it with a
scratch driver (deleted after use) rendering the Look's params through `renderCandidate`
on every dark palette (bg red channel < 0x30), two seeds, overprint vs alpha, judged by
`frameHealth` (dead = coverage < 0.01 or lumaGap < 0.15). Findings over the frames that
completed before the sandbox killed the browser: the synthetic frame reads dim on several
dark palettes in BOTH modes at seed 240827 (the deal itself is sparse), but at seed 777001
alpha recovers (gap 0.31–0.46) while overprint stays dead (gap 0.06–0.09) on
praystation/v01d/hydra — and on dystopia at seed 240827 overprint coverage is **0.000**:
total erasure, where alpha still shows 0.132. So a chaos roll that pairs this Look with a
dark palette can deal a frame the roll guard must re-deal. That is the app's standing
answer for every dealt look meeting a foreign palette (#1107), the spec arms the Look
knowingly, and OV1 documented the limit — but the guard's verdict on the real seeded
stream is precisely what rollSafety's sweep would show, and it cannot run to completion
in this sandbox. Flagged for the coordinator/Matt rather than redesigned here: un-dealing
or palette-binding the Look would be a scope decision, not a builder's call.

## Captures (Matt's review lane) — `docs/captures-2771-arming-look/`

Before (alpha) / after (overprint) of the trend proof build on one seeded deal, plus the
shipped Look standing on its own readback (composition `neo-brutalism`, TRANSIT,
overlapMode `overprint`, cast 47). Mean per-channel delta before→after 19.4 vs a 6.59
drift control; zero page errors; crossings visibly darken to the product in the after
frame (verified by eye). Full-resolution frames + raw sidecars outside the repo at
`~/workspace/ov2-captures-full`, sha256 per frame in `capture.json`. Details and the
honest machinery notes (short stills — the overprint draw is priced per mark per frame
in software GL; the Look frame set through direct store setters because the picker's MIX
morph does not commit headless) are in that folder's README.

## Not measured

- Real-GPU frame cost of the armed Look (this sandbox is SwiftShader only; the per-mark
  scratch+composite cost is OV1's documented design, paid only by armed layers).
- rollSafety's browser sweep verdicts (sandbox crash, identical on base — see A/B).
