# claude/2929-structured: GRID, ABACUS, Z, RAIL and CA loosen up (#2929)

Stacked on the shape family change (#2931). Merge that one first.

| Mode   | Before                    | Now                                                                      |
| ------ | ------------------------- | ------------------------------------------------------------------------ |
| GRID   | square grid               | brick pattern: every other row sits half a cell over                     |
| ABACUS | beads evenly spaced       | beads touch in two to four groups per wire, with gaps between the groups |
| Z      | five equal lines          | five bands, some thick and some thin, one colour a band                  |
| RAIL   | six upright rails         | six rails at an angle dealt per seed, flat and upright included          |
| CA     | marks on the living cells | marks on the dead cells, so the living ones read as the empty figure     |

CA with no grid yet still falls back to random, as before. NOISE used the GRID maths and keeps the old grid here; #2930 changes it.

**Old work is safe.** Takes, projects and links made before this carry no law stamp and keep their look.

**Checks.** `structuredLaw1.selfcheck.mjs` (new, 6 checks) measures each ruling. The suites for state, data, curator, layout,
placement and GL that need no browser were run locally.

**Capture.** `docs/captures-2929-structured/sheet.png`: the left column is before, the other three are new seeds.
