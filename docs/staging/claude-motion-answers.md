# Staging: how the marks move, from Matt's motion answers

Branch `claude/motion-answers`. No issue. Matt answered six questions on 2026-12-22; this builds the first five.

| Matt's answer | What the stage does now |
|---|---|
| "Breathe evenly, pulse with squash" | BREATH grows a mark the same both ways. It used to grow the width only. PULSE eases up tall and thin, squashes, and settles; it used to arrive in one frame. |
| "Yes, louder means bigger" | After a hit the marks swing back past their size and come home. The hardest go about 9% of the way they came, a mid hit less, a soft one hardly. |
| "A gentle arc" | A mark on its way to a new layout bows off the straight line: 3% of a 100 px trip, up to 16% of a 500 px one, never more than 120 px. One change bows one way round. |
| "Only calm the rest on big moments" | While a persona makes a move you can see, or the music drops, the idle sway of the whole picture and the DRIFT of the pattern behind the marks fall to half, then come back over two seconds. |
| "Coast down to a slow breath" | 1.5 seconds after the music stops, the movers ease to a quarter speed over two seconds. They wake with the sound and find the bar again. With no audio on, nothing changes. |

**Old takes.** The first and third are mark law 2 (`gl/markSeed.mjs`); a take from an earlier law moves as it did. For the other
three a take records what was drawn (`scaleMul`, `coast`, `calm`).

**What coasts:** kinemes, drivers, gaits, creatures, GARDEN, phrases, SWARM and particles on the fixed step, FLOW, PATH,
parallax and the breath of the whole picture. The CULTURE dish, the fluid, LIFE drift, PHYLLO's own drift and SURGE keep
their time: they are slow already, or a single event. The BEAT never slows.

**What calms:** the picture's idle sway, and a QUILT, GLYPH or PICTURE ground's DRIFT. The stage holds one KC layer today
(`MAX_CONTENT_TRACKS`), and that layer is always in hand, so its own BREATH, DRIFT and PULSE keep going; the resolver calms
them for a second layer if one ever stands. FIELD, TIDES and BLOCKS keep going: their DRIFT is a speed or a step.

**Choices for Matt**
- A drop is about a beat's worth of sound rising by a fifth of full loudness and by 1.6 times over the last few seconds, and staying up
  for 0.7 seconds. A kick on every beat, or a loud hit every few bars, is not one.
- A held loud passage cut dead swings back further than one hit does, about 15%.
- "Quiet" is under 12% of how loud the last half minute was, so a microphone's hiss counts as silence.
- A gait keeps its even swell: FEEL already gives it squash and stretch.

**Checks:** `stageBreath.selfcheck` (13) and `markMotion.selfcheck` (8), both new.
