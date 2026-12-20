# Staging — WEAVE WV0 (#2898): sleight's depth key + wavefront, extracted

Branch `agent2/2898-depth-key`, off main `5f02eb6`. Closes #2898. Epic #2903, spec `docs/design/weave-spec.md` §4.

## What it does
- **New `engine/kernel/depthKey.mjs`** holds the pieces the live WEAVE (WV1/WV2) and sleight's play-timeline morph
  (#2868) both need:
  - `ORDER_SETTLE` (0.9);
  - `depthWeight(t)`;
  - `depthKey(fromRank, toRank, w)`;
  - `sortByDepthKey(entries)`, the stable sort;
  - `wavefront(list)`, the centroid-out distances.
  The beat-quantized 16th-note slots were already shared in `engine/kernel/beatChoreo.mjs`.
- **`engine/kernel/itemMorph.mjs`** imports them instead of carrying its own copies. Each call site is the very
  expression it replaced. (−35/+10 lines.)
- **Pure refactor:** every morph is bit for bit what it was.

## Verified (branch tree)
- **Byte-identical:** 3,000 `blendItems` frames (300 random scenes × 10 eased t values, plus `planMorph`) compared
  against the pre-extraction module, with 0 differences.
- **New `engine/kernel/depthKey.selfcheck.mjs`, 5 checks:**
  - weight and key equal the old inline expressions bit for bit (`Object.is`);
  - the sort is stable;
  - wavefront centroid, junk values and an empty list;
  - itemMorph carries no second copy.
- **Existing suites:** `itemMorph`, `beatChoreo`, `stateWave` and `tintWash` pass.
- **The 329-suite wave/wash/choreo/morph/deal set:** 324 passed. The other 5 are not this change:
  - `beastDraw.selfcheck` was deleted on main by #2884 (a stale list entry);
  - `rollSafety` fails identically on main in the 2-core sandbox, where the GL render runs out of memory;
  - 3 heavy browser suites (`bgWhiteScene`, `castRestartStability`, `stillBakeWait`) exceed the sandbox and are left
    to CI.
- Lint and prettier are clean.

## Coordination
#2868 (sleight moves to the play timeline) edits the same file. Whichever PR lands second rebases; the play-timeline
morph must stay byte-identical.

## Choices for Matt
None.
