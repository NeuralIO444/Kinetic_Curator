# TL3.2 (#2740) capture — LIFECYCLE on vs off

Resolver-level, 60 s at 120 BPM, 30 fps, seed 7, grid. `node docs/captures-2740-lifecycle/capture.mjs` (from the repo root) rewrites `timeline.json`.
Script: 60 marks stand; **cut** to 36 at 10 s; **deal** back to 60 at 30 s; a pen-down hand over one mark at 45 s.

|                                                               | off   | on   |
| ------------------------------------------------------------- | ----- | ---- |
| alpha of a mark the frame before it vanishes (max)            | 97.52 | 0.03 |
| scale of a mark the frame it first appears (max, vs its base) | 1.04  | 0    |

Off: marks pop in and out whole. On: every leaver is gone only after its fade reaches ~0 and every joiner starts at scale 0.
This is a resolver capture, not a browser film: no pixels are shown here. A browser capture through the #2781 rig was not run (two-core sandbox, sweep occupying it); Ember's QA lane should film it.

## Browser film — the wither, live (added 2026-12-16)

`wither.gif` (24 frames) and `wither-strip.png` (6 frames across the same span) are the running app's own pixels: the built build (`a0926038`) in headless Chromium under SwiftShader, driven entirely through the shipped `__KC_UI__` bridge — LIFECYCLE on (`transport.lifecycle`), layout mode committed to grid through the voice MIX, count dealt to 60, then the **CUT**: `build.count` 60 → 36.

What it shows: the board standing at 60 marks; the cut lands; the cut marks **wither** — thinning, shrinking and fading across the whole sequence until only ghosts of them remain — instead of popping out in a single frame. The strip's first frame is the standing board; each frame after is paler than the one before.

Timing, honestly: the frames are presented frames read off the compositor (CDP screencast), cropped to the stage picture. On this two-core sandbox the app presented at ~0.3–2 fps under software GL and its loop clock crawls with it, so the 24 frames span ~78 s of wall time; the GIF is time-compressed to ~8 s at ~3 fps. Read the film in stage beats, not wall seconds — the wither it shows is the 8-beat decay at 120 BPM.
