# claude/2926-fill-stage: PHI and FROND fill the stage (#2926)

Stacked on the texture family change (#2928). Merge that one first.

| Mode   | Before                                           | Now                                                                                                  |
| ------ | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| PHI    | a disc in the middle, corners bare               | the same golden-angle spiral stretched to the whole stage, corners included, wide or tall            |
| PHYLLO | the same disc, with its own dial                 | a seed head: 5, 8 or 13 curling arms, dealt per seed, with marks that grow from the heart to the rim |
| FROND  | one plant from one root, fitted inside the plate | two or three whole plants rooted on the ground, with thick stems and fine tips                       |

Matt's note on the first version was that the modes blurred into scatter. FROND was four to six plants drawn from every few hundredth twig, so no
stem could be followed. The marks now stand evenly along the stems, and a plant forks only as often as its marks can draw. The DEPTH and
ANGLE dials still work.

PHYLLO is not named in the issue. It was PHI plus a dial, so at dial 0 the two were the same picture. It now shows the thing phyllotaxis is
known for: turn a little off the golden angle and the spiral arms appear, always a Fibonacci number of them. The dial turns on from there.

**Still to do on #2926.** SWARM's wider roam lives in `particles.js`, which is a one-writer file held by the Garden lane, so it follows
as its own PR. This PR does not close the issue.

The plant code moved from `registry.js` to `lsystem.js` so the garden can use it. Its output is unchanged for one plant in the old look.

**Old work is safe.** Takes, projects and links made before this carry no law stamp and keep their look.

**Checks.** `stageLaw1.selfcheck.mjs` (new, 5 checks). The layout, placement, state, data and curator suites that need no browser were
run locally.

**Capture.** `docs/captures-2926-fill-stage/sheet.png`: the left column is before, the other three are new seeds. The lower three rows
are the same modes at COUNT 700.
