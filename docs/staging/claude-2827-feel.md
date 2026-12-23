# The 12 principles on the gaits (#2827)

Loop: a construct's Canon gait → a shared accent on the bar → FEEL dial, LOIS's cut and DAVIS → the same frame in a take.

## What changed
- `engine/feel.mjs` is the one feel layer. CULTURE's stroke envelope moved into it unchanged (bit for bit) and the gaits use the same principles.
- Once a bar a construct winds up a little, goes in quickly, swings about 9% past home and settles slowly. The trunk goes first and the tips follow, by joint depth.
- A piece stretches at a held area and turns on its own joint. Joints stay closed.
- Every Canon style has its own small default amounts (`FEEL_STYLES`), taken from what the style already does.
- FEEL is a BUILD dial, 0 to 200%. 100% is the style's own and is stored as absence. 0 is the motion from before.
- Under LOIS's cut the feel is halved. DAVIS may push it to 150% or 200% and bring it home, only while a construct wears a moving gait, and never under a hand.

## Replay
The loop stamps `gaitFeel` beside `gaits` on the frame input. An older take has no stamp, so it gets 0 and moves as recorded.

## Not in this slice
Creature and beast gaits. They have their own pose code and keep it.

## Checked
`feel.selfcheck` (8), `stageMoves` (17), `modeStops`, `uiRegistry`, and the gait, trio and CULTURE suites. At 200% the feel adds at most 4.5 px and 2.9 degrees in one 60 fps frame.

## Choice for Matt
The amounts per style: his yes on the clip.
