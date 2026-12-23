# Staging: the switches come on smoothly too

Branch `claude/soft-switches`, on top of `claude/persona-lois-cut` (#3012). No issue: Matt, 2026-12-22, "Perfect. Everything smooth. From effects, glows. Etc. everything should come on very organically and smooth by default."

Loop: a switch on the panel → what the frame draws → the next frames.

## What changed
- **Light.** It rises from the unlit picture over 0.7 seconds and goes back to it. Its place and its dials glide, and a new colour runs through the colours between.
- **Blend mode of a layer.** The marks are laid down both ways while one melts into the other. Tapped back half way, it turns round where it stands.
- **MATH solo.** The grey comes up over the picture and goes, together with the layers it hides.
- **FILM.** It has no half way, so the last picture stays on the glass and gives way to the new one in just under half a second.

## The hand wins
Each starts on the next frame and turns round at once. A third blend mode waits for the melt under way, which hurries. A paused stage, a still, an export and a played take show the switch as it is.

## Measured in the running app
Largest change from one frame to the next, mean over the picture (0 to 255), before and after:

| | before | after |
|---|---|---|
| Blend on / off | 7.3 / 6.6 | 3.0 / 3.9 |
| FILM on / off | 7.3 / 6.7 | 2.7 / 3.4 |
| MATH solo on / off | 29.6 / 29.3 | 3.3 / 3.8 |

The stage's own movement is about 3. The light's switch was already below that on this stage, so its number does not show the change.

## Cost
Nothing at rest. A melting layer is composited twice, and FILM keeps one extra picture, only while they move.

## Not in this slice
OVERPRINT on and off still switches at once.

An export taken while something fades is resolved aside (`gl/resolveTap.mjs` `resolveNextAside`): a twin of the resolver, seeded
from a snapshot, answers for the chosen picture and is thrown away. The stage keeps its own state, and neither a take nor the
retro ring records that frame. The sun's colour melts from whatever was showing, as shares of the palette's slots, so a run
of quick colour taps never jumps.
