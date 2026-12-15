# TL3.2 (#2740) capture — LIFECYCLE on vs off

Resolver-level, 60 s at 120 BPM, 30 fps, seed 7, grid. `node docs/captures-2740-lifecycle/capture.mjs` (from the repo root) rewrites `timeline.json`.
Script: 60 marks stand; **cut** to 36 at 10 s; **deal** back to 60 at 30 s; a pen-down hand over one mark at 45 s.

|                                                               | off   | on   |
| ------------------------------------------------------------- | ----- | ---- |
| alpha of a mark the frame before it vanishes (max)            | 97.52 | 0.03 |
| scale of a mark the frame it first appears (max, vs its base) | 1.04  | 0    |

Off: marks pop in and out whole. On: every leaver is gone only after its fade reaches ~0 and every joiner starts at scale 0.
This is a resolver capture, not a browser film: no pixels are shown here. A browser capture through the #2781 rig was not run (two-core sandbox, sweep occupying it); Ember's QA lane should film it.
