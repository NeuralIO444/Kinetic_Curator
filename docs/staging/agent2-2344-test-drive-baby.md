# Staging — TEST DRIVE T3: the baby preview in the WetLab (issue 2344)

Branch `agent2/2344-test-drive-baby`, off main `5d11f27`. Refs issue 2344 (T3). T1 (2342) and T2 (2343) are on main and unchanged in behaviour.

## Ruling this builds
Ruling §1.2 as amended by Matt on 2026-12-11 (option A, issue comment 7630750707). The performer picks **two** bank creatures to make a trio with the creature on the card. The child is bred through `breedCreature` and drawn on the WetLab card, the T1/T2 surface. It is never banked.

## Premise check (holds, after the ruling)
| The issue assumes | The tree on main |
| --- | --- |
| A breeder for the preview | `engine/creatureBreed.js` `breedCreature(parents, seed)`: exactly 3 distinct clean records, pure, writes nothing |
| The parents made legal the way BREED does it | `sourceRecord({ kind: 'creature', record }, seed)` under the store's `seed` (`state/slices/globalSlice.js` `breedCreature`) |
| The T1/T2 surface | the WetLab creature stage card (`data-testid="creature-stage"`), `CreatureMiniature` and `TestDriveRow` |
| The gait to wear | T1/T2's `testDriveOf` in `components/cultivate.model.mjs` (Canon gait of the kind, with the T2 mood) |

- CULTURE 6B breeding is also on main and live behind the `cultureDish` gate. Its two-parent `cultureBabyPreview` / `cultureTestDriveBaby` read CULTURE bodies, not WetLab records. Per the ruling it is **not** used here and is untouched.
- The teamLab pointer (epic 2717 / motion law 2718) is context only. Nothing is retuned: the baby plays the parent's gait at the parent's amounts.

