# teamLab TL8.1 (#2755): stillness grows, the pure lean

Branch `agent2/2755-stillness-lean`, stacked on 6a86461 (TL7.2). Pushed, no PR, no merge. Builder: agent2 (Opus 5.5); QA must be a different model. Read on 2026-12-16: the issue body, its comments (the three grill rulings, then the three rulings on the first handoff) and spec §11.

**Nothing is wired, so nothing on stage changes.** TL8.2 (#2756) performs it.

**How the stop rule was read.** The done-when is met without reaching the resolver, as in TL6.1 and TL7.1, so the pure module is built and committed. Reaching the resolver does need `liveLoop.mjs` and `liveResolve.mjs`. Those edits were not made; the exact lines are below.

## Rulings since the first handoff (Matt, 2026-12-16, on #2755)

1. **The regrow lean has its own short window: applied.** It starts 1 s into stillness and is full by 3 s. Before this it opened at 8 s, after nearly every slot had already regrown. Density keeps its 8 s window and 30 s ramp: compared with the first commit over ten minutes of mixed input, its value is the same on all 36,000 frames.

| stands again after  | 60 BPM    | 80 BPM    | 100 BPM   | 120 BPM   |
| ------------------- | --------- | --------- | --------- | --------- |
| touched, no lean    | 8 s       | 6 s       | 4.8 s     | 4 s       |
| touched, with lean  | **6.1 s** | **4.7 s** | **3.9 s** | **3.3 s** |
| withered, no lean   | 14 s      | 10.5 s    | 8.4 s     | 7 s       |
| withered, with lean | **12 s**  | **9 s**   | **7.2 s** | **6 s**   |

One thing had to follow: regrow now eases out over 1 s, not 2 s. At 2 s it would still have been falling when its own window opened again.

2. **Marks grow too, by filling reserved vacancies: for TL8.2, not built here.**
   - Layouts hold a share of their slots empty.
   - When a density lean rises (stillness, or the season's warm half), new marks grow into those empty slots in place, from scale 0, by the TL3.2 lifecycle.
   - Standing marks never move: no re-layout, no jumps, no edge creep.
   - Density down still only fades. This replaces TL7.2's fade-only rule for marks.
   - The reservation is layout-level work, in TL8.2's build or in its own slice if it grows.
   - The resolver lines below stand as written, per the ruling. They carry the lean; they do not reserve or fill a vacancy. Until that exists, `composedSeason` only gives marks back what a cool season thinned.

## What was built

`app/src/engine/stillness.mjs`, pure.

- **Full stillness (ruling 1).** It runs its own `dishLifePhase` clocks, one per lean. Any of these restarts both: a bus touch (pointer, key, MIDI, pen-down hand), a held press, a moving hand with the pen up, a deal, a roll.
- **The ramps (ruling 2, as amended).** Regrow: zero at 1 s, +50 % by 3 s. Density: zero at 8 s, +12 % after 30 s more. After an action they ease out (regrow 1 s, density 2 s), only ever falling, so no body pops.
- **Composing (ruling 3).** Season and stillness density add. Each keeps its own cap; the sum is not held at either. The cast range or governor cap is the one ceiling. A locked count holds both off.
- **Movement.** A moving hand names the line it travelled. Citizens within reach of it are cut to `wither`, the slow decay of TL3.1's record. A still or trembling hand withers nothing.

Small edits outside the fence:

- `dishLifePhase.mjs`: three more touch names (deal, roll, press). Nothing sends them to DISH LIFE.
- `dishLifeTouch.mjs`: a running touch count. The bus has one slot and DISH LIFE empties it, so a second reader needs its own way to see touches.
- `lifecycle.mjs`: `advance` takes an optional regrow lean. It speeds only freed slots (rest, regrow).
- The `seasons` and `obstacle` suites list who imports those modules; `stillness.mjs` was added to both lists.

## Done when

- **Bounded by the caps:** every chapter's cast range, `CAST_MAX` and every governor tier, across nine season phases and five lean strengths (E1 to E6).
- **Exactly zero with LIFECYCLE off:** one frozen empty object before any arithmetic, so the input gains no key (A1 to A3). With no lean, the lifecycle record is byte-identical (F4).
- **Deterministic from recorded inputs:** the same inputs give the same leans bit for bit, and the leans follow recorded time, not frame rate (D1 to D3).

The take keys `stillness` and `lifecycleSweep` are optional, and only TL8.2 will stamp them. `PERFORMANCE_VERSION` is untouched.

## Cross-lane check: the seasons suites with the stillness lean on

**Committed tree, no lean:** `seasons` 23, `seasonArc` 15, `seasonStage` 13, `seasonDial` 11 and `liveResolve.season` 8 all pass. The first four never read a stillness lean; section E of the new suite proves the pure composition.

**Lean on:** `liveResolve.season` was run in a scratch copy holding the TL8.2 lines below, with the lean stamped on every frame at full strength.

- Checks 1, 2, 4, 6 and 7 pass, the recorded take among them.
- **Checks 3 and 5 fail as written, and should.** They assert that the cool half thins the marks by at least 3 %. Full stillness cancels that thinning exactly, which is ruling 3 at work.
- Check 3 was rerun with the thinning amounts printed instead of asserted. Its no-step limits pass at zero, half and full lean.
- **Check 8 fails by design.** It counts the season lines in the fenced files, and TL8.2 changes that count (9 to 10).

| swarm of 120, count at | start | warm peak | cool trough | end |
| ---------------------- | ----- | --------- | ----------- | --- |
| season only            | 120   | 135       | 106         | 120 |
| season + stillness     | 135   | 149       | 120         | 135 |

Check 4 was also run on 12 seeded chapter sequences with LIFECYCLE on. The largest opacity step was 17.4 of 100 with the full lean, against 15.7 for the season alone. The suite allows 30.

**It caught a real fault, now fixed and pinned (E7).** 200 bodies × 1.12 is 224.00000000000003. The swarm drew that sliver as a whole 225th body, a 93-point opacity jump in one frame.

## Two things found in TL7.2, not changed here

1. **The same sliver is in the season's own count.** `seasonParticles(150, +0.12)` is 168.00000000000003, so a 150-body swarm can show an extra body at full strength at the warm peak. The fix is one line of rounding in `seasonStage.mjs`.
2. **`hype` with LIFECYCLE on:** the cool trough shows as many items as the start (360), so season check 3 fails there with no stillness at all, on the untouched base too. Withering bodies still on stage are the likely reason; that was not traced.

## Lines TL8.2 needs (line numbers at 6a86461)

`particles.js` is not needed.

### `app/src/gl/liveLoop.mjs`: 1 import and 1 site

After line 95:

```js
import { stillnessInput } from "../engine/stillnessInput.mjs"; // teamLab TL8.2 (#2756)
```

After line 1374 (`...seasonInput(s, loopTimeMs)`):

```js
      // teamLab TL8.2 (#2756): the stillness leans and the moving hand's line; LIFECYCLE off adds no key
      ...stillnessInput(s, loopTimeMs, {
        hand: handPresent ? { x: handX, y: handY } : (viewRef.current?.attractor?.current ?? null),
        pressed: handPen || !!pressPoint,
      }),
```

Why: only the loop holds the store, the loop clock, the hand and the press together. Stamping here is what lets a take replay its own leans.

### `app/src/gl/liveResolve.mjs`: the import and 3 sites

Line 52, replaced:

```js
import { seasonFx, seasonItems } from "../engine/seasonStage.mjs"; // teamLab TL7.2 (#2750)
import { composedParticles, composedSeason } from "../engine/stillness.mjs"; // teamLab TL8.2 (#2756)
```

After line 1385 (`hand: input.lifecycleHand,`). Why: the lifecycle stage is told the frame here.

```js
        regrow: input.stillness?.regrow, // TL8.2 (#2756): freed slots regrow sooner in stillness
        sweep: input.lifecycleSweep, // TL8.2: what a moving hand passes withers
```

Lines 1559 to 1561, replaced. Why: the swarm's count is decided here, under the governor cap.

```js
const safeParticles = composedParticles(askedParticles, {
  season: input.season,
  stillness: input.stillness, // TL8.2 (#2756): the two density leans add, under the one cap
  max: pCaps.maxParticles,
  locks: seasonLocks,
});
```

Line 1904, replaced. Why: marks read the composed density here.

```js
          season: composedSeason(input.season, input.stillness), // TL8.2 (#2756)
```

Outside the fence, TL8.2 also needs a small `engine/stillnessInput.mjs` (store fields to the clock) and the `regrow` and `sweep` options in `engine/lifecycleStage.mjs`.

**Tried in the scratch copy:** the resolver's determinism suite and the lifecycle suites pass. The swarm fills 120 → 125 → 133 → 135 at 8, 20, 30 and 38 s. A locked count stays at 120, and 345 bodies stop at the cap of 350. A recorded take verifies. The `liveLoop.mjs` lines lint and build, but were **not run in a browser**.

## Suites

- `stillness` 38 checks, rerun after the regrow change. 36 deliberate breaks, all caught.
- 267 related suites passed, 0 failed, on the first commit: every suite that names the lifecycle, DISH LIFE, season, obstacle, motion-law, resolver, loop or take modules, plus every `scripts/*.selfcheck.mjs`. The rest of the manifest (990 in all) was not run. After the regrow change, 18 were rerun and pass: the stillness, lifecycle, season, obstacle and DISH LIFE suites and the generated-manifest checks.
- Lint 0 errors, the 11 baseline warnings. `format:check` clean. Build green.
- `liveLoop.mjs`, `liveResolve.mjs`, `particles.js`: zero diff.

## Choices for Matt

1. **Lean amounts:** regrow +50 %, density +12 % (the season's own amount).
2. **Windows and ramps:** ruled. Regrow 1 s to 3 s; density 8 s, then 30 s.
3. **Release:** density 2 s, regrow 1 s. The counts restart at once; only the fall is eased.
4. **Wither reach:** 120 px either side of the hand's path, the rock's RADIUS default. In the scratch run one 400 px sweep took a grid to 84 % ink, whole again about 6 s after the sweep.
5. **Does a mouse hover count as the hand?** Yes by default, because it is the recorded pointer. It could be the camera hand only.
6. **Tremor:** under 12 px of travel is still. So a hand drifting slower than about 12 px a second lets some regrow lean in; density stays at 0 until the drift falls under about 1.5 px a second.
7. **Audio is not an action.** If it were, loud music would hold the lean off all night. DISH LIFE still counts it.
8. **A persona's own deal also resets the count,** because the store does not say who dealt. TL7.2 has the same limit.
