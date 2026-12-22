# claude/project-thread-kt336s: two pieces of HYPE v2.1.0, and the credit for them

**What changed.**
- `docs/CREDITS.md` and a README section credit HYPE and its authors, say what it inspired here, and say this project is independent of it.
- **POLES**, a new row under PULL (long-press ROLL): one to three seeded magnets, and every mark turns to line up with them.
- `colorfield`, a new colour shift: three seeded points each hold one palette colour, and the pools dissolve into each other.
- The review of the whole HYPE release: `docs/research/hype-processing-2.1-loot-2026-12-22.md`.

**Six new Looks** (Matt picked all six from pictures, 2026-12-22): LODESTONE, WINDROW and COMPASS BLOOM use POLES, PIGMENT POOLS and DYE MAP the
colour field, SPRING TIDE both. PIGMENT POOLS is in Bauhaus, LODESTONE in Techno, the other four in Organic. The POLES ones deal from a kit of
shapes with a direction. Checked: taking the six out reproduces the old Look and chapter fingerprints exactly, so no other Look or chapter moved.
DYE MAP was first in Memphis; it pulled that style's measured feel off centre, so it moved. Creatures still never deal them.

**What did not.** Both are off until used: with POLES off, a stage is exactly what it was. No existing Look, voice or Canon style uses either. Mark
positions are identical with both on.

**CURATE changes.** `colorfield` joins CURATE's colour-shift table next to BAND and ZONE, so the same CURATE press can now land on a different
colour shift than before.

**The dice and CURATE can turn POLES on** (Matt, 2026-12-22). KINETIC's roll, RANDOMIZE and CURATE each turn it on in about one press in five, and
off in the rest (`state/polesRoll.mjs`). A locked ROTATE keeps it out, and CURATE leaves it alone while it is refining a kept piece. Tapping a
Look clears it. BUILD's own ROLL tray deals only a layout and shapes, so it does not touch POLES.

**Limits.** Flock modes (SWARM, HYPE, DEEP) steer and colour their own bodies, so neither piece touches them. POLES replaces the ROTATE range
while it is on; spin and motion still turn marks on top. Round marks show nothing. Cast heroes stay upright.

**Choices for Matt.** POLES: 1, 2 or 3 magnets, each 36% of the short side long, centres at least 20% in from the edges; on in one roll of five.
Colour field: three points, reach 45% of the stage diagonal, 55 to 95% of the way out.

**Captures.** `docs/captures-hype-looks/`: the six Looks, two deals each. `docs/captures-hype-poles/sheet.png`: off on top, two magnets below. `docs/captures-hype-colorfield/sheet.png`: BAND on top, the
colour field below. Same marks in each pair.
