# teamLab TL10.2 (#2759): movement makes vortices, wet-field wiring. Stopped at the fence

Branch `agent2/2759-wet-field-wiring`, stacked on 7000f45 (TL10.1). This commit is the report only, with no code. No PR, no merge. Read on 2026-12-17: #2759 whole (no comments, no grant), the TL10.1 report, and main at 9806abf.

## The premise, checked against main

- **It holds:** WETNESS > 0 is the wet field's existing gate. `wetFrame.frame()` returns before any field work when `wetnessStep(wetness)` is 0, so anything added behind that check leaves WETNESS 0 byte-identical. TL10.1's emitter and `emitVortons` are on the base.
- **It does not hold for an unfenced build.** The wet field is stepped from one place only: `liveLoop.mjs`, in `wetFrame.frame({ ... })`, line 1670 at 7000f45 (1661 on main). That request carries neither the hand nor loop time, and the emitter needs both. No other route reaches the field without hidden coupling.

## The grant needed: two lines in `app/src/gl/liveLoop.mjs`

In the `wetFrame.frame({ ... })` request, after the `stamps:` line (line 1686 at 7000f45, 1677 on main):

```js
      // teamLab TL10.2 (#2759): the moving hand stirs the water, from the frame's effective input, so a take replays it
      hand: lastResolvedInput()?.attractor ?? null,
      loopMs: loopTimeMs,
```

Why these two:

- `attractor` is already on the recorded resolver input (line 1361: the camera hand while it is in the room, else the pointer). Reading it through `lastResolvedInput()` is the seam the `stamps:` line above already uses (#1949): live, it is this frame's input; while a take plays, it is the take's own. So **no new take key is needed**, and the recorded input shape is unchanged at any WETNESS.
- `loopTimeMs` is `buildFrame`'s own argument, in scope there. The emitter's timing follows it, so the swirl doesn't depend on frame rate.

`liveResolve.mjs` and `particles.js` are not needed.

## The rest, outside the fence (built once the grant lands)

- `gl/wetFrame.mjs`: the service keeps one `createHandVortex()` beside its slot. On the full path, after the marks' own emission, it calls `emitVortons(state, emitter.input({ hand: req.hand, loopMs: req.loopMs }))`.
  - Only past the WETNESS check, so WETNESS 0 never reaches it.
  - Not on the degraded path, which sheds advection, so a swirl there would never move anything.
  - Not on a frozen frame: the emitter is reset, so a freeze never banks a stroke.
  - `dispose` resets it too.
- Suites: WETNESS 0 byte-identical with the hand moving; a moving hand changes the velocity field and a still one does not; the swirl decays after the hand stops; a take replays it.
- A live-canvas capture: the pointer through a wet stage with ACCUM on.

## Choices for Matt

These are TL10.1's, unchanged: floor 120 units a second, gain 1.5× a mark's, gap 250 ms. This slice adds none.
