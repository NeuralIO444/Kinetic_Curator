# Staging — #2820 kineme-table drops are counted and reported, never silent

Branch `agent2/2820-kineme-drops`, off main `2936dec`. Closes #2820. Ruling: Matt, 2026-12-11 (the motion audit).

## The problem
`KINEME_TABLE_MAX = 16` is shared by asset kinemes, stacks, phrases, pairs, region kinemes and ROTATE spin. One
rotating layer takes up to 8 slots. Over the cap, marks silently went still in deal order.

## What it does
- **`gl/sceneContract.js`:** the kineme pass counts each frame's drops at all three cap sites (instance kinemes,
  phrase play slots, region kinemes): the distinct kinemes refused a slot, the marks left still, and the regions left
  still. It records them once per contract.
- **`engine/kernel/tracks/patchDiag.mjs`:** adds `recordKinemeDrops`, `getKinemeDrops` and `formatKinemeDrops`. Each
  frame's report lands on the patch diagnostics board. The governor-style console line (`[Kinetic] kineme table full
  (16 slots): N kinemes dropped — M marks still`) fires only when the dropped count changes, plus one clearing line
  when it falls back to 0, so a held scene never spams. It adds no clock read, staying within the determinism
  allowlist's count.
- **No behaviour change.** The contract carries no new key, and refused marks keep the exact pre-#2820 shape (no
  `kineme` field).

## Verified (branch tree)
- **New `gl/kinemeDrops.selfcheck.mjs`, 5 checks:**
  - under the cap, nothing drops and nothing is logged;
  - with three ROTATE layers at three rates (24 spin variants against 16 slots), the counts match the still marks
    and one line is logged; a repeat frame logs nothing;
  - back under the cap, one clearing line, then silence;
  - no new contract key, and refused marks are unchanged;
  - the report-line wording.
- **Byte-identical to main:** 45 `serializeSceneContract` outputs (1–5 spinning layers × 3 asset-kineme maps × 3
  times, including over-cap scenes), compared against main's `sceneContract.js`, with 0 differences.
- **Every manifest suite that mentions sceneContract, patchDiag or kineme:** 174 passed, 0 failed.
- Lint, including the determinism rule, and prettier are clean.

## Choices for Matt
- **The report's wording** (above). It is only diagnostics, so I kept it modest.
