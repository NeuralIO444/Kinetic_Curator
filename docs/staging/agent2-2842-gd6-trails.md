# agent2/2842-gd6-trails — GARDEN GD6: trails and motion bloom (#2842)

Stacked on GD2 (#2838). Pure build; the resolver hook waits for its turn in `liveResolve.mjs`. **Nothing changes on stage
yet.**

## Rulings

- Spec G6, G18, G21 and WEAVE W4 (trails are FLOOR band).
- Matt granted the GD4–GD8 `liveResolve` hooks per slice.

## Change

`engine/gardenTrails.mjs` (new, pure):

- **Moving or still.** The mark is re-posed at quarter-beat steps over the last beat (the analytic garden pose), and the
  fastest chord is its speed. The one-beat hold stops a long sine blinking at its turnarounds. A square wave's rest on a
  plateau does read as still.
- **Trails.** Translating marks get a `kc-trail/1` line through the TL4.2 stage, clocked on motion beats, tagged
  `band: 'floor'`. The existing line pass draws it under the layer's marks. A mark that only turns or scales leaves no
  line. Where the TRAILS dial already has a mark's line, the dial's wins.
- **Bloom.** Moving marks carry `gardenBloom` (0..1]; still marks keep their object.
- **Shed.** `bloom` and `trails` switch off separately; `gardenShedReport` names what is off.
- **Replay.** Gated by a law number given at wiring (`TRAILS_GARDEN_LAW`). `GARDEN_LAW_VERSION` is untouched.

## Not drawn: bloom

The tag has no reader. The `bloom` FX kind (TL2.1) blooms a whole layer, and there is no per-mark bloom. Drawing it needs
work in `gl/sceneContract.js` (`toInstance` drops the tag; carry it as an instance field) and `gl/renderer.mjs` (draw a
layer's tagged instances into a scratch target, run `FX_BLOOM_GLOW_FS`, add the glow only, weighted by the tag, without
repainting the marks over their neighbours). Neither is written or tried. It is GPU work and needs pixel proof.

## Hook (granted; to wire at its turn)

Trails need no `liveLoop.mjs` or renderer line: `trailInstances` already draws `entry.trails`.

`engine/garden.js`: add `export const TRAILS_GARDEN_LAW = <next free law>;` and move `GARDEN_LAW_VERSION` and
`LIVE_GARDEN_LAW` to it (re-pin `garden.selfcheck` F). `applyGarden` reads any law ≥ 2 as 2, so a later family law must
widen that.

`gl/liveResolve.mjs`:

1. Imports, after the `applyGarden` import:

```js
import {
  createGardenTrailStage,
  tagGardenMotion,
} from "../engine/gardenTrails.mjs"; // GARDEN GD6 (#2842)
import { TRAILS_GARDEN_LAW } from "../engine/garden.js";
```

2. After `const trailStage = createTrailStage();`:

```js
const gardenTrails = createGardenTrailStage({ law: TRAILS_GARDEN_LAW }); // GARDEN GD6
```

3. After `} else if (trailStage.size) trailStage.reset();`:

```js
const gardenTrailsUp = input.gardenShed?.trails !== true; // GD8 sheds these two
gardenTrails.begin({
  t: gardenBeats,
  gardenLaw: frameGarden,
  trails: gardenTrailsUp,
});
```

4. Replace `items = applyGarden(items, { … });` with:

```js
const gardenOpts = {/* the same object literal, unchanged */};
const placed = items;
const posed = applyGarden(placed, gardenOpts);
// GARDEN GD6 (#2842): tag the moving marks (trail, bloom)
items = tagGardenMotion(placed, posed, {
  ...gardenOpts,
  trailsLaw: TRAILS_GARDEN_LAW,
  bloom: input.gardenShed?.bloom !== true,
  trails: gardenTrailsUp,
});
```

5. After the closing brace of `if (trailsOn) { … trailStage.observe … }`, before `return out;`:

```js
gardenTrails.apply(out); // GARDEN GD6: after the TRAILS dial's lines, which win
```

6. State:

```js
    gardenTrails.reset(); // in reset, after trailStage.reset()
    const gardenTrailSnap = gardenTrails.snapshotState(); // in snapshotState, after trailSnap
      ...(gardenTrailSnap ? { gardenTrails: gardenTrailSnap } : {}), // GARDEN GD6: OPTIONAL key
    gardenTrails.restoreState(snap.gardenTrails); // in restore, after trailStage.restoreState
```

`input.gardenShed` is GD8's to send from `liveLoop.mjs` (recorded with the input, as `trailsShed` is). The grant does not
cover `liveLoop.mjs`.

## Proof

- `engine/gardenTrails.selfcheck.mjs`, 8 checks: speeds, bloom only on moving marks, GD2 parity, floor-band `kc-trail/1`
  lines, slow fade, shed switches, determinism and snapshot, no doubling with the TRAILS dial.
- The hook above was applied to a throwaway copy of `app/` with the law at 3 and run for 10 beats (scatter, 24 asked,
  20 marks): 15 trail tags, 16 bloom tags, 19 lines, 278 segments; both sheds and garden 2 give none. Warm cost was
  about 0.5 ms a frame over garden 2 in Node. No browser or pixel run.
- Related manifest suites: 20 / 20. ESLint and prettier clean.

## Choices for Matt

1. **Moving threshold:** over 6 px/s, 4°/s or 2 % of size per second; bloom is full at twice that.
2. **Hold:** one beat.
3. **Line:** lingers 8 beats (the dial's full is 4), exponential with k 2.5, a sample every 6 px; width and opacity as TRAILS.
4. **Turn-only and scale-only moves** bloom but leave no line.

## Next

Wire the hook; then per-mark bloom in the renderer; GD8 sheds bloom, then trails. Constructs get no line (their pieces
share one key, as with the TRAILS dial), and whether their pieces keep the bloom tag is unchecked.

## Wired (2026-12-21)

The hook above is in, under the per-slice grant for `liveResolve.mjs`.

- **Law.** `TRAILS_GARDEN_LAW = 6`, and the live garden law is now 6 (`garden.selfcheck` F re-pinned).
- **Resolver.** `liveResolve` splits the `applyGarden` call so it can tag motion (`gardenOscillate.selfcheck` H follows the new line).
  `gardenTrails.apply(out)` runs after the TRAILS dial's lines.
- **Snapshot.** It carries an OPTIONAL `gardenTrails` key.
- **Not yet.** `input.gardenShed` is still unsent; it waits for GD8's liveLoop line. Bloom tags are not drawn yet; that waits for the per-mark glow slice.
- **Proof.** `gardenTrails.selfcheck` adds a wired check: at law 6 marks get lines and bloom tags and their positions don't change; at law 5 there are neither.
