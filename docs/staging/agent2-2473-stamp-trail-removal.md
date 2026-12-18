# Stamp-trail removal: the #2473 stamp trail is retired

Branch `agent2/2473-stamp-trail-removal`, off `origin/main` **8baeb60**. Main's head was checked again before commit and had not moved. Builder: agent2 (Opus 5.5). No PR, no merge.

**Authority:** Matt's ruling, 2026-12-17, recorded on #2744 (comment 7833022399): "RETIRE the older #2473 stamp trail — TL4.3's signature trails replace it. One trail language on stage."

**Read whole, comments included:** #2473 and #2744. The ruling's condition, "after TL4.3 lands on main", is met: TL4.3 is 0484272 on main.

**Note on the dispatch:** it arrived cut off mid-sentence at the fence rule. I applied the standing fence rule: any change needed in `liveResolve.mjs`, `liveLoop.mjs` or `particles.js` stops the build. None was needed.

## Premise check (fresh detached worktree on origin/main 8baeb60)

### The stamp-trail path, exactly

| what                         | where (origin/main)                                                                                                                                                     |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the module                   | `app/src/engine/cultureBeastTrail.mjs` (162 lines)                                                                                                                      |
| its exclusive suite          | `app/src/engine/cultureBeastTrail.selfcheck.mjs` (235 lines); `app/selfcheck.manifest` line 270                                                                         |
| import                       | `cultureCitizens.mjs` line 42                                                                                                                                           |
| birth                        | `cultureCitizens.mjs` lines 112–113: `c.trail = createCultureBeastTrail(member.phase0)`                                                                                 |
| step                         | `cultureCitizens.mjs` lines 136–137: `stepCultureBeastTrail(bodies, c)`                                                                                                 |
| hash fold                    | `cultureCitizens.mjs` lines 236–246: turn counters and every stamp mixed into `cultureCitizensHash`                                                                     |
| layout readout               | `cultureCitizens.mjs` lines 305–306: `trail: cultureBeastTrailStamps(bodies, c)`                                                                                        |
| debug SVG                    | `cultureCitizens.mjs` lines 322–329. This is debug only: "never imported by the app".                                                                                   |
| one borrowed helper in tests | `cultureBeastRecord.selfcheck.mjs` lines 28 and 109: `cultureBeastSignatureHash`, which was `signatureHash(footSignature(m))`, a one-line wrapper over `beastTrails.js` |
| comment pointers             | `cultureCitizens.mjs` lines 38–39 and `cultureBeastRecord.mjs` lines 12–13                                                                                              |

### Nothing live depends on it

- **No reader of the stamps outside its own module and suite.** No live code reads `c.trail` or a layout's `trail` key; I grepped the whole `src`. The only reader was the debug SVG.
- **No live caller of the world layout.** `cultureCitizenAt`, the world's way to the citizen layout, has no importer (one comment in `cultureForecastFeatures.mjs`).
- **No live caller of the world hash.** `cultureWorldHash`, which folds the citizens hash, is called only by suites.
- **No stored take holds a culture world.** The two real fixtures (`replayGate.kcperf` and `creatureRepipe.kcperf`) don't, so no recorded take's checkpoints move.
- **TL4.3 is independent of it.** The record `cultureBeastRecord.mjs` imports only `trailStage.mjs` and `beastTrails.js`, nothing from the stamp trail.
- **The fence is untouched.** No fenced file references the stamp trail, and the diff against main for all three fenced files is 0 lines.

## What was removed

