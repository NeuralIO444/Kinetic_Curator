# claude/2928-denser: VEIN, TILE and STREAM get finer and denser (#2928)

Stacked on the scatter family change (#2930). Merge that one first.

| Mode   | Before                                                    | Now                                                                              |
| ------ | --------------------------------------------------------- | -------------------------------------------------------------------------------- |
| VEIN   | 14 cells                                                  | 26 cells, filled evenly, so the cracks are closer and can be read                |
| TILE   | four marks a tile, arcs only                              | about ten marks a tile. A seed deals arcs, or slashes in hard chevrons (4 in 10) |
| STREAM | 42 lines, and only the first few steps of each were shown | up to 76 lines, about twice as long, each shown from end to end                  |

STREAM lines now stop where they meet another line, so no stretch is drawn twice. The TRACES and STEPS dials still work.

**Cost.** STREAM keeps its two hard caps. Building one plate took 2.7 to 3.7 ms at the median in Node, the same as before. It is built once
per seed and setting, not per frame. It has not been timed on an iPad.

**Old work is safe.** Takes, projects and links made before this carry no law stamp and keep their look.

**Checks.** `textureLaw1.selfcheck.mjs` (new, 4 checks). The layout, placement, state, data and curator suites that need no browser
were run locally.

**Capture.** `docs/captures-2928-denser/sheet.png`: the left column is before, the other three are new seeds. The lower three rows are
the same modes at COUNT 700.
