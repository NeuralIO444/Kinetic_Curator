# BC6 (#2818): CULTURE on the loop clock

Branch `agent2/2818-bc6-culture`, stacked on BC4 (`agent2/2816-bc4-tempo`), which is stacked on BC3. Spec: `docs/design/beat-clock-spec.md`, ruling C7.

**State: built dark behind clock law 5.** The number is provisional: `CULTURE_LOOP_LAW` in `engine/clockLaw.mjs` is the only place to renumber (law 4 is "known" with no meaning until the landing order is settled). The stage behaves as before until the hook is wired and the law goes live. The dish is not drawn yet, so there is nothing to capture.

## What changed (under law 5 only)

- **Loop clock.** The shell runs no `requestAnimationFrame`. The loop makes one stamp per built frame, `culture: { dtS, room, rock, trails }`, puts it on the resolver input, and feeds the world from it.
- **HOLD.** Pause or a governor freeze gives `dtS: 0`. Nothing is owed on release.
- **Cap.** At most 4 steps (33 ms) per frame. The rest is counted in `world.droppedSteps`.
- **Room.** The bridge only notes what it hears. The world gets it from the frame's stamp.
- **Two more live inputs** are stamped, because both change the sim: the performer's rock (TL6.3) and the TRAILS amount.

Under laws 0 to 4 there is no `culture` key and the rAF path is unchanged. `advanceCultureWorld` gained an optional `maxSteps` (default 240, as before).

## Files

- New: `app/src/engine/cultureClock.mjs` and `cultureClock.selfcheck.mjs`.
- Changed: `engine/clockLaw.mjs`, `engine/cultureWorld.mjs`, `hooks/useCultureWorld.js`.
- Pins moved: `gl/clockLawV1.selfcheck.mjs`, `gl/tempoAuthority.selfcheck.mjs`, `hooks/useCultureWorld.selfcheck.mjs` (now names the older law).
- Manifests regenerated. No one-writer file touched.

## Proof

- `engine/cultureClock.selfcheck.mjs`, 6 groups: law dark; HOLD; 4-step cap; room only through the stamp; replay (240 stamps through the input-log codec, same `cultureWorldHash` on a world born the same); shell without rAF.
- Related run: 137 suites (culture, dish, clock, take, tempo, governor, playback, performance, input log), 137 passed. ESLint and Prettier clean on the changed files.
- **Not verified:** the hook itself (it is not wired), and no browser run.

## Hook (granted; to wire at its turn)

All in `app/src/gl/liveLoop.mjs`. `liveResolve.mjs` and `particles.js` need nothing.

After the `./frameClock.mjs` import:

```js
import { standingCultureWorld } from '../engine/cultureWorld.mjs'; // Beat clock BC6 (#2818)
import { feedCultureFrame } from '../engine/cultureClock.mjs'; // Beat clock BC6 (#2818)
```

In `buildFrame`, immediately before `let resolved = resolver.resolveLayers({`:

```js
    // Beat clock BC6 (#2818): the dish eats the loop's delta (0 while held); its stamp rides the input below.
    const culture = feedCultureFrame(standingCultureWorld(), {
      dtSec,
      held: frozenOf(s) || !s.running,
      nowMs: performance.now(),
    });
```

Inside that input object, after the `frameClock: clockRec,` line:

```js
      ...culture, // Beat clock BC6 (#2818): the dish's frame stamp; gate off or an older law adds no key
```

Going live: set `LIVE_CLOCK_LAW` to this law. Then update the "dark" pins in `cultureClock.selfcheck.mjs` (groups A: the two refusals and `cultureOnLoopClock()`), along with the law pins BC4's report lists.

## Behaviour to know

- The dish follows the **live** law, not a played take's law, so it keeps living while an old take plays.
- A take now **carries** the dish's inputs, but no replay drives a dish from them yet, and the take does not carry the dish's birth state (choice 1).
- `buildFrame()` with no arguments (the `waitForReady` warm-up) would feed one 1/60 s step.

## Choices for Matt

| # | Choice | Built | Recommendation |
|---|---|---|---|
| 1 | A take cannot rebuild a dish that was already running. Cast a fresh dish when recording starts? | No | Yes, as its own issue before the first CULTURE takeover (the spec already says each take casts fresh). |
| 2 | Catch-up cap of 4 steps: below 30 fps the dish runs slow instead of catching up. | 4 | Keep. It is the issue's number. |
| 3 | Does a governor freeze hold the dish, as pause does? | Yes | Keep. It is the same "held" the other sims read. |
| 4 | While a take plays, does the on-stage dish follow the take's stamps? | No, it follows the live stage | Keep until the dish is drawn. |
