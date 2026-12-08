# STAGING REPORT — #2693 TYPE-mute resolver fixture

Branch `agent2/2693-type-mute-fixture` (stacked on `agent2/2691-cast-lean`). Closes #2693. Test-only: no source file changed.

## What changed
- New suite `src/gl/liveResolve.castTypeMute.selfcheck.mjs` (3 checks), registered in `selfcheck.manifest` (+ regenerated derived manifest).
- Uses a real armed poem (gibson, placed via `placePiece`) on `layoutParams.fieldForm`, through `createLiveResolver` with the recorded-input / replay harness.

## Verified
1. Muting `type` drops the poem hero from the next cast; the other heroes stand; un-muting restores it; the take replays frame-identical (hash chain).
2. Muting `heroes` drops every hero including the poem; muting `construct` leaves the poem.
3. A `type` mute with no poem armed is byte-identical to no mute.
- Lint 0 errors; format clean; full selfcheck exit=0.

## Defects
None exposed. TYPE mute behaves as C11 intended at the resolver level.

## Choices for Matt
None.
