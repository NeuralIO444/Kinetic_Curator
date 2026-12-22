# claude/2981-heroes-turn: HEROES turn half round again (#2981)

**What changed.** HEROES now turn about 180 degrees, 20 either way. Before, a half turn in radians was added to a rotation in degrees, so
they turned about 3.

**What did not.** Which marks are heroes, their size and place, and every stage with HEROES off.

**Limits.** Any saved stage with HEROES on looks different. You see it only where marks share a direction and the shape has a top: with the
full ROTATE range, or a round shape, a half turn doesn't show.

**Captures.** `docs/captures-2981-heroes/before.png` and `after.png`: HEROES on HIGH over triangles that all point up.
