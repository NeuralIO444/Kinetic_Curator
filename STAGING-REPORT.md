# STAGING REPORT — #2632 Rebuild B3: the bake

Branch: `agent2/2632-rebuild-bake`, stacked on `agent2/2652-rebuild-hardening` at `0a251e0` (PR #2678, which Ember has open).
(This file replaces the #2652 staging report, per the per-slice convention.)

## What it does

`npm run bake:rebuilds` decomposes every complex library mark (4+ drawn shapes), scores the record that would ship, and writes `app/src/data/rebuilds/<asset id>.json` only at **IoU >= 0.90**. Marks under the gate get no record and stay drawings. `app/src/data/rebuilds/index.json` maps asset id to `{ iou, pieces }`. **Nothing on stage reads any of it** (a selfcheck pins that no source file names the folder). `--check` exits 1 if the committed data is not exactly what the bake gives.

## The gate and the counts (for the PR)

- Gate: **IoU >= 0.90**, alpha IoU at 128 px, scored on the record as it ships: the pieces after `sanitizeRebuild`, **capped at 64** (per the note on the issue).
- 158 complex marks considered. **155 baked, 3 left as drawings:**
  - `bio01` 0.8631 (decomposes to 75 pieces; scored capped at 64, which is why it misses)
  - `geo_burst_02` 0.7582
  - `rad_starburst_01` 0.8938
- Of the 155: 139 at >= 0.97, 16 at 0.90–0.97 (lowest `flora_flower_04` 0.9115). 2266 pieces in all, median 13 per record, largest 53. None reaches the cap, so no baked record is truncated; `bio01` is the one mark past 64 pieces and it stays a drawing.
- Matches the B1 scorer: its "capped at 64, reach >= 0.90" line says 155 of 158.
- Stored `iou` is rounded down to 4 places, so a record never claims more than it earned.

## Acceptance

- **Byte-identical rerun:** bake, copy the folder, bake again, `diff -r`: identical. `bakeRebuilds.selfcheck.mjs` also asserts two in-process bakes write the same bytes, and `--check` passes on the committed data.
- **Golden placement and scene contract unchanged:** nothing imports the records, and the full selfcheck (below) includes `goldenPlacement`, `sceneContract` and `sceneApply`.
- Drift selfchecks bite: editing one piece of `bio03.json` fails both suites; deleting `bio04.json` fails both. (Tried, then restored.)

## Files

- New: `app/scripts/bakeRebuilds.mjs`, `app/scripts/bakeRebuilds.selfcheck.mjs`, `app/scripts/rebuildScore.mjs`, `app/src/data/rebuilds/` (155 records, `index.json`, `rebuilds.selfcheck.mjs`).
- Edited: `app/scripts/scoreRebuilds.mjs` (now imports the shared helpers; its `--json` output is **byte-identical** to before, checked against a run from the unedited file), `app/package.json` (`bake:rebuilds`), `app/selfcheck.manifest` (two lines).
- Regenerated, derived only: `selfcheckSystem`, `kcRecordIndex`, `kcRecordContracts`, `kcToolingBelt` manifests (via their `write*` scripts, in dependency order). The diffs are the new suites, the new script and the 155 data files listed under the record family; nothing else moved. The other contract manifests regenerate unchanged.

## Decisions to know about

- **No system fonts in the rasteriser** (`loadSystemFonts: false` in `rebuildScore.mjs`). The marks draw no text, so scores cannot depend on a machine's fonts, and a bake takes about 1 s instead of 30 s. Scores are identical: the bake output and the B1 scorer's JSON were compared both ways.
- **Two drift suites.** `src/data/rebuilds/rebuilds.selfcheck.mjs` needs no rasteriser: every record passes `sanitizeRebuild` untouched, names a live library mark, is at the gate, is under 64 pieces, matches the index, is in canonical text, and a fixed 10-record sample re-renders to a pinned sha256. `scripts/bakeRebuilds.selfcheck.mjs` re-runs the whole bake and compares: pieces exact, `iou` within 0.002 (the rasteriser is the only moving part), same file set.
- One file per record plus an index, not one big file; the index is data (`index.json`), not a module, so B4 chooses how to load.
- A new complex library mark, or a decomposer change, fails the drift suite until the bake is re-run. That is the intent.

## Verification

- `npm run lint`: 0 errors, 11 warnings (the same 11 as on the #2652 branch; none in files I touched).
- `npm run format:check`: clean.
- `npm run build`: OK (1072 modules); the records are not in the bundle.
- New suites: `rebuilds.selfcheck` 5 checks (155 records), `bakeRebuilds.selfcheck` 3 checks. The rebuild suites (rebuild, rebuildKit, rebuildHarden, rebuildDecompose, rebuildDash) are unchanged.
- `npm run selfcheck` (full manifest): passes (906 suites, run on the final tree). The runner exits silently on success; the last suite (`structureToggles`) printed OK and there are zero FAILED lines. That run includes both new suites, `goldenPlacement`, `sceneContract` and every `kc*` contract suite.

## Not done

No PR opened, nothing merged. B4 (#2633) is next and builds on this branch.
