# STAGING REPORT — #2633 Rebuild B4: rebuilt marks break up

Branch: `agent2/2633-rebuild-breakup`, off `3b733b8` (the #2632 bake). Independent of the Casting C4 branch; Ember re-sequences the stack at publish.
(This file replaces the previous staging report, per the per-slice convention.)

## What it does

Matt's Option A (ruled on the issue, 2026-12-07): a library mark with a committed rebuild record breaks up under the field with **one fixed default gait**, only while the field signal stands. At rest it draws as its tile, untouched. No new take field, no new take event.

- It reuses the construct machinery. A rebuild record becomes a construct-shaped record (`{ rebuild: true, parts }`, one part per piece), so the join tree, the release order, the shared piece budget, the rejoin and the rest-pose contract are the construct's own. Nothing was re-derived.
- `engine/rebuildPieces.js` (new, pure): piece pivots (an arc's pivot is the middle of its sweep, a bar's the middle of its tips, a triangle's its centroid), the synthetic tiles `rb:<id>#<k>` (each piece's kit markup recentred on its pivot), `rebuildAsParts`, `createRebuildSource`, `rebuildSignalAt`, and the fixed gait `REBUILD_BREAK_GAIT`.
- `engine/rebuildSource.js` (new): the one reader of the committed records.
- `data/rebuilds/records.js` (new, **generated** by `npm run bake:rebuilds`): one static JSON import per record, so node and the bundle read the same data. The bake writes it and `--check` and both drift suites cover it.
- `engine/constructPieces.js`: a record carrying `rebuild: true` may have up to 64 pieces (a construct's cap stays 16). One line.
- `gl/liveResolve.mjs` (one-writer; three small edits in the existing `input.constructPieces` block): `moving` also holds while the field signal stands at a rebuilt mark's centre; the gait for a rebuilt mark is the default; `recordOf` falls through to the rebuild source.
- `gl/liveLoop.mjs` (one-writer; one loop in `getPool`): the pieces' tiles join the atlas baker's svg map. Baker side only: they never enter the overlay, the take or the resolver's pool.

## The default gait (taste values, Choices for Matt)

Leaf-first release, a quarter-beat stagger, **burst** scatter (out from the mark's centre), and a one-and-a-half-beat **outCubic** rejoin that **retraces**. Tempo is the gait default (120 bpm); it does not follow the beat. The distance is the existing `SCATTER_FRAC.burst` (0.3 of the mark's size). Say which of these to change and it is one constant (`REBUILD_BREAK_GAIT`).

## Acceptance

- **N pieces released and rejoined:** `rebuildPieces.selfcheck` (stage mapper + fold) and `liveResolve.rebuildBreakup.selfcheck` (the real resolver, a recorded fluid): every rebuilt mark under the field deals its N pieces whole (`rb:bio03#k`, own keys, inked as the mark), and they rejoin.
- **Cap respected:** whole marks only, against the shared budget; pieces already taken by creatures count; a record past the construct cap (more than 16 pieces) deals whole.
- **Rest frame byte-identical:** no field, PULL 0, no marks marker, or no `constructPieces` gate → the same items array / no `rb:` item / no fold in the snapshot. After a rejoin the frame equals the never-broken frame exactly (`assert.deepEqual` over every item).
- **Replay matches:** a recorded take replays to every checkpoint (`verifyPerformance`); a snapshot taken mid-break restores to an identical continuation. The fold already rides the snapshot; nothing was added to the take.
- **Marks without a rebuild move whole, as today:** `geo_circle_01` is untouched in the break frame; a mirrored copy, a stretched tile and a blended tile stay whole.

## Bundle

Production JS grows by **139,517 bytes raw** (4,749,699 to 4,889,216 across `dist/assets`), under the 175 KB accepted on the issue.

## Things to know

- **A first-break hitch is possible.** The atlas bakes only demanded cells, so the first frame a mark's pieces appear needs a rebake and the last frame holds meanwhile (existing behaviour for any new asset). Not measured here. If it shows at QA, the fix is to pre-demand a rebuilt mark's pieces when the mark first stands, a follow-up.
- The ferrofluid's own `fluid-dup:` copies also appear for a piece (they copy any item); that is the existing dup stage, untouched.
- The three marks left as drawings in B3 (`bio01`, `geo_burst_02`, `rad_starburst_01`) have no record, so they move whole.
- Only marks dealt as tiles break; a mark that a Look draws blended, mirrored or stretched stays whole, exactly as a construct does.

## Files

- New: `app/src/engine/rebuildPieces.js`, `rebuildSource.js`, `rebuildPieces.selfcheck.mjs` (8 checks), `app/src/gl/liveResolve.rebuildBreakup.selfcheck.mjs` (5 checks), `app/src/data/rebuilds/records.js` (generated).
- Edited: `app/scripts/bakeRebuilds.mjs` (+loader), `app/scripts/bakeRebuilds.selfcheck.mjs`, `app/src/data/rebuilds/rebuilds.selfcheck.mjs` (check 5: exactly one reader, `engine/rebuildSource.js`), `app/src/engine/constructPieces.js`, `app/src/gl/liveResolve.mjs`, `app/src/gl/liveLoop.mjs`, `app/selfcheck.manifest` (+2 lines).
- Regenerated, derived only: `selfcheckSystem`, `kcRecordIndex`, `kcRecordContracts` manifests. The other contract manifests regenerate unchanged.
- The 155 record JSON files and `index.json` are byte-identical to B3.

## Verification

- `npm run lint`: 0 errors, 11 warnings (the same 11; none in files I touched).
- `npm run format:check`: clean. `npm run build`: OK.
- `npm run bake:rebuilds -- --check`: committed data matches.
- `npm run selfcheck` (full manifest): passes, exit 0, zero FAILED lines, run on the final tree.

## Not done

- **No desktop or phone captures of a mark breaking up.** The sandbox has no GL capture path to the live stage, and a break needs a recorded fluid field running. Ember covers captures at QA: a library mark under a magnet with the ferrofluid marks marker on.
- No PR opened, nothing merged. The footprint slice (drop the 1.6, re-pin the contract) is next, on the C4 branch.
