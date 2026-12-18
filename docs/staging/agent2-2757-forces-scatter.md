# teamLab TL9.1 (#2757): forces scatter citizens. Stopped at the fence

Branch `agent2/2757-forces-scatter`, stacked on 7000f45 (TL10.1). This commit is the report only, with no code. No PR, no merge. Read on 2026-12-17: #2757 (no comments, no grant), spec §11, the `gaitBreakup.js` header, and the resolver's field reads.

**Why it stopped.** The issue's done-when, a strong field scattering a citizen on stage, cannot be met without the resolver, and no `liveResolve.mjs` grant is recorded for TL9.1. `liveLoop.mjs` and `particles.js` are not needed.

## The grant needed: one line in `app/src/gl/liveResolve.mjs`

In `lifecycleStage.begin({ ... })`, after the line `sweep: input.lifecycleSweep, // TL8.2: what a moving hand passes withers` (line 1388 at 7000f45):

```js
        field: breakField, // TL9.1 (#2757): where the field is strong, a citizen scatters as a touch does
```

Why it is enough: `breakField` is the M4 break-up's own "strong here", already worked out at line 1220, before the lifecycle stage is told the frame. It is read from the recorded field, so a take replays it. It is null unless a ferrofluid runs with a magnet standing and PULL above 0. LIFECYCLE off never reaches `begin`, so off stays byte-identical, and so does any frame without the field.

## The rest, outside the fence (built once the grant lands)

- `engine/gaitBreakup.js`: export the one predicate, `fieldStrongAt(field, x, y)`, which is `markDriftDelta(field, x, y) !== null`. The break-up keeps its own read through the same function, so there is still one trigger, as the issue asks.
- `engine/lifecycleStage.mjs`: a `field` option. A live citizen whose cell is strong scatters exactly as a touch scatters it, with the touch's exemptions (type, locked marks, a held layer) and its once-a-phrase rule. It regrows by TL3.2.
- A suite per behaviour, a resolver suite with the field on and off, and a capture.

## Rulings needed

1. **Only the ferrofluid can do this on the live stage.** The issue also names the obstacle wake and a hand gust.
   - The obstacle wake deflects swarm bodies inside `particles.js`. Swarm bodies are not citizens (your ruling on #2740), so there is nothing to scatter.
   - The hand gust lives in the CULTURE dish (`cultureHand.mjs`) under `cultureDish`, not on the LIFECYCLE stage.
   - **Recommended:** ship the ferrofluid alone in TL9.1. If you want the others later, they become their own slices.
2. **A field that stays strong** would scatter the same citizens again every phrase, as the touch rule allows. **Recommended:** keep it. It reads as the field never letting them settle. The other choice is to wait until the citizen's cell has gone quiet once.

## Choices for Matt

1. **Once a phrase**, the touch's own rule (see ruling 2).
