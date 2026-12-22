# claude/2930-scatter: STRAT, POIS, GAUS and NOISE retuned (#2930)

Stacked on the structured modes change (#2929). Merge that one first.

| Mode  | Before                                    | Now                                                                       |
| ----- | ----------------------------------------- | ------------------------------------------------------------------------- |
| STRAT | one random point per cell                 | the points then push each other apart, so the spacing is even             |
| POIS  | one minimum distance over the whole stage | the minimum distance breathes: tight regions and loose ones, still strict |
| GAUS  | fixed spread                              | a SPREAD control in LAYOUT, 3% to 45%. It is 14% until you move it        |
| NOISE | a plain grid until DISPLACE is raised     | big, smooth swirls of its own, and DISPLACE adds to them                  |

**CELL and BRANCH are safe.** They build on `poissonPointSet`, which is untouched. The breathing scatter is its own set.

**Old work is safe.** Takes, projects and links made before this carry no law stamp and no SPREAD, so they do not move.

**Later.** The live drift of NOISE when DISPLACE is up is worked out in `gl/liveResolve.mjs`, which the Garden lane holds until #2846
closes. Until then that drift keeps its old, finer pace on top of the new swirls.

**Checks.** `scatterLaw1.selfcheck.mjs` (new, 5 checks). The suites for state, data, curator, panels, layout, placement and GL that
need no browser were run locally. The agent UI manifest and the stress baseline gain the SPREAD control.

**Capture.** `docs/captures-2930-scatter/sheet.png`: rows are STRAT, POIS and NOISE (left column is before, then three seeds), and GAUS at
SPREAD 14%, 3%, 22% and 45%.
