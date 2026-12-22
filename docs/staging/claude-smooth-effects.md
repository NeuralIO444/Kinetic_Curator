# Staging: effects and layers come on and leave smoothly

Branch `claude/smooth-effects`, on top of `claude/steady-marks` (#3008). No issue: Matt asked for it on 2026-12-22 ("Everything smooth. From effects, glows. Etc. everything should come on very organically and smooth by default. If in build panel user cranks things up or beat is driving animations that way then of course yield to user input").

## What changed
The loop draws an eased view of the store's layers (`gl/layerEase.mjs`):
- An effect that is added or dropped fades in its place in the chain over 0.7 seconds, slow in and slow out.
- An effect that moves the picture (RGB SPLIT, DISPLACE, SLICE, TEAR, FEEDBACK WARP) grows from no movement, so nothing is shown twice.
- An effect dial that jumps (a tap, a roll, a Look) travels and is there in about half a second. Dials that count (levels, slices, cell, seed) still step.
- A layer that is shown, hidden, added or soloed fades. A deleted effect track or ground fades. Deleted marks go at once, as before.
- A new Look's effect track takes over from the old one, so what both have in common travels instead of leaving and coming back.

## The hand and the beat win
A change starts on the next frame, a drag is followed closely, and a tap back turns the fade around where it stands. What the beat drives (routes, slicer hits, MATH modulation, the glow) is added after this and is untouched.

## Takes and stills
A take records the layers as they were drawn, so it replays them. A take from before plays as it was painted. A paused stage shows a change at once. At rest the store's own list is used and the frame is the same as before.

## How a fade is drawn
A fading effect carries `wet` (0 to 1). The effect bridge keeps the effect's input and lays it back over the result. This costs two small extra passes per fading effect, only while it fades. What else reads an effect (the air of HAZE, the settle of GRAIN, MATH on the marks, the 50% ceiling of HUE ROTATE) fades with it.

## Choice for Matt
INVERT passes through grey halfway, because a picture and its negative average to grey. It lasts about a third of a second.

## Still pops, next in line
Light on and off, blend mode switches, FILM, the grey of a MATH solo. SLICE on a Look that trades strips still trades them whole on a peak hit while it fades: the beat drives that.

## Verified
- `gl/layerEase.selfcheck.mjs`, 13 checks; `fx/bloom.selfcheck.mjs` draws the fade in a real browser; 343 suites around the renderer, effects and state.
- The running app, filmed before and after with BLOOM, DISPLACE, POSTERIZE and INVERT.
