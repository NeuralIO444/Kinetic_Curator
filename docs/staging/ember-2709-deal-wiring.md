# #2709 deal-side wiring — staging report

Branch `ember/2709-deal-wiring`, based on origin/main 80bda8b6.

## What this does, in plain language

The #2709 vocabulary layer shipped in December (PRs #2710–#2716, #2726, #2727): one shared list
per content family — patterns, creatures, beasts, math — read by Canon and by TASTE. But no roll
ever read those lists: KINETIC's deals stepped over math tracks entirely, and the creature
citizen's family could only be set by the artist's own hand. This slice wires the deal to the
lists, family by family, exactly as far as Matt's recorded rulings reach:

- **Math — dealt freely** (ruling 2026-12-09, the reversal Matt confirmed in chat). A new pure
  module, `app/src/fx/mathRoll.mjs`, mirrors patternRoll: on a CHAOS roll or a CURATOR press a
  standing math track's chain is dealt fresh from the shared op list (`fx/mathKinds.mjs`) with
  default params (the rollSafety law: a roll deals defaults, never range-rolled extremes); the
  LOOK tap re-steps the standing chain's settings; the VOICE tap drifts them a little. Only the
  CHAOS roll adds, and only when no math track stands: one track, on some rolls
  (`CHAOS_ADD_CHANCE = 0.25`, a modest default named in one place for Matt to tune). The caps
  hold: the track cap (one math track — a roll adds only into an empty math stratum), the chain
  cap (sanitizeMathEffects), and the hue-rotate ceiling, which is the renderer's own wet clamp
  read off the chain, so no deal can break it (a suite check proves the ceiling still reads 50%
  on dealt chains containing hueRotate). A re-deal keeps a mod map where the op at that position
  keeps its kind.
- **Creatures — a set family may be re-dealt** (ruling 2026-12-08). A new pure module,
  `app/src/curator/creatureFamilyRoll.mjs`: when the artist has set the creature citizen's family
  (an explicit `family` in the pool options), the CHAOS roll and the LOOK pass may re-deal it to
  one of the other families. Nothing else is written — enablement is never touched in either
  direction, and a citizen the artist turned off is left exactly as it stands. Creatures are
  never turned on by a roll.
- **Patterns — already wired, verified, untouched.** patternRoll has dealt patterns change-only
  for KINETIC and CURATOR since #1042, from the same deal list the shared vocabulary re-exports,
  with the hand-only modes (TIDES, BLOCKS, REWRITE, PICTURE) out of the default deal per the
  2026-12-08 rulings. No code change in this slice.
- **Beasts — nothing to wire.** One kind (`strandbeest`); the stage deal already deals beasts
  through their adapter, and their TASTE visibility shipped with the vocabulary layer.

Wiring points are all in `app/src/state/slices/layoutSlice.js`, beside the pattern calls they
mirror: the CURATOR press (math on its own seeded stream, press + 0x40000), the CHAOS roll (math
and family on streams derived from the roll's seed), the LOOK pass (math re-step + family), the
VOICE pass (math drift). In the LOOK and VOICE passes the new streams are pure functions of
(seed, press counter) — stageDealPress and kineticBirthPress respectively, the #2037 birth-die
pattern — so they consume none of the passes' dice: every downstream deal (the poem landing, the
round, the stage deal, the birth) draws exactly what it drew before this wiring. That law is
pinned by the fieldReview census, which counts those landings exactly (see Verification). The
CURATOR press's stream sits at press + 0x40000 in its channel's register, the next free slot
below the poem bases (0x50000+). No one-writer file (liveLoop / liveResolve / particles) is
touched; no new record family or schema; square corners throughout (no UI surface changes at
all).

## Not built — a question for Matt (BEATS mood leans)

