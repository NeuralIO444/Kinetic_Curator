# BC5 (#2817): the swarm on a fixed step

Spec: `docs/design/beat-clock-spec.md` C7 and C8. **Live as clock law 6.** Matt's choice, 2026-12-22 (decision card): 60 steps a second, in
place of the 120 of C8.

## What changed

- The swarm took one step per drawn frame, as long as the frame took, so one scene moved differently at 30, 60 and 120 fps. It now takes steps
  of 1/60 s counted off the recorded frame deltas (`engine/swarmClock.mjs`): one per frame at 60 fps, two at 30, one every other frame at 120.
- Between steps a mark is drawn a part of a step along its velocity, so a fast screen still moves on every frame.
- A frame that owes several steps takes them for every swarm layer in turn, with the shared dish, scent and trails ticking at each one, so
  layers meet each other exactly as they do at 60 fps. The loop counts a frame as 8 to 50 ms, so a frame owes three steps at most.
- `gl/liveResolve.mjs`: a layer's params, pool, counts and seed are now worked out in one function (`layerBasis`), moved as it stood, so the extra
  steps read the same values as the frame. `particles.js` is untouched.
- `LIVE_CLOCK_LAW` 6. Takes and projects write `clockLaw: 6`; older stamps load and replay with one step per frame, as recorded.

## Proof

`engine/swarmClock.selfcheck.mjs`, through the live resolver, with two swarms in one dish (contacts, scent, trails):

| After 2 s                             | Law 5     | Law 6       |
| ------------------------------------- | --------- | ----------- |
| 30 fps against 60 fps, furthest body  | 683 units | under 1e-12 |
| 120 fps against 60 fps, furthest body | 184 units | 0           |

- At 60 fps law 6 is law 5 body for body, so the look stays as tuned and no golden moves.
- A HOLD draws the same picture and owes nothing on release. A restore between two steps continues hash for hash.

## Limits

- The loop still counts a frame as at least 8 ms, so a screen faster than 125 Hz runs the swarm a little fast, as it does the rest of the stage.
- A slow frame now pays for the steps it owes: two swarms of 600 went from about 2 to 3.5 ms a frame at 30 fps.
- A hand press shorter than one step (16 ms) can fall between two steps and push nothing.

## Behaviour

At 60 fps nothing looks different. On a 120 fps screen, or when the stage slows down, the swarm now moves as it does at 60.
