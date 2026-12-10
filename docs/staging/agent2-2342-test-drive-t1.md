# Staging — TEST DRIVE T1: Canon default gaits on the beat in the WetLab (issue 2342)

Branch `agent2/2342-test-drive-t1`, off main `ecb0cdb`. Refs issue 2342 (T1 only; T2 2343 and T3 2344 are untouched).

## Premise check (holds)
| The issue assumes | The tree on main |
| --- | --- |
| Canon default gaits | `data/canon/gaits.js`: `canonGaits(style)` → `{ still, idle, performing }` per Canon style (#2329) |
| The creature adapter from the gait M5 work (2331) | `engine/creatureGait.mjs`: `wearCreatureGait` through `expandCreatureInstances`' `gaitWorn`; `creatureGaitStyle` reads a tile's style the way the stage does |
| The gait clock: beats, default BPM with no audio | `engine/gait.js` `gaitBeatTime` / `GAIT_DEFAULT_BPM` (120); the room's tempo is the store's `beatBpm`, the one the live loop stamps |
| The WetLab preview card | the creature stage card (`data-testid="creature-stage"`), which draws `components/CreatureMiniature.jsx` |

- The 2026-11-24 note says the engine half shipped as `engine/cultureTestDrive.mjs` (CULTURE 5C). That function poses a CULTURE *Lab candidate* (`{ body, recipe, phase0 }`). The WetLab card shows a *creature record*, so the preview wears the gait through the stage's own record adapter, as the issue names it. `cultureTestDrive` is left untouched.
- The teamLab pointer (2717 / 2718, "slow and organic") is context only. The gaits play at their Canon amounts and nothing is retuned.

## What it does
- **Next to cultivate:** under the creature on the WetLab stage card, a **test drive** toggle. When on, one button per Canon default gait (**still · idle · performing**), with the current one pressed.
- **The preview wears the chosen gait:**
  - through the same adapter the live stage uses: `gaitWorn` → `wearCreatureGait`, composed over the creature's own play
  - in the record's style, as the stage reads it: the body's style, or the creature fallback
  - on the gait clock: seconds × BPM / 60, the room's tempo when audio is on, 120 with none
- **The drive starts on idle** (Matt's ruling, 2026-12-09 — the quieter start, over the builder's performing recommendation). The gait's drift is measured against the miniature's 110-unit frame, as the stage measures it against its canvas.
- **Reduced motion:** with the test drive on, the sketch's clock stops and nothing is worn, so the creature sits in the gait's rest pose (the identity, as `cultureTestDrive` poses it). Without the test drive, the miniature behaves exactly as before.
- **Nothing is written:** the state is panel-local and per record (another record starts undriven). The sketch only reads; no take, bank or stage write.
- Files: `components/cultivate.model.mjs` (`testDriveOf`, `TEST_DRIVE_KINDS`, the `testDrive` option on `sketchInstancesAt`), `components/CreatureMiniature.jsx`, `panels/WetLab.jsx` (`TestDriveRow`). The one-writer files and the KIN/CUR engines are untouched.

## Captures — `docs/captures-2342-test-drive/`
- `card-off.png` / `card-performing.png`: the stage card before and with the test drive on (PERFORMING pressed).
- `beat-strip.png`: the miniature at four quarter-beat steps of PERFORMING at 120 BPM. This is the gait playing on the beat.
- `1-off.png`, `2-performing.png`, `3-idle.png`, `4-reduced.png`: full desktop frames from the e2e.

Captured by the e2e under Playwright's paused clock, at desktop width only.

## Verified
- New `components/testDrive.selfcheck.mjs`, 7 checks:
  - the kinds in order, and the default
  - style and gait are the stage's own read, and the Canon default of the kind
  - the clock uses the room's BPM, or the default
  - switching gaits changes the motion, and still adds nothing over the creature's own play
  - reduced motion is the rest pose at any second
  - no drive is byte-identical to the sketch before
  - the store is untouched
- New e2e `e2e/wetlab-test-drive.spec.js`, 2 tests, passing locally:
  - the toggle and three buttons with the current one pressed; at one paused moment, still, idle and performing pose differently, and the pose moves on the beat
  - under reduced motion the pose holds across time and gaits
  - no page or console errors in either
- `cultivate` (62) and `cultivatePress` pass. `cultivatePress` pins the exact `cultivationNote` import line, so the test-drive names import on their own line.
- `creatureAssembler.selfcheck` keeps an allowlist of who may assemble creatures; the new test-drive suite is added to it (a test, not a stage reader).
- Lint 0 errors (11 warnings, the baseline). `format:check` and build pass. Manifests are regenerated. Full `npm run selfcheck` exits 0.

## Choices for Matt
1. **The copy** (the 2026-11-24 note says it needs your signature):
   - the labels **test drive · still · idle · performing**, the issue's word plus the Canon kinds' own names
   - the toggle's tooltips: "Test drive <id> — play it through its style's default gaits on the beat" and "Stop the test drive — <id> plays as it would on its own"
   - each gait button's tooltip: "Play <id> through its style's <kind> gait, on the beat"
2. **The drive starts on performing.** — RULED by Matt 2026-12-09: starts on IDLE; the default was changed on the branch before merge.
3. **The motion is small in the miniature.** The Canon idle and performing amounts are slow and organic by design, and the miniature measures them against its own 110-unit frame. This is the place to say if the preview should read larger.
4. **Beasts aren't driven here.** The card is the creature record's; beasts keep their own cultivate sweep. A beast test drive would be its own slice.

## Not done (out of this slice)
- No phone-width capture.
- Beasts.
- T2 moods from DRIVE genes (2343).
- T3 baby preview (2344).
