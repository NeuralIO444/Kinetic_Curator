# Bevels cut from a mark's real edge

Closes #2797. Built on #3043 (POOL colors), which merges first.

The CHIAROSCURO sun carves its bevel from four alpha readings: one narrow soft slope, whatever the mark or its size. This adds a height for every mark, made from how far each point lies inside its own edge, and a choice of how that edge is cut.

- **SOFT**: as before, to the bit. An old project, take or recipe is SOFT.
- **ROUND**: the edge rolls over. Lines become tubes.
- **CHAMFER**: one flat cut.
- **OGEE**: an S, like a picture frame.

BEVEL is how wide the cut is, up to 24 atlas texels (12% of a mark's box). A solid line over a pale fill has an edge of its own. Changing the edge melts from what shows into the new one, like the sun's color.

## How

- `gl/bevelField.mjs` bakes a distance field per atlas by jump flooding on the GPU, in 1024 px tiles, the first time a light asks for an edge. SOFT never bakes, compiles or allocates it. It is half size, one 16-bit channel, with mips: about 3 MB for a 2160 px atlas. It goes with its atlas.
- The field is a pure function of the atlas, so a take, a still and the stage read the same one.
- `light.edge` is absent for SOFT, so old contract hashes stand.

## Choices for Matt

- Which edge a new sun starts with. It ships as SOFT, so nothing on stage changes until someone picks another.
- The widest bevel, 24 texels.

## Left out

- Sharper mark outlines from the same field (step 3 of the issue, optional): it changes silhouettes, so it would be its own switch.
- The bake's time is not measured; the container has no graphics card. It runs again whenever a new mark or color rebuilds the atlas while an edge is on. If the stage Mac or an iPad hitches there, the tiles can be spread over frames: it is on the list for the speed pass.
