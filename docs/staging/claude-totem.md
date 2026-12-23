# Staging: claude/totem. TOTEM, a drifting field with a shape in it

Issue: #3022, first part. The issue stays open for the picture slot, the built-in outlines, the poem letters, CORAL's rough edges and a Look on TOTEM, without which KINETIC does not deal it.

## What it does

- **TOTEM takes BLOOM's tile.** BLOOM (`eden`) is retired: no menu offers it and nothing deals it, but an old take, project, favorite or link that names it plays as before.
- **The field** is an even scatter in three sheets, each drifting across the stage its own way, like cloud cover. A mark comes round out of sight.
- **The shape is never a mask.** Where it is, a mark grows a little, stands a little closer to its neighbours, leans along the contour and warms towards the palette's warmest colour. The three sheets read it slightly apart, so it has no edge of its own. It surfaces and sinks over 23 seconds.
- **LITERAL** turns all of that up together. At 0 there is only the field; at 100% the marks outside are gone and the shape is a poster.
- **SHAPE / HOLE / OUTLINE** choose what the shape is made of.
- **What shape:** the one picked under SHAPE, else the player's newest upload, else a plain standing column (Matt, Q6).
- **One press sets everything it needs** (640 small marks that overlap). Another tile gives back what stood before, and coming back to TOTEM finds it as it was left. A locked dial is not touched; LITERAL's lock holds SHAPE / HOLE / OUTLINE too. What stood before travels in the params (`layoutBefore`, only while TOTEM is up), so quick presses, an undo, a favorite and a saved project all give the right settings back, and a TOTEM that came another way gives nothing back. Two taps roll TOTEM's count and LITERAL like every tile.

## Where

- `engine/kernel/sample/totem.js`: the field. `engine/totem.mjs`: drift, shape and colour, applied for each frame and undone after it, so the cached places never change.
- `state/layoutKeep.mjs`: the settings a tile brings and gives back.
- `panels/layout/TotemButton.jsx`: the dial.
- `engine/fillShape.mjs`: `layoutShape` now serves FILL and TOTEM alike.

## Choices for Matt

- LITERAL starts at 20%. A double tap rolls it between 12% and 40%.
- 640 marks (from the tile or its voice), drawn at 30 to 100%, at 45 to 90% opacity.
- Drift 5 to 8 px a second on a 700 px stage. One breath is 23 s and takes away up to 22% of LITERAL.
- The three sheets are offset by 1 to 2% of the stage's height.
- LICHEN, the only dealt voice on BLOOM, now stands on CORAL. EDEN GARDEN became CLOUD FACE. The organic baseline in Canon stands on CORAL too.
- Under a cast (HEROES and support) the sheets hold still, as PHYLLO does.
- RENDER MOVIE's closed loop swings the sheets out and back, about 9 px on 8 seconds, as it does PHYLLO's drift: a field that only moves on cannot close.

## Checks

`engine/totem.selfcheck.mjs`, five groups: the field is even now and after an hour; LITERAL walks from field to poster; no mark jumps, turns or blinks for a minute at 20% and at 100%; the choice of shape, and the same second always the same picture; the tile's settings come and go as one press, also with a second press before the first has landed, a double tap, an undo, and a TOTEM that came without its tile.

Pins that moved, each verified against main record by record:

- Voices: of 91, `eden` became `totem` and Lichen's layout changed; the other 89 are identical. The Now chapter is the only one that moves.
- Layouts: `totem` added, nothing else changed. TASTE's features do not change.
- The seeded chain of layout picks has one more layout in the loose family, so it walks differently from its fifth step, as it did for FILL.
- Census: 25 distinct layouts instead of 24, no new collisions.

Filmed in the running app on software graphics: `totem/totem-literal.mp4` in the project files.
