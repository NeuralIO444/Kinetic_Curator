# claude/2931-shape-family: six shape modes follow the layout rulings (#2931)

Stacked on the CORAL, BLOOM and BRANCH change (#2924), which adds the layout law these use. Merge that one first.

| Mode  | Before                              | Now                                                                                                           |
| ----- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| RAD   | every ring had the same mark count  | clear rings: a ring's count grows with its size, and marks stand twice as close along a ring as between rings |
| PACK  | small circles huddled in clumps     | touching circles, big to small, fill the stage with no overlaps (#1195, "high density")                       |
| CELL  | about 16 even cells of loose marks  | about 5 big territories and 10 to 15 small ones, each tiled to its borders at its own tilt (#1196)            |
| ORBIT | the same three planets every seed   | two to six planets, dealt per seed, each orbit closed                                                         |
| FLOW  | one sine ribbon                     | three to five waves stacked down the stage                                                                    |
| BRUSH | a straight hand unless WOBBLE is up | the hand staggers in wide smooth bends and turns back before the edge                                         |

**Back to their own systems.** Matt's note on the first version was that the modes blurred into scatter. So each one now shows its structure:
RAD its rings, PACK its touching circles, CELL its tiled territories. JITTER moves a mark on a drawn shape at 30%, because the default 24 px
breaks a ring or a wave apart.

**One thing to know about PACK.** The SCALE range now sets how far big and small are apart. When it is too small to fill the stage, every
circle is drawn larger by one factor.

**PHYLLO is not in this change.** Its slow drift needs a clock from `gl/liveResolve.mjs`, which the Garden lane holds until #2846
closes. The drift and the named angles come together in the next change on this issue.

**Old work is safe.** Takes, projects and links made before this carry no law stamp and keep their look.

**Changed test.** `cutRank.selfcheck.mjs` pins one full deal, which lands on PACK. The pinned text gains `"layoutLaw":1` at its end.
Nothing else in it moved.

**Fixed after review.** CELL crashed when COUNT and DENSITY were both at their lowest, with one or two marks to draw.

**Checks.** `shapesLaw1.selfcheck.mjs` (new, 8 checks) measures each ruling against the old layout at the same seeds. The suites
for state, data, curator, layout and placement were run locally.

**Capture.** `docs/captures-2931-shape-family/sheet.png`: the left column is before, the other three are new seeds.
