# claude/2930-scatter: STRAT, POIS, GAUS and NOISE retuned (#2930)

Stacked on the structured modes change (#2929). Merge that one first.

| Mode  | Before                                    | Now                                                                                                                   |
| ----- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| STRAT | one random point per cell                 | the points push each other apart and share one size: a calm, even field                                               |
| POIS  | one minimum distance over the whole stage | the minimum distance breathes, and a mark is as big as its room: fine grain in the crowds, big marks in the clearings |
| GAUS  | fixed spread                              | a SPREAD control in LAYOUT, 3% to 45%. It is 14% until you move it                                                    |
| NOISE | a plain grid until DISPLACE is raised     | a net of threads, across and down, pulled out of shape by big, smooth swirls, and DISPLACE adds to them               |

Matt's note on the first version was that the modes blurred into scatter. STRAT and POIS are scatters by their own specs, so they now differ in
size as well as spacing, and NOISE reads as a pulled net and not as loose dots.

**CELL and BRANCH are safe.** They build on `poissonPointSet`, which is untouched. The breathing scatter is its own set.

**Old work is safe.** Takes, projects and links made before this carry no law stamp and no SPREAD, so they do not move.

**Later.** The live drift of NOISE when DISPLACE is up is worked out in `gl/liveResolve.mjs`, which the Garden lane holds until #2846
closes. Until then that drift keeps its old, finer pace on top of the new swirls.

**Fixed after review.** Morphing from a new scene to an old GAUS favorite kept the new SPREAD. It no longer does.

**Changed tests, please look.** `fieldReview.selfcheck.mjs` counts how often a dealt poem lands under too many marks. It was 11 of 152 deals, and all
11 were in POIS, whose marks used to clump. It is now 2, so the exact counts there and in `fieldReviewLadder.selfcheck.mjs` moved. No ordinary deal
needs the strongest repair any more, so `fieldReviewQuiet.selfcheck.mjs` now tests that repair on old POIS scenes with MODE locked. There the same 11
landings come back with the same readings, plus one more, and all 12 are repaired.

**Checks.** `scatterLaw1.selfcheck.mjs` (new, 5 checks). The suites for state, data, curator, panels, layout, placement and GL that
need no browser were run locally. The agent UI manifest and the stress baseline gain the SPREAD control.

**Capture.** `docs/captures-2930-scatter/sheet.png`: rows are STRAT, POIS and NOISE (left column is before, then three seeds), and GAUS at
SPREAD 14%, 3%, 22% and 45%.
