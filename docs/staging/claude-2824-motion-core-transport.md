# Staging: FLOW and PATH stack through Motion Core (#2824)

Branch `claude/2824-motion-core-transport`, on top of #2823. Closes #2824. Byte-identical, with one fix named below.

`applyTransport` keeps its integrator and its store. What it shows now folds through `composeChannels` like every other CPU
mover, for both FLOW and PATH. FLOW and the four path families are registered sources (`transport:flow`,
`transport:path-orbit` and so on). A path source asks the pass itself at a given step; the FLOW source walks the same step
from home.

**Fixed on the way:** on a PATH layer, a mark the artist pinned (or a heavy solid its family holds still) was shown at whatever
offset was last left in a scratch array, which could be another layer's. It now stays home, as it already did under FLOW. A take
where a mark was pinned part way through a PATH plays differently there: the mark goes home instead of freezing where it was.
A mark pinned from the start of a fresh session is unchanged.

**Not wired:** the running app does not load these source records. The stage runs the same functions directly; the records are
read by the mover law's check, which holds them equal to the stage.

**Checks** (`moverLaw.selfcheck`, 14): each source equals the offset the stage shows, bit for bit; the pinned mark stays home;
the undo restores the cached positions. `travel.selfcheck` passes unchanged (741).
