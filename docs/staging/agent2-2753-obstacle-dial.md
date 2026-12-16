# Staging report: teamLab TL6.2 (#2753), the swarm reads the OBSTACLE dial

**Status: STOPPED before building. Needs a `particles.js` grant and two rulings.** This commit is this report only: no source, selfcheck or manifest change.

Branch `agent2/2753-obstacle-dial`, stacked on `agent2/2752-rock-stream` at ecec004. Builder: agent2 (Opus 5.5); QA must be a different model. Read on 2026-12-16: the issue body, the 2026-12-09 research update, and its one comment (the stream ruling). The premise holds; only the fence stops it.

## Why it stopped

The swarm's attractor is applied in one place, the force loop in `engine/particles.js` (l.1554-1582). The issue asks for the obstacle force "in place of the bare attractor", and names `particles.js` as the file. No grant for it is recorded on the issue.

**`liveLoop.mjs` and `liveResolve.mjs` are not needed** if the dials live in `layoutParams`: the resolver already spreads the whole object into `system.update` (l.928), and the bake passes it too. The pointer already reaches the swarm, and a present hand already replaces it.

## The lines needed, all in `app/src/engine/particles.js` (line numbers at ecec004)

1. After l.59, the import:

```js
import { obstacleFor, pointerForce } from "./obstacle.mjs"; // teamLab TL6.2 (#2753)
```

2. After l.127 (`ATTRACTOR_GAIN`), a scratch object, so the loop allocates nothing per body:

```js
const ROCK_OUT = { x: 0, y: 0 };
```

3. After l.1370 (`attractorCurrents`), once per step:

```js
const rock = obstacleFor({
  dial: layoutParams.obstacle,
  radius: layoutParams.obstacleRadius,
  seed,
  step: this._step,
});
const well =
  rock.on && attractor
    ? {
        x: attractor.x,
        y: attractor.y,
        pulls: gravityWells > 0 && attractMul > 0,
        strength: gravityWells * attractMul * ATTRACTOR_GAIN * seekMul,
        drift: ATTRACTOR_DRIFT_SPEED * attractorDriftSign(seekMul),
        currents: attractorCurrents,
      }
    : null;
```

4. Before l.1549 (the #454 comment above the attractor block), per body:

```js
if (
  well &&
  pointerForce(rock, well, pxi, pyi, VX[i], VY[i], m, VX[i], VY[i], ROCK_OUT)
) {
  fax += ROCK_OUT.x;
  fay += ROCK_OUT.y;
}
```

5. One guard line added at the top of the attractor block's condition (l.1554): `!rock.on &&`. The block itself stays as written, so at 0 the engine runs today's code.

The second `VX[i], VY[i]` is the stream ruling: the stream is the body's own velocity, which already carries wind and flocking.

## Proof, in a scratch copy outside the repo

The lines above were applied to a copy of `app/src`, never to this branch.

- **49 of 50** selfchecks that use `particles.js` pass with the lines in, the pinned motion hashes among them. The one failure is `obstacle.selfcheck`, which looks up the attractor block by its first line. The TL6.1 report said it would have to move; it is not fenced.
- **Wind 0, dial 1:** the rock parts a swarm moving under its own flocking (table below).

## Finding: the rock's shape needs one change for this ruling

TL6.1 turns motion tangent on the way in **and** on the way out, which is right for a current. With a body's own velocity as the stream, turning the way out holds bodies near the pointer. Turning only approaching motion fixes it. Mean bodies within 50 units of the pointer (150 bodies, 4 seeds, motion law v1, coupling 0.3):

| swarm                   | no pointer | rock, TL6.1 shape | rock, approach only |
| ----------------------- | ---------- | ----------------- | ------------------- |
| cloud, wind 0           | 1.00       | 0.30              | 0.19                |
| murmuration             | 1.03       | 0.28              | 0.21                |
| hype flock, wind 1      | 1.77       | 0.75              | 0.36                |
| hype cruise, wind 0     | 1.30       | **1.93**          | 1.12                |
| hype cruise in the dish | 1.35       | **1.50**          | 1.22                |

With TL6.1's shape the two slow swarms end up denser at the pointer than with no pointer at all. This is an edit to `engine/obstacle.mjs` (not fenced) and its checks.

## Retuned values

TL6.1's coupling was tuned on bodies at about 1.2 px/step; the cloud runs at 4.6 to 7.6. These are from the real `ParticleSystem` in the scratch copy, to be pinned when the slice is built.

| value           | TL6.1    | proposed               | why                                                                                                                           |
| --------------- | -------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| coupling        | 0.12     | **0.6**                | with approach only, bodies within 50 units drop to 0.05 (cloud), 0.07 (murmuration), 0.18 (flock), 0.74 (cruise), 0.66 (dish) |
| coupling ÷ mass | no limit | **at most 0.5 a step** | the lightest bodies (mass 0.4) would overshoot otherwise                                                                      |
| radius          | 120      | **120**                | 80 makes a small hole; 200 stops clearing slow swarms                                                                         |
| wake curl       | 0.8      | **0.8**                | 1.2 pulls bodies back behind the rock in a flock                                                                              |
| steps per side  | 90       | **90**                 | strongest side-to-side curl in the cloud of 45 / 90 / 150                                                                     |

The wake is a weak effect here: the side-to-side swing is clearest in the cloud and close to noise in slow swarms. Slow swarms thin out round the pointer; they do not clear completely.

## Rulings needed

1. **The `particles.js` grant**, limited to the five edits above.
2. **Approach only:** may TL6.2 change the rock's shape as described? Recommended: yes.

## Choice for Matt with a default: scene or rig

Default: **scene**, as optional `layoutParams` keys (`obstacle`, `obstacleRadius`), absent at 0 so saved projects and recorded inputs keep today's shape. It needs no more fenced lines. They travel with a recipe and are set per layer. Looks, KINETIC and CURATOR leave the dial alone (12 of 12 presses each on the default store).

Rig would keep them out of recipes and apply to the whole stage, but needs at least one `liveLoop.mjs` line as well.

## The rest of the slice, not fenced

- `gl/gpuSwarmHost.mjs`: a layer with a pointer and OBSTACLE > 0 is ineligible, which forces the CPU path for the shadow and the takeover. The issue allows this instead of a GPU port.
- The WASM bake already refuses any bake with a pointer. `cultureSwarmHost.mjs` passes no attractor (the dish is TL6.3).
- OBSTACLE and RADIUS sliders beside GRAVITY, `uiRegistry` rows, range clamps, and selfchecks for all of it.
- Captures for the review lane.

## Checks

`liveLoop.mjs`, `liveResolve.mjs`, `particles.js`: zero diff. No selfcheck was added, so the manifests were not regenerated.
