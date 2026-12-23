# Soft shadows and bounced color from the one sun

Closes #2798. Built on #3045 (bevels) and #3043 (POOL colors), which merge first.

With FILM on, marks throw soft shadows on what lies below their layer, and their color lands on the ground round them. New dial in BUILD, under the sun: **CAST**. Matt's ruling: on with FILM, gently, with a dial. So a new sun starts at 50%. A sun saved before this has none, and with FILM off nothing changes.

- A shadow is crisp at the mark's foot and widens the further it falls. A low or far sun throws a long one, up to 110 scene units.
- A red mark warms the paper beside it and tints its own shadow.
- CAST replaces the contact shadow on layers that have one, and is at least as strong. With CAST at 0 the contact shadow is as before.
- It comes on and goes out with the sun, and the dial glides.

## How

`gl/sunField.mjs`: three passes per content layer. The marks at half size with mips, one march towards the sun (shadow) with a wide blur (bounce), then laid over what is below before the layer lands on it. In linear light, with no history, so a take, a still and the stage agree.

The issue proposed radiance cascades. They solve many lights at once; this stage has one sun by law, so one march per pixel gives the same three things (an edge that widens, no noise, the marks' own color) in one pass instead of five.

## Choices for Matt

- The starting strength (50%), the size of the sun (how fast an edge softens, 0.4) and how high a mark stands (20 units).

## Left out

- Marks of the same layer do not shade each other: a layer's marks stand at one height, as the contact shadow already rules.
- With trails (ACCUM) on, marks shade the marks of layers below but not the bare ground: a frame that feeds the trails has no ground, and a shadow laid there would pile up darker every frame.
- Milliseconds on the stage Mac and an iPad: the container has no graphics card, so the cost is an estimate (6 ms) and goes to the speed pass. The governor sheds it on the contact shadow's rung.
