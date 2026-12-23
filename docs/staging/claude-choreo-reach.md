# CHOREO step 3: who gives way, everywhere

Refs #3060.

## What changes
- `engine/choreo/gains.mjs`: how much of the beat and of the breeze plays now, from the levels, the master and a move under
  way, by the same rules as the sum.
- Motion that cannot be summed in JavaScript takes its size from there: the hits (`scaleMul`), the whole picture's beat
  breath, the squash route, PULSE, and the gaits the graphics card draws (their amounts in the gait table, so no new vertex
  attribute was needed). A full turn and a blink keep theirs: less of a turn would unwind it.
- A take stores the drawn hit and what was asked for, so it replays the same.

## What does not
- With nothing asked for, every number is what it was: the very same gait table and the same sizes.
- The limit stays on what moves by itself. A dial the artist turned up is the hand's, and is not held back.

## QA on the live canvas
1. `__KC_UI__.choreo.move('open', { beats: 16 })` with music on: during the move the hits are about two thirds as big and the
   gaits half as big; both come back with it.
2. `__KC_UI__.choreo.level('all', 0)`: breeze, hits and gaits come to rest over a bar. `level('all', 1)` brings them back.

Takes made before garden law 13 play back with the sizes they were painted with.
