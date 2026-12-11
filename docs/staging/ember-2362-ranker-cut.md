# Staging — #2362 slice B: the ranker binding at LOIS's cut

Branch: `ember/2362-ranker-cut` (off origin/main at 32aafbaf). Not pushed; no PR opened — coordinator publishes.

## The build

Shape 1, as ruled by Matt on 2026-12-11 (issue comment 7623662263): when LOIS cuts a
standing look, the re-deal is no longer chosen by one blind dice pick when her
per-persona adjust head has earned in — the cut enumerates its candidate re-deals,
the unchanged ranker orders them, and the re-deal carrying the head's top-ranked
move is dealt.

- **New module `app/src/state/cutRank.mjs`** — the whole binding, pure:
  - `cutRedealCandidates({ state, dealtParams, pool, deck })` — one candidate per
    look in the re-deal pool, in pool order. A candidate's landed params come from
    the real `lookPass` merge for that single look under a stub die
    (`mkRng(CUT_RANK_STUB_SEED)`): the merge is die-free (only the pick and the
    asset-pool deal draw), so the stub's values never reach a candidate. A
    candidate is expressed as its per-key move set (`paramDiff` against the dealt
    hand), each move in the slice-1 record shape `{ parameter, before, after }` —
    the shape the ranker already eats. Candidates carry changed moves only, and no
    context: no live LOIS context numerics exist on main (the premise report's
    finding), and none were invented.
  - `rankedCutLook(taste, {...})` — reads the earn-in gate FIRST through
    `makePersonaAdjustScorer` (the same law `personaAdjustGateState` reports):
    below the bar it returns null before generating anything. With the gate open
    it flattens the candidates' moves (each tagged with its deal), ranks them with
    the unchanged `rankPersonaAdjustments`, and returns the candidate owning the
    top-ranked move. If the head scores none of the moves, it also returns null.
- **`runRound` in `app/src/state/slices/layoutSlice.js`** — the only call-site
  change: compute `ranked` (null unless the pool is non-empty and the gate is
  open), then the SAME single `lookPass` call deals with `looks: [ranked.look]`
  when ranked, else today's full pool. With a one-look list, `pickOther` consumes
  exactly one die draw — the same count as today's full-pool pick — so the
  winner's pool deal draws identically to a hypothetical today-path that picked
  it. Under a held hand (armed mode / locked composition) every candidate merge
  is held, all move sets are empty, the helper returns null, and today's path
  runs; a held winner would also be rejected by the existing honesty guard
  (lookId === killed), exactly as today.
- **Untouched, by law:** `rankPersonaAdjustments` and the rest of
  `curator/tasteHead.js`; `kineticSweep.mjs`; personaManifest; the MCP server;
  DAVIS (not bound — his corpus is empty by law); the one-writer files
  (liveLoop.mjs, liveResolve.mjs, particles.js).

## The three law proofs (new suite `app/src/state/cutRank.selfcheck.mjs`, 8 checks)

The suite drives the real store (roundWiring's road) under a stubbed Math.random —
the stub IS the recorded dice; every draw is logged and the voice pass at the cut
is recomputed from the log for the cross-checks. Scenario: seed 3079, first cut
lands on round 1 (chapter engraving, scope koz, killed look etched-colony, pool
[kunstformen, specimen-drawer, copperplate]).

1. **Earn-in gate — gate shut is the pre-slice cut, byte for byte.** The golden
   was harvested from the pre-change tree (and re-derived mechanically from a
   pristine origin/main worktree during this build after a transcription slip in
   the behave-key region was caught by the test itself): with no taste loaded,
   the cut deals kunstformen, lands the identical layoutParams JSON byte for
   byte, deals the identical asset pool, and records the identical cut record.
   A loaded but below-bar head (199 labeled rows) changes nothing either.
2. **Replay law.** The gate-open scenario is replayed from its recorded inputs
   (reset state + dice stream + taste) 15 times inside the suite and lands on
   the identical chosen re-deal, params, cut record, and dealt pool every time.
   Helper-level: candidate generation is identical across repeated calls, and
   the winner recomputed from the round's own record (snapshot + dice-log
   playback + deck rebuilt at the recorded chapter/scope) equals the hand the
   live cut dealt. The suite file itself was also run 15 times end-to-end:
   15/15 passed.
