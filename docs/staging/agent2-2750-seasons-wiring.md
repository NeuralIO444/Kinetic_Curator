# teamLab TL7.2 (#2750): SET dial and the performed arc

Branch `agent2/2750-seasons-wiring`, stacked on 4486243 (TL7.1). No PR, no merge. The first commit here (ca1a6fa) was the stop report; Matt granted its lines and ruled on its three questions on the issue, 2026-12-16.

## What was applied inside the fences

Exactly the granted lines, the same text that was prototyped:

- `liveLoop.mjs`: 2 added lines, the import and the one key in the resolver input.
- `liveResolve.mjs`: the 1 import and the 3 sites (bloom amount, particle count, mark and swarm colours).
- `particles.js`: zero diff. Swarm bodies are told apart by the `seedOffset` already on every item.

A selfcheck pins how many lines in each file mention the season.

## What was built

- **SET dial**, at the end of BUILD ③: off / 20 / 40 / 60 / 90. Saved as a scene field (`seasonMinutes`) only while on, one undo step, carried by a recipe link. Off by default.
- **The arc** (`engine/seasonArc.mjs`): the set's clock, the override law and the take's stamp. Loop time only.
- **The leans on the stage** (`engine/seasonStage.mjs`): marks and swarm read the leaned swatch weights one mark at a time. Marks fade in the cool half only (ruling 1). The swarm's count leans both ways. A standing bloom leans.
- **Content lean**, where the pool is dealt: KINETIC landings, LOIS's re-deal, and a CHAOS press made while a chapter stands. It weighs; it bans nothing and never picks the chapter.
- **Take**: `input.season` is an optional key. `PERFORMANCE_VERSION` is still 4.
- **DEV → SEASON**: phase and leans. Nothing on stage.
- **Conducting surface**: `standingSeason()`. Nothing drives it.
- PATTERN GLYPH keeps its standing weights (ruling 2).

## Off is identical

- The resolver's 34 determinism scenarios give the same digests on 4486243 and on this build.
- With SET off the input gains no key, a project serializes byte for byte as before, and every dealer draws the same dice in the same order.

## Drift (ruling 3)

Measured through the real resolver on a compressed clock: 1,200 frames for a 20-minute set, so one frame is one second of the set. Each run is compared with the same stage without a season.

| set                                          | largest colour step, one channel | largest opacity step   |
| -------------------------------------------- | -------------------------------- | ---------------------- |
| inside one chapter: grid, poisson, fibonacci | 14 of 255                        | 2.8 of 100             |
| inside one chapter: murmuration, hype        | 14 of 255                        | 10.4 of 100 (one body) |
| eight chapters landed by hand, 60 runs       | 14 of 255                        | 23.1 of 100 (one body) |

**There is no visible step from the season.** In the one-chapter sets no mark moves against the off run and no mark is added or removed. The set opens and closes on the Look exactly as it stands.

The first 60 frames (one second of real time) after each landing are left out of the third row. The landing's own glide hands marks from the old picture to the new, with or without a season, but on slightly different frames, so a comparison there measures the landing. The arc itself wrote nothing to the store in either set and landed no chapter.

## The override law

- A change to a leaned value releases that lean and only that one, easing out over 4 seconds, until the next deal (a new seed, a landing, a new Voice).
- A locked COUNT or particle count is held, per layer. A locked swatch holds the temperature lean off.
- Values that arrive with a deal, and moving the focus to another layer, are not overrides.

## Pictures

`docs/captures-2750-seasons/`: marks and swarm at SET off, phase 0.25, 0.5, 0.75 and 1, the dial and the DEV readout. They are frames of the running app from its own WebGL renderer. **The machine has no GPU, so this was software GL; a look on real hardware is still owed.** At the end of the set the marks picture is within page-to-page noise of off (0.27 % of pixels against 0.46 % for off photographed twice).

## Suites

349 related suites were run on the finished tree: every suite that names `liveLoop` or `liveResolve` (the 191, plus `stillBakeWait`), every suite that names a changed file, the palette, swatch, cast, bloom, lifecycle, wash and season suites, and every `scripts/*.selfcheck.mjs`. The rest of the manifest (964 in all) was not run.

- **346 passed in that run, 3 failed.** None of the three is this slice:
  - `rollSafety` ("bloom keeps its defaults"): **pre-existing**, it fails on the base too.
  - `accumFreezeClear` ("accumulation flag off"): **an intermittent race that the base has too.** Here it failed 2 of 27 runs; the suite itself did not fail in 22 runs on the base, so the cause was traced. The roll guard can reject the scene dealt at boot and press undo, which also undoes the test's ACCUM press. That was caught happening on the untouched base, 1 page in 29. It needs its own issue.
  - `pausedRecallPresent`: a hang while the machine was being restarted. 3 of 3 pass alone.
- `stillBakeWait` passes (12 minutes, alone).

- New: `seasonArc` 15 checks, `seasonStage` 13, `seasonDial` 11, `liveResolve.season` 8. `seasons` (TL7.1) 23, with its "nothing is wired" line now naming who uses it.
- 27 deliberate breaks: 25 caught. The other 2 remove guards that change no result.
- `devPanel` and `truncationOverflow` count the DEV tabs, so both moved from 13 to 14.
- Lint 0 errors, the 11 baseline warnings. `format:check` clean. Build green.

## Worth knowing

1. **The effect is modest at 20 %.** In the app the warm peak changed 3.4 % of the marks picture's pixels and the cool trough 18.4 %, most of it the thinning.
2. **The content lean is small where it counts most.** A landing already deals mostly its chapter's own material, so mid-set it moves by about two points (Bauhaus 84 → 86 %), and not at all in Marks, Engraving and Memphis. A CHAOS press moves more in proportion (Swiss 6 → 9 %).
3. **A take holds 20 minutes** (an existing limit), so a 40, 60 or 90 minute set does not fit in one.
4. **Playing a take back during a live set** shows the take's scene to the arc, so a live lean may be released until the next deal. The take itself plays exactly.

## Choices for Matt

The six from the stop report stand at their defaults: blended colours in transit, 4-second release, off is zero at once, a new length starts a new set, a persona's change also releases, and the place in the set is not saved. New ones:

1. **The dial is a scene field**, so a recipe link carries it. It could belong to the rig.
2. **CHAOS leans too**, when a chapter stands at the press. It could be left out, as CHAOS leaves the book.
3. **A locked swatch** stops the whole temperature lean. It could stop only that swatch.
4. **How many marks turn at once** (`SEASON_EDGE` 5 %): smaller is fewer at a time, each quicker.
5. **Where the dial sits**: the end of BUILD ③.
