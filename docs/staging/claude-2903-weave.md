# claude/2903-weave: WEAVE, strands cross in paint order (#2903, #2899 to #2902)

**What changed.** Under garden law 9 the live stage weaves. Marks are grouped in strands (one per style in the cast), and once a phrase
neighbouring strands slide over and under each other, starting at the stage centre and settling back to the authored order before the
phrase ends. Only paint order moves: no mark changes place, size, angle or colour.

- WV1: the `weave` family in the garden canon (span and edge in beats, one record per style).
- WV2: the pass on the live stage, in `app/src/engine/weave.mjs`, applied last in `gl/liveResolve.mjs`. The lead never moves.
- WV3: DAVIS deals it, TASTE scores the deals, LOIS damps, and it lands on the phrase.
- WV4: the governor can shed it (home in 2 beats), and X-RAY has one readout line.

**What did not.** Takes stamped with garden law 8 or lower, draw law 0, overprint and the swarm layouts paint exactly as before.

**Choices for Matt** (constants at the top of `weave.mjs`): how much of the stage a pass takes (0.7 at least), how often a phrase rests
(1 in 4), how much clutter TASTE allows (0.35), how much of a supporting hero may be covered (0.5), and that a QUEEN hit just before the
phrase makes the pass start one bar later. With fewer than two styles on stage, the strands fall back to the cast roles.

**Limits.** You see it only where marks overlap: a sparse stage with small marks shows little. There is no control to lock a strand yet. With more than eight figures wearing
ornaments on one stage, the stage's ornament budget is spent in paint order, so an ornament can pass from one figure to another as they cross.

**Captures.** `docs/review/2903/stills.png` (desktop size on top, phone size below: home, front halfway, height of the pass, home again) and
`docs/review/2903/pass.mp4` (one phrase at 120 BPM), both with the garden's other motion held still. Made by `docs/review/2903/capture.mjs`.
