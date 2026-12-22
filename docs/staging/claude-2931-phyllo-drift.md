# claude/2931-phyllo-drift: PHYLLO drifts slowly, and has three presets (#2931)

The last piece of #2931. Matt, Dec 20: "both", animate the angle and name presets for the best angles. Dec 22: one full drift about every
two minutes; SUNFLOWER, PINWHEEL and SPOKES.

**The drift.** The angle between one mark and the next moves a little, so the heart stands nearly still while the rim turns. The arms
straighten, wind the other way and come back, once every two minutes, along a cosine with no corner in it. At its fastest the rim turns 6.3 degrees a second.

**The heads.** A new HEAD control beside DIVERGENCE: SEED (5, 8 or 13 arms, as the seed deals), SUNFLOWER (the golden angle, no arm
stands out until the drift brings them), PINWHEEL (long swept arms) and SPOKES (straight arms). DRIFT ON or OFF is in the same place. DIVERGENCE still turns any of them further.

**What keeps its picture.** A PHYLLO scene kept, linked or recorded before this stands still, as it did. A press on the PHYLLO tile sets it drifting; OFF stays off.

**Choices for Matt** (constants in `app/src/engine/phylloDrift.mjs`). The rim turns 240 degrees and back. At 540 the arms closed up into a disc, so I stayed where they always read as arms.

**Limits.** The drift holds while CAST stands, because the marks were dealt around the heroes' room. It also holds under reduced motion. It counts minutes, not beats, so tempo
does not change it. A mark keeps the colour and fade of the place it was dealt, as the arms carry it round.

**Captures.** `docs/review/2931/drift.mp4`: the four heads, one full drift at eight times the speed. Made by `capture.mjs` beside it.
