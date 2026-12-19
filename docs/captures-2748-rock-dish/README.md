# TL6.3 (#2748): the dish round the pointer, OBSTACLE 0 / 50 / 100

`node docs/captures-2748-rock-dish/capture.mjs` (from `app/`).

**These are drawings of the dish's data, not frames of the app.** The CULTURE world has no render path on the stage yet. The world is the real one (`engine/cultureWorld.mjs`, motion law v1). The red cross is the pointer; the dashed circle is RADIUS at its default.

- `swarm-0`, `swarm-50`, `swarm-100`: 140 bodies carried left to right. Each line is a body's path over the last 100 world steps. At 0 a lane runs through the pointer; at 50 and 100 the swarm goes round both sides.
- `creatures-0`, `creatures-50`, `creatures-100`: the take's own cast (seed 5). Each line is a creature's head over 30 seconds, with the creatures drawn where they ended. At 100 one swimmer follows the rock's edge round.
