# LIVING: a ground that grows

No issue: step 1 of Matt's three-step plan for living textures (approved 2026-12-23, thumbs up on the plan and on the rough clip). This is that clip, in the app, in the palette's colors.

LIVING is an eighth pattern kind, picked by hand like TIDES. Two dyes react and spread across the whole stage, slow currents carry them, and the raised cords are lit from the side: from the sun when one is on. The cords swell a little with the beat, softly in and slow to settle, whether it comes from audio or the metro.

Its dials are the track's own: **density** (how fine), **mix** (how thick the cords are), **relief** (how high they stand, where HERO is for a quilt) and **drift** (how hard the current pulls; 0 holds still). It opens moving. SHUFFLE melts into a new growth.

## How

- `pattern/living.mjs` is the pure half: which tissues are alive when, their colors, the noise. `gl/livingGround.mjs` grows them on the GPU.
- A growth has a history, and a still must not depend on how the stage got there. So a new tissue starts every 24 seconds from the seed and its own number and creeps over the last one behind a soft front. Any moment is the work of at most two short lives, so a still is the same picture whoever asks.
- A still or a movie frame taken in the app grows on tissues of its own, in full. It starts from a copy of the stage's tissue when that is on the way to the same moment, so it shows what the stage shows and is quick. Movie frames carry on from each other.
- An audio route on DRIFT is ignored for LIVING: drift is in how the tissue has grown, not in one frame. The beat swell stays on the stage; stills and movies leave it out.
- The live stage grows with the clock, two or three steps a frame, and never spends more than 120 steps on one frame when it has to catch up. After a jump in time or a new seed it is still growing when a still would be grown.

## Choices for Matt

- LIVING stays out of KIN's and CURATOR's deals, like the other hand-only kinds, until he says so.
- It has no BEATS mood and TASTE does not count it yet. TASTE's list of features is unchanged on purpose: a new entry would make the taste file he is training now unreadable. It joins with the next feature version.

## Changed after Matt's first look

Matt, 2026-12-23: "Slower and calmer". The tissue's own clock runs at half the stage's (`LIVING_PACE`), so growth, currents, colors and the covering front all slow down together, and it costs about half as many steps. The beat lifts the cords 0.2 where it was 0.35, over 0.12 s where it was 0.05, and they take twice as long to sink. Measured on the same 8 seconds, the picture changes 57% less from moment to moment. When it is first switched on, bare patches take twice as long to fill.

## Left out

- Steps 2 and 3 of the plan: marks bending and shading on the tissue, and importing AI-made maps.
- Marks do not dent it (#1796), and it does not follow the DISH culture. A mark that leans to its ground takes the cord color of the place.
- Its cost on the stage Mac and an iPad is an estimate (5 ms) until the speed pass; this container has no graphics card. A picture of a moment the stage is not at (the first frame of a movie from another time) grows from the start, up to about 11,000 small steps: nearly a minute on this container's software graphics, not measured on a real card.
