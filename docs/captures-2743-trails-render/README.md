# TL4.2 (#2743) — TRAILS vs ACCUM `ribbon`, same frames

`node docs/captures-2743-trails-render/capture.mjs` (from `app/`). All stills are 960x540, rendered by the same GL renderer the app runs (software GL, so timings are not representative; pixels are).

| file | what |
|---|---|
| `marks.png` | the last frame, marks only (no trail pass) |
| `trails.png` | same frame + the TRAILS pass, dial 1 (linger 4 beats) |
| `dial25.png` | same frame, dial 0.25 (linger 1 beat) |
| `ribbon.png` | the last 40 frames of the SAME moves through ACCUM `ribbon` |
| `stats.json` | lines / segments drawn |

**Reads as a different thing:** TRAILS is a thin, crisp, tapering line in each mark's own ink that dissolves to nothing by the end of its linger, drawn behind the mark. ACCUM `ribbon` is a fat, smeared, opaque band that keeps the history as paint. Same seed, same moves.

## Honest about the rig

- **The movers are scripted** (eight Lissajous paths, seed 7). I measured the resolver's own marks in a grid layout: about 0.13 px a frame each (~4 px/s), which at the record's 10 px spacing and 4-beat linger leaves lines too short to see. Real movers are cast heroes, creatures, beasts. The capture drives the REAL `trailStage` -> `trailInstances` -> GL pass; it does not go through `liveLoop` or a cast. A capture with a real creature on a live loop is still owed (needs a browser session with the cast gate on).
- ACCUM `ribbon` is a live-loop recipe flag; the harness did not forward it, so TL4.2 adds a one-line passthrough (`renderAccumSequence(..., { ribbon })`, driver + harness) so the still comparison is the real recipe. `fade 0.9, flow 0.4` are my picks.
- No GL stills / export path draws trails (the open stills choice stays open; see the staging report).