## What it does
- **Under the mood row, while the test drive is on: a baby row.** It reads "baby with", then two selects (the house's parent picker, like BREED's slots). Each select lists every bank creature except the card's own, and except the one picked in the other select.
- **Pick two, and the baby appears small beside its parent.** It's drawn at half the parent's miniature (116 px against 232 px), bottom-aligned to the right of the parent.
- **It is the baby BREED would bank.** It's the trio's child from `breedCreature`, with the parents made legal by `sourceRecord` under the project seed, exactly as the BREED button does it. Pick order doesn't matter, because `breedCreature` sorts the trio.
- **It wears the parent's gait, not its own.** The baby is handed the gait the parent is wearing (style, kind and mood, through `testDriveGaitFor`), so it moves on the same beat with the same motion. That holds even when its body comes from a parent of another style. The kind buttons and mood buttons drive both creatures.
- **Reduced motion:** the baby holds the rest pose, as the parent does (the miniature's clock stops).
- **Never banked:** the preview only reads the bank. No store write, no take, no stage; the bank count doesn't move.
- **State:** the picks are panel-local, per record. They ride a gait or mood switch. Turning the drive off clears them, and a pick whose creature is later removed from the bank reads as empty.
- **Status line** says what is showing: pick two, the baby's id, a refusal, or (with fewer than two other creatures banked) how many more to bank.
- **Files:**
  - `components/cultivate.model.mjs`: `TEST_DRIVE_BABY_PICKS`, `TEST_DRIVE_BABY_SCALE`, `testDriveBabyChoices`, `testDriveBaby`, `testDriveGaitFor`, and an optional `wearing` on `testDriveOf`. With no `wearing`, `testDriveOf` is exactly what it was.
  - `components/CreatureMiniature.jsx`: passes `wearing` through, and takes a `testId` so the baby has its own handle.
  - `panels/WetLab.jsx`: the baby beside the parent, and `TestDriveBabyRow`.
- **Untouched:** the one-writer files (`liveLoop.mjs`, `liveResolve.mjs`, `particles.js`), the KIN/CUR engines, the assembler's record format, and the CULTURE engine. No new record family or schema, and no new border radii.

## Captures — `docs/captures-2344-test-drive-baby/`
- `card-baby-performing.png`: the stage card on PERFORMING, as bred, with two creatures picked and the baby beside its parent (desktop, 1280 × 900).
- `card-phone.png`: the same card at phone width (390 × 844).
- Full frames from the e2e:
  - `1-drive-on.png`: the drive on, nothing picked
  - `2-baby-performing.png`: the baby on performing
  - `3-baby-reduced.png`: reduced motion
  - `4-phone.png`: phone width

Captured by the e2e under Playwright's paused clock.

## Verified (all on the branch tree)
- **New suite `components/testDriveBaby.selfcheck.mjs`, 9 checks.** It is registered in `app/selfcheck.manifest` (sorted position), and the system manifest is regenerated. It ran 5 times in a row, green each time. It checks:
  - two picks, the baby at half size, and the choices exclude the card's creature
  - short of two distinct bank creatures (none, one, a duplicate, the card's own, an unknown id), nothing is previewed
  - the preview equals `breedCreature` of the `sourceRecord`ed trio under the seed: in any pick order, deterministic, and the seed matters
  - its lineage is the trio, and it can be drawn
  - a trio the breeder declines is refused, and shows no baby
  - in every kind × mood, the baby wears the handed gait (the same object), and it equals the parent's
  - the baby moves over the beats, and `still` adds nothing over its own play
  - reduced motion is the rest pose
  - the store and the bank count are untouched
  - the store's own BREED action banks the previewed child's id for the same trio
- **New e2e `e2e/wetlab-test-drive-baby.spec.js`, 3 tests, passing.** It checks:
  - with the drive off there is no baby row; with it on, nothing shows until two are picked
  - the baby appears smaller than 0.6× the parent, wears the same gait kind, and its pose changes across paused-clock steps on performing
  - the bank count is unchanged and the baby id isn't in the bank
  - off/on clears it
  - reduced motion holds the pose across time
  - phone width
  - no page or console errors
- **T1 and T2 still pass:** e2e specs `wetlab-test-drive` and `wetlab-test-drive-mood` (4/4), and suites `testDrive` (7), `testDriveMood` (7), `cultivate` (62), `cultivatePress`, `creatureAssembler` (11; its allowlist gains the new suite, a test and not a stage reader), and `cultureTestDrive`.
- `npm run lint`: 0 errors (11 warnings, the baseline).
- `npm run format:check`: clean.
- `npm run build`: green.
- Full selfcheck sweep (continue-on-error manifest loop): 954 lines, with these failures:
  - **Fixed by this slice:** `kcToolingBelt` and `kcPanelsHooks`. Their censuses count e2e specs and `__KC_EXPOSE_STORE` users, and the new spec is both. Their contracts are regenerated and committed (`app/scripts/kcToolingBelt.manifest.json`, `kcPanelsHooks.manifest.json`), and both suites now pass.
  - **Fail identically on clean main `5d11f27`:**
    - `kcDocsBorderline` (B1, D2: the design-spec library count; drift from the GARDEN spec #2811, which is not this slice's to fix)
    - `kcContractPin` (C7, naming only `kcDocsBorderline.manifest.json`, the same on main)
    - `fx/rollSafety` (sandbox-environmental: the headless GL page crashes with "Target crashed" under the sandbox's memory limit, with no GPU)
  - **Sandbox flake:** `gl/bgWhiteScene` failed in the sweep but passes when run alone on the branch. Run alone on main, it hit the 300 s timeout. It is a GL suite under the same memory pressure.

## Copy — UNSIGNED, for Matt's signature at review
These are draft strings in the T1/T2 register; none are signed yet. `<id>` is the card's record id, `<baby>` the child's id, and `<n>` a count.
- Row label: **`baby with`**
- Each select's empty option: **`pick a creature`**
- Each select's accessible name: **`Baby parent 2`**, **`Baby parent 3`**
- Each select's tooltip: `Pick a bank creature to breed with <id> — the baby is previewed, never banked`
- The row's group name: `test drive baby`
- Status line:
  - nothing picked: **`pick two bank creatures to preview a baby`**
  - a baby showing: **`baby <baby> · previewed, never banked`**
  - the trio refused: **`no baby — these three can't breed`**
  - too few banked: **`bank <n> more creature(s) to preview a baby`** ("creature" or "creatures" by count)
- The baby's tooltip: `<baby> — the baby <id> would have, wearing its gait; previewed, never banked`

## Choices for Matt (taste calls, modest values)
1. **Size:** the baby is half the parent's miniature (`TEST_DRIVE_BABY_SCALE = 0.5`).
2. **"The same gait" is literal:** the baby wears the gait its parent is wearing, mood included ("as bred" reads the *parent's* DRIVE genes). The alternative is the baby playing its own style's Canon gait and its own bred mood. That differs whenever its body comes from a parent of another style.
3. **Picker:** two selects, like the BREED slots, rather than a chip per bank creature. The bank holds up to 64, which is too many chips.
4. **Placement:** the baby sits to the right of the parent, bottom-aligned. At phone width it still fits beside the parent; the two selects wrap onto two lines.

## Not done (out of this slice)
- Beasts (the card is a creature record's, as in T1/T2).
- Banking the previewed baby from the test drive. BREED stays the one way to bank; this slice adds no write.
