# STAGING REPORT — #2652 Rebuild hardening

Branch: `agent2/2652-rebuild-hardening` (based on `origin/main` at `ea66ef2`). Two commits, so the second can be dropped without touching the first.
Files: `app/src/engine/rebuild.js`, `app/src/engine/rebuildHarden.selfcheck.mjs`, `app/scripts/kcRecordContracts.manifest.json` (one added line). Nothing else.
(This file replaces the #2252 staging report, per the per-slice convention.)

## Commit 1 — the issue's own ask: bound the pieces loop

- `sanitizeRebuild` and `renderRebuild` now copy `pieces` once through `boundedCopy`: one read of `length`, at most `REBUILD_MAX_SCAN` (1024) indices visited, holes skipped, a throwing Proxy is a miss (null / `''`).
- **Decision for Ember: the bound is 1024, not `REBUILD_MAX_PIECES` (64) as the issue text says.** `rebuild.selfcheck.mjs` section 3 pins "invalid pieces do not count toward the cap" (3 junk entries then 64 good ones keeps 64). Scanning only 64 indices breaks that pin (it failed 61 vs 64 when I tried it). So the kept cap is still 64; only the number of indices ever *read* is bounded, at 16x that. New exported const `REBUILD_MAX_SCAN`, so the derived `scripts/kcRecordContracts.manifest.json` gained one `otherExports` line (regenerated with `node scripts/writeKcRecordContracts.mjs`, in commit 1).
- `sanitizeRebuild` binds `let list = raw.pieces` before the bounded copy. This is deliberate: the record-contract scan follows a loop variable back to `raw.pieces` textually, and a plain helper call lost seven `pieces.*` field paths (`kcRecordContracts` B1 failed). With the alias the manifest keeps them all. The only behaviour difference from main: a list with 960+ unusable entries ahead of its good ones.
- Measured on main's `rebuild.js`: sparse array of length 2^32-1 took **176 s** in `sanitizeRebuild`. Now < 50 ms (selfcheck asserts it, plus read counts: `length` read once, indices read <= 1024).

## Commit 2 — the issue comment (arcs under 180, plus the cosmetic list)

- `renderArc`: dropped the `Math.abs(sweep) > 180 &&` condition on the centre-drift guard. Arcs at 179.9 etc. no longer pinch (main fails: r=1, a0=0, sweep 175 puts the centre at (50, 50.045)).
- Cosmetic, all done:
  - An arc whose a0/a1 pair has an end past the 1e4 clamp now moves back by whole turns before clamping, so `a0=20000, a1=20030` keeps its 30 degree sweep (it used to flatten to 0 and vanish). Pairs inside the clamp are untouched.
  - Numbers below 1e-6 (which JavaScript prints as `1e-7`) become 0 in every field that reaches the markup: clamped fields, `o`, dash entries, the full-turn `rotate(`.
  - "A huge clamped a0 ends up in `rotate(`": **unsure.** For arcs `rotate(` already printed `a0 % 360`, never a huge value (checked 1e4, 1e308, -1e308 and pairs). The only large value that reaches `rotate(` is the `rot` field of oval/ovalRing/block/frame (up to 1e4). I did not change it: wrapping it would change bytes for any library piece with |rot| > 360.
- Behaviour note: a radius below 1e-6 now becomes 0, so that arc is dropped (it used to render a sub-visible speck).

## Library check

Library = every `ASSETS` svg (1155, incl. constructs), `decomposeSvg` -> `sanitizeRebuild` -> `renderRebuild` in chunks of 64 (51410 pieces, 642 arcs, 23 of them with sweep 150-180). Hash of all output:

| state | sha256 |
|---|---|
| main `ea66ef2` | `da8f133e…a9481d` |
| commit 1 | `da8f133e…a9481d` — **byte-identical** |
| commit 2 | `549bfcf3…c09460` — 5 assets differ |

The 5 are `org_pod_02`, `line_scribble_01`, `line_omega_01`, `mrk_hand_02`, `user:cn-4ae8e574`. Every difference is one arc path's endpoints going from 2 to 6 decimals (the pinch fix working as intended); nothing else moved.

**The issue's bar ("any change is an IoU improvement") is not cleanly met.** IoU against the source svg, rasterised with resvg (alpha > 127):

| asset | 800 px before / after | 2400 px before / after |
|---|---|---|
| org_pod_02 | 1.00000 / 1.00000 | 1.00000 / 1.00000 |
| line_scribble_01 | 0.89077 / 0.89092 | 0.88840 / 0.88854 |
| line_omega_01 | 0.96769 / 0.96764 | 0.96632 / 0.96618 |
| mrk_hand_02 | 0.96497 / 0.96491 | 0.96487 / 0.96497 |
| user:cn-4ae8e574 | 0.93321 / 0.93314 | 0.93245 / 0.93245 |

Moves are at most 1.4e-4 and flip sign with resolution, so it reads as raster noise, not a visible change. But 4 slightly-down cells exist (3 at 800 px, 1 at 2400 px), so this is Ember's call, and Matt's since it is the review lane. If the call is "no library change", drop commit 2 and keep commit 1.

## Verification (final state, commit 2)

- `npm run lint`: 0 errors, 11 warnings (all pre-existing react-hooks warnings in files I did not touch).
- `npm run format:check`: clean.
- Selfchecks that import `rebuild.js`: rebuild 32 checks OK, rebuildDecompose 110 passed, rebuildKit 36 OK, rebuildDash 21 OK, rebuildHarden 17 OK (was 12; +5 new). Commit 1 alone: rebuildHarden 15 OK, others unchanged.
- New sections fail on main's `rebuild.js` (11: sparse array 176 s; 12: centre off by 0.045 at r=1, sweep 175; 13: exponent / collapsed-pair assertions) and pass here.
- `npm run selfcheck` (full manifest, 903 suites, run on the final tree): passes. The runner exits silently on success, the last suite (`structureToggles`) printed OK, zero FAILED lines. `kcRecordContracts` passes (44 entries + 3 deferred, byte-pinned). The first full run on an earlier draft stopped at `kcRecordContracts` B1 (the lost `pieces.*` paths above); that is why commit 1 carries the alias and the manifest line.
- `npm run build`: OK (1071 modules).

## Not done / out of scope

No PR opened, nothing merged. Nothing touched outside the two files. #2632 is next and builds on this branch.
