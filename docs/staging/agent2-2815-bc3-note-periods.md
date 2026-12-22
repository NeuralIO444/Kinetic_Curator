# agent2/2815-bc3-note-periods — Beat clock BC3: kineme periods snap to note values (#2815)

## Rulings

- C2 (spec §1): kineme periods are note values: ¼, ½, 1, 2, 4, 8 beats.
- C6: takes replay as recorded.
- **Decided in this slice (Matt to confirm):** v1 is already live and v1 takes exist, so the new periods are **clock law 2**, not an edit inside v1. v2 = v1 + note-value periods. v0 and v1 keep the old periods.

## Change

No line in `gl/liveLoop.mjs`, `gl/liveResolve.mjs` or `gl/particles.js`. No garden file.

- `engine/clockLaw.mjs`: `CLOCK_LAW_VERSION` 2, `LIVE_CLOCK_LAW` 2, `NOTE_PERIOD_LAW`, `usesNotePeriods(law)` (no law named = live).
- `data/kinemes.js`, `data/cellKinemes.js`: the old records are unchanged. Law 2 reads a second, note-value table (`kinemeForLaw`, `cellPeriodForLaw`).
- How the law reaches the contract: `phraseViewOf` (`gl/frameClock.mjs`) names the record's law on the musical view the loop already hands the contract.
- `gl/sceneContract.js`: the GPU kineme table (singles, stacks, regions, phrases) and the rig's kineme bone sources play that law. A `noteCells` key is added only under law 2 with a strip asset on stage, and `gl/renderer.mjs` steps the strips by it.
- `data/kinemePhrases.js`: phrase cycles read the law's periods. A change of law restarts the phrase anchors, so a v1 take counts as recorded.
- `gl/playback.mjs` + `engine/motionCore/breakTrigger.js`: the take's law rides the `breakSeq` counters, so assemble settle / hold times are the take's own.
- Take and project stamps now write `clockLaw: 2`; 1 and 0 (absent) still load.

## Mapping

Rounded to the **nearest by ratio** (log space). Beats are at 120 BPM (1 beat = 0.5 kineme s).

| id                 | old s | old beats | new beats | new s |
| ------------------ | ----- | --------- | --------- | ----- |
| spin               | 4.0   | 8         | 8         | 4     |
| rock               | 2.4   | 4.8       | 4         | 2     |
| pulse              | 1.6   | 3.2       | 4         | 2     |
| blink              | 1.0   | 2         | 2         | 1     |
| bob                | 3.0   | 6         | 8         | 4     |
| bend               | 3.6   | 7.2       | 8         | 4     |
| scatter            | 3.2   | 6.4       | 8         | 4     |
| orbit              | 4.0   | 8         | 8         | 4     |
| assemble (settle)  | 1.6   | 3.2       | 4         | 2     |
| cell dial-sweep    | 4.0   | 8         | 8         | 4     |
| cell wave-scroll   | 2.4   | 4.8       | 4         | 2     |
| cell chevron-chase | 1.6   | 3.2       | 4         | 2     |
| cell spec-chase    | 2.0   | 4         | 4         | 2     |
| cell line-boil     | 2.8   | 5.6       | 4         | 2     |
| cell wave-roll     | 3.2   | 6.4       | 8         | 4     |

`bob` is a tie on a linear scale (6 between 4 and 8); by ratio it is 8. `line-boil` 5.6 is just under the 4/8 midpoint (5.66).

## Proof

- `data/kinemeNotePeriods.selfcheck.mjs` (7 checks): the mapping; laws 0/1 unchanged; GPU table per law; phrase = GPU cycle under law 2; CPU reference = table per law; strip marking; a v1 take keeps law 1 and its assemble times.
- Existing suites that pinned the old periods on the live contract now read the live ones. The phrase resolver's mechanism tests name `law: 1`.
- 280 related suites pass locally, pixel (browser) cases included; after rebasing onto GD1 (#2953), 74 of them (stamps, clocks, kinemes, playback, garden) were re-run and pass. The full manifest and e2e were not run here.
- Captures: a stage with a moving kineme looks different at t > 0 (rock, pulse, bob, bend, scatter, assemble, most strips). That includes the default micro-HUD ornaments (pulse and rock). No local golden failed for it; if CI reports a moved capture, re-pin from the CI artifacts.
- **Most recipe links made before this change will report a frame-0 mismatch**, also on scenes with no asset kineme: region kinemes and strips are on by default, and the hash samples motion at 1.5 s. The link still opens; only the notice shows.

## Fixed after review

- A still of a project saved under law 1 followed the project's own note instead of the live law, so it did not match the stage.
- The creature previews (CULTIVATE sketch, Wet Lab) name no law and played the old periods. No law named now means the live law there too.

## Choices for Matt

1. **Law 2** rather than editing v1 (above).
2. **Driver defaults are NOT snapped** (`engine/kineme.js`). Pulse is already 4 beats. The others are longer than the largest note value: breath ≈ 18 beats, drift ≈ 29 and 24, palette breath 50. Forcing them to 8 beats makes them 2–6× faster and makes the two drift axes equal. Recommendation: leave them. Snapping them later would be a new clock law.
3. **ROTATE spin** keeps its rev/s dial. It is a dial, not a library period.
4. **Pattern element movers** (`pattern/elements.js`) keep the old periods: they run on the pattern's own time, not `motionBeats`.

## Next

BC4: tempo authority (spec §4).
