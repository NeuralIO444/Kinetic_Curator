# CHOREO step 6: flocks and creatures feel the wind

Refs #3060. Garden law 14 (`FLOCK_GARDEN_LAW`); a take from before it flies as it was recorded.

- **Flocks** (swarm, HYPE, MURMURATION): the stage's one wind carries the air they fly in. They steer, spread and keep apart as they did. It goes out and back with the same heading, sway and gusts as the breeze on placed marks. DRIFT is how far, LIFE how much each body goes its own way, loudness lifts it, big bodies go less, MOTION scales it, and it stays within CHOREO's limit on a mark.
- It moves places and not speeds: these flocks fly at their top speed most of the time, so a push on the speed was measured and came to nothing.
- **Creatures over a formed pin**: their own hover (three waves at three rates) is replaced by the same wind, and their wings go at MOTION's pace, so at Still they rest on their pin. Told to hold still, they only breathe.
- **The whole-picture sway by LIFE** on a stage of nothing but flocks is gone under law 14: it stood in for the wind.
- `engine/choreo/flockWind.mjs` holds both; the swarm step on the graphics card gets it the same way, after its own step.

Left out: letting the CULTURE solver pose the creatures (#2828, #2829, #2830) changes their bodies, not the wind; each has a review of its own.

QA: HYPE with about 70 marks, no sound. The whole cast drifts to one side and back over about eight seconds. MOTION at Still: it does not.
