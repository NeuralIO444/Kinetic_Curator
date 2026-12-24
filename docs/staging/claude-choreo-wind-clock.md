# CHOREO: louder is further, never faster

Refs #3060.

DAVIS can wire a sound band to the motion clock (`clock.kinemeRate`, three of his presets). The breeze and the asked-for
moves ran on that clock, so loud music could double the wind's pace. From garden law 13 CHOREO counts its own beats, at the
dial's rate, and that route reaches only the gaits it was meant for.

The frame record gains `wind: { motionBeats, step }` only while the two counts differ, so every other record is unchanged.

QA: route BAND EDGE to KINEME RATE at 2 with loud music. The gaits hurry; the marks' lean keeps its slow pace.

Two repairs in the same clock: a loop capture keeps both counts closed when the route starts in the middle of it, and a
frame that lands exactly on a bar line now changes the step (at an even 30 frames a second it could wait for ever).
