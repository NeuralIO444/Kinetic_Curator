# Staging: the gate weave drifts instead of stepping

Branch `claude/gate-weave-smooth`. No issue: found while reading the present pass, under Matt's "Everything smooth" (2026-12-22).

Loop: the WEAVE switch -> the frame is shown a fraction of a pixel off -> the next frame.

The weave moves the picture by less than a pixel, so the picture has to be read between its pixels. The smoothing was set on
the wrong texture: the dither mask had been bound after the frame, so the mask got it. The frame stayed on whole pixels: a
small weave showed nothing, a larger one jumped a whole pixel. Now the frame gets it, for that one draw, as was meant.

Stills and exports never weave, so they do not change.
