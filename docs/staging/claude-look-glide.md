# A Look is dealt once, and its marks glide there

**Loop:** tap one Look, then another with a different number of marks. On the way there the whole stage reshuffled several
times a second: at 240 marks, then 239, then 238, every mark was dealt a new place.

**Cause.** The MIX blended every dial, the mark count, the depth tiers and the spacing included. Those have no smooth
half-way. The glide that carries marks between two layouts was aiming at a layout that changed under it.

**Fix.** The dials that place the marks go to the new Look on the first frame, and every mark glides once to its place
there (`gl/lookDeal.mjs`). Colours, effects and all other dials still blend over the MIX. A Look dropped half way glides
to where the stage stands now.

**Unchanged.** A hand on the MIX slider, swarms, and Looks that differ only in smooth dials blend as before. The frame's
input carries a number for each layer that was dealt a Look (`lookDeal`); a take recorded without it plays exactly as it did.

**Proof.** `gl/lookDeal.selfcheck.mjs` (7): through the real resolver, PRAYSTATION to DESSAU, the biggest hop of any
mark in one frame was 251 px and is now 2 px.

**Choice for Matt:** none. It follows his rule "Everything smooth".