- `cultureBeastTrail.mjs` and `cultureBeastTrail.selfcheck.mjs` are deleted, and the suite is dropped from `selfcheck.manifest`.
- In `cultureCitizens.mjs`, the import, birth, step, hash fold, layout `trail` key and debug-SVG polyline are removed. The header comment now points at TL4.3's record and records the retirement.
- In `cultureBeastRecord.selfcheck`, the cross-check now hashes the solver's curve directly: `beastTrails.signatureHash(footSignature(m))`. That is the identical value, without the retired wrapper.
- In `cultureBeastRecord.mjs`, the header comment saying "the stamp trail still runs on the legacy path" is replaced with the retirement note.
- The manifests are regenerated: `selfcheckSystem`, `kcRecordContracts`, `kcContractPin`, `kcRecordIndex`. The 1,455-line `selfcheckSystem` diff is the suite's own entry leaving, plus 723 later suites each shifting their `order` number down by one.

**Untouched:**

- TL4.3's signature trails (`cultureBeastRecord.mjs` logic, `trailStage`, `trail.mjs`, `beastTrails.js`)
- the stage beast's trace (`beastTrace.js`)
- every other trail system (`dishTrails`, `trailGrid`, `trailMode`, `trailLines`, `trailRoll`, `trailKinds`, `markWeather`)
- all three fenced files

## Re-pins (the hash moved, as Ember's QA on #2744 predicted)

| suite                                    | pins                                                                                            | was → now                                                                                    |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `cultureBeast.selfcheck` lean-0 TAKE     | citizens, seeds 7 / 42                                                                          | 2923449965, 1603724954 → **3500107867, 193247732**                                           |
| `cultureBeast.selfcheck` leaned TAKE     | citizens, seeds 7 / 42                                                                          | 2393554225, 4023811360 → 1180817175, 1897956750                                              |
| `cultureRock.selfcheck` A1/A2 (`BEFORE`) | world hash, law v0/v1 × seeds 7/42 (A2 reuses `BEFORE[2]` for "dial 0 asked for on every step") | 2916752460, 152426522, 241726808, 3101525237 → 157722506, 1491034087, 2405456629, 2657021469 |

**The removal is exact.** The lean-0 TAKE citizens pins return to 3500107867 and 193247732 to the bit. Those are 6B's values, the ones #2473's commit c0dbe2f moved them from; the suite's own comment records them.

- Every swarm and gait pin is unmoved, along with every cast-sheet and 5B-roster citizens pin.
- The leaned TAKE rows were born in c0dbe2f, so they have no older value to return to and get new pins.

**The rock pins say "Never re-pin these to land a rock change."** This is not a rock change, and the re-pin comment says so with the old values. A2 still holds every no-rock variant (dial 0, junk, no place, a rock that came and went) to the new values, so "the rock adds nothing" still stands.

## New check: `cultureBeastRecord.selfcheck` check 7

The retirement itself, proven at TRAILS 0 and at TRAILS 1:

- a walking strandbeest's citizen has no `trail` key;
- its layout has no `trail` key;
- the shared record exists exactly while TRAILS is above 0;
- nothing imports the retired module, and the file is gone.

**Deliberate break:** re-adding `c.trail` at birth fails the check ("TRAILS 0: the citizen carries no stamp trail"). Restored, it passes 7/7.

## Behaviour change for QA

With TRAILS at 0, a dish beast now writes **no** trail. Before, the stamp trail was the off path. That is the ruling: one trail language, and TRAILS is its dial.

The dish still has no render path for either trail, so there is nothing to see change on stage. The stamps were world state and debug-SVG output only.

## Suites

- **Culture, trail and beast set: 119 of 119 PASS.** That's every manifest suite whose path names culture, trail, beast or dish, or which imports `cultureCitizens`, `cultureWorld`, `cultureBeast*`, `beastTrails` or `cultureDish`. The baseline on unmodified main was 120 of 120; the one difference is the retired suite.
- **Manifest pins: 4 of 4 PASS.** `selfcheckManifest`, `kcRecordContracts`, `kcContractPin`, `kcRecordIndex`.
- **Lint:** 0 errors, 11 warnings (the baseline).
- **format:check:** clean.
- **Build:** ok.

## Choices for Matt

None. This slice carries out a ruling and adds no taste values.
