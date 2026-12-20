# Staging — #2746 TL5.1 retune: the wave branches (WAVE_BRANCH_DEFAULT 1 → 2)

Branch `agent2/2746-wave-branch-2`, off main `8baeb60`. Refs #2746 (closed; TL5.1 landed via PR #2878).

## Ruling
Matt, Dec 17, 2026 (~11:03 PM PT), recorded on #2746: **the TL5.1 wave branching default is 2.** The wave splits as it
propagates, like teamLab's lamps. **The default speed is not touched.** That choice is still open.

## What it does
- **`engine/wave.mjs`:** `WAVE_BRANCH_DEFAULT` changes from `1` to `2`. Its doc comment now records the ruling, and the
  module header now says the branching default is Matt's ruling, not a taste default (the default speed is still
  listed as open). No other line changes.
- **What it reaches:** every caller that leaves `branch` unset now ranks with branch 2:
  - `gl/tintWash.mjs` `waveRanks(pts, options)` (the hop rank behind WASH, TL5.2);
  - `engine/kernel/beatChoreo.mjs` `waveRanks(list)` (the state-wave choreography, TL5.3, on the deal path).
  No caller passes an explicit `branch`.
- **Untouched:**
  - the default speed (`waveArrivals`: the front still crosses the stage in `mixSeconds`);
  - `JITTER_K`, `MAX_CHAIN_ITEMS` and the Euclidean fallback;
  - the one-writer files.

## Re-pins
`engine/wave.selfcheck.mjs` is the only suite that pinned the old default:
- **"the chain starts at the item nearest the centre":** now checks the default, branch 1 and branch 2. The
  "one chain through all 60" pin now names `{ branch: 1 }` explicitly; before, it relied on the default being 1.
- **"rank is the hop count normalised 0..1":** its one-item-per-hop pin now names `{ branch: 1 }` explicitly.
- **New: "the default branching is 2 (Matt, Dec 17, #2746)":**
  - `WAVE_BRANCH_DEFAULT === 2`;
  - no options gives the same result as `{ branch: 2 }` for both `hopCounts` and `waveRanks`, across six seeds;
  - the default is shallower than branch 1.
- The suite has 14 checks before and 15 after. No golden hash is weakened.

No other suite pinned the old default. I searched the repo for `WAVE_BRANCH`, `branch: 1` and "branch 1" in .mjs,
.js, .json and .md files: the only hits are `wave.mjs` and its suite.

## Verified (branch tree, `npm ci` in `app/`)
- **Targeted, 25 times:** `wave`, `tintWash`, `stateWave`, `beatChoreo` and `itemMorph` selfchecks, 125 runs with 0
  failures. All five are green on main before the change as well.
- **Wider, 3 full passes:** every manifest suite that mentions wash, wave, choreo, morph or deal (329 suites, run 2
  at a time) was run three times. That is 987 runs with 0 failures (the deal path rolls live dice, so the repeats
  are the point).
- **Manifest and contract checks:** `selfcheckManifest`, `kcContractPin`, `kcRecordContracts` and `kcDocsBorderline`
  all pass. No manifest regeneration was needed: no suite was added or removed.
- **Lint:** `eslint` reports 0 problems on both files and `prettier --check` is clean.

## Follow-up commit: junk `branch` falls to the default (Matt, 2026-12-18 ~18:30 PT, on #2746)
- **`hopCounts`:** exactly `1` is one chain; any number ≥ 2 branches 2; anything else falls to `WAVE_BRANCH_DEFAULT`
  (2), the same as leaving it unset. That covers `'x'`, `0`, `1.5`, negatives, `NaN`, numeric strings, `null` and
  objects. Before this commit, junk read as 1.
- **`wave.selfcheck`:** the old pin "junk reads as 1" (`'x'` → one chain) becomes a loop over 10 junk values, each
  asserting the default, plus an explicit "exactly 1 is one chain". Still 15 checks.
- **Callers:** none pass `branch`, so nothing on stage changes.
- **Re-verified:**
  - the five targeted suites × 25 = 125 runs, 0 failures;
  - one full pass of the 329-suite wider set, 0 failures;
  - lint and prettier clean.

## Rulings since staging (no further change here)
- **Default speed:** one MIX, as built (Matt, 2026-12-18, on #2746).

## Not done
- No PR and no merge. Ember QAs and publishes.
- No stage captures: ranks are pure numbers here, and WASH and the state wave draw them unchanged.
