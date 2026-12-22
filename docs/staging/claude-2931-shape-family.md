# claude/2931-shape-family: six shape modes follow the layout rulings (#2931)

Stacked on the CORAL, BLOOM and BRANCH change (#2924), which adds the layout law these use. Merge that one first.

| Mode  | Before                              | Now                                                                      |
| ----- | ----------------------------------- | ------------------------------------------------------------------------ |
| RAD   | every ring had the same mark count  | a ring's count grows with its size, so density is even                   |
| PACK  | a few big circles, many tiny ones   | sizes sit in the middle of the SCALE range and fall off almost evenly    |
| CELL  | about 16 even cells                 | about 5 big territories and 10 to 15 small ones, each filled by its area |
| ORBIT | the same three planets every seed   | two to six planets, dealt per seed, each orbit closed                    |
| FLOW  | one sine ribbon                     | three to five waves stacked down the stage                               |
| BRUSH | a straight hand unless WOBBLE is up | the hand staggers in wide smooth bends and turns back before the edge    |

**PHYLLO is not in this change.** Its slow drift needs a clock from `gl/liveResolve.mjs`, which the Garden lane holds until #2846
closes. The drift and the named angles come together in the next change on this issue.

**Old work is safe.** Takes, projects and links made before this carry no law stamp and keep their look.

**Changed test.** `cutRank.selfcheck.mjs` pins one full deal, which lands on PACK. The pinned text gains `"layoutLaw":1` at its end.
Nothing else in it moved.

**Checks.** `shapesLaw1.selfcheck.mjs` (new, 7 checks) measures each ruling against the old layout at the same seeds. The suites
for state, data, curator, layout and placement were run locally.

**Capture.** `docs/captures-2931-shape-family/sheet.png`: the left column is before, the other three are new seeds.
