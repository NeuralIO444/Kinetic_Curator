# React hook dependencies: 11 warnings fixed, the rule is now an error (#2943)

- **LootRow** (the one that could go stale): the launch read now names what it reads, the index the boot load found. Its
  dependencies are all fixed for the life of the row, so it still runs once, at mount.
- **ShelfView, FavoritesTray:** unset lists keep one identity across renders.
- **DataExportRow:** the project fields are memoized, so "Export is behind the live piece" is re-judged when a field
  changes instead of on every render. An import now clears the note itself, because loading a file identical to the stage
  may change no field.
- **App:** three hooks list `glLoopRef`, a ref from context that never changes.
- **eslint.config.js:** `react-hooks/exhaustive-deps` is an error. The 14 existing one-line waivers stand.

**Proof.** `npm run lint` reports 0 problems (was 11). All 66 selfchecks that read these files pass. Prettier is clean.
