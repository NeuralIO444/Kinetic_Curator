# Staging — TEST DRIVE T2: moods from DRIVE genes (issue 2343)

Branch `agent2/2343-test-drive-t2`, off main `350f42d` (T1, PR 2730, is on main). Refs issue 2343 (T2 only; T3, issue 2344, untouched).

## Premise check (holds)
- **DRIVE genes:** every WetLab creature record carries four DRIVE genes in its genome (`family: 'DRIVE'`, ids `approval · crowding · strain · boredom`). They're born at the norm (1) and can range 0.25–2 (`engine/creatureGenome.js` GENE_RANGES.drive).
- **The mood read:** the engine half already on main, `engine/cultureTestDrive.mjs` (CULTURE 5C), has it, and its selfcheck pins the issue's asks: bounded (0.25–1.75), deterministic, and the neutral mood returns the gait itself. It provides:
  - `cultureMoodMultipliers(drives)`: drives → breath / pulse / drift multipliers
  - `moodGait(gait, mult)`
  - `cultureMoodPresets()`: each drive pushed to the gene's ceiling
- **Where T1 leaves off:** `testDriveOf` in `components/cultivate.model.mjs` picks the style's Canon gait and wears it through the stage adapter. T2 lays the mood on that gait, there and nowhere else.

## What it does
- **The gait wears a mood** in `testDriveOf`: the drives go through `cultureMoodMultipliers` → `moodGait`, on T1's Canon gait. **No new mapping**: the engine's map and bounds are used as they stand.
- **A mood row under the gait buttons:** **as bred · approval · crowding · strain · boredom**, the pressed one being the mood.
  - **as bred** (the start) reads the record's own DRIVE genes (`recordDrives`: the first gene of each drive). A creature born at the norm plays its Canon gait bit for bit; a creature bred off the norm plays its own mood.
  - **Each drive button** is the engine's preset: that drive at the gene's ceiling, the rest at the norm.
- **State:** the mood stays put when the gait changes. Turning the test drive off and on starts as bred again. A record never inherits another record's mood.
- **Reduced motion:** the rest pose wins, mood or not. Nothing is worn, so the mood has nothing to scale.
- **Nothing is written:** panel-local state, a read-only sketch; no take, bank or stage write.
- **Files:** `components/cultivate.model.mjs` (`TEST_DRIVE_MOODS`, `TEST_DRIVE_DEFAULT_MOOD`, `recordDrives`, `testDriveMoodDrives`, the mood in `testDriveOf`), `components/CreatureMiniature.jsx` (passes `mood`, exposes `data-test-drive-mood`), `panels/WetLab.jsx` (`TestDriveRow`'s mood row). The one-writer files and the KIN/CUR engines are untouched.

## Captures — `docs/captures-2343-test-drive-moods/` (desktop, 1280 × 900)
- `card-bred.png`, `card-approval.png`, `card-crowding.png`, `card-strain.png`, `card-boredom.png`: the stage card in each mood on PERFORMING, all at **the same paused beat**, so the differences are the mood's.
- `moods-strip.png`: the five cards side by side.
- `mood-<mood>.png`: the full desktop frame for each.

## Verified
- New `components/testDriveMood.selfcheck.mjs`, 7 checks:
  - the row's order (the genome's DRIVES) and the default
  - as bred reads the genes; at the norm it's the Canon gait itself, compared by identity
  - each drive button's gait equals `moodGait(canon, cultureMoodMultipliers(preset))`
  - all five moods pose differently at one moment on idle and on performing, and still stays still in every mood
  - reduced motion is the rest pose in every mood
  - an unknown or missing mood reads as bred
  - the store is untouched
- New e2e `e2e/wetlab-test-drive-mood.spec.js`, 2 tests, passing locally with T1's spec (4/4):
  - the row appears only with the drive on, "as bred" pressed first
  - each mood is pressed in turn, and the five poses at one paused beat are all different
  - the mood rides a gait switch and resets on off/on
  - under reduced motion every mood keeps the rest pose
  - no page or console errors
- T1's `testDrive.selfcheck` (7) and the engine's `cultureTestDrive.selfcheck` pass unchanged. `creatureAssembler.selfcheck`'s allowlist of suites that assemble creatures gains the new suite (a test, not a stage reader).
- Lint 0 errors (11 warnings, the baseline). `format:check` and build pass. Manifests are regenerated. Full `npm run selfcheck` exits 0.

## For Matt's signature (the new copy, quoted exactly)
- Mood row labels: **`as bred`**, **`approval`**, **`crowding`**, **`strain`**, **`boredom`** (the four are the DRIVE genes' own names).
- Tooltips, where `<id>` is the record id:
  - as bred: `Play <id> in its own mood — the DRIVE genes it was bred with`
  - each drive: `Play <id> with its <drive> drive pushed high — see what <drive> does to the gait`
- The row's accessible name: `test drive mood`.

## Notes
- **What the presets do** comes from the engine's mood map, a taste call documented there and tunable in iteration:
  - approval performs (more pulse)
  - crowding wanders (more drift)
  - strain is tense (short breath, sharp pulse)
  - boredom mopes (little pulse and breath)
  
  This slice doesn't retune it. The teamLab pointer (epic 2717) is context only.
- A creature assembled today is born at the norm, so **as bred** looks like T1 until breeding moves its drives.
