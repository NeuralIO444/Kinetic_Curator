# Staging report: teamLab TL6.1 (#2752), rock in the stream, the pure obstacle force

Branch `agent2/2752-rock-stream`, stacked on `agent2/2751-wave-state` at 07a2542. Builder: agent2 (Opus 5.5); QA must be a different model. #2752 had no comments when read on 2026-12-16, so its body, the 2026-12-09 research update and spec §7 / §11 are the spec.

## What it does

New `app/src/engine/obstacle.mjs`, pure and **not wired**. Nothing on stage changes until TL6.2 (#2753).

- **The dial** is `force = lerp(attract, part, d)` (R7). At 0 it is today's attractor; at 1 the pull is gone and the pointer is a rock.
- **`part` is a deflection, not a push** (the research update). The caller hands in the local current. Near the rock, the component pointing at or away from it is turned tangent, so the stream keeps its speed and goes round on the side it was already passing. Dead ahead, the seeded side decides.
- **The wake** adds a tangential curl, downstream only. Its side alternates from a seeded parity and the curl is 0 at each change, so there is no jump.
- **Falloff** is a gaussian over RADIUS. The body takes the deflected current through `dishCurrents.advectAxis`, by inverse mass.
- **A force, never a body:** no disc, contacts or mass.

## d = 0

An early return, not a lerp by 0. The call also returns `false` when there is nothing to add, so the caller adds nothing: adding 0 would turn a -0 into 0.

A1 proves it bit-identical over 200,000 random bodies. The reference is the attractor block compiled out of `particles.js` itself, not a copy. It covers the legacy term and the dish currents, flee, gates at 0, the 5 px dead zone, signed zeros, and a missing or NaN pointer. The current passed in throws if it is read, which pins the early return.

## For TL6.2

- **Signature:** `obstacleFor({ dial, radius, seed, step })` once per system-step, then `pointerForce(rock, well, x, y, vx, vy, m, ux, uy, out)` per body. `well` uses the values `particles.js` already computes for the GPU step.
- **Two checks must move when it is wired:** A1 reads the attractor block from `particles.js`, so freeze that block in the suite when the call replaces it; F2 asserts that nothing imports the module yet.
- **The stream is whatever the caller passes.** With wind at 0 there is no current, so at d = 1 the pointer does nothing. If the rock should also part a swarm moving under its own flocking, TL6.2 has to choose a stream for that (the body's own velocity, for example).
- **The GPU kernel** needs the same arithmetic, or OBSTACLE > 0 must force the CPU path (already in #2753).

## Choices for Matt (defaults built, not decided)

1. **Rock (deflect) or flee (push).** Built as rock, as the research update says. Flee already exists (#584).
2. `OBSTACLE_RADIUS` 120 scene units: the default reach.
3. `OBSTACLE_COUPLING` 0.12: how firmly the rock turns a body. Tuned on the tracer stream below.
4. `WAKE_CURL` 0.8 of the stream's speed at its peak.
5. `SHED_STEPS` 90: the wake changes side every 1.5 s at 60 fps.

## Tracer stream (check E, not the real swarm)

21 bodies, mass 1, carried by a dish-strength wind past a pointer. With no rock, the middle body runs straight through it. At d = 1 every body gets past, none comes within 50 units, each goes round its own side, and all end within 40 units of the line they started on. At d = 0.5 they part less.

## Limitations

- Not seen on stage, no captures. The taste values are tuned on tracers, so expect to retune them in TL6.2, where swarm bodies also flock and can move faster.
- It is a soft force: a fast or heavy body can still cross the middle.

## Fences and scope

- `liveLoop.mjs`, `liveResolve.mjs`, `particles.js`: zero diff. No fenced edit was needed.
- No dial, project field, take key or UI: those are TL6.2. `PERFORMANCE_VERSION` is untouched.

## Checks

- `engine/obstacle.selfcheck.mjs` (16 checks), registered after `dishCurrents` in `app/selfcheck.manifest`; `selfcheckSystem.manifest.json` regenerated. The record-contract and contract-pin manifests were regenerated and did not change.
- Six deliberate breaks each fail the suite. The first run missed one (removing the d = 0 early return); A1 was tightened to catch it.
- 147 suites run, 147 pass: every selfcheck that references `dishCurrents`, `particles.js` or the attractor, plus every `app/scripts` suite. The full sweep was not run.
- Lint 0 errors (11 baseline warnings), `format:check` clean, `npm run build` green.
