# STAGING REPORT — #2362 slice 4: the ruling join

Branch `agent2/2362-ruling-join` (stacked on `agent2/2362-action-context`). Prose reference to #2362 only — the issue stays open (no `Closes`).

## What changed
- New `studio/personaAdjustRows.mjs` (+ `personaAdjustRows.selfcheck.mjs`, 12 checks, registered): takes + keeps/passes ledgers → the trainer's `kc-persona-adjust-rows` v1 artifact. CLI: `node studio/personaAdjustRows.mjs --takes <file-or-dir> --ledgers <dir> [--out rows.json]`. Rows go through the app's own `personaAdjustRowFromAction`, so they are exactly the app contract; the context each row carries is the one slice 3 recorded.
- Label rules as ruled 2026-12-07 (conservative; silence neutral):
  - `overridden`: a LOCK on the moved parameter landing at/after the move and before the next move on that parameter, or a ledger PASS for the take's seed (latest verdict wins; a keep rescues only when strictly later — labelExtractor's rule).
  - `kept`: a ledger KEEP only. Precedence: a targeted lock beats the take-level blanket.
  - everything else: NO row, counted (`noSignal`). Only LOIS layout-family moves join; DAVIS, review.*, fieldForm.*, route:*, trait.* produce none.
- `studio/headManifest.mjs` (+ selfcheck pin, regenerated `heads.manifest.json` and derived manifests): the persona-adjust entry now names the extractor and states the truth — join built, zero rows because no real take has fed it. No earn-in claimed.

## Verified
12-check suite green (every rule, silence, precedence, lock-window edges, skip counting, determinism, CLI end-to-end, format constants read from the trainer source); headManifest selfcheck 11 green; lint 0 errors; format clean; full selfcheck exit=0. Nothing in the app runtime changed.

## Choices for Matt
1. **Take seed:** the join keys the ledger by the take's band seed, else the first input frame's seed. If a LOIS cut re-deal changes the standing seed mid-take, a keep of the later seed will not match. Verifiable only once a real take exists.
2. **Undo** has no take record; it rides the lock signal (A3 ruling 4), as in labelExtractor. A bare undo with no lock gives no row.
3. **liveTrue** is asserted for any take with a valid `actions` section (the section only exists in takes the live instrument recorded). If headless/rendered takes can also carry it, say so and I will add a source gate.
4. The lock window ends at the next move on the same parameter, so a lock after a later move never labels an earlier one.
