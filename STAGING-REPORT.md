# STAGING REPORT — #2709 math slice 1: the shared math-op list

Branch `agent2/2709-math-shared-list`, off main `b5a6c9a`. Refs #2709 (the epic stays open).

## What it does
- `app/src/fx/mathKinds.mjs`: the 12 tone ops. It is `MATH_OP_KINDS` itself, not a copy. Readers:
  - `isMathKind(kind)`
  - `sceneMathLayers(layers)`: the visible math tracks, with sanitized ops
  - `sceneMathKinds(layers)`: unique ops, in list order
- Math ops stay apart from FX kinds. The check pins that the two lists never overlap, and that an FX track is not read as math.
- No behaviour change: nothing deals math, and TASTE stays v5 with no math keys.

## Verified
- `fx/mathKinds.selfcheck.mjs`, 4 checks: the list pin, no overlap with FX, scene reads, and TASTE untouched.
- Full selfcheck, lint (0 errors, 11 warnings), format and build all pass.

## For Matt
- Ruled 2026-12-09: KINETIC deals math freely. That deal is a later slice. The defaults to rule on then are at most one math track (the existing cap), added on some rolls rather than every one, with the hue-rotate ceiling held.
