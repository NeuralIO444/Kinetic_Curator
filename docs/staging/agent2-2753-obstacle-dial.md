# Staging report: teamLab TL6.2 (#2753), the swarm reads the OBSTACLE dial

Branch `agent2/2753-obstacle-dial`, stacked on `agent2/2752-rock-stream` (ecec004). Builder: agent2 (Opus 5.5); QA must be a different model. The first commit (4a103b2) was the stop report. Matt's fence grant, the approach-only approval and the scene ruling are recorded on #2753 (2026-12-16).

## What it does

Two dials beside GRAVITY in the swarm panel:

- **OBSTACLE** (0 to 1, default 0) turns the pointer from today's pull into a rock the swarm parts round. Halfway is half the pull and half the rock.
- **RADIUS** (40 to 300, default 120) is the rock's reach.

The stream is each body's own velocity, wind and flocking together, so the rock works with no wind. A present hand replaces the pointer, as today. With nobody at the stage there is no rock.

## Final values

| value                                       | TL6.1    | now     |
| ------------------------------------------- | -------- | ------- |
| coupling                                    | 0.12     | **0.6** |
| most of the gap closed per step, after mass | no limit | **0.5** |
| radius                                      | 120      | 120     |
| wake curl                                   | 0.8      | 0.8     |
| steps per side                              | 90       | 90      |

Mean bodies within 50 units of the pointer, real engine, 150 bodies, 4 seeds, motion law v1:

| swarm                   | no pointer | OBSTACLE 1 |
| ----------------------- | ---------- | ---------- |
| cloud, wind 0           | 0.96       | 0.07       |
| murmuration             | 1.13       | 0.03       |
| hype flock, wind 1      | 2.13       | 0.24       |
| hype cruise, wind 0     | 1.27       | 0.80       |
| hype cruise in the dish | 1.39       | 0.66       |

## Fenced edits

`engine/particles.js`: the five granted edits as written in the stop report, 24 lines added, none changed or removed. `liveLoop.mjs` and `liveResolve.mjs`: zero diff.

## Unfenced edits

- `engine/obstacle.mjs`: approach only, the new coupling, the 0.5 cap (`OBSTACLE_MAX_SHARE`).
- `data/layout-modes.js`: ranges and stops for both dials, and `PARAM_REST`. At rest (0 and 120) the keys are dropped, so saved projects and recorded inputs keep today's shape.
- `gl/gpuSwarmHost.mjs`: with a pointer and OBSTACLE up, the layer steps on the CPU, for the shadow and the takeover. The issue allows this in place of a GPU port.
- `panels/layout/SwarmSliders.jsx`, `unlockTree.mjs`, `agentUi/uiRegistry.mjs`: the two rows, their place in the unlock tree, and the persona-reachable controls.
- The dials live in `layoutParams`, so they are scene, per layer, and travel with recipes and takes. No take key, `projectDocument.js` row or `PERFORMANCE_VERSION` change was needed.
- WASM bakes already refuse a pointer, and `cultureSwarmHost.mjs` passes none (the dish is TL6.3).

## How each piece is pinned

New suite `engine/particles.obstacle.selfcheck.mjs` (13 checks), registered after `obstacle`; the UI and selfcheck manifests are regenerated.

| piece                                           | pinned by                                                                                                                                           |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| dial 0 bit-identical                            | A1: motion hashes of six swarms under both laws with a moving pointer, captured on 4a103b2 before any edit. The older pinned motion hashes pass too |
| 0, junk, RADIUS alone, or no pointer is nothing | A2, A3                                                                                                                                              |
| the final values                                | B1                                                                                                                                                  |
| parts every swarm, wind or none                 | B2 (table above)                                                                                                                                    |
| the blend, the radius, 30 fps, the speed limit  | B3, B3b, B4                                                                                                                                         |
| absent at rest, clamped, undo                   | C1, C2                                                                                                                                              |
| saved, in a recipe link, per layer, in a take   | C3, C4, C5                                                                                                                                          |
| GPU falls back to the CPU                       | `gl/parity/gpuSwarmHost.selfcheck.mjs`                                                                                                              |

Seven deliberate breaks were tried. Six were caught; the seventh (the engine ignoring RADIUS) was not, so B3b was added and now catches it.

## Checks that moved, and why

The stop report expected one TL6.1 check to move. Four did, each with its cause written in `obstacle.selfcheck.mjs`:

- **B1**, the both-ways shape: now pins that leaving motion is untouched.
- **E1**: no longer asks the stream to close behind the rock, which was the way-out turn at work.
- **A1**: finds the engine's attractor block by its new first line. It still compares against the engine's own code.
- **F2**: pinned that nothing imported the module; now names the two importers.

Also adapted: `census` (an absent dial reads as its rest value), `modeStops` and `unlockTree` (the new rows).

## Captures

`docs/captures-2753-obstacle-dial/`: murmuration and flock at 0, 50 and 100, with a README. Murmuration wraps round an empty pocket. The slow flock thins and splits with no clean ring. At 50 both still gather, more loosely.

## Limitations

- Not played live with a real cursor. The captures drive the real resolver and renderer directly.
- Slow swarms thin out near the pointer; they do not clear it.
- The wake is subtle, close to noise in slow swarms.
- With OBSTACLE up and a pointer present, GPU takeover layers pay the CPU price. Not measured on stage hardware.

## Checks run

- 262 suites run on the final code, 261 pass: the full particles family, `obstacle`, every suite that references `particles.js`, the layout params, the swarm panel, the UI registry or the GPU swarm (its browser half included), and every `app/scripts` suite. The full sweep was not run.
- The one failure is not from this slice: `fx/rollSafety.selfcheck.mjs` ("bloom keeps its defaults": expects intensity 0, gets 1) fails the same way on ecec004. Left alone.
- Lint 0 errors (11 baseline warnings), `format:check` clean, `npm run build` green.