The BEATS half of the deal wiring is **not** in this slice, because its ruling is only half on
record. What the record holds (issue #2709 comments, 2026-12-09; open-questions item 21): BEATS
is the Queen's beat shelf; the shelf reads the kinds on stage as a mood input only and never
changes them; the leans are **+0.1 per kind, +0.3 per mood**; and the kind→mood assignments
themselves were to be agent-drafted and ruled on by Matt. That draft is in none of the records
this build can reach — not the issue, not the repo, not the goal's question bank. The weights
without the assignments do not determine the map (nineteen-plus kinds across four families, six
moods on the shelf: calm, drive, lift, sparse, shift, weird), and inventing the assignments
would be deciding a taste call Matt reserved. **Question for Matt: what is the kind→mood map —
which kinds lean to which of the shelf's moods?** With that answered, the wiring is small: the
shelf's picker (`curator/setLive.js` choosePattern) gains the stage's kinds as a scored input at
the ruled weights.

## Verification (branch tree)

- New suites: `fx/mathRoll.selfcheck` 12 checks, `curator/creatureFamilyRoll.selfcheck` 6 checks
  — module law plus store-level proof through the real passes (a chaos roll re-deals a standing
  math track and adds at most one; the LOOK pass re-steps, the VOICE pass drifts; a set family
  moves on some chaos rolls and some look passes; a citizen standing off keeps its family).
  Registered in `app/selfcheck.manifest`; the system manifest was regenerated
  (writeSelfcheckManifest; the panels-hooks / contract-pin / tooling-belt regenerations came out
  byte-identical, so only the one generated file changed).
- Neighbourhood, all green: patternRoll 7, mathFilters 9, mathKinds 4, creatureAssembler 11 (the
  creature-records guard does not trip on the new files), kineticRoll ok, kineticSweep ok,
  selfcheckManifest 11, kcContractPin / kcDocsBorderline / kcPanelsHooks / kcToolingBelt all OK.
- Dice family, 15 runs each, before and after the stream fix below: diceLanding, poemRow,
  roundWiring — 15/15 every run.
- **A bug this build caught in itself, and fixed.** The first full sweep (below) showed the
  fieldReview census at 156 landings against its exact pin of 152: the first cut of the LOOK /
  VOICE wiring drew its streams from the passes' shared dice (`mkRng(die(...))`), and every draw
  after those points — the poem landing above all — shifted, the same mechanism as the #2107 /
  #2252 census re-pins. Rather than re-pin the census to the new weather, the wiring was changed
  to the stream-free derivation described above; the census now passes at its original pin, and
  fieldReview (18), fieldReviewLadder (21), fieldReviewQuiet (16) and personaActionRecord (11)
  are green with no assertion touched anywhere.
- Full selfcheck sweep (continue-on-error over the manifest, run against the pre-fix tree):
  **940 pass / 11 fail.** The 11, each classified: swarmWasm, rollSafety, accum — the standing
  sandbox-environmental set, failing identically on clean main here; liveLoop.dishFluid,
  pausedRecallPresent, bgWhiteScene — governor / presented-frame suites that fail under sweep
  load and **pass solo on this branch** (pausedRecallPresent also passes solo on clean main);
  stillBakeWait — its browser section cannot complete a load in this sandbox on either tree
  (A/B: clean main dies at the same place, after the same two Node checks; the bake-wait still
  budget under SwiftShader, the same wall the magnets job hit); fieldReview, fieldReviewLadder,
  fieldReviewQuiet, personaActionRecord — the stream bug above, fixed and re-verified green.
  After the fix, all 55 suites that reference the touched passes or modules were re-run: green
  except rollSafety (environmental, above).
- Lint 0 errors (11 warnings, the standing baseline); format:check clean; build green.

## Captures

Owed at the review lane, honestly: the visible change is a CHAOS roll sometimes landing an
"M 1" math track in the layer stack (and the frame taking its tone grade), a standing math
track's chain changing across rolls, and the creature tile's family option moving after a roll.
The agent-UI bridge refuses KINETIC presses by design (its registry says a stateless call cannot
reproduce the route honestly), and full-app screenshots time out in this sandbox, so the
before/after pair belongs to the coordinator's localhost review of the published PR. The
store-level suites above prove the state changes themselves.
