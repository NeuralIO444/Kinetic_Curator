# Staging: the CPU drivers and rhythm patterns stack through Motion Core (#2823)

Branch `claude/2823-motion-core-drivers`. Closes #2823. The picture does not change: byte-identical.

`composePose` makes a new frozen object for every mark, which is too dear for a pass that runs over 800 marks a frame. So
Motion Core gains `composeChannels`: the same rule (offsets and rotation add, scales multiply) folded in place over a stage's
arrays. `applyKinemeDrivers` and `applyRhythm` both fold through it instead of each carrying its own loop.

BREATH, DRIFT and PULSE are now registered sources (`driver:breath` and so on), read through the stage's own evaluator.
Brush wobble and palette breath do not move the pose, so they are not sources; the check names them, so a new driver has to be
one or the other. ORGANIC and CADENCE have no clock: they are placement, and fold through the rule without being sources.

**Not wired:** the running app does not load these source records. The stage runs the same functions directly; the records are
read by the mover law's check, which holds them equal to the stage.

**Checks** (`moverLaw.selfcheck`, 10): the in-place rule equals `composePose` bit for bit; both passes equal the loops they
replace bit for bit, with and without pinned marks; each source equals the stage's evaluator.

**Found, not changed here:** BREATH and PULSE widen a mark and never make it taller (`scale` moves, `scaleY` does not). Matt
ruled on 2026-12-22 that breathing grows a mark evenly and a pulse stretches and squashes; that comes as its own change, with
a law so old takes replay as they were.
