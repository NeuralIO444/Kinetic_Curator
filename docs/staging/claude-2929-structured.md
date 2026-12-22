# claude/2929-structured: GRID, ABACUS, Z, RAIL and CA loosen up (#2929)

Stacked on the shape family change (#2931). Merge that one first.

| Mode   | Before                             | Now                                                                                        |
| ------ | ---------------------------------- | ------------------------------------------------------------------------------------------ |
| GRID   | square grid                        | brick pattern: every other row sits half a cell over                                       |
| ABACUS | beads evenly spaced                | beads touch in two to four groups per wire, with gaps between the groups                   |
| Z      | five equal lines                   | five straight layers, thick ones of big marks set wide, thin ones of small marks set close |
| RAIL   | six upright rails                  | six rails at an angle dealt per seed, upright included                                     |
| CA     | loose marks round the living cells | the board itself: one mark to a dead cell, so the living colonies are the empty figure     |

Matt's note on the first version was that the modes blurred into scatter. Z was a stack of loose clouds and CA was a loose cloud with holes. Both
now show their own system. RAIL is never dealt flat, because flat rows are what Z and ABACUS look like.

CA with no grid yet still falls back to random, as before. NOISE used the GRID maths and keeps the old grid here; #2930 changes it.

**Old work is safe.** Takes, projects and links made before this carry no law stamp and keep their look.

**Checks.** `structuredLaw1.selfcheck.mjs` (new, 6 checks) measures each ruling. The suites for state, data, curator, layout,
placement and GL that need no browser were run locally.

**Capture.** `docs/captures-2929-structured/sheet.png`: the left column is before, the other three are new seeds.
