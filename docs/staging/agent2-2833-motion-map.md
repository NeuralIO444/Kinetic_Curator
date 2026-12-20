# agent2/2833-motion-map — one motion inventory (#2833)

**What.** `docs/design/motion-map.md` is now the single motion inventory, refreshed on main @ 3b36f85.

- **Built since P0:** GAIT, figure spin, sleight/itemMorph + depthKey, teamLab motion law, wave, lifecycle/seasons/stillness, obstacle, DISH LIFE, ferrofluid, vortex water, CULTURE and kineme stacks/phrases.
- **Kineme table:** 16 slots, with drops reported per #2820.
- **To come:** beat clock #2845, GARDEN #2846, WEAVE #2903 and the Motion Core law (#2822/#2825).
- **Stale P0 claims:** marked `[superseded]` with the current source line.
- **Other docs:** `docs/MOTION_SYSTEMS.md` moved to `docs/archive/` with a pointer; the one-force-seam status says "built in slices"; the REMAINING_REVIEW line follows.

**Verified claims.** The boil setter is at `liveResolve.mjs:331`, the clump retirement at `:2431` and the dWobble PARK at `kineme.js:446`. The kinemeSources CPU reference is pinned against a table hand-derived from `QUAD_VS` and is imported by sceneContract.

**Scope.** Docs only, plus the regenerated `kcDocsBorderline.manifest.json`. The selfcheck is OK.
