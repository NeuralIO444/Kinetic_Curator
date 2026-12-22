# claude/2925-smooth-flight: HYPE and DEEP fly at half speed and ease in and out (#2925)

**What changed.** Both modes run on their own half-rate clock: the same flock, half the pace, wingbeat included. And no bird takes a push at
once any more. It follows the push through a short lag, so speed builds and lets go along a curve, turns become arcs, and frame-to-frame
noise averages out. HYPE no longer bounces off the edges: a moth feels the wall 150 px away and rolls off it. DEEP follows HYPE, and its
birds now turn toward their heading instead of snapping to it.

| Measured on the shipped voices | HYPE before | HYPE now | DEEP before | DEEP now |
|---|---|---|---|---|
| Median speed, px a second | 57 | 30 | 288 | 144 |
| Hardest 1% of speed changes, px/s² | 21,047 | 1,168 | 12,828 | 722 |
| Fastest turn (99.9%), degrees a second | 372 | 186 | 5,519 | 180 |

**When you see it.** Tap HYPE or DEEP, load either voice, or land on them with CURATE or the dice. A keep, link or take made before flies as it did.
(The PHI voice still loads its older spiral; that is not part of this.) Looks that use the HYPE engine (GRAZERS, for one) get it too when they are dealt again.

**Choices for Matt** (constants in `app/src/engine/calmFlight.mjs`): the lag (half a second on the wall clock), and the 150 px roll from the edge.

**Limits.** Bumps between birds go through the same lag, so contact is softer too. A drawing hand still pushes at full strength. The experimental GPU swarm (off by default) does not know the eased push, so
these two modes always fly on the CPU step.

**Captures.** `docs/review/2925/flight.mp4`: HYPE on top, DEEP below, before on the left and after on the right, with fewer and smaller birds
than the voices ship so one can be followed. Made by `capture.mjs` beside it.
