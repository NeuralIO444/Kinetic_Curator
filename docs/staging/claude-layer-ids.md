# Staging: claude/layer-ids. Two layers can no longer share an id

No issue. A new layer's id was the millisecond plus one of 10,000 random numbers, so a layer and its copy made in the same millisecond could get the same id, once in about 10,000 times. It turned `patternTrack.selfcheck` red on #3040. On the stage, two layers with one id would share a snapshot and answer to each other's controls.

Ids now carry a counter as well. Saved layers keep the ids they have.

Check: `state/patternTrack.selfcheck.mjs` stops the clock and the dice and makes three layers; without the fix they all get the same id.
