# Staging: claude/garden-breeze. GARDEN is one gentle breeze (garden law 12)

First piece of CHOREO, the one motion system Matt asked for on 2026-12-23: "I think we need to slow it down and make it more organic. If anything it needs to be like a gentle breeze." A clip was sent to him; the pull request waits for his yes.

## What it does

- **One wind** blows over each layer in place of each style's own oscillator, the wandering leaders and the layout morph. It turns slowly and stays mostly sideways. Its waves travel, so neighbours lean one after another.
- **A mark leans a few degrees and drifts a few pixels, and comes back.** At 1000 × 700 and 120 BPM: the ground goes up to 9 px and 7°, at up to 5 px a second; a lead mark twice that. Before: up to 95 px and 643 px a second, and up to about 780 px when a layout morph ran.
- **The layout keeps its marks.** Nothing slides them into a ring, a grid or a spiral any more.
- **Size is weight**: beside the others on its layer, a big mark answers up to 3 beats later and leans about half as far. A sound that swells the whole stage changes no mark's timing.
- **The style** sets how far, 0.8 to 1.2, and never how fast.
- **The QUEEN's taps** are soft gusts on top, a third more, up and gone within 3 beats (up to 18 px a second on a lead mark). **A centre wave** is a longer one. LOIS's damp, seasons, "still", lifecycles and the water's carry work as they did.
- **The wind draws no trail and no bloom.** Only a mark the water carries off does.
- A mark of no Canon style feels the wind too.
- **Old takes** keep the law they were recorded under (1 to 11), byte for byte.

## Where

- `engine/gardenBreeze.mjs`: the wind, pure, a Motion Core source. `engine/gardenOscillate.mjs` `applyGarden` runs it from law 12.
- `engine/gardenJudge.mjs` reads the breeze's travel; `engine/gardenTrails.mjs` has its own threshold for it.
- `data/canon/garden.js` `CANON_BREEZE`: each style's share.

## Choices for Matt

- A sway every 4 bars; a lead mark in full wind goes 2.6% of the short side and 14°, a third more under a tap.
- Mirrored copies lean the same way as the marks they mirror, as in a real wind.
- The layout morph comes back only as a move a persona chooses (Matt, 2026-12-23), in a later step.
- WEAVE (which mark is in front) is unchanged.
- DRIFT, BREATH and LIFE still run beside it; folding them in is CHOREO's next step.

## Checks

`engine/gardenBreeze.selfcheck.mjs`, twelve groups. Filmed in the built app on GRID and POISSON: `choreo/garden-breeze.mp4` in the project files.
