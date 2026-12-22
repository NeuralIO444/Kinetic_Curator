# claude/2928-denser: VEIN, TILE and STREAM get finer and denser (#2928)

Stacked on the scatter family change (#2930). Merge that one first.

| Mode   | Before                                                    | Now                                                                                                                    |
| ------ | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| VEIN   | loose marks somewhere near 14 cells' borders              | the marks stand on the cracks themselves, evenly spaced, so the net closes round every cell. More marks cut more cells |
| TILE   | four marks a tile, arcs only                              | about ten marks a tile. A seed deals arcs, or slashes in hard chevrons (4 in 10)                                       |
| STREAM | 42 lines, and only the first few steps of each were shown | long lines that run into the field's sources, each shown from end to end                                               |

Matt's note on the first version was that the modes blurred into scatter. VEIN now finds the exact border between each two cells and draws that.
STREAM keeps the longest lines first, and drops any stretch that runs too near a line already laid, so lines never merge into a blob. More marks
show more lines. The TRACES and STEPS dials still work.

**Cost.** STREAM keeps its two hard caps. It is built once
per seed and setting, not per frame. It has not been timed on an iPad.

**Old work is safe.** Takes, projects and links made before this carry no law stamp and keep their look.

**Checks.** `textureLaw1.selfcheck.mjs` (new, 4 checks). The layout, placement, state, data and curator suites that need no browser
were run locally.

**Capture.** `docs/captures-2928-denser/sheet.png`: the left column is before, the other three are new seeds. The lower three rows are
the same modes at COUNT 700.
