# Staging: claude/totem-picture. Your own image as TOTEM's shape

Issue: #3022, second part, stacked on #3050. The issue stays open for the built-in outlines, the poem letters, CORAL's rough edges and a Look on TOTEM.

## What it does

- **SHAPE ▸ LOAD AN IMAGE**, on TOTEM only. Any image the browser opens: a photo, a drawing, a logo, an SVG.
- **The file is read in the browser and goes nowhere.** What is kept is a net of at most 56 by 56 places, 16 steps each, of how much each place counts. That is a small grey copy of the figure, without its colours: a face or large letters can still be recognized in it. It is never drawn on stage, but it goes into takes, projects, favorites, share links and the TASTE export, and the panel says so.
- **What counts.** A picture with see-through parts is where it is solid. Any other is where it differs from its own edge, darker or lighter, whichever there is more of. It fades towards its frame, so the frame never shows, and the net is cut to the figure so that it takes the stage.
- **One flat tone** says so in the panel and changes nothing.
- **It travels like a seed.** The net is the SHAPE setting itself, `px:<cols>x<rows>:<base64>`, 1,400 to 2,100 characters. A take, an undo, a favorite and a project carry it with nothing else to load. A share link made on TOTEM carries it too, so whoever opens the link has the small copy.
- **The poster end is sharper**, for marks as well as images: as LITERAL goes up the three sheets come together, marks get a little finer, and a mark on the shape's edge is smaller, so an eye or a gap stays open. It starts at 30% and is slight until the middle; the default 20% is unchanged.

## Where

- `engine/totemPicture.mjs`: the reading and the net, pure. `panels/layout/readPicture.js`: the file, in the browser.
- `panels/layout/FillShapeButton.jsx`: the button, what it says, and the ghost in the picker.
- `engine/totem.mjs`: the poster end.

## Choices for Matt

- 56 places on the long side, 16 steps.
- A loaded image goes before the newest upload until another shape or NEWEST is picked, or a new Look or a KINETIC deal arrives (an undo brings it back). Leaving by another tile and coming back keeps it.
- At full LITERAL marks are 38% smaller (30% before), and up to 55% smaller again at an edge.

## Checks

`engine/totemPicture.selfcheck.mjs`, four groups: figures dark on light, light on dark, faint, cut out and small; nothing in a flat one, no frame; the net packs and comes back, junk is dropped; only TOTEM takes it; the picture is no asset and nothing is added to the library.

Loaded through the real panel in the built app, a flat image and a noisy test photo, then filmed at LITERAL 20, 45, 70 and 100%: `totem/totem-image.jpg` in the project files.
