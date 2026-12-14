# Staging report — TL2.2 (#2737): bloom's loot law

Branch `agent2/2737-bloom-loot-law`, stacked on `agent2/2736-bloom-fx` (87cbe4e). Stack order: TL1.3, TL1.4, TL2.1, this. No PR, no merge.
Spec: issue #2737 (research update 2026-12-09 shrinks it to: `'bloom'` in `FX_MENU_KINDS` and EF-4; prove KINETIC deals it and CURATOR/personas see it via #2707; a suite asserts `num.fx_bloom`).

## Built
- `fx/fxFilters.js`: `'bloom'` in `FX_MENU_KINDS` and in the EF-4 rack slot (before `halo`). So the add menu, the family chooser, `availableFxKinds` and the KINETIC deal all see it.
- **Ordering ruling (TL2.1 QA #1): I chose "bloom BEFORE halo", not "they don't pair".** The issue's law has no pairing rule, and a never-pair rule would need a new gate. Ordering is enforced where stacks are made:
  - rack order puts bloom ahead of halo;
  - `fxEffectInsertIndex('bloom', ...)` lands a new bloom ahead of a standing halo (halo added after bloom is the natural order already);
  - new pure `bloomBeforeHalo(effects)` re-orders a whole dealt stack (same array back when already ordered, so legacy stacks are untouched); the KINETIC deal (`layoutSlice.js`, not a fenced file) applies it.
  Not enforced: a hand-reorder that puts halo first (picks stay free; a performer can still do it, as with every other order).
- `fx/rollSafety.js`: a rolled bloom gets `intensity: 1`. Reason found while building: bloom's default intensity is 0 (identity), so without this the deal would hand out an inert, dead effect. Other params stay at the TL2.1 defaults.
- CURATOR / TASTE: nothing to wire. `FX_KIND_VOCAB` already carries `bloom` (TL2.1), so `num.fx_bloom` is in the v5 batch with no version bump; the new suite asserts it exists and reads 1/0. Canon `fx:bloom` record already landed in TL2.1 (the spec put it there); the suite asserts it is present and now `dealt: true` (it derives from `FX_MENU_KINDS`).
- Suite `fx/bloomLootLaw.selfcheck.mjs` (6 checks, registered in `selfcheck.manifest`, `selfcheckSystem.manifest.json` regenerated): surface; order law; lit roll params; KINETIC really deals bloom through `kineticRoll` (loops presses until 3 are seen: lit, and before halo whenever a halo is dealt); `num.fx_bloom`; Canon record.
- Re-pinned: `fxFilters.selfcheck` `FX_MENU_KINDS` list gains `bloom` (cause: this slice).

## Fences and scope
`liveLoop.mjs`, `liveResolve.mjs`, `particles.js`: not touched; the wiring did not need them. No `PERFORMANCE_VERSION` change, no take keys, no schema, no new panels or controls (the add menus read `FX_MENU_KINDS`/the rack). No `projectDocument.js` row: bloom adds no new gate, only a kind. No captures: the issue does not call for them (TL2.1's captures stand; a dealt bloom is the same effect).

## Provisional: the cost row
`declaredCostTiers.json` `bloom` (tier 2) and the `measuredCosts` estimate row are TL2.1's **estimate** (software-GL, about 2.2x halo). Per ruling #2, the deal is wired against the row as declared and nothing was re-measured or re-priced. **The row is provisional pending a reference-rig `measure-costs`.** Dealing bloom makes it reachable by a press, so that measurement now matters more.

## Verification
Sandbox, full manifest sweep (965 suites), run sequentially.
- Known environment failures, as you listed (not chased): `fx/rollSafety` (exit 1, Target crashed; also crashes on clean main fa9bb77 in this sandbox, A/B from TL2.1) and `gl/stillBakeWait` (timeout; red on clean main's own CI run 49363504116).
- One extra sweep timeout, `gl/bgWhiteScene` (exit 124): load-induced. Re-run alone on this tree it **passes** (exit 0, 2m15s, all 11 groups ok), so it is not a regression; no main A/B needed.
- Everything else PASS, including `bloomLootLaw`, `fxFilters`, `kineticRoll`, `tasteFxKinds`, `contentFeatures`, `content`, `kcRecordContracts`, `kcContractPin`.
- `npm run lint`: 0 errors (11 pre-existing warnings). `format:check`: clean. `build`: exit 0.


## Choices for Matt
- A rolled bloom's `intensity`: 1 (a visible but modest push; the family default 0 would be dead).
- Bloom is dealt like any other menu kind: equal odds in the 1-4 kind draw, no weighting.
- Order law as "before halo" (re-ordering) rather than "never pair"; say if you want the pairing ban instead.

## Opinion (marked)
- A hand-built halo-then-bloom stack still washes; I did not ban it because picks are free (#1609 D6). A one-line warning in the editor would be a UI change, so it is not built.
- Because bloom needs headroom, a dealt bloom over a bright ground is close to a no-op (see TL2.1 captures). Fine for a deal, but it means some presses deal an effect you cannot see.
