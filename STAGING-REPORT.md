# STAGING REPORT — #2362 follow-up: slice 2's gate-closed equivalence, as a committed fixture suite

Branch `agent2/2362-probe-fixture`, off main `7acc7cc`. Test-only. Prose reference to #2362 (no `Closes`).

## The claim, re-scoped (approved in chat 2026-12-08)
With the per-persona adjust gate closed, the probed outputs match main before slice 2 (`ff61da93`), **except the persona action record's `version`, 1 → 2**.

Slice 2's original claim ("byte-identical") held at its merge but no longer holds on main as written: slice 3 raised the record version when it added stage context. No code was changed to fit.

## What was added
- `app/src/curator/personaAdjustGateEquivalence.probe.mjs`: the probe. Imports only modules that exist at `ff61da93`.
- `app/src/curator/personaAdjustGateEquivalence.selfcheck.fixture.json`: pinned output (6,289 bytes). The `.selfcheck.` in the name keeps it out of the record census.
- `app/src/curator/personaAdjustGateEquivalence.selfcheck.mjs`: 4 checks. Gate shut and rules order; probe not vacuous; output equals the fixture; fixture with version 1 hashes to the `ff61da93` output.
- `app/selfcheck.manifest` (+1 line) and the regenerated `selfcheckSystem.manifest.json`.

## Verified
- Same probe file run in a worktree of `ff61da93` and on this tree: the only differing line is the version. Baseline sha256 `b2a0f1035eb34178e9b3b6a1c3ea0f163332b0ac4fb641d13bebc8cb478d3270`.
- Mutation: adding 0.001 to `scoreLayout`'s bias makes the suite fail (restored).
- `npm run selfcheck` (full manifest) exit 0. Lint 0 errors (11 warnings). `format:check` clean. Build OK.

## Limits
- This probe is a rebuild from slice 2's staging report; the original script (9,235 bytes of output) was never committed.
- No context provider is installed, so six-element action rows are not compared.
- No voice section in the fixture taste, so `voiceHeads` is pinned at null.
- The baseline hash is re-derived by hand; the suite does not check out `ff61da93`.
