# teamLab TL7.2 (#2750): SET dial and the performed arc. STOPPED at the fence

Branch `agent2/2750-seasons-wiring`, stacked on 4486243 (TL7.1). This commit holds this report only. Nothing is built in the repo, and the issue is not done.

**Why it stopped.** The arc needs two one-writer files. The loop clock and the resolver's input meet only in `liveLoop.mjs`, and the marks, swarm, particle cap and FX entries are made only in `liveResolve.mjs`. `particles.js` is **not** needed: every swarm item already carries a stable per-body number (`seedOffset`).

To make the lines exact, the route was prototyped in a scratch copy outside the repo. Results are below.

## Lines requested

Line numbers are at 4486243.

### `app/src/gl/liveLoop.mjs`: 2 added lines

After line 94 (the `createMusicalClock` import):

```js
import { seasonInput } from "../engine/seasonArc.mjs"; // teamLab TL7.2 (#2750)
```

After line 1372 (the `stateWave` line in the resolver input):

```js
      ...seasonInput(s, loopTimeMs), // teamLab TL7.2 (#2750): the season's phase and leans; SET off adds no key
```

Why: this is the one place that holds both the store and the loop clock. It also makes `season` part of the recorded input, which is how the optional take key is stamped and how a take replays its own season. With SET off it spreads an empty object, so the input keeps its old shape.

### `app/src/gl/liveResolve.mjs`: 1 import and 3 sites

After line 51:

```js
import {
  seasonFx,
  seasonItems,
  seasonParticles,
} from "../engine/seasonStage.mjs"; // teamLab TL7.2 (#2750)
```

Line 1476 (the FX and MATH entry, **not** the same text at 1450). Why: a standing bloom's amount is read from this entry.

```js
          layer: input.season ? seasonFx(layer, input.season) : layer, // TL7.2 (#2750): a standing bloom leans
```

Line 1556, replaced. Why: the swarm's count is decided here, under the governor cap, where each layer's own locks can be read.

```js
const seasonLocks =
  (isActive
    ? input.lockedParams
    : snap
      ? snap.lockedParams
      : input.lockedParams) || null; // TL7.2 (#2750): a lock wins over the arc
const askedParticles = Math.min(
  Math.max(0, layoutParams.particleCount || 150),
  pCaps.maxParticles,
);
const safeParticles = input.season
  ? seasonParticles(
      askedParticles,
      input.season,
      pCaps.maxParticles,
      seasonLocks,
    )
  : askedParticles;
```

After line 1895 (`items = (items || []).filter(...)`). Why: marks and swarm both pass through here with their dealt colours, so one site gives both the leaned weights.

```js
if (input.season) {
  // TL7.2 (#2750): marks and swarm read the leaned swatch weights, mark by mark
  items = seasonItems(items, {
    season: input.season,
    palette,
    seed,
    swarm: isLiveSwarmMode(layoutParams.mode),
    bound: !!resolveColorTargets(
      getPreset(layoutParams.composition),
      activeAssets,
      palette.swatches?.length || 0,
    ),
    locks: seasonLocks,
  });
}
```

Everything else is outside the fence: the two new modules, the SET dial in BUILD, the `projectDocument.js` scene field, the DEV readout, and the content lean where the pool is dealt.

## How the leans would work

- **Temperature.** Each mark keeps its dealt swatch until the lean reaches that mark's own seeded turn, then its colour crossfades to a swatch that gained weight. One mark at a time, over part of the arc. Looks that bind swatches to tags are left alone, as are heroes and words.
- **Density.** Swarm bodies fade in and out through the existing fractional count. Marks: see ruling 1.
- **Bloom.** The intensity of a bloom already in the stack.
- **Content.** Deal weights only, read when a deal happens. It must not be fed to the cast's `castLean`: that value is part of the cast's signature, so a drifting number would recast the heroes again and again. For the same reason the cast is handed its standing count.
- **Override.** A lock on the count holds the density lean off. Any change to a leaned value that does not come with a deal releases that lean until the next deal, easing out over 4 seconds. The arc never writes the store, so any change there is someone else's.

## Prototype results (scratch copy, not in the repo)

- **Off:** the resolver's 34 determinism scenarios give the same digests on the untouched tree and the prototype.
- **Suites:** 191 of 191 pass. These are all suites that name `liveLoop` or `liveResolve`, plus every `scripts/*.selfcheck.mjs`, except `stillBakeWait` (about 11 minutes, not run).
- **Drift:** a 20-minute set was compressed to 1,200 frames, one per second of set, over 7 layouts and 3 palettes each. Where the base picture was still, the largest move in one second of set was:

| what                            | largest move in one second of set |
| ------------------------------- | --------------------------------- |
| one mark's colour channel       | 16 of 255                         |
| one mark's opacity              | 2.1 points of 100                 |
| one swarm body fading in or out | 10.4 points of 100                |
| a mark's position, against off  | 0 px                              |

- **Reach:** at the peak, 5 to 9 of 87 marks, and 15 to 18 of 120 swarm bodies, wear a different swatch. On a grid of 87 marks, 8 of the 42 library palettes show no recolouring at all. It is modest at 20 %.
- **Override:** a lock holds and the cap holds. A hand change releases only its own lean, which returns at the next deal. A restarted loop clock does not restart the set.

Not shown yet: the picture on a real GPU, a recorded take played back, the dial, saving, and the content lean. Swarm bodies take different paths from the off run once their number changes, so only their colour and opacity were measured.

## Rulings needed

1. **Density on marks.** A count lean cannot drift. Adding one mark re-lays the grid, poisson and several other layouts, moving other marks by up to about 1,000 px in one frame.
   - **Recommended:** marks thin by fading in the cool half and stay at your count in the warm half. The swarm leans both ways. This is what the prototype does.
   - Alternative: change the mark count only at a deal.
2. **PATTERN GLYPH.** It ranks the weights, so a lean cuts colours in one frame: 97 cuts across 27 of 42 palettes, over the full range of the lean.
   - **Recommended:** GLYPH keeps its standing weights in this slice. Marks and swarm carry the drift.
   - Alternative: GLYPH picks up the lean only when its pattern is next dealt.
3. **"First chapter to last."** The issue's done-when says this, but your ruling keeps the arc inside the standing chapter. I will prove a full set from start to end within one chapter, plus a set in which you land chapters by hand, unless you say otherwise.

## Choices for Matt (defaults in the prototype)

1. **Colours in transit.** A turning mark passes through blends of two of the Look's own swatches, as WASH does. The palette's hexes are untouched, but the blend itself is not one of them.
2. **Release.** A released lean eases out over 4 seconds and comes back at the next deal. It could stay off for the rest of the set.
3. **SET to off, mid-set:** zero at once, the exact legacy path. It could ease out first.
4. **A new SET length, mid-set:** the set starts again, with the leans gliding over. It could keep its place instead.
5. **A persona's change** also releases a lean, because the store does not say who moved a value.
6. **Pausing the loop** pauses the set. Loading a project starts it again: the dial is saved, the position is not.
