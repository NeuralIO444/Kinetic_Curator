# agent2/2840-gd4-queen-taps — GARDEN GD4: the QUEEN auto-taps pools (#2840)

**Stacked on GD1** (`agent2/2837-gd1-oscillators`, unmerged). Pure modules only: **nothing on stage changes until the hook below lands.**

## Grant / Rulings

- Spec G19 (auto-tap first; performer touch later) and G20 (one tap per accent: bar downbeats plus strong audio hits; one pool at a time in rotation; on the pool's leader; swell, ripple, settle over a few beats). G3 (under the speed ceilings), G7.
- #2840: build the tap clock so WEAVE WV3 (#2901) can read it.
- The one-writer hook is **not granted** yet.

## Change

- **New `engine/accentClock.mjs` (shared, not GARDEN's).** `createAccentClock().tick({ beats, drive })` → `{ count, last, accents: [{ n, beat, kind: 'downbeat' | 'hit' }] }`, plus `snapshotState` / `restoreState`.
  - `beats` is the recorded `frameClock.beatPos` (the music's bar line, whatever the motion rate step).
  - `drive` is the recorded `input.beatDrive`. A **hit is a rise** of ≥ 0.02 in that pulse. It is exactly 0 until a beat detector fires, and its peak depends on the frame rate, so a level threshold would be wrong. With no audio it is null: downbeats only.
  - `beatDrive` carries no real "strength", so "strong" means a detected beat, spaced at least 2 beats from the last accent.
- **New `engine/gardenTap.mjs`.** The envelope, the swell headroom and `createGardenTapper()`: the accent clock plus which pool each accent landed on and where its leader stood (held for the accent's life).
  - Rotation: the style pools on the layer, in Canon order.
  - Leader: the cast lead, else a supporting hero, else the first mark.
- **`engine/gardenOscillate.mjs`.**
  - `applyGarden` takes optional `taps` and `layerKey`; `gardenOscillatePose` takes optional `swell` and `swellSecPerBeat`. Absent = GD1.
  - The multiplier sits at its §3 place (lifecycle → season → LOIS damp → **QUEEN swell** → governor), with comments marking where the others go.
  - `speedScale` is now `min(1, speedHeadroom(…))`: same values.
- The swell takes only the speed headroom left, counting the speed the envelope itself adds. "The phase ripples outward" is built as the **swell's** arrival time growing with distance from the leader; the oscillator's own phase is not moved.

## Hook (granted by Matt, 2026-12-21: GD4–GD8 per slice; wired in this branch)

`gl/liveResolve.mjs` (six insertions):

1. After the `applyGarden` import:

```js
import { createGardenTapper, TAP_GARDEN_LAW } from "../engine/gardenTap.mjs"; // GARDEN GD4 (#2840)
```

2. After `registerSpawnState(spawnState);`, before `function resolveLayers`:

```js
const gardenTapper = createGardenTapper(); // GARDEN GD4: the QUEEN's taps, owned by this resolver
```

3. In `resolveLayers`, after `let gardenStyleOf = null;`:

```js
const gardenTaps =
  gardenBeats !== null && frameGarden >= TAP_GARDEN_LAW
    ? gardenTapper.frame(input.frameClock, input.beatDrive)
    : null; // GARDEN GD4
```

4. In the `applyGarden(items, { … })` call, after `law: frameLaw,`:

```js
          taps: gardenTaps,
          layerKey: layer.id,
```

5. In `snapshotState`, after `const patternDisturbanceSnap = …`, then in the returned object before `spawn:`:

```js
    const gardenTapSnap = gardenTapper.snapshotState(); // GARDEN GD4
      ...(gardenTapSnap ? { gardenTaps: gardenTapSnap } : {}), // OPTIONAL key: absent until a tap clock runs
```

6. In `restoreState`, after `patternDisturbance.restore(snap.patternDisturbance);`:

```js
gardenTapper.restoreState(snap.gardenTaps); // GARDEN GD4 — absent = a fresh tap clock
```

**Law.** Garden laws go in landing order (2026-12-21): GD2 = 2, GD3 = 3, so GD4 is `garden: 4`. `TAP_GARDEN_LAW` is 4, and `GARDEN_LAW_VERSION` and `LIVE_GARDEN_LAW` are 4. GD1–GD3 takes replay without taps. Wired onto GD3: the swell also reaches the law-2+ oscillator path (`gardenMarkPose`, through the shared `oscillatorAmp`). `gardenTap.selfcheck` adds a live check: through the resolver, garden 4 taps and garden 3 never does.

## Proof

Wired on GD3 (2026-12-21): 203 / 203 related suites pass locally, plus the resolver check in `gardenTap.selfcheck` (8 checks).

- `engine/gardenTap.selfcheck.mjs`, 7 checks: A accent clock (the WV3 API), B envelope, C rotation and leader, D ripple, E no-tap parity, F no jump and speed ceilings, G determinism, mid-ring restore and sticky tap.
- Related suites: 44 / 44 (every manifest selfcheck mentioning garden, motionCore, motionLaw or the new modules, plus selfcheckManifest). ESLint and prettier clean.
- Hook rehearsal in a throwaway copy of the tree (not committed):
  - 1848 `applyGarden` frames without taps byte-identical to GD1's own source.
  - Through the resolver, law 2 moves 479 / 480 frames differently from law 1.
  - A snapshot at frame 250 restored into a fresh resolver replays the rest with 0 mismatches.
  - The same suite list there fails only `garden.selfcheck` F (the law pin above) and `poemLife` (the copy lacked `studio/`).
- Not run: browser pixel suites and a real recorded take.

## Choices for Matt

1. **Swell size:** +60% at the peak.
2. **Shape:** ½ beat up, 2½ beats down, ripple 1 beat across the stage diagonal. A tap is spent within one bar.
3. **Hits:** at least 2 beats after the last accent. A hit within ½ beat before a bar line is that downbeat.
4. **Capped styles swell less.** At 120 BPM on a 1080 px stage, the lead swells about 20% in swiss, bauhaus and pixel, and about 10–50% in grunge, memphis and marks. Ground marks get about the full 60%. Raising `speed.garden` would open this up.
5. **Layers:** each layer rotates through its own pools on the shared accent clock, so two layers can each tap a pool at once.
6. **Ripple meaning:** the swell travels; the wave's own phase is left alone (shifting it would add speed).

## Next

- Grant the hook, then rebase onto main after GD1 merges.
- **Law number:** GD1's report names GD2 (#2838) as `garden: 2`. Whichever of GD2, GD4 or GD5 lands first takes 2; `TAP_GARDEN_LAW` must match the number GD4 gets.
- WV3 (#2901): read the same accent record. Whoever wires it should share one clock per resolver (the tapper's) instead of ticking a second one.
