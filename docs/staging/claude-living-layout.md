# Staging: claude/living-layout. LIVING as a layout

No issue. Matt, 2026-12-23, about the lines of the living ground (#3048): "I was thinking that the purple lines will be made up of the shapes and assets kind of like a layout". A clip was sent to him; the pull request waits for his yes.

## What it does

- **LIVING**, a layout behind MORE ▸ ("living lines"). Marks are strung along winding lines, turned along them, with an even space between the lines. The lines drift, break and join their neighbours, slowly.
- **No mark jumps.** A mark stands at the nearest point of the nearest line. Where two lines are as near as each other, or a line is about to break, it has already shrunk away, so it is out of sight when it changes lines. The largest move of a mark that can be seen is under 10 px in a thirtieth of a second on a stage 1,000 px high.
- **COUNT sets how full the lines are**, never where they are, so riding it moves no line. With fewer than 800 marks on stage each is up to 40% larger, so the lines are fuller than they would be on the BALANCED quality tier, which stops at 420. They are still gappier there than on HIGH.
- **Its own settings come with it**, as TOTEM's do: 800 small marks that overlap, at full density. Leaving gives back what stood before, and coming back finds what you left. Going straight from TOTEM to LIVING and away again works too.
- **ROTATE's range does nothing here**: a mark is turned along its line.
- **Reduced motion and a cast hold the lines still.** A pinned mark keeps its home.

## Where

- `engine/living.mjs`: the lines and the marks on them, a pure function of the seconds and the seed. `engine/buildPlacements.js` calls it once a frame, beside TOTEM.
- `state/layoutKeep.mjs`: settings that come with a layout, now for more than one. The store's `totemOwn` became `layoutOwn`, kept by mode. It lives for the session only and is in no file.
- The scatter the marks start from is TOTEM's, under its own name in the sampler registry.

## Not in it

- No tile and no voice, so CURATE and KINETIC meet it only as they step from layout to layout, without its settings.
- The seeded walk from layout to layout moved, as it does with every new layout: one pin in `curator/transitions.selfcheck.mjs`.

## Cost

About 5 ms a frame for 800 marks on this machine's processor, on the thread that builds the frame. It is on the list for the optimization pass.

## Choices for Matt

- The distance between the lines, 42% of the stage's height for a full wave.
- 800 marks, 18 to 38% size, 75 to 100% opaque.
- The speed: a wave takes one to two minutes to pass.
- Whether it gets a tile of its own.

## Checks

`engine/living.selfcheck.mjs`, four groups: marks stand in lines and turn along them; the lines drift without a jump; a frame is a function of its seconds and its seed; its settings come with it and go with it. Filmed in the built app in two palettes: `living-ground/living-layout-marks-2.mp4` in the project files.
