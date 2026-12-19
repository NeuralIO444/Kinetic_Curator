# Staging report: teamLab TL6.3 (#2748), rock in the stream, the dish under cultureDish

Branch `agent2/2748-rock-dish`, stacked on `agent2/2753-obstacle-dial` (c0a2873). No PR. Builder: agent2 (Opus 5.5); QA must be a different model. Read on 2026-12-16: the issue body and its 2026-12-09 research update, which is the spec here; the issue has no comments.

## What was built

With the dish gate on, the pointer present and OBSTACLE above 0, the world deals **one short-life rock current per swarm step** through the performer's own door (`dealCultureHandCurrent`). Its shape is TL6.1's deflection: a body heading at the pointer is turned round it, at its own speed.

- **No standing current.** Each one retires after 3 steps. When the pointer leaves or the dial drops to 0, the last one ends with it.
- **Never a body, never the Queen's.** No disc, contact, static, field or request; her doors refuse the kind.
- **The dials are TL6.2's own** (OBSTACLE and RADIUS, from the active layer, as the dish already reads TRAILS). The pointer maps onto the dish by canvas fraction, and RADIUS by the width.
- **A present hand replaces the pointer**, as on the stage. A hand sample older than 250 ms is ignored.

| file                                                        | change                                                                               |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `engine/cultureHand.mjs`                                    | a second current shape, `rock`: its validation, push and hash                        |
| `engine/cultureWorld.mjs`                                   | `setCultureRock`, and the deal once per swarm step                                   |
| `hooks/useCultureWorld.js`                                  | the shell hands the world the pointer and the dials each frame, only behind the gate |
| `engine/pointerBus.mjs` (new), `hooks/useCanvasViewport.js` | the canvas leaves its pointer where the dish's shell can read it                     |

**Fences:** `liveLoop.mjs`, `liveResolve.mjs` and `particles.js` are zero-diff. None was needed: the dish steps in its own shell.

**Takes:** no new take key and no `PERFORMANCE_VERSION` change. The CULTURE world is not recorded in takes today, so there is nothing to stamp. No new gate, so no `projectDocument.js` row.

## Dial-0 proof

- Whole-world hashes of the take's cast over 10 s, with ordinary hand gusts, under motion laws v0 and v1 and two seeds. Pinned on c0a2873 before any edit; unchanged.
- At dial 0 the world has no rock key, and the step and hash take the old path.
- **No existing golden was re-pinned.** The issue expected `cultureHandHash` to change. It changes only while a rock is alive; a hand that never dealt one hashes as before.

## What it does, measured

**Swarm:** 140 bodies streaming past the pointer, 8 layouts. At 50 and at 100 the area near the pointer is clear (under 0.1 bodies on average, against 4.7 to 17.6 with no rock), every body gets past, and all 8 swarms split round both sides.

**The take's own creatures:** time spent near the pointer over 10 takes of 45 s (body parts × samples).

| creature      | no rock | 50    | 100 |
| ------------- | ------- | ----- | --- |
| dish creature | 18,125  | 150   | 177 |
| moth          | 10,095  | 26    | 23  |
| strandbeest   | 6,037   | 4,793 | 815 |

Swimmers keep clear at both. The strandbeest, a slow walker, still pushes through at 50 and mostly goes round at 100. Joints are not stretched by the rock.

## Suites

- New: `engine/cultureRock.selfcheck.mjs`, **15 checks**, registered after `cultureHand`. The selfcheck manifest is regenerated; the others were regenerated and did not change.
- `obstacle` 17/17, `particles.obstacle` 13/13, `cultureHand` 8/8, `useCultureWorld` 4/4, all unchanged in count.
- One check moved: `obstacle` F2 names the module's importers, and the dish is now among them. The cause is in the suite.
- **113 suites run, 113 pass:** every selfcheck that mentions culture, the obstacle, the canvas viewport or the hand bus, plus every `app/scripts` suite. The full sweep was not run.
- Nine deliberate breaks each fail the new suite.
- Lint 0 errors (11 baseline warnings), `format:check` clean, `npm run build` green.

## Choices for Matt (defaults built)

1. **Current life: 3 swarm steps** (`CULTURE_ROCK_LIFE_STEPS`). At 1, swarms and swimmers already part, but strandbeests at 100 only drop by a quarter; at 3 they drop by 86%; at 6, by 93%.
2. **Strength: 1 × TL6.2's coupling** (`CULTURE_ROCK_STRENGTH`).
3. **Mass is ignored**, as for every push in the hand's table. Divided by mass, the rock barely moves creatures: a head weighs 60.
4. **The dish reads the stage's RADIUS**, scaled by width (120 on the stage is 230 in the dish). A dish radius of its own would be a new dial; not decided here.
5. **50 and 100 look alike for swarms and swimmers.** The dish has no pointer pull to blend with, so half the rock is already enough to clear it.

## Limitations

- **Nothing shows on the stage yet:** the dish has no render path. The captures in `docs/captures-2748-rock-dish/` draw the world's data.
- Not run in the app with a real cursor. The shell, the pointer bus and the hand are tested headlessly; the canvas publishing its pointer is checked in source only.
- A rock does not push, so a creature already resting on the pointer stays there.
- The strandbeest figures come from the ten-take measurement above, not from a selfcheck.
