# Staging: the glow swells instead of popping, and the centre no longer sends out rings

Branch `claude/calm-glow`, on top of `claude/smooth-effects` (#3009). No issue: Matt on build 568b05c, 2026-12-22 ("The new glow seems to pop on ... There is like a circular shape color ramp that pulses out from Center. Maybe that need to be really slowed down?"), then "It is looking cool. Just needs tuning."

## What was wrong

1. Each beat lifted GLOW past its dial and multiplied TUNNEL (the zoom out from the centre) and PRISM (its colour split). With trails on, every beat sent a coloured ring out from the middle.
2. The follower that smooths the sound fed its own curved output back in, so it squared the value again on every frame. A release set to 320 ms was over in two or three frames. The level also moved with the frame rate, so with sound on, everything it drives shimmered whenever frames were uneven.

## What changed

- `gl/glowWeight.mjs`: the trail buffer hears a slow version of the sound. It swells over about a second and lets go over a few, with no corner at either end. GLOW, TUNNEL and PRISM keep their dials and their reach.
- Turning trails on brings the glow up over 0.9 seconds; turning them off shortens the trails over 0.6 seconds. Both used to be a cut. A shed by the governor, a scan or a freeze is still at once.
- The follower holds its value (`hold`). A hit is in within an eighth of a second and settles over a little under half a second, at any frame rate ("Quick in, slow settle"). The marks' levels are set close to what the old one gave at 28 frames a second, which is what Matt's screen shows (steady sound at 0.7: 0.12, it was 0.11). At 60 frames a second the old one gave almost nothing (0.01), so a fast screen reacts more than it did. The levels the panels and the DIRECTOR read from the first stage no longer depend on the frame rate either, and at 60 frames a second they are higher than before.
- The DECAY dial in STIMULI now means the time it says.

## The artist wins

The dials are not slowed here. A sound the artist routes to the trails goes in as it is. A take holds the marks as they were drawn, so old takes play them unchanged. Rendered stills with sound are unchanged: the holding follower is only for the live stage.

## Verified

`gl/glowWeight.selfcheck.mjs`, 8 checks. The running app, filmed with a 120 BPM beat before and after: the brightness used to flicker on every second frame while sound played; now it rises and falls smoothly.
