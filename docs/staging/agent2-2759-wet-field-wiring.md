# teamLab TL10.2 (#2759): movement makes vortices, wet-field wiring

Branch `agent2/2759-wet-field-wiring`, stacked on 9e42f0a (the fence report, itself on TL10.1 at 7000f45). No PR, no merge. Builder: agent2 (Opus 5.5); QA must be a different model. Read on 2026-12-17: #2759 whole, with Matt's grant (10:39 PM PT).

With WETNESS above 0, the performer's moving hand now stirs the wet field, and the flow dies away when the hand stops. With WETNESS at 0, nothing changes.

## Look at this first

**In the live canvas the curl is hard to see.** The field moves clearly (see the field capture), but this machine runs software GL, slowly, and the circling and still runs had already drifted apart before the pointer moved. So the canvas screenshots can't show the curl either way. **Please judge it on your Mac.** If it reads too faint there, the knob is TL10.1's gain (Choice 2 below).

## What was built

- **`liveLoop.mjs`: exactly the two granted lines**, after `stamps:` in the `wetFrame.frame({ ... })` request: `hand: lastResolvedInput()?.attractor ?? null,` and `loopMs: loopTimeMs,`. Nothing else in the fenced files.
- **`gl/wetFrame.mjs`:** one hand emitter beside the field. Only a full, running step feeds it: wanted, unshed, wet and not frozen. Every other frame (dry, unwanted, shed, degraded, frozen) and `dispose` reset it, so no stroke is banked across a pause.
- **`gl/vortex.mjs`:** `noteWetFrame` takes an optional `vortons` argument. They land after the marks' own emission and before the step. A frozen frame takes none. Left out, the path is unchanged.

**No new take key.** The hand comes from the recorded `attractor`, through the same effective-input read the `stamps:` line already uses, so a take replays it. `PERFORMANCE_VERSION` is untouched.

## Proof

**Byte-identical to the parent (7000f45)** over 5,100 frames, 0 different:

- WETNESS 0 or below, shed, degraded, frozen and unwanted, each with the hand moving, still and absent.
- A full wet step with the hand still or absent.

**The field** (`docs/captures-2759-wet/field-speed.png`, the real service on identical inputs, 40 marks at rest):

| after 9 s                     | mean field speed |
| ----------------------------- | ---------------- |
| pointer still                 | 0.0005           |
| pointer circling              | 0.233            |
| 11 s after the circling stops | 0.0005           |

**Live canvas** (`docs/captures-2759-wet/live-canvas.jpg`): the running app with ACCUM on and WETNESS 0.7, pointer still against pointer circling. No page errors. Inconclusive, as noted above.

## Suites

- New: `wetFrame.hand` 8 checks, registered beside `wetFrame`.
  - WETNESS 0 is byte-identical with the hand sweeping.
  - A moving hand changes the velocity field; a still, absent or junk hand changes nothing, frame for frame.
  - The swirl decays to under 5 % of its extra flow 10 s after the hand stops.
  - A take replays it: the field from the take's own input equals the live field.
  - Unserved, shed, degraded and frozen frames take no hand.
  - After a short pause of any kind, the first frame back starts a new stroke.
  - `dispose` forgets the stroke.
  - The fence pin.
- `handVortex` F1 now lists `wetFrame.mjs` as its one live user.
- 17 deliberate breaks, all caught. The first run missed five; the checks for a stroke banked across a pause were added.
- 44 related suites pass, 0 fail: every vortex, wet, governor, loop, take and `scripts/*` suite.
- Lint 0 errors, the 11 baseline warnings. Format clean. Build green.

## Choices for Matt

These are TL10.1's, unchanged; this slice adds none.

1. **Floor:** 120 scene units a second. Slower is still.
2. **Gain:** 1.5× a mark's stir at the same speed. Raise it if the curl reads faint on real hardware.
3. **Gap:** a frame more than 250 ms after the last starts a new stroke.

## Added on 2026-12-22, after an independent review

- The input now carries `handStirs: 1` while WETNESS is above 0. A take recorded before this has no mark and paints as it did.
- The stroke's speed is read from the take's own loop time, so a take stirs the same on a 60 Hz and a 120 Hz screen.
- A mouse that only hovers over the stage stirs too, when it moves faster than the floor. That is the issue's wording: motion, not presence.