3. **Gate-open behaviour.** With a synthetic earned-in LOIS head (the slice-2
   fixture shape: 250 labeled rows, held-out 0.5, one split on direction), the
   same recorded state deals **copperplate** — the ranker's top candidate —
   where the gate-shut run deals kunstformen, the single RNG pick. Same killed
   look, same pool; only the choice changes, and a helper-level check pins that
   the dealt hand is exactly the candidate owning the ranker's top-ranked move.

## Suites run

- New: `cutRank.selfcheck` — 8 checks, 15/15 full-file runs green.
- Taste/ranker family: personaAdjustHeads (28), personaAdjustGateEquivalence (4),
  personaHeadsBridge (11), tasteHead OK, taste ok, tasteLedger (16), poemFit (8),
  personaActionRecord (11), personaUndo (9), personaRollback (6).
- Layout/cut family: kineticSweep ok, roundWiring (5; also 10/10 repeated runs),
  roundTable (14), loisCut (5), loisJudge OK, loisRank ok, chapterWalk ok,
  chapterNarrow (13739), chapterNarrowWiring (7), kineticScope ok, kineticRoll
  ok, diceLanding OK (also 10/10 repeated runs), stageKineticDeal (17),
  kDealOrder (9).
- Poem invariants (the cut mutates state adjacent to the poem system):
  poemRow (16; also 15/15 repeated runs), poemLife (12), poemRegister (5).
- layoutSlice source-pin suites: swayMark (10), director (25), doctrineLayout
  (25), hybrid (17), refineMutate ok, curate ok, loisActivity ok, fieldReview
  (18), canonSettings ok, dice OK.
- Manifest: suite registered in `app/selfcheck.manifest` after roundWiring;
  `node scripts/writeSelfcheckManifest.mjs` regenerated
  `app/scripts/selfcheckSystem.manifest.json`; selfcheckManifest suite passes
  (11 checks).
- Lint: 0 errors (11 pre-existing warnings, none in the touched files).
  Format: `npm run format:check` clean. Build: `npm run build` green.

## Captures

None staged — honestly. With today's zero-row corpus the gate is shut and the
stage is byte-identical to today, so a screenshot would show nothing this slice
changes; the visible behaviour differs only once a real head earns in, and no
real head exists yet. The PR's Review this checklist leans on the gate-open test
evidence above instead of a staged capture.

## Draft PR body

---

**LOIS's cut learns to choose (per-persona heads, slice B)**

Plain language: until now, when LOIS cut a look she didn't like, the replacement
was picked by a single dice roll. The per-persona "head" — the part that learns
from Matt's kept-vs-overridden rulings — was built and tested earlier but never
connected to a live moment. This change connects it at exactly one moment: the
cut. When the head has earned in (at least 200 labeled rulings and a held-out
score at the bar), the cut lays out every replacement it could deal, asks the
head to rank the moves each one makes, and deals the replacement carrying the
top-ranked move. Below the bar — which is where things stand today, with zero
labeled rows — nothing changes at all: the same dice pick, byte for byte, proven
by a golden test pinned to the pre-change behaviour. The ranker itself is
unchanged; DAVIS is not connected (his ruling corpus is empty by law).

This is one slice of the per-persona heads work (issue 2362 in the tracker); the
parent issue stays open for its remaining slices.

Review this:
- [ ] The bottom line: with no trained head (today's state), a cut behaves
      exactly as before — the new suite's golden test pins the old outcome byte
      for byte.
- [ ] With a synthetic trained head, the cut deals the head's top-ranked
      replacement instead of the dice pick (suite evidence in
      docs/staging/ember-2362-ranker-cut.md).
- [ ] Replaying a cut from its recorded take lands on the identical replacement,
      15 times over (same suite).
- [ ] Nothing to look at on stage yet: the difference only appears once a real
      head earns in. No captures staged, on purpose.

Localhost: http://localhost:5173/Kinetic_Curator/

tech check PR #N

No issue

---
