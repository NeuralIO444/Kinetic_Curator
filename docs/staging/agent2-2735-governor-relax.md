# Staging report — TL1.4 (#2735): Governor cut 6 relaxes instead of freezing

Branch `agent2/2735-governor-relax`, stacked on `agent2/2734-motion-ceilings` (604cfe4). No PR, no merge.

## Built
- `engine/governorRelax.mjs` (new): one dt-scale state machine. Under law v1 (relaxBeats 2, driftFloor 0.25, smootherstep) speed eases 1 -> 0.25 over 2 beats and back on clear; never zero. v0, watchdog source, pause and cut 7 stay frozen/unchanged.
- `gl/liveLoop.mjs` (named by #2735): `frozenOf()` replaces the six `slowRender` freeze readers; the tick advances the clock by `advMs` from the relax. Live ticks carry the accumulated debt (<=50 ms); held ticks resolve slowRender=false at dt 0, the clock stands, and they return before render/present (this is the cost shed). Rollbacks use `advMs`.
- `hooks/governorCuts.js`, `usePerformanceGovernor.js`, `TapeCounter.jsx`: new copy ('EASE DOWN — motion drifts', restore 'drift off — motion back', badge 'motion drifting') under v1; v0 keeps 'FREEZE FRAME'.
- Replay/stamp: takes already record per-frame resolver input, so relaxed frames replay as recorded; v0 takes replay frozen. No new take key; `PERFORMANCE_VERSION` stays 4 (checked in G2).
- Selfcheck `engine/governorRelax.selfcheck.mjs` (23 checks A–G), registered in `app/selfcheck.manifest`; manifests regenerated.

## Fences
`liveLoop.mjs` edited (named by the issue). `liveResolve.mjs` and `particles.js` NOT touched.

## Neighbour pin edits (source-text pins broken by the loop edit)
`gl/clock.freeze`, `gl/pausedRecallPresent`, `hooks/motionMeterTap`, and `motionLaw` G1 importer list. Regexes updated to the `frozenOf(...)`/`advMs` forms; same intent.

## Captures
`docs/captures-2735-governor-relax/` (swarm, fibonacci-kineme; moth not run). Freeze -> relax: swarm change/present 0.06 -> ~7.7; kineme 0.02 -> ~0.55. Relaxed build presents ~0.30 per loop tick. The capture caught a real flicker in my first design (held ticks on the slowRender seed pose); fixed as described above.

## Verification
Lint 0 errors (11 pre-existing warnings, none in touched files), format:check clean, build ok.
Full sweep (second, after the final loop change): 958 pass / 2 fail. The two failures are sandbox-environmental and fail identically on clean main c52f472 (A/B run this session): `src/fx/rollSafety.selfcheck.mjs` (exit 1, Target crashed) and `src/gl/stillBakeWait.selfcheck.mjs` (timeout). Nothing else failed.

## Choices for Matt
- Cadence law round(1/scale), cap 4; 50 ms live step; held ticks don't present.
- Default beat 500 ms (120 BPM) when no tempo set.
- Copy strings above.

## Opinion (not retuned)
- Cost ramps over the first beat(s) since cadence = round(1/scale); the first beat is near full cost. I'd start cadence at the floor (or ease dt only) so the watchdog margin holds from tick one. Not changed: table is as tabled.
- Cut 6.5 (constructCollapse) assumed a freeze pinning pieces at rest; under relax it may pop on swap. Flagged, not fixed.
- Evolve stays off during relax (store `slowRender` stays true). Audio/breath/life clocks slow with the drift.
- Wall-clock cost shed was not measured in this sandbox (software GL).
